package com.socialpulse.main.cloud;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class CloudSchemaInitializer implements ApplicationRunner {
    private final TursoClient turso;

    public CloudSchemaInitializer(TursoClient turso) { this.turso = turso; }

    @Override
    public void run(ApplicationArguments args) {
        if (!turso.isConfigured()) return;
        turso.query("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
        turso.query("CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)");
        turso.query("CREATE TABLE IF NOT EXISTS social_documents (path TEXT PRIMARY KEY, collection_path TEXT NOT NULL, doc_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_collection ON social_documents(collection_path)");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_created ON social_documents(collection_path, json_extract(data, '$.createdAt'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_user ON social_documents(collection_path, json_extract(data, '$.userId'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_username ON social_documents(collection_path, json_extract(data, '$.usernameKey'))");
        turso.query("CREATE INDEX IF NOT EXISTS idx_social_documents_display_name ON social_documents(collection_path, json_extract(data, '$.displayNameKey'))");
    }
}
