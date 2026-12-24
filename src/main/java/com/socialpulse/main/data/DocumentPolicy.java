package com.socialpulse.main.data;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/** Server-side ownership checks for the document paths used by the React social app. */
@Component
public class DocumentPolicy {
    private final TursoClient turso;
    private final ObjectMapper mapper;

    public DocumentPolicy(TursoClient turso, ObjectMapper mapper) {
        this.turso = turso;
        this.mapper = mapper;
    }

    public boolean canQueryCollection(AuthService.User user, String collectionPath) {
        String[] part = collectionPath.split("/");
        if (part.length == 1) return List.of("profiles", "posts", "stories", "friendRequests", "conversations").contains(part[0]);
        if (part.length == 3 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) return user.uid().equals(part[1]);
        if (part.length == 3 && "posts".equals(part[0]) && List.of("comments", "reactions").contains(part[2])) return true;
        if (part.length == 5 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) return true;
        if (part.length == 3 && "conversations".equals(part[0]) && List.of("messages", "signals").contains(part[2])) return isConversationMember(user.uid(), part[1]);
        if (part.length == 5 && "conversations".equals(part[0]) && "messages".equals(part[2]) && "views".equals(part[4])) return isConversationMember(user.uid(), part[1]);
        return false;
    }

    public boolean canRead(AuthService.User user, String path, Map<String, Object> data) {
        String[] part = path.split("/");
        if (part.length == 2 && List.of("profiles", "posts", "stories").contains(part[0])) return true;
        if (part.length == 4 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) return user.uid().equals(part[1]);
        if (part.length == 4 && "posts".equals(part[0]) && List.of("comments", "reactions").contains(part[2])) return true;
        if (part.length == 6 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) return true;
        if (part.length == 2 && "friendRequests".equals(part[0])) return participant(data, user.uid());
        if (part.length == 2 && "conversations".equals(part[0])) return containsUser(data.get("userIds"), user.uid());
        if (part.length >= 4 && "conversations".equals(part[0]) && List.of("messages", "signals").contains(part[2])) return isConversationMember(user.uid(), part[1]);
        return false;
    }

    public boolean canWrite(AuthService.User user, String path, Map<String, Object> oldData, Map<String, Object> newData, boolean deleting) {
        String[] part = path.split("/");
        String uid = user.uid();
        if (part.length == 2 && "profiles".equals(part[0])) return uid.equals(part[1]);
        if (part.length == 4 && "profiles".equals(part[0]) && "savedPosts".equals(part[2])) return uid.equals(part[1]);
        if (part.length == 2 && "posts".equals(part[0])) return deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid) && (oldData == null || owns(oldData, "userId", uid));
        if (part.length == 4 && "posts".equals(part[0]) && "comments".equals(part[2])) return deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid) && (oldData == null || owns(oldData, "userId", uid));
        if (part.length == 4 && "posts".equals(part[0]) && "reactions".equals(part[2])) return uid.equals(part[3]) && (deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid));
        if (part.length == 6 && "posts".equals(part[0]) && "comments".equals(part[2]) && "reactions".equals(part[4])) return uid.equals(part[5]) && (deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid));
        if (part.length == 2 && "stories".equals(part[0])) return deleting ? owns(oldData, "userId", uid) : owns(newData, "userId", uid) && (oldData == null || owns(oldData, "userId", uid));
        if (part.length == 2 && "friendRequests".equals(part[0])) {
            if (deleting) return participant(oldData, uid);
            if (oldData == null) return uid.equals(value(newData, "requesterId")) && !uid.equals(value(newData, "addresseeId")) && "pending".equals(value(newData, "status"));
            return uid.equals(value(oldData, "addresseeId")) && "accepted".equals(value(newData, "status")) &&
                    value(oldData, "requesterId").equals(value(newData, "requesterId")) && value(oldData, "addresseeId").equals(value(newData, "addresseeId"));
        }
        if (part.length == 2 && "conversations".equals(part[0])) {
            if (deleting) return containsUser(oldData.get("userIds"), uid);
            if (oldData == null) {
                Object users = newData.get("userIds");
                return users instanceof List<?> list && list.size() == 2 && containsUser(users, uid) && acceptedFriendPair(part[1], list);
            }
            return containsUser(oldData.get("userIds"), uid) && containsUser(newData.get("userIds"), uid);
        }
        if (part.length == 4 && "conversations".equals(part[0]) && "messages".equals(part[2])) {
            if (!isConversationMember(uid, part[1])) return false;
            return deleting ? owns(oldData, "senderId", uid) : owns(newData, "senderId", uid) && (oldData == null || owns(oldData, "senderId", uid));
        }
        if (part.length == 6 && "conversations".equals(part[0]) && "messages".equals(part[2]) && "views".equals(part[4])) {
            return !deleting && oldData == null && isConversationMember(uid, part[1]) && uid.equals(part[5]) && owns(newData, "viewerId", uid);
        }
        if (part.length == 4 && "conversations".equals(part[0]) && "signals".equals(part[2])) {
            if (!isConversationMember(uid, part[1])) return false;
            if (deleting) return owns(oldData, "from", uid) || owns(oldData, "to", uid);
            return owns(newData, "from", uid) && !uid.equals(value(newData, "to"));
        }
        return false;
    }

    private boolean acceptedFriendPair(String requestId, List<?> users) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "friendRequests/" + requestId);
        if (rows.isEmpty()) return false;
        try {
            Map<String, Object> request = mapper.readValue(String.valueOf(rows.get(0).get("data")), new TypeReference<>() { });
            return "accepted".equals(value(request, "status")) && users.contains(value(request, "requesterId")) && users.contains(value(request, "addresseeId"));
        } catch (Exception ignored) { return false; }
    }

    private boolean isConversationMember(String uid, String conversationId) {
        List<Map<String, Object>> rows = turso.query("SELECT data FROM social_documents WHERE path = ? LIMIT 1", "conversations/" + conversationId);
        if (rows.isEmpty()) return false;
        try {
            Map<String, Object> data = mapper.readValue(String.valueOf(rows.get(0).get("data")), new TypeReference<>() { });
            return containsUser(data.get("userIds"), uid);
        } catch (Exception ignored) { return false; }
    }

    private static boolean participant(Map<String, Object> data, String uid) {
        return data != null && (uid.equals(value(data, "requesterId")) || uid.equals(value(data, "addresseeId")));
    }

    private static boolean owns(Map<String, Object> data, String field, String uid) {
        return data != null && uid.equals(value(data, field));
    }

    private static String value(Map<String, Object> data, String field) {
        if (data == null || data.get(field) == null) return "";
        return data.get(field).toString();
    }

    private static boolean containsUser(Object value, String uid) {
        return value instanceof List<?> list && list.stream().anyMatch(item -> uid.equals(String.valueOf(item)));
    }
}
