package com.socialpulse.main.data;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class DocumentStore {
    private static final Pattern FIELD = Pattern.compile("^[A-Za-z][A-Za-z0-9_]{0,63}$");
    private static final int MAX_QUERY_LIMIT = 1000;
    private final TursoClient turso;
    private final ObjectMapper mapper;
    private final DocumentPolicy policy;

    public DocumentStore(TursoClient turso, ObjectMapper mapper, DocumentPolicy policy) {
        this.turso = turso;
        this.mapper = mapper;
        this.policy = policy;
    }

    public Document get(String path, AuthService.User user) {
        String safePath = normalizePath(path);
        List<Map<String, Object>> rows = turso.query("SELECT doc_id, data FROM social_documents WHERE path = ? LIMIT 1", safePath);
        if (rows.isEmpty()) return null;
        Document document = fromRow(safePath, rows.get(0));
        if (!policy.canRead(user, safePath, document.data())) throw forbidden();
        return document;
    }

    public List<Document> query(String collectionPath, QueryRequest request, AuthService.User user) {
        String safeCollection = normalizePath(collectionPath);
        if (safeCollection.split("/").length % 2 == 0) throw new DocumentException(400, "A query needs a collection path.");
        StringBuilder sql = new StringBuilder("SELECT path, doc_id, data FROM social_documents WHERE collection_path = ?");
        List<Object> args = new ArrayList<>();
        args.add(safeCollection);

        for (Constraint constraint : request.constraints()) {
            String field = safeField(constraint.field());
            String expression = "json_extract(data, '$." + field + "')";
            String op = constraint.op();
            if ("orderBy".equals(op)) continue;
            if ("array-contains".equals(op)) {
                sql.append(" AND EXISTS (SELECT 1 FROM json_each(social_documents.data, '$.").append(field).append("') AS arr WHERE arr.value = ?)");
                args.add(constraint.value());
            } else if ("startAt".equals(op)) {
                sql.append(" AND ").append(expression).append(" >= ?"); args.add(constraint.value());
            } else if ("endAt".equals(op)) {
                sql.append(" AND ").append(expression).append(" <= ?"); args.add(constraint.value());
            } else if ("startAfter".equals(op)) {
                String direction = request.orderDirection();
                String compare = "desc".equalsIgnoreCase(direction) ? "<" : ">";
                sql.append(" AND (").append(expression).append(' ').append(compare).append(" ? OR (")
                        .append(expression).append(" = ? AND doc_id ").append(compare).append(" ?))");
                args.add(constraint.value()); args.add(constraint.value()); args.add(constraint.cursorId());
            } else {
                String sqlOp = switch (op) {
                    case "==" -> "=";
                    case "!=" -> "<>";
                    case ">" -> ">";
                    case ">=" -> ">=";
                    case "<" -> "<";
                    case "<=" -> "<=";
                    default -> throw new DocumentException(400, "That query operator is not supported.");
                };
                sql.append(" AND ").append(expression).append(' ').append(sqlOp).append(" ?");
                args.add(constraint.value());
            }
        }

        String orderField = request.orderField();
        if (orderField != null && !orderField.isBlank()) {
            String field = safeField(orderField);
            sql.append(" ORDER BY json_extract(data, '$.").append(field).append("') ")
                    .append("desc".equalsIgnoreCase(request.orderDirection()) ? "DESC" : "ASC")
                    .append(", doc_id ").append("desc".equalsIgnoreCase(request.orderDirection()) ? "DESC" : "ASC");
        } else {
            sql.append(" ORDER BY doc_id ASC");
        }
        int limit = Math.max(1, Math.min(request.limit() == null ? 100 : request.limit(), MAX_QUERY_LIMIT));
        sql.append(" LIMIT ?"); args.add(limit);

        List<Map<String, Object>> rows = turso.query(sql.toString(), args.toArray());
        List<Document> documents = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Document document = fromRow(String.valueOf(row.get("path")), row);
            if (policy.canRead(user, document.path(), document.data())) documents.add(document);
        }
        return documents;
    }

    public Document create(String collectionPath, Map<String, Object> incoming, AuthService.User user) {
        String collection = normalizePath(collectionPath);
        if (collection.split("/").length % 2 == 0) throw new DocumentException(400, "A document needs a collection path.");
        String id = UUID.randomUUID().toString();
        return write(collection + "/" + id, incoming, user, WriteMode.CREATE);
    }

    public Document set(String path, Map<String, Object> incoming, boolean merge, AuthService.User user) {
        return write(path, incoming, user, merge ? WriteMode.MERGE : WriteMode.SET);
    }

    public void delete(String path, AuthService.User user) {
        String safePath = normalizePath(path);
        Document existing = getWithoutReadCheck(safePath);
        if (existing == null) return;
        if (!policy.canWrite(user, safePath, existing.data(), existing.data(), true)) throw forbidden();
        String[] segments = safePath.split("/");
        if (segments.length == 2 && "posts".equals(segments[0])) {
            turso.query("DELETE FROM social_documents WHERE path = ? OR (substr(path, 1, length(?)) = ? AND substr(path, length(?) + 1, 1) = '/')",
                    safePath, safePath, safePath, safePath);
        } else {
            turso.query("DELETE FROM social_documents WHERE path = ?", safePath);
        }
    }

    public long count(String collectionPath, AuthService.User user) {
        String collection = normalizePath(collectionPath);
        if (!policy.canQueryCollection(user, collection)) throw forbidden();
        List<Map<String, Object>> rows = turso.query("SELECT COUNT(*) AS count FROM social_documents WHERE collection_path = ?", collection);
        long count = rows.isEmpty() ? 0 : number(rows.get(0).get("count"));
        return count;
    }

    private Document write(String path, Map<String, Object> incoming, AuthService.User user, WriteMode mode) {
        String safePath = normalizePath(path);
        Document old = getWithoutReadCheck(safePath);
        if (mode == WriteMode.CREATE && old != null) throw new DocumentException(409, "That document already exists.");
        if (mode == WriteMode.MERGE && old == null) throw new DocumentException(404, "That document does not exist.");
        Map<String, Object> data = new LinkedHashMap<>();
        if ((mode == WriteMode.MERGE || mode == WriteMode.SET) && old != null) data.putAll(old.data());
        applyIncoming(data, incoming == null ? Map.of() : incoming, System.currentTimeMillis());
        if (!policy.canWrite(user, safePath, old == null ? null : old.data(), data, false)) throw forbidden();
        String[] segments = safePath.split("/");
        String docId = segments[segments.length - 1];
        String collectionPath = String.join("/", java.util.Arrays.copyOf(segments, segments.length - 1));
        long now = System.currentTimeMillis();
        String json;
        try { json = mapper.writeValueAsString(data); }
        catch (Exception error) { throw new DocumentException(400, "Document data could not be encoded."); }
        turso.query("INSERT INTO social_documents (path, collection_path, doc_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
                        "ON CONFLICT(path) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
                safePath, collectionPath, docId, json, old == null ? now : number(old.data().getOrDefault("createdAt", now)), now);
        return new Document(safePath, docId, data);
    }

    private Document getWithoutReadCheck(String path) {
        List<Map<String, Object>> rows = turso.query("SELECT doc_id, data FROM social_documents WHERE path = ? LIMIT 1", path);
        return rows.isEmpty() ? null : fromRow(path, rows.get(0));
    }

    private Document fromRow(String path, Map<String, Object> row) {
        try {
            Map<String, Object> data = mapper.readValue(String.valueOf(row.get("data")), new TypeReference<>() { });
            return new Document(path, String.valueOf(row.get("doc_id")), data);
        } catch (Exception error) { throw new TursoClient.TursoUnavailableException("A saved SocialPulse document could not be read."); }
    }

    @SuppressWarnings("unchecked")
    private void applyIncoming(Map<String, Object> current, Map<String, Object> incoming, long now) {
        for (Map.Entry<String, Object> entry : incoming.entrySet()) {
            String key = safeField(entry.getKey());
            Object value = entry.getValue();
            if (value instanceof Map<?, ?> raw) {
                Map<String, Object> map = (Map<String, Object>) raw;
                if (Boolean.TRUE.equals(map.get("__socialPulseDeleteField"))) { current.remove(key); continue; }
                if (Boolean.TRUE.equals(map.get("__socialPulseServerTimestamp"))) { current.put(key, now); continue; }
                if (map.get("__socialPulseTimestamp") instanceof Number time) { current.put(key, time.longValue()); continue; }
                current.put(key, map);
            } else {
                current.put(key, value);
            }
        }
    }

    private static String normalizePath(String path) {
        if (path == null) throw new DocumentException(400, "A document path is required.");
        String value = path.trim().replaceAll("^/+|/+$", "");
        if (value.isEmpty() || value.length() > 512 || value.contains("//")) throw new DocumentException(400, "That document path is invalid.");
        for (String segment : value.split("/")) {
            if (!segment.matches("[A-Za-z0-9_-]{1,128}")) throw new DocumentException(400, "That document path is invalid.");
        }
        return value;
    }

    private static String safeField(String field) {
        if (field == null || !FIELD.matcher(field).matches()) throw new DocumentException(400, "That field name is not supported.");
        return field;
    }

    private static long number(Object value) { try { return Long.parseLong(String.valueOf(value)); } catch (Exception ignored) { return 0L; } }
    private static DocumentException forbidden() { return new DocumentException(403, "You do not have access to that SocialPulse data."); }

    public record Document(String path, String id, Map<String, Object> data) { }
    public record Constraint(String op, String field, Object value, String cursorId) { }
    public record QueryRequest(List<Constraint> constraints, String orderField, String orderDirection, Integer limit) {
        public QueryRequest { constraints = constraints == null ? List.of() : constraints; }
    }
    private enum WriteMode { CREATE, SET, MERGE }

    public static class DocumentException extends RuntimeException {
        private final int status;
        public DocumentException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
