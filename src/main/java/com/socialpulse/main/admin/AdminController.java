package com.socialpulse.main.admin;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** Read-only admin reporting protected by a server-side email allowlist. */
@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final AuthService auth;
    private final TursoClient turso;
    private final ObjectMapper mapper;
    private final Set<String> adminEmails;

    public AdminController(AuthService auth, TursoClient turso, ObjectMapper mapper,
                           @Value("${socialpulse.admin-emails:}") String configuredEmails) {
        this.auth = auth;
        this.turso = turso;
        this.mapper = mapper;
        String emailList = configuredEmails == null ? "" : configuredEmails;
        this.adminEmails = Arrays.stream(emailList.split("[,;\\s]+"))
                .map(AdminController::normalizeEmail).filter(value -> !value.isBlank()).collect(Collectors.toUnmodifiableSet());
    }

    @GetMapping("/access")
    public Map<String, Boolean> access(@RequestHeader(value = "Authorization", required = false) String authorization) {
        AuthService.User user = auth.currentUser(authorization);
        return Map.of("allowed", isAdmin(user));
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam(value = "search", required = false, defaultValue = "") String searchInput) {
        AuthService.User user = auth.currentUser(authorization);
        requireAdmin(user);
        String search = searchInput.strip().toLowerCase(Locale.ROOT);
        if (search.length() > 100) search = search.substring(0, 100);

        Map<String, Long> stats = new LinkedHashMap<>();
        stats.put("users", count("SELECT COUNT(*) AS total FROM users"));
        stats.put("posts", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path = 'posts'"));
        stats.put("activeStories", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path = 'stories' AND CAST(json_extract(data, '$.expiresAt') AS INTEGER) > ?", System.currentTimeMillis()));
        stats.put("messages", count("SELECT COUNT(*) AS total FROM social_documents WHERE collection_path LIKE 'conversations/%/messages'"));

        List<Map<String, Object>> users = loadUsers(search);
        List<Map<String, Object>> posts = loadPosts();
        return Map.of("stats", stats, "users", users, "posts", posts);
    }

    private List<Map<String, Object>> loadUsers(String search) {
        List<Map<String, Object>> rows = search.isBlank()
                ? turso.query("SELECT id, email, display_name, created_at FROM users ORDER BY created_at DESC LIMIT 25")
                : turso.query("SELECT id, email, display_name, created_at FROM users WHERE lower(email) LIKE ? OR lower(display_name) LIKE ? ORDER BY created_at DESC LIMIT 25",
                        "%" + search + "%", "%" + search + "%");
        List<Map<String, Object>> users = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("id"));
            item.put("email", row.get("email"));
            item.put("displayName", row.get("display_name"));
            item.put("createdAt", row.get("created_at"));
            users.add(item);
        }
        return users;
    }

    private List<Map<String, Object>> loadPosts() {
        List<Map<String, Object>> rows = turso.query("SELECT d.doc_id, d.data, u.display_name AS author_name, u.email AS author_email " +
                "FROM social_documents d LEFT JOIN users u ON u.id = json_extract(d.data, '$.userId') " +
                "WHERE d.collection_path = 'posts' ORDER BY CAST(json_extract(d.data, '$.createdAt') AS INTEGER) DESC LIMIT 25");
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

    private boolean isAdmin(AuthService.User user) {
        return !adminEmails.isEmpty() && adminEmails.contains(normalizeEmail(user.email()));
    }

    private void requireAdmin(AuthService.User user) {
        if (!isAdmin(user)) throw new AuthService.AuthException(403, "Admin access is not enabled for this account.");
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
