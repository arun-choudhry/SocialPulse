package com.socialpulse.main.social;

import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
    private static final Set<String> ALLOWED_TYPES = Set.of(
            "like", "comment", "follow", "follow_request", "friend_request", "friend_accepted", "message", "warning", "moderation");

    private final AuthService auth;
    private final TursoClient turso;

    public NotificationController(AuthService auth, TursoClient turso) {
        this.auth = auth;
        this.turso = turso;
    }

    @GetMapping
    public Map<String, Object> list(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "limit", defaultValue = "40") int limitInput) {
        AuthService.User user = auth.currentUser(authorization);
        int limit = Math.max(1, Math.min(limitInput, 100));
        List<Map<String, Object>> rows = turso.query(
                "SELECT n.id, n.actor_id, n.type, n.title, n.body, n.target_type, n.target_id, n.is_read, n.created_at, " +
                        "u.display_name AS actor_name " +
                        "FROM notifications n LEFT JOIN users u ON u.id = n.actor_id " +
                        "WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT ?",
                user.uid(), limit);
        List<Map<String, Object>> countRows = turso.query(
                "SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0",
                user.uid());
        long unreadCount = countRows.isEmpty() ? 0 : number(countRows.get(0).get("unread"));
        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("id"));
            item.put("actorId", row.get("actor_id"));
            item.put("actorName", row.get("actor_name"));
            item.put("type", row.get("type"));
            item.put("title", row.get("title"));
            item.put("body", row.get("body"));
            item.put("targetType", row.get("target_type"));
            item.put("targetId", row.get("target_id"));
            item.put("read", bool(row.get("is_read")));
            item.put("createdAt", number(row.get("created_at")));
            items.add(item);
        }
        return Map.of("notifications", items, "unreadCount", unreadCount);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody CreateNotificationRequest request) {
        AuthService.User actor = auth.currentUser(authorization);
        if (request.recipientId() == null || request.recipientId().isBlank()) {
            throw new AuthService.AuthException(400, "Recipient is required.");
        }
        // Prevent self-notifications and disallow spoofing admin/moderation warnings.
        if (actor.uid().equals(request.recipientId())) {
            return ResponseEntity.ok(Map.of("ok", true, "skipped", true));
        }
        String type = request.type() == null ? "" : request.type().trim().toLowerCase();
        if (!ALLOWED_TYPES.contains(type) || Set.of("warning", "moderation").contains(type)) {
            throw new AuthService.AuthException(400, "Invalid notification type.");
        }
        String id = createSystem(
                turso,
                request.recipientId(),
                actor.uid(),
                type,
                truncate(request.title(), 120),
                truncate(request.body(), 280),
                truncate(request.targetType(), 40),
                truncate(request.targetId(), 128));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id));
    }

    @PatchMapping("/{id}/read")
    public Map<String, Boolean> markRead(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String id) {
        AuthService.User user = auth.currentUser(authorization);
        turso.query("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", id, user.uid());
        return Map.of("ok", true);
    }

    @PostMapping("/read-all")
    public Map<String, Boolean> markAllRead(@RequestHeader(value = "Authorization", required = false) String authorization) {
        AuthService.User user = auth.currentUser(authorization);
        turso.query("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", user.uid());
        return Map.of("ok", true);
    }

    @DeleteMapping("/{id}")
    public Map<String, Boolean> delete(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String id) {
        AuthService.User user = auth.currentUser(authorization);
        turso.query("DELETE FROM notifications WHERE id = ? AND user_id = ?", id, user.uid());
        return Map.of("ok", true);
    }

    public static String createSystem(TursoClient turso, String userId, String actorId, String type,
                                      String title, String body, String targetType, String targetId) {
        String id = UUID.randomUUID().toString();
        turso.query(
                "INSERT INTO notifications (id, user_id, actor_id, type, title, body, target_type, target_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)",
                id, userId, actorId, type,
                truncate(title == null || title.isBlank() ? "SocialPulse update" : title, 120),
                truncate(body, 280),
                truncate(targetType, 40),
                truncate(targetId, 128),
                System.currentTimeMillis());
        return id;
    }

    private static String truncate(String value, int max) {
        if (value == null) return "";
        String cleaned = value.trim();
        return cleaned.length() > max ? cleaned.substring(0, max) : cleaned;
    }

    private static long number(Object value) {
        try { return value == null ? 0L : Long.parseLong(String.valueOf(value)); }
        catch (Exception ignored) { return 0L; }
    }

    private static boolean bool(Object value) {
        return value != null && ("1".equals(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value)));
    }

    public record CreateNotificationRequest(String recipientId, String type, String title, String body, String targetType, String targetId) { }
}
