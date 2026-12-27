package com.socialpulse.main.cloud;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Minimal parameterized client for Turso's SQL-over-HTTP pipeline. */
@Component
public class TursoClient {
    private static final Logger log = LoggerFactory.getLogger(TursoClient.class);
    private final ObjectMapper mapper;
    private final HttpClient http;
    private final String databaseUrl;
    private final String authToken;

    public TursoClient(
            ObjectMapper mapper,
            @Value("${turso.database-url:}") String databaseUrl,
            @Value("${turso.auth-token:}") String authToken) {
        this.mapper = mapper;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
        this.databaseUrl = normalizeDatabaseUrl(databaseUrl);
        this.authToken = authToken == null ? "" : authToken.trim();
    }

    public boolean isConfigured() {
        return !databaseUrl.isBlank() && !authToken.isBlank();
    }

    private static String normalizeDatabaseUrl(String input) {
        String value = input == null ? "" : input.trim();
        if (value.isBlank()) return "";
        if (value.startsWith("libsql://")) value = "https://" + value.substring("libsql://".length());
        if (!value.startsWith("https://")) {
            throw new IllegalArgumentException("TURSO_DATABASE_URL must be a Turso libsql:// URL or an HTTPS SQL-over-HTTP URL.");
        }
        if (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        if (!value.endsWith("/v2/pipeline")) value += "/v2/pipeline";
        return value;
    }

    public List<Map<String, Object>> query(String sql, Object... args) {
        if (!isConfigured()) {
            throw new TursoUnavailableException("Turso is not configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN on the server.");
        }
        try {
            ObjectNode payload = mapper.createObjectNode();
            ArrayNode requests = payload.putArray("requests");
            ObjectNode execute = requests.addObject();
            execute.put("type", "execute");
            ObjectNode statement = execute.putObject("stmt");
            statement.put("sql", sql);
            if (args != null && args.length > 0) {
                ArrayNode sqlArgs = statement.putArray("args");
                for (Object arg : args) sqlArgs.add(toSqlArg(arg));
            }
            requests.addObject().put("type", "close");

            HttpRequest request = HttpRequest.newBuilder(URI.create(databaseUrl))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + authToken)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload)))
                    .build();
            HttpResponse<String> response = sendWithRetry(request);
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new TursoUnavailableException("Turso returned HTTP " + response.statusCode() + ".");
            }

            JsonNode root = mapper.readTree(response.body());
            JsonNode results = root.path("results");
            if (!results.isArray() || results.isEmpty()) throw new TursoUnavailableException("Turso returned an empty response.");
            JsonNode first = results.get(0);
            if ("error".equals(first.path("type").asText())) {
                String message = first.path("error").path("message").asText("Database request failed.");
                if (message.toLowerCase().contains("unique constraint")) {
                    throw new TursoConstraintException(message);
                }
                throw new TursoUnavailableException(message);
            }
            JsonNode result = first.path("response").path("result");
            JsonNode columns = result.path("cols");
            JsonNode rows = result.path("rows");
            List<Map<String, Object>> output = new ArrayList<>();
            if (!rows.isArray()) return output;
            for (JsonNode row : rows) {
                Map<String, Object> values = new LinkedHashMap<>();
                for (int i = 0; i < columns.size() && i < row.size(); i++) {
                    values.put(columns.get(i).path("name").asText(), fromSqlValue(row.get(i)));
                }
                output.add(values);
            }
            return output;
        } catch (TursoUnavailableException error) {
            throw error;
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new TursoUnavailableException("The database request was interrupted.");
        } catch (Exception error) {
            log.warn("Turso request failed: {} - {}", error.getClass().getSimpleName(), error.getMessage());
            throw new TursoUnavailableException("Could not connect to Turso. Check the database URL and token.");
        }
    }

    private static final int MAX_ATTEMPTS = 4;
    private static final long[] RETRY_BACKOFF_MS = {100L, 250L, 500L};

    private HttpResponse<String> sendWithRetry(HttpRequest request) throws IOException, InterruptedException {
        IOException lastError = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                return http.send(request, HttpResponse.BodyHandlers.ofString());
            } catch (IOException error) {
                lastError = error;
                if (attempt == MAX_ATTEMPTS) break;
                long delayMs = RETRY_BACKOFF_MS[Math.min(attempt - 1, RETRY_BACKOFF_MS.length - 1)];
                log.debug("Transient Turso error ({}: {}); retry {}/{} in {}ms",
                        error.getClass().getSimpleName(), error.getMessage(), attempt, MAX_ATTEMPTS - 1, delayMs);
                Thread.sleep(delayMs);
            }
        }
        throw lastError;
    }

    private ObjectNode toSqlArg(Object value) {
        ObjectNode result = mapper.createObjectNode();
        if (value == null) {
            result.put("type", "null");
        } else if (value instanceof Number) {
            boolean whole = value instanceof Byte || value instanceof Short || value instanceof Integer || value instanceof Long;
            result.put("type", whole ? "integer" : "float");
            result.put("value", value.toString());
        } else {
            result.put("type", "text");
            result.put("value", value.toString());
        }
        return result;
    }

    private Object fromSqlValue(JsonNode value) {
        String type = value.path("type").asText();
        String raw = value.path("value").asText(null);
        if ("null".equals(type) || raw == null) return null;
        try {
            return switch (type) {
                case "integer" -> Long.parseLong(raw);
                case "float" -> Double.parseDouble(raw);
                case "blob" -> raw;
                default -> raw;
            };
        } catch (NumberFormatException ignored) {
            return raw;
        }
    }

    public static class TursoUnavailableException extends RuntimeException {
        public TursoUnavailableException(String message) { super(message); }
    }

    public static class TursoConstraintException extends TursoUnavailableException {
        public TursoConstraintException(String message) { super(message); }
    }
}
