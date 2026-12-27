package com.socialpulse.main.data;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DocumentStoreSecurityTest {
    @Test
    void queryDeniesUnauthorizedCollectionBeforeTouchingDatabase() {
        RecordingTurso turso = new RecordingTurso();
        DocumentPolicy policy = new DocumentPolicy(turso, new ObjectMapper());
        DocumentStore store = new DocumentStore(turso, new ObjectMapper(), policy);
        AuthService.User alice = new AuthService.User("alice", "alice@example.com", "Alice", 1L, true, false, null, "user", 0, 1L);

        DocumentStore.DocumentException ex = assertThrows(
                DocumentStore.DocumentException.class,
                () -> store.query("reports", new DocumentStore.QueryRequest(List.of(), null, "asc", 10), alice));
        assertEquals(403, ex.status());
        assertEquals(0, turso.queries.size(), "Database must not be queried for unauthorized collections");
    }

    @Test
    void queryAndCountScopePrivateCollectionsAtSqlLevel() {
        RecordingTurso turso = new RecordingTurso();
        DocumentPolicy policy = new DocumentPolicy(turso, new ObjectMapper());
        DocumentStore store = new DocumentStore(turso, new ObjectMapper(), policy);
        AuthService.User alice = new AuthService.User("alice", "alice@example.com", "Alice", 1L, true, false, null, "user", 0, 1L);

        store.query("conversations", new DocumentStore.QueryRequest(List.of(), null, "asc", 20), alice);
        assertTrue(turso.queries.get(0).contains("json_each(social_documents.data, '$.userIds')"));

        store.count("friendRequests", alice);
        assertTrue(turso.queries.get(1).contains("$.requesterId"));
        assertTrue(turso.queries.get(1).contains("$.addresseeId"));
    }

    @Test
    void rejectsDuplicateUsernameOnProfileUpdate() {
        TursoClient duplicateTurso = new TursoClient(new ObjectMapper(), "https://example.turso.io", "test-token") {
            @Override
            public List<Map<String, Object>> query(String sql, Object... args) {
                if (sql.contains("collection_path = 'profiles'") && sql.contains("usernameKey")) {
                    return List.of(Map.of("doc_id", "bob"));
                }
                return List.of();
            }
        };
        DocumentPolicy policy = new DocumentPolicy(duplicateTurso, new ObjectMapper());
        DocumentStore store = new DocumentStore(duplicateTurso, new ObjectMapper(), policy);
        AuthService.User alice = new AuthService.User("alice", "alice@example.com", "Alice", 1L, true, false, null, "user", 0, 1L);

        DocumentStore.DocumentException ex = assertThrows(
                DocumentStore.DocumentException.class,
                () -> store.set("profiles/alice", Map.of(
                        "uid", "alice", "displayName", "Alice", "displayNameKey", "alice",
                        "username", "bob_official", "usernameKey", "bob_official",
                        "bio", "", "headline", "", "location", "", "website", ""
                ), false, alice));
        assertEquals(409, ex.status());
    }

    @Test
    void enforcesPrivateFollowListPrivacyWhileExposingCounts() {
        TursoClient followTurso = new TursoClient(new ObjectMapper(), "https://example.turso.io", "test-token") {
            @Override
            public List<Map<String, Object>> query(String sql, Object... args) {
                if (sql.contains("FROM social_documents WHERE path = ?") && args.length > 0) {
                    String path = String.valueOf(args[0]);
                    if ("profiles/carol".equals(path)) return List.of(Map.of("data", "{\"isPrivate\":true}"));
                    if ("follows/alice__carol".equals(path)) return List.of(Map.of("data", "{\"status\":\"pending\"}"));
                    if ("follows/bob__carol".equals(path)) return List.of(Map.of("data", "{\"status\":\"accepted\"}"));
                    return List.of();
                }
                if (sql.contains("$.followingId') = ?")) {
                    return List.of(
                            Map.of("uid", "bob", "status", "accepted"),
                            Map.of("uid", "alice", "status", "pending"));
                }
                if (sql.contains("$.followerId') = ?")) {
                    return List.of(Map.of("uid", "dave", "status", "accepted"));
                }
                return List.of();
            }
        };
        DocumentPolicy policy = new DocumentPolicy(followTurso, new ObjectMapper());
        DocumentStore store = new DocumentStore(followTurso, new ObjectMapper(), policy);
        AuthService.User alice = new AuthService.User("alice", "alice@example.com", "Alice", 1L, true, false, null, "user", 0, 1L);
        AuthService.User bob = new AuthService.User("bob", "bob@example.com", "Bob", 1L, true, false, null, "user", 0, 1L);

        Map<String, Object> aliceView = store.getFollowStats("carol", alice);
        assertEquals(1, aliceView.get("followersCount"));
        assertEquals(1, aliceView.get("followingCount"));
        assertEquals("pending", aliceView.get("viewerStatus"));
        assertEquals(false, aliceView.get("canViewLists"));
        assertEquals(List.of(), aliceView.get("followers"));
        assertEquals(List.of(), aliceView.get("following"));

        Map<String, Object> bobView = store.getFollowStats("carol", bob);
        assertEquals(1, bobView.get("followersCount"));
        assertEquals(1, bobView.get("followingCount"));
        assertEquals("accepted", bobView.get("viewerStatus"));
        assertEquals(true, bobView.get("canViewLists"));
        assertEquals(List.of("bob"), bobView.get("followers"));
        assertEquals(List.of("dave"), bobView.get("following"));
    }

    static class RecordingTurso extends TursoClient {
        final List<String> queries = new ArrayList<>();

        RecordingTurso() {
            super(new ObjectMapper(), "https://example.turso.io", "test-token");
        }

        @Override
        public List<Map<String, Object>> query(String sql, Object... args) {
            queries.add(sql);
            return List.of();
        }
    }
}
