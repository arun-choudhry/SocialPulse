package com.socialpulse.main.moderation;

import com.socialpulse.main.admin.AuditLogService;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** User-facing reporting and Indian IT Rules 2021 grievance submission endpoints. */
@RestController
@RequestMapping("/api")
public class ReportController {
    private static final Set<String> TARGET_TYPES = Set.of("user", "post", "comment");
    private static final Set<String> REASONS = Set.of(
            "spam", "harassment", "hate_speech", "nudity", "misinformation", "impersonation", "self_harm", "violence", "other");
    private static final Set<String> GRIEVANCE_CATEGORIES = Set.of(
            "content_removal", "privacy_data", "account_suspension", "impersonation", "safety", "other");

    private final AuthService auth;
    private final TursoClient turso;
    private final AuditLogService audit;

    public ReportController(AuthService auth, TursoClient turso, AuditLogService audit) {
        this.auth = auth;
        this.turso = turso;
        this.audit = audit;
    }

    @PostMapping("/reports")
    public ResponseEntity<Map<String, Object>> submitReport(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody ReportRequest request) {
        AuthService.User reporter = auth.currentUser(authorization);
        String targetType = clean(request.targetType()).toLowerCase(Locale.ROOT);
        String targetId = clean(request.targetId());
        String reason = clean(request.reason()).toLowerCase(Locale.ROOT);
        String details = clean(request.details());
        if (!TARGET_TYPES.contains(targetType)) throw new AuthService.AuthException(400, "Invalid report target type.");
        if (targetId.isBlank() || targetId.length() > 256) throw new AuthService.AuthException(400, "Invalid report target.");
        if (!REASONS.contains(reason)) throw new AuthService.AuthException(400, "Choose a valid report reason.");
        if (details.length() > 1000) throw new AuthService.AuthException(400, "Report details can be up to 1,000 characters.");

        // Prevent duplicate open reports from the same reporter against the same target.
        List<Map<String, Object>> existing = turso.query(
                "SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open' LIMIT 1",
                reporter.uid(), targetType, targetId);
        if (!existing.isEmpty()) {
            return ResponseEntity.ok(Map.of("ok", true, "id", existing.get(0).get("id"), "duplicate", true));
        }

        String id = UUID.randomUUID().toString();
        long now = System.currentTimeMillis();
        turso.query(
                "INSERT INTO reports (id, reporter_id, target_type, target_id, target_owner_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)",
                id, reporter.uid(), targetType, targetId, clean(request.targetOwnerId()), reason, details, now);
        audit.log(reporter.uid(), reporter.email(), "report.created", targetType, targetId, Map.of("reason", reason, "reportId", id));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("ok", true, "id", id));
    }

    @PostMapping("/grievances")
    public ResponseEntity<Map<String, Object>> submitGrievance(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody GrievanceRequest request) {
        String userId = null;
        if (authorization != null && !authorization.isBlank()) {
            try { userId = auth.currentUser(authorization).uid(); } catch (Exception ignored) { }
        }
        String name = clean(request.name());
        String email = clean(request.email()).toLowerCase(Locale.ROOT);
        String category = clean(request.category()).toLowerCase(Locale.ROOT);
        String message = clean(request.message());
        if (name.length() < 2 || name.length() > 100) throw new AuthService.AuthException(400, "Enter your full name.");
        if (!email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")) throw new AuthService.AuthException(400, "Enter a valid contact email.");
        if (!GRIEVANCE_CATEGORIES.contains(category)) category = "other";
        if (message.length() < 10 || message.length() > 2000) throw new AuthService.AuthException(400, "Please describe your concern (10–2,000 characters).");

        String id = "GRV-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        long now = System.currentTimeMillis();
        turso.query(
                "INSERT INTO grievances (id, user_id, name, email, category, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)",
                id, userId, name, email, category, message, now);
        audit.log(userId, email, "grievance.submitted", "grievance", id, Map.of("category", category));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "ok", true,
                "referenceId", id,
                "message", "Your grievance has been logged. We acknowledge complaints within 24 hours and aim to resolve them within 15 days under Indian IT Rules, 2021."));
    }

    private static String clean(String value) { return value == null ? "" : value.trim(); }

    public record ReportRequest(String targetType, String targetId, String targetOwnerId, String reason, String details) { }
    public record GrievanceRequest(String name, String email, String category, String message) { }
}
