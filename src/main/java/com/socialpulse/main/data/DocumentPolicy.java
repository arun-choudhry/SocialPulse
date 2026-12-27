package com.socialpulse.main.data;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Server-side ownership, schema, URL, privacy, and block enforcement for SocialPulse documents. */
@Component
public class DocumentPolicy {
    private static final Pattern USERNAME = Pattern.compile("^[a-z0-9_]{3,28}$");
    private static final Set<String> REACTION_KINDS = Set.of("Like", "Love", "Care", "Haha", "Wow", "Celebrate");
    private static final Set<String> MEDIA_TYPES = Set.of("image", "gif", "video");
    private static final Set<String> STORY_TYPES = Set.of("image", "video");
    private static final Set<String> VISIBILITIES = Set.of("public", "friends", "private");
    private static final Set<String> MESSAGE_PRIVACY = Set.of("friends", "everyone", "nobody");
    private static final Set<String> SIGNAL_TYPES = Set.of("offer", "answer", "ice", "end");
    private static final Set<String> PROFILE_ALLOWED_KEYS = Set.of(
            "uid", "displayName", "displayNameKey", "username", "usernameKey",
            "bio", "headline", "location", "website", "statusText", "avatarUrl", "coverUrl",
            "isPrivate", "messagePrivacy", "showActivity", "createdAt", "updatedAt");
    private static final Set<String> POST_ALLOWED_KEYS = Set.of(
            "userId", "body", "mediaUrl", "mediaType", "visibility", "createdAt", "editedAt");
    private static final Set<String> COMMENT_ALLOWED_KEYS = Set.of(
            "userId", "body", "createdAt", "editedAt");
    private static final Set<String> REACTION_ALLOWED_KEYS = Set.of("userId", "kind", "createdAt");
    private static final Set<String> STORY_ALLOWED_KEYS = Set.of(
            "userId", "mediaUrl", "mediaType", "caption", "createdAt", "expiresAt");
    private static final Set<String> MESSAGE_ALLOWED_KEYS = Set.of(
            "senderId", "body", "mediaUrl", "mediaType", "viewOnce", "deletedForEveryone", "readBy", "seenAt", "createdAt");

    private final TursoClient turso;
    private final ObjectMapper mapper;

    public DocumentPolicy(TursoClient turso, ObjectMapper mapper) {
        this.turso = turso;
        this.mapper = mapper;
    }

    public boolean canQueryCollection(AuthService.User user, String collectionPath) {
        String[] part = collectionPath.split("/");
        if (part.length == 1) {
            return List.of("profiles", "posts", "stories", "friendRequests", "follows", "blocks", "conversations").contains(part[0]);
        }
        if (part.length == 3 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) return user.uid().equals(part[1]);
        if (part.length == 3 && "posts".equals(part[0]) && List.of("comments", "reactions").contains(part[2])) return true;
        if (part.length == 5 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) return true;
        if (part.length == 3 && "conversations".equals(part[0]) && List.of("messages", "signals").contains(part[2])) return isConversationMember(user.uid(), part[1]);
        if (part.length == 5 && "conversations".equals(part[0]) && "messages".equals(part[2]) && "views".equals(part[4])) return isConversationMember(user.uid(), part[1]);
        return false;
    }

    public boolean canRead(AuthService.User user, String path, Map<String, Object> data) {
        String[] part = path.split("/");
        String uid = user.uid();
        if (part.length == 2 && "profiles".equals(part[0])) return true;
        if (part.length == 2 && "posts".equals(part[0])) return canReadPost(uid, data);
        if (part.length == 2 && "stories".equals(part[0])) {
            String ownerId = value(data, "userId");
            return uid.equals(ownerId) || !isBlockedBetween(uid, ownerId);
        }
        if (part.length == 4 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) return uid.equals(part[1]);
        if (part.length == 4 && "posts".equals(part[0]) && List.of("comments", "reactions").contains(part[2])) return true;
        if (part.length == 6 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) return true;
        if (part.length == 2 && "friendRequests".equals(part[0])) return participant(data, uid, "requesterId", "addresseeId");
        if (part.length == 2 && "follows".equals(part[0])) {
            if (participant(data, uid, "followerId", "followingId")) return true;
            if (!"accepted".equals(value(data, "status"))) return false;
            String ownerId = value(data, "followingId");
            String followerId = value(data, "followerId");
            if (isBlockedBetween(uid, ownerId) || isBlockedBetween(uid, followerId)) return false;
            return (!isProfilePrivate(ownerId) || isAcceptedFollower(uid, ownerId))
                    && (!isProfilePrivate(followerId) || isAcceptedFollower(uid, followerId));
        }
        if (part.length == 2 && "blocks".equals(part[0])) return owns(data, "blockerId", uid);
        if (part.length == 2 && "conversations".equals(part[0])) return containsUser(data.get("userIds"), uid);
        if (part.length >= 4 && "conversations".equals(part[0]) && List.of("messages", "signals").contains(part[2])) return isConversationMember(uid, part[1]);
        return false;
    }

    public boolean canWrite(AuthService.User user, String path, Map<String, Object> oldData, Map<String, Object> newData, boolean deleting) {
        String[] part = path.split("/");
        String uid = user.uid();
        if (part.length == 2 && "profiles".equals(part[0])) {
            if (deleting) return false;
            return uid.equals(part[1]) && validProfile(part[1], oldData, newData);
        }
        if (part.length == 4 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) {
            if (!uid.equals(part[1])) return false;
            if (deleting) return true;
            return newData != null && part[3].equals(value(newData, "postId")) && documentExists("posts/" + part[3]);
        }
        if (part.length == 2 && "posts".equals(part[0])) {
            if (deleting) return owns(oldData, "userId", uid);
            return owns(newData, "userId", uid)
                    && (oldData == null || (owns(oldData, "userId", uid) && sameOrUnset(oldData, newData, "createdAt")))
                    && validPost(newData);
        }
        if (part.length == 4 && "posts".equals(part[0]) && "comments".equals(part[2])) {
            if (deleting) return owns(oldData, "userId", uid);
            return owns(newData, "userId", uid)
                    && (oldData == null || (owns(oldData, "userId", uid) && sameOrUnset(oldData, newData, "createdAt")))
                    && validComment(newData);
        }
        if (part.length == 4 && "posts".equals(part[0]) && "reactions".equals(part[2])) {
            return uid.equals(part[3]) && (deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid) && validReaction(newData));
        }
        if (part.length == 6 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) {
            return uid.equals(part[5]) && (deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid) && validReaction(newData));
        }
        if (part.length == 2 && "stories".equals(part[0])) {
            if (deleting) return owns(oldData, "userId", uid);
            return oldData == null && owns(newData, "userId", uid) && validStory(newData);
        }
        if (part.length == 2 && "friendRequests".equals(part[0])) {
            return canWriteFriendRequest(uid, part[1], oldData, newData, deleting);
        }
        if (part.length == 2 && "follows".equals(part[0])) {
            return canWriteFollow(uid, part[1], oldData, newData, deleting);
        }
        if (part.length == 2 && "blocks".equals(part[0])) {
            if (deleting) return owns(oldData, "blockerId", uid);
            if (oldData != null) return false;
            String blockedId = value(newData, "blockedId");
            return owns(newData, "blockerId", uid)
                    && !blockedId.isBlank()
                    && !uid.equals(blockedId)
                    && part[1].equals(uid + "__" + blockedId);
        }
        if (part.length == 2 && "conversations".equals(part[0])) {
            // Prevent arbitrary deletion or userIds hijacking of conversations.
            if (deleting) return false;
            if (oldData == null) {
                Object users = newData.get("userIds");
                if (!(users instanceof List<?> list) || list.size() != 2 || !containsUser(users, uid)) return false;
                String first = String.valueOf(list.get(0));
                String second = String.valueOf(list.get(1));
                if (first.equals(second)) return false;
                String expectedId = pairId(first, second);
                return part[1].equals(expectedId)
                        && !isBlockedBetween(first, second)
                        && (acceptedFriendPair(expectedId, list) || areMutualFollowers(first, second));
            }
            // Existing conversation membership is strictly immutable.
            return false;
        }
        if (part.length == 4 && "conversations".equals(part[0]) && "messages".equals(part[2])) {
            if (!isConversationMember(uid, part[1])) return false;
            if (deleting) return owns(oldData, "senderId", uid);
            if (oldData == null) {
                String other = otherConversationMember(uid, part[1]);
                if (other != null && isBlockedBetween(uid, other)) return false;
                return owns(newData, "senderId", uid) && validMessage(newData);
            }
            // Allow sender to soft-delete own message OR member to append readBy receipt.
            if (owns(oldData, "senderId", uid) && owns(newData, "senderId", uid) && sameOrUnset(oldData, newData, "createdAt")) {
                return validMessage(newData);
            }
            return sameOrUnset(oldData, newData, "senderId")
                    && sameOrUnset(oldData, newData, "body")
                    && sameOrUnset(oldData, newData, "mediaUrl")
                    && sameOrUnset(oldData, newData, "createdAt")
                    && newData.containsKey("readBy");
        }
        if (part.length == 6 && "conversations".equals(part[0]) && "messages".equals(part[2]) && "views".equals(part[4])) {
            return !deleting && oldData == null && isConversationMember(uid, part[1]) && uid.equals(part[5]) && owns(newData, "viewerId", uid);
        }
        if (part.length == 4 && "conversations".equals(part[0]) && "signals".equals(part[2])) {
            if (!isConversationMember(uid, part[1])) return false;
            if (deleting) return owns(oldData, "from", uid) || owns(oldData, "to", uid);
            String type = value(newData, "type");
            String to = value(newData, "to");
            return oldData == null
                    && owns(newData, "from", uid)
                    && !to.isBlank()
                    && !uid.equals(to)
                    && SIGNAL_TYPES.contains(type)
                    && isConversationMember(to, part[1]);
        }
        return false;
    }

    private boolean canReadPost(String uid, Map<String, Object> data) {
        String ownerId = value(data, "userId");
        if (uid.equals(ownerId)) return true;
        if (isBlockedBetween(uid, ownerId)) return false;
        String visibility = value(data, "visibility");
        if ("private".equals(visibility)) return false;
        if ("friends".equals(visibility)) return areFriends(uid, ownerId) || isAcceptedFollower(uid, ownerId);
        return true;
    }

    private boolean canWriteFriendRequest(String uid, String docId, Map<String, Object> oldData, Map<String, Object> newData, boolean deleting) {
        if (deleting) return participant(oldData, uid, "requesterId", "addresseeId");
        if (oldData == null) {
            String requesterId = value(newData, "requesterId");
            String addresseeId = value(newData, "addresseeId");
            if (!uid.equals(requesterId) || addresseeId.isBlank() || uid.equals(addresseeId)) return false;
            if (!docId.equals(pairId(requesterId, addresseeId))) return false;
            if (!"pending".equals(value(newData, "status"))) return false;
            return !isBlockedBetween(requesterId, addresseeId);
        }
        if (!"pending".equals(value(oldData, "status"))) return false;
        return uid.equals(value(oldData, "addresseeId"))
                && "accepted".equals(value(newData, "status"))
                && value(oldData, "requesterId").equals(value(newData, "requesterId"))
                && value(oldData, "addresseeId").equals(value(newData, "addresseeId"))
                && sameOrUnset(oldData, newData, "createdAt")
                && !isBlockedBetween(value(oldData, "requesterId"), value(oldData, "addresseeId"));
    }

    private boolean canWriteFollow(String uid, String docId, Map<String, Object> oldData, Map<String, Object> newData, boolean deleting) {
        if (deleting) return participant(oldData, uid, "followerId", "followingId");
        if (oldData == null) {
            String followerId = value(newData, "followerId");
            String followingId = value(newData, "followingId");
            if (!uid.equals(followerId) || followingId.isBlank() || uid.equals(followingId)) return false;
            if (!docId.equals(followerId + "__" + followingId)) return false;
            if (isBlockedBetween(followerId, followingId)) return false;
            boolean targetPrivate = isProfilePrivate(followingId);
            String status = value(newData, "status");
            return targetPrivate ? "pending".equals(status) : ("accepted".equals(status) || "pending".equals(status));
        }
        return uid.equals(value(oldData, "followingId"))
                && "pending".equals(value(oldData, "status"))
                && "accepted".equals(value(newData, "status"))
                && value(oldData, "followerId").equals(value(newData, "followerId"))
                && value(oldData, "followingId").equals(value(newData, "followingId"));
    }

    private boolean validProfile(String userId, Map<String, Object> oldData, Map<String, Object> data) {
        if (data == null || !hasOnlyKeys(data, PROFILE_ALLOWED_KEYS)) return false;
        if (!userId.equals(value(data, "uid"))) return false;
        String displayName = value(data, "displayName");
        if (displayName.length() < 2 || displayName.length() > 80) return false;
        String username = value(data, "username");
        if (!USERNAME.matcher(username).matches()) return false;
        if (length(data, "bio") > 180 || length(data, "headline") > 120 || length(data, "location") > 80 || length(data, "statusText") > 80) return false;
        if (!isSafeOptionalHttpsUrl(data.get("website"), 200)) return false;
        if (!isSafeOptionalHttpsUrl(data.get("avatarUrl"), 500)) return false;
        if (!isSafeOptionalHttpsUrl(data.get("coverUrl"), 500)) return false;
        if (data.get("messagePrivacy") != null && !MESSAGE_PRIVACY.contains(value(data, "messagePrivacy"))) return false;
        if (oldData != null && !sameOrUnset(oldData, data, "createdAt")) return false;
        return true;
    }

    private boolean validPost(Map<String, Object> data) {
        if (data == null || !hasOnlyKeys(data, POST_ALLOWED_KEYS)) return false;
        String body = value(data, "body");
        if (body.length() > 5000) return false;
        String mediaUrl = value(data, "mediaUrl");
        String mediaType = value(data, "mediaType");
        boolean hasMedia = !mediaUrl.isBlank() || !mediaType.isBlank();
        if (hasMedia && (!isSafeHttpsUrl(mediaUrl, 2048) || !MEDIA_TYPES.contains(mediaType))) return false;
        if (body.isBlank() && !hasMedia) return false;
        if (data.get("visibility") != null && !VISIBILITIES.contains(value(data, "visibility"))) return false;
        return true;
    }

    private boolean validComment(Map<String, Object> data) {
        if (data == null || !hasOnlyKeys(data, COMMENT_ALLOWED_KEYS)) return false;
        String body = value(data, "body");
        return body.length() >= 1 && body.length() <= 2000;
    }

    private boolean validReaction(Map<String, Object> data) {
        return data != null && hasOnlyKeys(data, REACTION_ALLOWED_KEYS) && REACTION_KINDS.contains(value(data, "kind"));
    }

    private boolean validStory(Map<String, Object> data) {
        if (data == null || !hasOnlyKeys(data, STORY_ALLOWED_KEYS)) return false;
        if (!isSafeHttpsUrl(value(data, "mediaUrl"), 2048)) return false;
        if (!STORY_TYPES.contains(value(data, "mediaType"))) return false;
        if (length(data, "caption") > 180) return false;
        long expiresAt = longValue(data.get("expiresAt"));
        long now = System.currentTimeMillis();
        return expiresAt > now && expiresAt <= now + 25L * 60 * 60 * 1000;
    }

    private boolean validMessage(Map<String, Object> data) {
        if (data == null || !hasOnlyKeys(data, MESSAGE_ALLOWED_KEYS)) return false;
        if (Boolean.TRUE.equals(data.get("deletedForEveryone"))) return true;
        String body = value(data, "body");
        if (body.length() > 5000) return false;
        String mediaUrl = value(data, "mediaUrl");
        if (!mediaUrl.isBlank() && !isSafeHttpsUrl(mediaUrl, 2048)) return false;
        return !body.isBlank() || !mediaUrl.isBlank();
    }

    public boolean isBlockedBetween(String uidA, String uidB) {
        if (uidA == null || uidB == null || uidA.isBlank() || uidB.isBlank() || uidA.equals(uidB)) return false;
        List<Map<String, Object>> rows = turso.query(
                "SELECT 1 FROM social_documents WHERE path IN (?, ?) LIMIT 1",
                "blocks/" + uidA + "__" + uidB,
                "blocks/" + uidB + "__" + uidA);
        return !rows.isEmpty();
    }

    public boolean areFriends(String uidA, String uidB) {
        if (uidA == null || uidB == null || uidA.isBlank() || uidB.isBlank()) return false;
        List<Map<String, Object>> rows = turso.query(
                "SELECT data FROM social_documents WHERE path = ? LIMIT 1",
                "friendRequests/" + pairId(uidA, uidB));
        if (rows.isEmpty()) return false;
        return "accepted".equals(value(parseData(rows.get(0).get("data")), "status"));
    }

    public boolean isAcceptedFollower(String followerId, String followingId) {
        if (followerId == null || followingId == null || followerId.isBlank() || followingId.isBlank()) return false;
        if (followerId.equals(followingId)) return true;
        List<Map<String, Object>> rows = turso.query(
                "SELECT data FROM social_documents WHERE path = ? LIMIT 1",
                "follows/" + followerId + "__" + followingId);
        if (rows.isEmpty()) return false;
        return "accepted".equals(value(parseData(rows.get(0).get("data")), "status"));
    }

    public boolean areMutualFollowers(String uidA, String uidB) {
        return isAcceptedFollower(uidA, uidB) && isAcceptedFollower(uidB, uidA);
    }

    public boolean isProfilePrivate(String uid) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "profiles/" + uid);
        if (rows.isEmpty()) return false;
        return Boolean.TRUE.equals(parseData(rows.get(0).get("data")).get("isPrivate"));
    }

    private boolean documentExists(String path) {
        return !turso.query("SELECT 1 FROM social_documents WHERE path = ? LIMIT 1", path).isEmpty();
    }

    private boolean acceptedFriendPair(String requestId, List<?> users) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "friendRequests/" + requestId);
        if (rows.isEmpty()) return false;
        Map<String, Object> request = parseData(rows.get(0).get("data"));
        return "accepted".equals(value(request, "status"))
                && users.contains(value(request, "requesterId"))
                && users.contains(value(request, "addresseeId"));
    }

    public boolean isConversationMember(String uid, String conversationId) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "conversations/" + conversationId);
        if (rows.isEmpty()) return false;
        return containsUser(parseData(rows.get(0).get("data")).get("userIds"), uid);
    }

    private String otherConversationMember(String uid, String conversationId) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "conversations/" + conversationId);
        if (rows.isEmpty()) return null;
        Object raw = parseData(rows.get(0).get("data")).get("userIds");
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                String candidate = String.valueOf(item);
                if (!uid.equals(candidate)) return candidate;
            }
        }
        return null;
    }

    private Map<String, Object> parseData(Object raw) {
        if (raw == null) return Map.of();
        try { return mapper.readValue(String.valueOf(raw), new TypeReference<>() { }); }
        catch (Exception ignored) { return Map.of(); }
    }

    public static String pairId(String a, String b) {
        return a.compareTo(b) <= 0 ? a + "__" + b : b + "__" + a;
    }

    private static boolean hasOnlyKeys(Map<String, Object> data, Set<String> allowed) {
        for (String key : data.keySet()) {
            if (!allowed.contains(key)) return false;
        }
        return true;
    }

    private static boolean isSafeOptionalHttpsUrl(Object value, int maxLength) {
        if (value == null) return true;
        String text = value.toString().trim();
        return text.isEmpty() || isSafeHttpsUrl(text, maxLength);
    }

    static boolean isSafeHttpsUrl(String text, int maxLength) {
        if (text == null || text.isBlank() || text.length() > maxLength) return false;
        try {
            URI uri = URI.create(text);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !uri.getHost().isBlank() && uri.getUserInfo() == null;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean sameOrUnset(Map<String, Object> oldData, Map<String, Object> newData, String key) {
        Object before = oldData.get(key);
        Object after = newData.get(key);
        if (before == null) return true;
        return String.valueOf(before).equals(String.valueOf(after));
    }

    private static boolean participant(Map<String, Object> data, String uid, String firstKey, String secondKey) {
        return data != null && (uid.equals(value(data, firstKey)) || uid.equals(value(data, secondKey)));
    }

    private static boolean owns(Map<String, Object> data, String field, String uid) {
        return data != null && uid.equals(value(data, field));
    }

    private static int length(Map<String, Object> data, String field) {
        return value(data, field).length();
    }

    private static long longValue(Object value) {
        try { return value == null ? 0L : Long.parseLong(String.valueOf(value)); }
        catch (Exception ignored) { return 0L; }
    }

    private static String value(Map<String, Object> data, String field) {
        if (data == null || data.get(field) == null) return "";
        return data.get(field).toString();
    }

    private static boolean containsUser(Object value, String uid) {
        return value instanceof List<?> list && list.stream().anyMatch(item -> uid.equals(String.valueOf(item)));
    }
}
