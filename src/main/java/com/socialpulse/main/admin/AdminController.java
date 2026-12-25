package com.socialpulse.main.admin;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.CloudinaryStorageService;
import com.socialpulse.main.cloud.TursoClient;
import com.socialpulse.main.social.NotificationController;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Full admin operations & moderation console protected strictly by server-side email allowlist. */
@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private static final Set<String> REPORT_STATUSES = Set.of("open", "reviewed", "resolved", "dismissed");

    private final AuthService auth;
    private final TursoClient turso;
    private final ObjectMapper mapper;
    private final AuditLogService audit;
    private final CloudinaryStorageService storage;

    public AdminController(AuthService auth, TursoClient turso, ObjectMapper mapper, AuditLogService audit, CloudinaryStorageService storage) {
        this.auth = auth;
        this.turso = turso;
        this.mapper = mapper;
        this.audit = audit;
        this.storage = storage;
    }

    @GetMapping("/access")
    public Map<String, Object> access(@RequestHeader(value = "Authorization", required = false) String authorization) {
        AuthService.User user = auth.currentUser(authorization);
        boolean allowed = auth.isAdmin(user);
        return Map.of("allowed", allowed, "email", user.email(), "role", allowed ? "admin" : "user");
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "search", required = false, defaultValue = "") String searchInput) {
        AuthService.User admin = requireAdmin(authorization);
        long now = System.currentTimeMillis();
        long dayAgo = now - 24L * 60 * 60 * 1000;
        long weekAgo = now - 7L * 24 * 60 * 60 * 1000;

        Map<String, Long> stats = new LinkedHashMap<>();
        stats.put("users", count("SELECT COUNT(*) AS total FROM users"));
        stats.put("activeUsers", count("SELECT COUNT(*) AS total FROM users WHERE last_seen_at > ?", dayAgo));
        stats.put("suspendedUsers", count("SELECT COUNT(*) AS total FROM users WHERE suspended = 1"));
        stats.put("newUsers7d", count("SELECT COUNT(*) AS total FROM users WHERE created_at > ?", weekAgo));
        stats.put("posts", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path = 'posts'"));
        stats.put("comments", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path LIKE 'posts/%/comments'"));
        stats.put("activeStories", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path = 'stories' AND CAST(json_extract(data, '$.expiresAt') AS INTEGER) > ?", now));
        stats.put("messages", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path LIKE 'conversations/%/messages'"));
        stats.put("openReports", count("SELECT COUNT(*) AS total FROM reports WHERE status = 'open'"));
        stats.put("openGrievances", count("SELECT COUNT(*) AS total FROM grievances WHERE status = 'open'"));

        String search = normalizeSearch(searchInput);
        return Map.of(
                "admin", Map.of("uid", admin.uid(), "email", admin.email(), "displayName", admin.displayName()),
                "stats", stats,
                "users", loadUsers(search, "", 1, 10),
                "posts", loadPosts("", 1, 10));
    }

    @GetMapping("/users")
    public Map<String, Object> users(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "search", required = false, defaultValue = "") String searchInput,
            @RequestParam(value = "status", required = false, defaultValue = "") String status,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "25") int limit) {
        requireAdmin(authorization);
        int safePage = Math.max(1, page);
        int safeLimit = Math.max(1, Math.min(limit, 100));
        String search = normalizeSearch(searchInput);
        return Map.of("users", loadUsers(search, status, safePage, safeLimit), "page", safePage, "limit", safeLimit);
    }

    @PostMapping("/users/{userId}/suspend")
    public Map<String, Object> suspendUser(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String userId,
            @RequestBody(required = false) ModerationReasonRequest request) {
        AuthService.User admin = requireAdmin(authorization);
        if (admin.uid().equals(userId)) {
            throw new AuthService.AuthException(400, "You cannot suspend your own admin account.");
        }
        String reason = request == null ? "" : clean(request.reason());
        if (reason.isBlank()) reason = "Violation of Community Guidelines";
        if (reason.length() > 500) reason = reason.substring(0, 500);
        turso.query("UPDATE users SET suspended = 1, suspended_reason = ?, suspended_at = ?, updated_at = ? WHERE id = ?",
                reason, System.currentTimeMillis(), System.currentTimeMillis(), userId);
        auth.revokeSessionsForUser(userId);
        audit.recordModeration(admin, "suspend_user", "user", userId, reason);
        return Map.of("ok", true, "userId", userId, "suspended", true);
    }

    @PostMapping("/users/{userId}/restore")
    public Map<String, Object> restoreUser(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String userId,
            @RequestBody(required = false) ModerationReasonRequest request) {
        AuthService.User admin = requireAdmin(authorization);
        turso.query("UPDATE users SET suspended = 0, suspended_reason = NULL, suspended_at = NULL, updated_at = ? WHERE id = ?",
                System.currentTimeMillis(), userId);
        audit.recordModeration(admin, "restore_user", "user", userId, request == null ? "" : clean(request.reason()));
        return Map.of("ok", true, "userId", userId, "suspended", false);
    }

    @PostMapping("/users/{userId}/warn")
    public Map<String, Object> warnUser(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String userId,
            @RequestBody(required = false) ModerationReasonRequest request) {
        AuthService.User admin = requireAdmin(authorization);
        String reason = request == null ? "" : clean(request.reason());
        if (reason.isBlank()) reason = "Please review the SocialPulse Community Guidelines.";
        turso.query("UPDATE users SET warning_count = warning_count + 1, updated_at = ? WHERE id = ?",
                System.currentTimeMillis(), userId);
        NotificationController.createSystem(
                turso, userId, admin.uid(), "warning",
                "Community Guidelines Warning", reason, "user", userId);
        audit.recordModeration(admin, "warn_user", "user", userId, reason);
        return Map.of("ok", true, "userId", userId);
    }

    @GetMapping("/posts")
    public Map<String, Object> posts(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "search", required = false, defaultValue = "") String searchInput,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "25") int limit) {
        requireAdmin(authorization);
        int safePage = Math.max(1, page);
        int safeLimit = Math.max(1, Math.min(limit, 100));
        return Map.of("posts", loadPosts(normalizeSearch(searchInput), safePage, safeLimit), "page", safePage, "limit", safeLimit);
    }

    @DeleteMapping("/posts/{postId}")
    public Map<String, Object> removePost(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String postId,
            @RequestParam(value = "reason", required = false, defaultValue = "Removed by moderation") String reason) {
        AuthService.User admin = requireAdmin(authorization);
        String path = "posts/" + postId;
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", path);
        Map<String, Object> data = rows.isEmpty() ? Map.of() : parseData(rows.get(0).get("data"));
        String ownerId = String.valueOf(data.getOrDefault("userId", ""));
        turso.query("DELETE FROM social_documents WHERE path = ? OR (substr(path, 1, length(?)) = ? AND substr(path, length(?) + 1, 1) = '/')",
                path, path, path, path);
        if (data.get("mediaUrl") != null) {
            storage.deleteAssetByUrl(String.valueOf(data.get("mediaUrl")));
        }
        if (!ownerId.isBlank()) {
            NotificationController.createSystem(
                    turso, ownerId, admin.uid(), "moderation",
                    "Post removed by moderation", reason, "post", postId);
        }
        audit.recordModeration(admin, "remove_post", "post", postId, reason);
        return Map.of("ok", true, "postId", postId);
    }

    @GetMapping("/comments")
    public Map<String, Object> comments(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "search", required = false, defaultValue = "") String searchInput,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "30") int limit) {
        requireAdmin(authorization);
        int safePage = Math.max(1, page);
        int safeLimit = Math.max(1, Math.min(limit, 100));
        int offset = (safePage - 1) * safeLimit;
        String search = normalizeSearch(searchInput);
        List<Map<String, Object>> rows = search.isBlank()
                ? turso.query(
                        "SELECT d.path, d.collection_path, d.doc_id, d.data, u.display_name AS author_name, u.email AS author_email " +
                                "FROM social_documents d LEFT JOIN users u ON u.id = json_extract(d.data, '$.userId') " +
                                "WHERE d.collection_path LIKE 'posts/%/comments' " +
                                "ORDER BY CAST(json_extract(d.data, '$.createdAt') AS INTEGER) DESC LIMIT ? OFFSET ?",
                        safeLimit, offset)
                : turso.query(
                        "SELECT d.path, d.collection_path, d.doc_id, d.data, u.display_name AS author_name, u.email AS author_email " +
                                "FROM social_documents d LEFT JOIN users u ON u.id = json_extract(d.data, '$.userId') " +
                                "WHERE d.collection_path LIKE 'posts/%/comments' AND lower(json_extract(d.data, '$.body')) LIKE ? " +
                                "ORDER BY CAST(json_extract(d.data, '$.createdAt') AS INTEGER) DESC LIMIT ? OFFSET ?",
                        "%" + search + "%", safeLimit, offset);
        List<Map<String, Object>> comments = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> data = parseData(row.get("data"));
            String col = String.valueOf(row.get("collection_path"));
            String postId = col.split("/").length >= 2 ? col.split("/")[1] : "";
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("doc_id"));
            item.put("postId", postId);
            item.put("path", row.get("path"));
            item.put("userId", data.get("userId"));
            item.put("authorName", row.get("author_name"));
            item.put("authorEmail", row.get("author_email"));
            item.put("body", data.get("body"));
            item.put("createdAt", data.get("createdAt"));
            comments.add(item);
        }
        return Map.of("comments", comments, "page", safePage, "limit", safeLimit);
    }

    @DeleteMapping("/comments/{postId}/{commentId}")
    public Map<String, Object> removeComment(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String postId,
            @PathVariable String commentId,
            @RequestParam(value = "reason", required = false, defaultValue = "Removed by moderation") String reason) {
        AuthService.User admin = requireAdmin(authorization);
        String path = "posts/" + postId + "/comments/" + commentId;
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", path);
        String ownerId = rows.isEmpty() ? "" : String.valueOf(parseData(rows.get(0).get("data")).getOrDefault("userId", ""));
        turso.query("DELETE FROM social_documents WHERE path = ? OR path LIKE ?", path, path + "/%");
        if (!ownerId.isBlank()) {
            NotificationController.createSystem(
                    turso, ownerId, admin.uid(), "moderation",
                    "Comment removed by moderation", reason, "comment", commentId);
        }
        audit.recordModeration(admin, "remove_comment", "comment", path, reason);
        return Map.of("ok", true);
    }

    @GetMapping("/reports")
    public Map<String, Object> reports(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "status", required = false, defaultValue = "") String statusInput,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "30") int limit) {
        requireAdmin(authorization);
        int safePage = Math.max(1, page);
        int safeLimit = Math.max(1, Math.min(limit, 100));
        int offset = (safePage - 1) * safeLimit;
        String status = clean(statusInput).toLowerCase(Locale.ROOT);
        List<Map<String, Object>> rows = REPORT_STATUSES.contains(status)
                ? turso.query(
                        "SELECT r.*, u.display_name AS reporter_name, u.email AS reporter_email FROM reports r " +
                                "LEFT JOIN users u ON u.id = r.reporter_id WHERE r.status = ? " +
                                "ORDER BY r.created_at DESC LIMIT ? OFFSET ?",
                        status, safeLimit, offset)
                : turso.query(
                        "SELECT r.*, u.display_name AS reporter_name, u.email AS reporter_email FROM reports r " +
                                "LEFT JOIN users u ON u.id = r.reporter_id " +
                                "ORDER BY r.created_at DESC LIMIT ? OFFSET ?",
                        safeLimit, offset);
        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("id"));
            item.put("reporterId", row.get("reporter_id"));
            item.put("reporterName", row.get("reporter_name"));
            item.put("reporterEmail", row.get("reporter_email"));
            item.put("targetType", row.get("target_type"));
            item.put("targetId", row.get("target_id"));
            item.put("targetOwnerId", row.get("target_owner_id"));
            item.put("reason", row.get("reason"));
            item.put("details", row.get("details"));
            item.put("status", row.get("status"));
            item.put("resolutionNote", row.get("resolution_note"));
            item.put("resolvedBy", row.get("resolved_by"));
            item.put("createdAt", row.get("created_at"));
            item.put("resolvedAt", row.get("resolved_at"));
            items.add(item);
        }
        return Map.of("reports", items, "page", safePage, "limit", safeLimit);
    }

    @PatchMapping("/reports/{reportId}")
    public Map<String, Object> resolveReport(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String reportId,
            @RequestBody ResolveReportRequest request) {
        AuthService.User admin = requireAdmin(authorization);
        String status = clean(request.status()).toLowerCase(Locale.ROOT);
        if (!REPORT_STATUSES.contains(status)) throw new AuthService.AuthException(400, "Invalid report status.");
        String note = clean(request.resolutionNote());
        if (note.length() > 500) note = note.substring(0, 500);
        long now = System.currentTimeMillis();
        turso.query("UPDATE reports SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = ? WHERE id = ?",
                status, note, admin.email(), now, reportId);
        audit.recordModeration(admin, "report_" + status, "report", reportId, note);
        return Map.of("ok", true, "id", reportId, "status", status);
    }

    @GetMapping("/grievances")
    public Map<String, Object> grievances(@RequestHeader(value = "Authorization", required = false) String authorization) {
        requireAdmin(authorization);
        List<Map<String, Object>> rows = turso.query("SELECT * FROM grievances ORDER BY created_at DESC LIMIT 100");
        return Map.of("grievances", rows);
    }

    @PatchMapping("/grievances/{grievanceId}")
    public Map<String, Object> resolveGrievance(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @PathVariable String grievanceId,
            @RequestBody ResolveReportRequest request) {
        AuthService.User admin = requireAdmin(authorization);
        String status = "open".equalsIgnoreCase(request.status()) ? "open" : "resolved";
        String note = clean(request.resolutionNote());
        long now = System.currentTimeMillis();
        turso.query("UPDATE grievances SET status = ?, resolution_note = ?, resolved_at = ? WHERE id = ?",
                status, note, "resolved".equals(status) ? now : null, grievanceId);
        audit.recordModeration(admin, "grievance_" + status, "grievance", grievanceId, note);
        return Map.of("ok", true, "id", grievanceId, "status", status);
    }

    @GetMapping("/moderation")
    public Map<String, Object> moderationHistory(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "limit", defaultValue = "60") int limit) {
        requireAdmin(authorization);
        int safeLimit = Math.max(1, Math.min(limit, 200));
        List<Map<String, Object>> rows = turso.query(
                "SELECT id, admin_id, admin_email, action, target_type, target_id, reason, created_at FROM moderation_actions ORDER BY created_at DESC LIMIT ?",
                safeLimit);
        return Map.of("actions", rows);
    }

    @GetMapping("/audit-logs")
    public Map<String, Object> auditLogs(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "limit", defaultValue = "80") int limit) {
        requireAdmin(authorization);
        int safeLimit = Math.max(1, Math.min(limit, 250));
        List<Map<String, Object>> rows = turso.query(
                "SELECT id, actor_id, actor_email, action, target_type, target_id, metadata, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?",
                safeLimit);
        return Map.of("logs", rows);
    }

    @GetMapping("/analytics")
    public Map<String, Object> analytics(@RequestHeader(value = "Authorization", required = false) String authorization) {
        requireAdmin(authorization);
        long now = System.currentTimeMillis();
        long since = now - 14L * 24 * 60 * 60 * 1000;
        List<Map<String, Object>> userRows = turso.query("SELECT created_at FROM users WHERE created_at >= ?", since);
        List<Map<String, Object>> postRows = turso.query(
                "SELECT CAST(json_extract(data, '$.createdAt') AS INTEGER) AS created_at FROM social_documents WHERE collection_path = 'posts' AND CAST(json_extract(data, '$.createdAt') AS INTEGER) >= ?",
                since);
        List<Map<String, Object>> reportByReason = turso.query(
                "SELECT reason, COUNT(*) AS total FROM reports GROUP BY reason ORDER BY total DESC");

        Map<String, Long> usersByDay = emptyDaySeries(14);
        Map<String, Long> postsByDay = emptyDaySeries(14);
        for (Map<String, Object> row : userRows) {
            String day = dayKey(row.get("created_at"));
            if (usersByDay.containsKey(day)) usersByDay.put(day, usersByDay.get(day) + 1);
        }
        for (Map<String, Object> row : postRows) {
            String day = dayKey(row.get("created_at"));
            if (postsByDay.containsKey(day)) postsByDay.put(day, postsByDay.get(day) + 1);
        }
        List<Map<String, Object>> series = new ArrayList<>();
        for (String day : usersByDay.keySet()) {
            series.add(Map.of("date", day, "users", usersByDay.get(day), "posts", postsByDay.get(day)));
        }
        return Map.of("daily", series, "reportsByReason", reportByReason);
    }

    private List<Map<String, Object>> loadUsers(String search, String status, int page, int limit) {
        int offset = (page - 1) * limit;
        StringBuilder sql = new StringBuilder(
                "SELECT u.id, u.email, u.display_name, u.created_at, u.email_verified, u.suspended, u.suspended_reason, u.warning_count, u.last_seen_at, " +
                        "(SELECT COUNT(*) FROM social_documents d WHERE d.collection_path = 'posts' AND json_extract(d.data, '$.userId') = u.id) AS post_count " +
                        "FROM users u WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (!search.isBlank()) {
            sql.append(" AND (lower(u.email) LIKE ? OR lower(u.display_name) LIKE ?)");
            args.add("%" + search + "%");
            args.add("%" + search + "%");
        }
        if ("suspended".equalsIgnoreCase(status)) sql.append(" AND u.suspended = 1");
        if ("active".equalsIgnoreCase(status)) sql.append(" AND u.suspended = 0");
        sql.append(" ORDER BY u.created_at DESC LIMIT ? OFFSET ?");
        args.add(limit);
        args.add(offset);

        List<Map<String, Object>> rows = turso.query(sql.toString(), args.toArray());
        List<Map<String, Object>> users = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("id"));
            item.put("email", row.get("email"));
            item.put("displayName", row.get("display_name"));
            item.put("createdAt", row.get("created_at"));
            item.put("emailVerified", bool(row.get("email_verified")));
            item.put("suspended", bool(row.get("suspended")));
            item.put("suspendedReason", row.get("suspended_reason"));
            item.put("warningCount", row.get("warning_count"));
            item.put("lastSeenAt", row.get("last_seen_at"));
            item.put("postCount", row.get("post_count"));
            users.add(item);
        }
        return users;
    }

    private List<Map<String, Object>> loadPosts(String search, int page, int limit) {
        int offset = (page - 1) * limit;
        List<Map<String, Object>> rows = search.isBlank()
                ? turso.query(
                        "SELECT d.doc_id, d.data, u.display_name AS author_name, u.email AS author_email " +
                                "FROM social_documents d LEFT JOIN users u ON u.id = json_extract(d.data, '$.userId') " +
                                "WHERE d.collection_path = 'posts' ORDER BY CAST(json_extract(d.data, '$.createdAt') AS INTEGER) DESC LIMIT ? OFFSET ?",
                        limit, offset)
                : turso.query(
                        "SELECT d.doc_id, d.data, u.display_name AS author_name, u.email AS author_email " +
                                "FROM social_documents d LEFT JOIN users u ON u.id = json_extract(d.data, '$.userId') " +
                                "WHERE d.collection_path = 'posts' AND (lower(json_extract(d.data, '$.body')) LIKE ? OR lower(u.display_name) LIKE ?) " +
                                "ORDER BY CAST(json_extract(d.data, '$.createdAt') AS INTEGER) DESC LIMIT ? OFFSET ?",
                        "%" + search + "%", "%" + search + "%", limit, offset);
        List<Map<String, Object>> posts = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> data = parseData(row.get("data"));
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("doc_id"));
            item.put("userId", data.get("userId"));
            item.put("authorName", row.get("author_name"));
            item.put("authorEmail", row.get("author_email"));
            item.put("body", data.get("body"));
            item.put("mediaUrl", data.get("mediaUrl"));
            item.put("mediaType", data.get("mediaType"));
            item.put("visibility", data.getOrDefault("visibility", "public"));
            item.put("createdAt", data.get("createdAt"));
            posts.add(item);
        }
        return posts;
    }

    private long count(String sql, Object... args) {
        List<Map<String, Object>> rows = turso.query(sql, args);
        if (rows.isEmpty()) return 0;
        try { return Long.parseLong(String.valueOf(rows.get(0).get("total"))); }
        catch (Exception ignored) { return 0; }
    }

    private Map<String, Object> parseData(Object raw) {
        if (raw == null) return Map.of();
        try { return mapper.readValue(String.valueOf(raw), new TypeReference<>() { }); }
        catch (Exception ignored) { return Map.of(); }
    }

    private AuthService.User requireAdmin(String authorization) {
        AuthService.User user = auth.currentUser(authorization);
        if (!auth.isAdmin(user)) throw new AuthService.AuthException(403, "Admin access is not enabled for this account.");
        return user;
    }

    private static Map<String, Long> emptyDaySeries(int days) {
        Map<String, Long> map = new LinkedHashMap<>();
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        for (int i = days - 1; i >= 0; i--) {
            map.put(today.minusDays(i).toString(), 0L);
        }
        return map;
    }

    private static String dayKey(Object raw) {
        try {
            long ms = Long.parseLong(String.valueOf(raw));
            return Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate().toString();
        } catch (Exception ignored) { return ""; }
    }

    private static String normalizeSearch(String value) {
        String s = value == null ? "" : value.strip().toLowerCase(Locale.ROOT);
        return s.length() > 100 ? s.substring(0, 100) : s;
    }

    private static String clean(String value) { return value == null ? "" : value.trim(); }
    private static boolean bool(Object value) { return value != null && ("1".equals(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value))); }

    public record ModerationReasonRequest(String reason) { }
    public record ResolveReportRequest(String status, String resolutionNote) { }
}
