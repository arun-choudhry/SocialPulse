package com.socialpulse.main.cloud;

import com.socialpulse.main.auth.AuthService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class CloudinaryStorageService {
    private static final Map<String, String> EXTENSIONS = Map.of(
            "image/jpeg", "jpg", "image/png", "png", "image/webp", "webp", "image/gif", "gif",
            "video/mp4", "mp4", "video/webm", "webm");
    private static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");
    private static final Pattern CLOUDINARY_PUBLIC_ID = Pattern.compile("/(image|video)/upload/(?:v\\d+/)?(.+?)(?:\\.[a-zA-Z0-9]+)?$");

    private final String cloudName;
    private final String apiKey;
    private final String apiSecret;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();

    public CloudinaryStorageService(
            @Value("${cloudinary.cloud-name:}") String cloudName,
            @Value("${cloudinary.api-key:}") String apiKey,
            @Value("${cloudinary.api-secret:}") String apiSecret) {
        this.cloudName = clean(cloudName);
        this.apiKey = clean(apiKey);
        this.apiSecret = clean(apiSecret);
    }

    public boolean isConfigured() {
        return !cloudName.isBlank() && !apiKey.isBlank() && !apiSecret.isBlank();
    }

    public UploadSignature createUpload(AuthService.User user, String folderInput, String contentTypeInput, Long sizeBytes) {
        if (!isConfigured()) {
            throw new StorageException(503, "Media uploads are not configured yet.");
        }

        String folderType = clean(folderInput).toLowerCase(Locale.ROOT);
        if (!Set.of("avatars", "posts", "stories", "messages").contains(folderType)) {
            throw new StorageException(400, "That upload type is not supported.");
        }
        String contentType = clean(contentTypeInput).toLowerCase(Locale.ROOT);
        if (!EXTENSIONS.containsKey(contentType)) {
            throw new StorageException(415, "Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file.");
        }
        if ("avatars".equals(folderType) && !IMAGE_TYPES.contains(contentType)) {
            throw new StorageException(415, "Profile photos must be an image.");
        }
        if ("messages".equals(folderType) && !IMAGE_TYPES.contains(contentType)) {
            throw new StorageException(415, "Chat attachments must be an image.");
        }
        long maxBytes = Set.of("avatars", "messages").contains(folderType) ? 8L * 1024 * 1024 : 60L * 1024 * 1024;
        if (sizeBytes == null || sizeBytes < 1 || sizeBytes > maxBytes) {
            throw new StorageException(413, "This file is too large. Profile photos and chat photos can be up to 8 MB; posts and stories can be up to 60 MB.");
        }

        String folder = "socialpulse/" + folderType + "/" + user.uid();
        String publicId = UUID.randomUUID().toString();
        long timestamp = Instant.now().getEpochSecond();
        Map<String, String> parameters = new TreeMap<>();
        parameters.put("folder", folder);
        parameters.put("overwrite", "false");
        parameters.put("public_id", publicId);
        parameters.put("timestamp", Long.toString(timestamp));
        String signature = sign(parameters);
        String resourceType = contentType.startsWith("video/") ? "video" : "image";

        return new UploadSignature(cloudName, apiKey, timestamp, signature, folder, publicId, resourceType);
    }

    /** Extracts {resourceType, publicId} from a SocialPulse Cloudinary URL, or null if not managed by us. */
    public static AssetRef parseCloudinaryUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) return null;
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme()) || !"res.cloudinary.com".equalsIgnoreCase(uri.getHost())) {
                return null;
            }
            Matcher matcher = CLOUDINARY_PUBLIC_ID.matcher(uri.getPath());
            if (!matcher.find()) return null;
            String resourceType = matcher.group(1);
            String publicId = matcher.group(2);
            if (!publicId.startsWith("socialpulse/")) return null;
            return new AssetRef(resourceType, publicId);
        } catch (Exception ignored) {
            return null;
        }
    }

    /** Best-effort asset removal when a post, story, or account is deleted. Never blocks DB erasure. */
    public boolean deleteAssetByUrl(String rawUrl) {
        if (!isConfigured()) return false;
        AssetRef ref = parseCloudinaryUrl(rawUrl);
        if (ref == null) return false;
        try {
            long timestamp = Instant.now().getEpochSecond();
            Map<String, String> parameters = new TreeMap<>();
            parameters.put("invalidate", "true");
            parameters.put("public_id", ref.publicId());
            parameters.put("timestamp", Long.toString(timestamp));
            String signature = sign(parameters);

            String body = "public_id=" + encode(ref.publicId())
                    + "&invalidate=true"
                    + "&timestamp=" + timestamp
                    + "&api_key=" + encode(apiKey)
                    + "&signature=" + encode(signature);
            URI endpoint = URI.create("https://api.cloudinary.com/v1_1/" + encode(cloudName) + "/" + ref.resourceType() + "/destroy");
            HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(8))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            return response.statusCode() >= 200 && response.statusCode() < 300;
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    private String sign(Map<String, String> parameters) {
        String canonical = parameters.entrySet().stream()
                .map(entry -> entry.getKey() + "=" + entry.getValue())
                .collect(java.util.stream.Collectors.joining("&"));
        try {
            byte[] digest = MessageDigest.getInstance("SHA-1")
                    .digest((canonical + apiSecret).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception error) {
            throw new IllegalStateException("Unable to sign the media upload request.");
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String clean(String value) { return value == null ? "" : value.trim(); }

    public record AssetRef(String resourceType, String publicId) { }
    public record UploadSignature(String cloudName, String apiKey, long timestamp, String signature,
                                  String folder, String publicId, String resourceType) { }

    public static class StorageException extends RuntimeException {
        private final int status;
        public StorageException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
