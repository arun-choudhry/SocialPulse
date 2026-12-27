package com.socialpulse.main.data;

import com.socialpulse.main.auth.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/data")
public class DocumentController {
    private final AuthService auth;
    private final DocumentStore store;
    private final ConcurrentHashMap<String, Window> rateLimits = new ConcurrentHashMap<>();

    public DocumentController(AuthService auth, DocumentStore store) {
        this.auth = auth;
        this.store = store;
    }

    @PostMapping("/query")
    public Map<String, Object> query(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody QueryBody body) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        List<DocumentStore.Document> docs = store.query(body.collectionPath(), body.query(), user);
        return Map.of("docs", docs);
    }

    @PostMapping("/batch-hydrate")
    public Map<String, Object> batchHydrate(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody BatchHydrateBody body) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        return Map.of("engagement", store.batchHydratePosts(body.postIds(), user));
    }

    @GetMapping("/doc")
    public Map<String, Object> get(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String path) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        DocumentStore.Document document = store.get(path, user);
        return Map.of("document", document == null ? Map.of("exists", false) : Map.of("exists", true, "id", document.id(), "data", document.data()));
    }

    @PostMapping("/doc")
    public ResponseEntity<?> create(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "write", 120);
        DocumentStore.Document document = store.create(body.collectionPath(), body.data(), user);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("document", document));
    }

    @PutMapping("/doc")
    public Map<String, Object> set(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "write", 120);
        return Map.of("document", store.set(body.path(), body.data(), Boolean.TRUE.equals(body.merge()), user));
    }

    @PatchMapping("/doc")
    public Map<String, Object> update(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "write", 120);
        return Map.of("document", store.set(body.path(), body.data(), true, user));
    }

    @DeleteMapping("/doc")
    public Map<String, Boolean> delete(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String path) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "write", 120);
        store.delete(path, user);
        return Map.of("ok", true);
    }

    @GetMapping("/count")
    public Map<String, Long> count(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String collectionPath) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        return Map.of("count", store.count(collectionPath, user));
    }

    @GetMapping("/follow-stats")
    public Map<String, Object> followStats(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String userId) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        return store.getFollowStats(userId, user);
    }

    @GetMapping("/username-available")
    public Map<String, Object> usernameAvailable(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String username) {
        AuthService.User user = auth.currentUser(authorization);
        checkRateLimit(user.uid(), "read", 240);
        String normalized = username == null ? "" : username.trim().toLowerCase();
        if (!normalized.matches("^[a-z0-9_]{3,28}$")) {
            return Map.of("available", false, "normalized", normalized, "reason", "Use 3–28 lowercase letters, numbers, or underscores.");
        }
        boolean taken = store.isUsernameTaken(normalized, user.uid());
        return Map.of(
                "available", !taken,
                "normalized", normalized,
                "reason", taken ? "That username is already taken." : "Username is available.");
    }

    private void checkRateLimit(String uid, String bucket, int maxPerMinute) {
        long now = System.currentTimeMillis();
        String key = uid + ":" + bucket;
        Window updated = rateLimits.compute(key, (ignored, current) -> current == null || now - current.startedAt() >= 60_000
                ? new Window(now, 1) : new Window(current.startedAt(), current.count() + 1));
        if (updated.count() > maxPerMinute) {
            throw new DocumentStore.DocumentException(429, "Too many requests. Please slow down and try again shortly.");
        }
        if (rateLimits.size() > 10_000) rateLimits.entrySet().removeIf(entry -> now - entry.getValue().startedAt() > 120_000);
    }

    public record QueryBody(String collectionPath, DocumentStore.QueryRequest query) { }
    public record BatchHydrateBody(List<String> postIds) { }
    public record WriteBody(String collectionPath, String path, Map<String, Object> data, Boolean merge) { }
    private record Window(long startedAt, int count) { }
}
