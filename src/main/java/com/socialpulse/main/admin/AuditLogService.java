package com.socialpulse.main.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

/** Writes immutable audit and moderation history records. */
@Service
public class AuditLogService {
    private final TursoClient turso;
    private final ObjectMapper mapper;

    public AuditLogService(TursoClient turso, ObjectMapper mapper) {
        this.turso = turso;
        this.mapper = mapper;
    }

    public void log(String actorId, String actorEmail, String action, String targetType, String targetId, Map<String, Object> metadata) {
        if (!turso.isConfigured()) return;
        try {
            String json = metadata == null || metadata.isEmpty() ? "{}" : mapper.writeValueAsString(metadata);
            turso.query(
                    "INSERT INTO audit_logs (id, actor_id, actor_email, action, target_type, target_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    UUID.randomUUID().toString(),
                    actorId,
                    actorEmail,
                    action,
                    targetType,
                    targetId,
                    json,
                    System.currentTimeMillis());
        } catch (Exception ignored) {
            // Audit failure should not crash user-facing flows if the table is temporarily unavailable.
        }
    }

    public void recordModeration(AuthService.User admin, String action, String targetType, String targetId, String reason) {
        long now = System.currentTimeMillis();
        String safeReason = reason == null ? "" : reason.trim();
        if (safeReason.length() > 500) safeReason = safeReason.substring(0, 500);
        turso.query(
                "INSERT INTO moderation_actions (id, admin_id, admin_email, action, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID().toString(),
                admin.uid(),
                admin.email(),
                action,
                targetType,
                targetId,
                safeReason,
                now);
        log(admin.uid(), admin.email(), "moderation." + action, targetType, targetId, Map.of("reason", safeReason));
    }
}
