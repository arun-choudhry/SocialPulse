package com.socialpulse.main.cloud;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Ensures Turso schema and indexes exist safely on startup without destroying existing data. */
@Component
public class CloudSchemaInitializer implements ApplicationRunner {
    private final TursoClient turso;

    public CloudSchemaInitializer(TursoClient turso) { this.turso = turso; }

    @Override
    public void run(ApplicationArguments args) {
        if (!turso.isConfigured()) return;
        initializeSchema(turso);
    }

    public static void initializeSchema(TursoClient turso) {
        turso.query("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN suspended_reason TEXT");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN suspended_at INTEGER");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN warning_count INTEGER NOT NULL DEFAULT 0");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN consent_version TEXT");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN consented_at INTEGER");
        safeAlter(turso, "ALTER TABLE users ADD COLUMN last_seen_at INTEGER");

        turso.query("CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at)");

        turso.query("CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)");

        turso.query("CREATE TABLE IF NOT EXISTS email_verifications (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_email_verifications_user ON email_verifications(user_id)");

        turso.query("CREATE TABLE IF NOT EXISTS social_documents (path TEXT PRIMARY KEY, collection_path TEXT NOT NULL, doc_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_collection ON social_documents(collection_path)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_created ON social_documents(collection_path, json_extract(data, '$.createdAt'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_user ON social_documents(collection_path, json_extract(data, '$.userId'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_username ON social_documents(collection_path, json_extract(data, '$.usernameKey'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_display_name ON social_documents(collection_path, json_extract(data, '$.displayNameKey'))");

        turso.query("CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT, type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, target_type TEXT, target_id TEXT, is_read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC)");

        turso.query("CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL, target_owner_id TEXT, reason TEXT NOT NULL, details TEXT, status TEXT NOT NULL DEFAULT 'open', resolution_note TEXT, resolved_by TEXT, created_at INTEGER NOT NULL, resolved_at INTEGER)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_reports_status_created ON reports(status, created_at DESC)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id)");

        turso.query("CREATE TABLE IF NOT EXISTS moderation_actions (id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, admin_email TEXT NOT NULL, action TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT, created_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_moderation_created ON moderation_actions(created_at DESC)");

        turso.query("CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, actor_id TEXT, actor_email TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, metadata TEXT, created_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)");

        turso.query("CREATE TABLE IF NOT EXISTS grievances (id TEXT PRIMARY KEY, user_id TEXT, name TEXT NOT NULL, email TEXT NOT NULL, category TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', resolution_note TEXT, created_at INTEGER NOT NULL, resolved_at INTEGER)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_grievances_status_created ON grievances(status, created_at DESC)");
    }

    private static void safeAlter(TursoClient turso, String sql) {
        try {
            turso.query(sql);
        } catch (RuntimeException error) {
            String message = error.getMessage() == null ? "" : error.getMessage().toLowerCase();
            if (!message.contains("duplicate column")) {
                throw error;
            }
        }
    }
}
