package com.socialpulse.main.cloud;

import com.socialpulse.main.auth.AuthService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

@Service
public class CloudinaryStorageService {
    private static final Map<String, String> EXTENSIONS = Map.of(
            "image/jpeg", "jpg", "image/png", "png", "image/webp", "webp", "image/gif", "gif",
            "video/mp4", "mp4", "video/webm", "webm");
    private static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");
    private final String cloudName;
    private final String apiKey;
    private final String apiSecret;

    public CloudinaryStorageService(
            @Value("${cloudinary.cloud-name:}") String cloudName,
            @Value("${cloudinary.api-key:}") String apiKey,
            @Value("${cloudinary.api-secret:}") String apiSecret) {
        this.cloudName = clean(cloudName);
        this.apiKey = clean(apiKey);
        this.apiSecret = clean(apiSecret);
    }

    public UploadSignature createUpload(AuthService.User user, String folderInput, String contentTypeInput, Long sizeBytes) {
        if (cloudName.isBlank() || apiKey.isBlank() || apiSecret.isBlank()) {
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

    private static String clean(String value) { return value == null ? "" : value.trim(); }

    public record UploadSignature(String cloudName, String apiKey, long timestamp, String signature,
                                  String folder, String publicId, String resourceType) { }

    public static class StorageException extends RuntimeException {
        private final int status;
        public StorageException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
