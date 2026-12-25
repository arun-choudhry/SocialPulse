package com.socialpulse.main.data;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DocumentPolicyTest {
    private StubTursoClient turso;
    private DocumentPolicy policy;
    private AuthService.User alice;
    private AuthService.User bob;
    private AuthService.User eve;

    @BeforeEach
    void setUp() {
        turso = new StubTursoClient();
        policy = new DocumentPolicy(turso, new ObjectMapper());
        alice = user("alice", "alice@example.com");
        bob = user("bob", "bob@example.com");
        eve = user("eve", "eve@example.com");
    }

    @Test
    void rejectsUnauthorizedCollections() {
        assertFalse(policy.canQueryCollection(alice, "reports"));
        assertFalse(policy.canQueryCollection(alice, "auditLogs"));
        assertFalse(policy.canQueryCollection(alice, "admin"));
        assertFalse(policy.canQueryCollection(alice, "profiles/bob/savedPosts"));
        assertTrue(policy.canQueryCollection(alice, "profiles/alice/savedPosts"));
        assertTrue(policy.canQueryCollection(alice, "posts"));
        assertTrue(policy.canQueryCollection(alice, "follows"));
        assertTrue(policy.canQueryCollection(alice, "blocks"));
    }

    @Test
    void rejectsProfilePrivilegeEscalationAndXssUrls() {
        Map<String, Object> valid = new HashMap<>(Map.of(
                "uid", "alice", "displayName", "Alice Sharma", "displayNameKey", "alice sharma",
                "username", "alice_s", "usernameKey", "alice_s", "bio", "Hello",
                "headline", "", "location", "Bengaluru", "website", "https://socialpulse.in"
        ));
        assertTrue(policy.canWrite(alice, "profiles/alice", null, valid, false));

        Map<String, Object> escalation = new HashMap<>(valid);
        escalation.put("isAdmin", true);
        assertFalse(policy.canWrite(alice, "profiles/alice", null, escalation, false));

        Map<String, Object> roleInjection = new HashMap<>(valid);
        roleInjection.put("role", "admin");
        assertFalse(policy.canWrite(alice, "profiles/alice", null, roleInjection, false));

        Map<String, Object> xssWebsite = new HashMap<>(valid);
        xssWebsite.put("website", "javascript:alert(1)");
        assertFalse(policy.canWrite(alice, "profiles/alice", null, xssWebsite, false));

        Map<String, Object> httpAvatar = new HashMap<>(valid);
        httpAvatar.put("avatarUrl", "http://insecure.example.com/a.png");
        assertFalse(policy.canWrite(alice, "profiles/alice", null, httpAvatar, false));

        assertFalse(policy.canWrite(bob, "profiles/alice", null, valid, false));
    }

    @Test
    void rejectsConversationHijackingAndDeletion() {
        String convId = DocumentPolicy.pairId("alice", "bob");
        Map<String, Object> existing = Map.of("userIds", List.of("alice", "bob"), "friendRequestId", convId);
        Map<String, Object> hijack = Map.of("userIds", List.of("alice", "eve"), "friendRequestId", convId);

        assertFalse(policy.canWrite(alice, "conversations/" + convId, existing, hijack, false));
        assertFalse(policy.canWrite(alice, "conversations/" + convId, existing, existing, true));
    }

    @Test
    void enforcesBlockChecksOnFriendRequestsAndFollows() {
        turso.docs.put("blocks/bob__alice", "{\"blockerId\":\"bob\",\"blockedId\":\"alice\"}");
        String pair = DocumentPolicy.pairId("alice", "bob");
        Map<String, Object> fr = Map.of("requesterId", "alice", "addresseeId", "bob", "status", "pending", "createdAt", 100L);
        assertFalse(policy.canWrite(alice, "friendRequests/" + pair, null, fr, false));

        Map<String, Object> follow = Map.of("followerId", "alice", "followingId", "bob", "status", "accepted", "createdAt", 100L);
        assertFalse(policy.canWrite(alice, "follows/alice__bob", null, follow, false));

        // Self-block must be denied
        Map<String, Object> selfBlock = Map.of("blockerId", "alice", "blockedId", "alice");
        assertFalse(policy.canWrite(alice, "blocks/alice__alice", null, selfBlock, false));
    }

    @Test
    void enforcesPrivateProfileFollowRequests() {
        turso.docs.put("profiles/bob", "{\"uid\":\"bob\",\"isPrivate\":true}");
        Map<String, Object> acceptedFollow = Map.of("followerId", "alice", "followingId", "bob", "status", "accepted");
        Map<String, Object> pendingFollow = Map.of("followerId", "alice", "followingId", "bob", "status", "pending");

        assertFalse(policy.canWrite(alice, "follows/alice__bob", null, acceptedFollow, false));
        assertTrue(policy.canWrite(alice, "follows/alice__bob", null, pendingFollow, false));
        assertTrue(policy.canWrite(bob, "follows/alice__bob", pendingFollow, acceptedFollow, false));
        assertFalse(policy.canWrite(eve, "follows/alice__bob", pendingFollow, acceptedFollow, false));
    }

    @Test
    void validatesPostMediaAndCreatedAtImmutability() {
        Map<String, Object> post = Map.of("userId", "alice", "body", "Hi!", "createdAt", 1000L);
        assertTrue(policy.canWrite(alice, "posts/p1", null, post, false));

        Map<String, Object> tamperCreatedAt = Map.of("userId", "alice", "body", "Edited", "createdAt", 9999L);
        assertFalse(policy.canWrite(alice, "posts/p1", post, tamperCreatedAt, false));

        Map<String, Object> validEdit = Map.of("userId", "alice", "body", "Edited", "createdAt", 1000L, "editedAt", 2000L);
        assertTrue(policy.canWrite(alice, "posts/p1", post, validEdit, false));

        Map<String, Object> badMedia = Map.of("userId", "alice", "body", "", "mediaUrl", "javascript:alert(1)", "mediaType", "image", "createdAt", 1000L);
        assertFalse(policy.canWrite(alice, "posts/p2", null, badMedia, false));
    }

    private static AuthService.User user(String uid, String email) {
        return new AuthService.User(uid, email, uid, 1000L, true, false, null, "user", 0, 1000L);
    }

    static class StubTursoClient extends TursoClient {
        final Map<String, String> docs = new HashMap<>();
        int queryCount = 0;

        StubTursoClient() {
            super(new ObjectMapper(), "https://example.turso.io", "test-token");
        }

        @Override
        public List<Map<String, Object>> query(String sql, Object... args) {
            queryCount++;
            if (sql.contains("path IN (?, ?)") && args.length >= 2) {
                if (docs.containsKey(String.valueOf(args[0])) || docs.containsKey(String.valueOf(args[1]))) {
                    return List.of(Map.of("1", 1));
                }
                return List.of();
            }
            if (sql.contains("WHERE path = ?") && args.length >= 1) {
                String data = docs.get(String.valueOf(args[0]));
                return data == null ? List.of() : List.of(Map.of("data", data));
            }
            return List.of();
        }
    }
}
