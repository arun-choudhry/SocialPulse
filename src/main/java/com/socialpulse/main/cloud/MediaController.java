package com.socialpulse.main.cloud;

import com.socialpulse.main.auth.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/media")
public class MediaController {
    private final AuthService auth;
    private final CloudinaryStorageService storage;
    private final ConcurrentHashMap<String, Window> attempts = new ConcurrentHashMap<>();

    public MediaController(AuthService auth, CloudinaryStorageService storage) { this.auth = auth; this.storage = storage; }

    @PostMapping("/upload-signature")
    public ResponseEntity<?> uploadSignature(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody UploadRequest body,
            HttpServletRequest request) {
        AuthService.User user = auth.currentUser(authorization);
        applyRateLimit(user.uid(), request.getRemoteAddr());
        CloudinaryStorageService.UploadSignature signature = storage.createUpload(user, body.folder(), body.contentType(), body.sizeBytes());
        return ResponseEntity.ok(Map.of(
                "cloudName", signature.cloudName(), "apiKey", signature.apiKey(), "timestamp", signature.timestamp(),
                "signature", signature.signature(), "folder", signature.folder(), "publicId", signature.publicId(),
                "resourceType", signature.resourceType()));
    }

    private void applyRateLimit(String userId, String address) {
        long now = System.currentTimeMillis();
        String key = userId + ":" + (address == null ? "unknown" : address);
        Window updated = attempts.compute(key, (ignored, current) -> current == null || now - current.startedAt() >= 60_000
                ? new Window(now, 1) : new Window(current.startedAt(), current.count() + 1));
        if (updated.count() > 30) throw new CloudinaryStorageService.StorageException(429, "Too many uploads. Wait a minute and try again.");
        if (attempts.size() > 10_000) attempts.entrySet().removeIf(entry -> now - entry.getValue().startedAt() > 120_000);
    }

    public record UploadRequest(String folder, String contentType, Long sizeBytes) { }
    private record Window(long startedAt, int count) { }
}
