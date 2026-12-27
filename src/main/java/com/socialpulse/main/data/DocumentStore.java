package com.socialpulse.main.data;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.auth.AuthService;
import com.socialpulse.main.cloud.CloudinaryStorageService;
import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class DocumentStore {
    private static final Pattern FIELD = Pattern.compile("^[A-Za-z][A-Za-z0-9_]{0,63}$");
    private static final int MAX_QUERY_LIMIT = 500;
    private static final int MAX_DOC_JSON_BYTES = 32_768;

    private final TursoClient turso;
    private final ObjectMapper mapper;
    private final DocumentPolicy policy;
    private final CloudinaryStorageService storage;

    @org.springframework.beans.factory.annotation.Autowired
    public DocumentStore(TursoClient turso, ObjectMapper mapper, DocumentPolicy policy, CloudinaryStorageService storage) {
        this.turso = turso;
        this.mapper = mapper;
        this.policy = policy;
        this.storage = storage;
    }

    public DocumentStore(TursoClient turso, ObjectMapper mapper, DocumentPolicy policy) {
        this(turso, mapper, policy, null);
    }

    public Document get(String path, AuthService.User user) {
        String safePath = normalizePath(path);
        List<Map<String, Object>> rows = turso.query("SELECT doc_id, data FROM social_documents WHERE path = ? LIMIT 1", safePath);
        if (rows.isEmpty()) return null;
        Document document = fromRow(safePath, rows.get(0));
        if (!policy.canRead(user, safePath, document.data())) throw forbidden();
        return document;
    }

    public List<Document> query(String collectionPath, QueryRequest request, AuthService.User user) {
        String safeCollection = normalizePath(collectionPath);
        if (safeCollection.split("/").length % 2 == 0) throw new DocumentException(400, "A query needs a collection path.");
        // Security fix S1: Enforce collection authorization BEFORE touching the database!
        if (!policy.canQueryCollection(user, safeCollection)) throw forbidden();

        QueryRequest safeRequest = request == null ? new QueryRequest(List.of(), null, "asc", 100) : request;
        StringBuilder sql = new StringBuilder("SELECT path, doc_id, data FROM social_documents WHERE collection_path = ?");
        List<Object> args = new ArrayList<>();
        args.add(safeCollection);

        // SQL-level scoping for private collections prevents LIMIT starvation and metadata leaks.
        appendScopeFilter(safeCollection, user.uid(), sql, args);

        for (Constraint constraint : safeRequest.constraints()) {
            String field = safeField(constraint.field());
            String expression = "json_extract(data, '$." + field + "')";
            String op = constraint.op();
            if ("orderBy".equals(op)) continue;
            if ("array-contains".equals(op)) {
                sql.append(" AND EXISTS (SELECT 1 FROM json_each(social_documents.data, '$.").append(field).append("') AS arr WHERE arr.value = ?)");
                args.add(constraint.value());
            } else if ("startAt".equals(op)) {
                sql.append(" AND ").append(expression).append(" >= ?");
                args.add(constraint.value());
            } else if ("endAt".equals(op)) {
                sql.append(" AND ").append(expression).append(" <= ?");
                args.add(constraint.value());
            } else if ("startAfter".equals(op)) {
                String direction = safeRequest.orderDirection();
                String compare = "desc".equalsIgnoreCase(direction) ? "<" : ">";
                sql.append(" AND (").append(expression).append(' ').append(compare).append(" ? OR (")
                        .append(expression).append(" = ? AND doc_id ").append(compare).append(" ?))");
                args.add(constraint.value());
                args.add(constraint.value());
                args.add(constraint.cursorId());
            } else {
                String sqlOp = switch (op) {
                    case "==" -> "=";
                    case "!=" -> "<>";
                    case ">" -> ">";
                    case ">=" -> ">=";
                    case "<" -> "<";
                    case "<=" -> "<=";
                    default -> throw new DocumentException(400, "That query operator is not supported.");
                };
                sql.append(" AND ").append(expression).append(' ').append(sqlOp).append(" ?");
                args.add(constraint.value());
            }
        }

        String orderField = safeRequest.orderField();
        if (orderField != null && !orderField.isBlank()) {
            String field = safeField(orderField);
            sql.append(" ORDER BY json_extract(data, '$.").append(field).append("') ")
                    .append("desc".equalsIgnoreCase(safeRequest.orderDirection()) ? "DESC" : "ASC")
                    .append(", doc_id ").append("desc".equalsIgnoreCase(safeRequest.orderDirection()) ? "DESC" : "ASC");
        } else {
            sql.append(" ORDER BY doc_id ASC");
        }
        int limit = Math.max(1, Math.min(safeRequest.limit() == null ? 100 : safeRequest.limit(), MAX_QUERY_LIMIT));
        sql.append(" LIMIT ?");
        args.add(limit);

        List<Map<String, Object>> rows = turso.query(sql.toString(), args.toArray());
        List<Document> documents = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Document document = fromRow(String.valueOf(row.get("path")), row);
            if (policy.canRead(user, document.path(), document.data())) documents.add(document);
        }
        return documents;
    }

    public Document create(String collectionPath, Map<String, Object> incoming, AuthService.User user) {
        String collection = normalizePath(collectionPath);
        if (collection.split("/").length % 2 == 0) throw new DocumentException(400, "A document needs a collection path.");
        String id = UUID.randomUUID().toString();
        return write(collection + "/" + id, incoming, user, WriteMode.CREATE);
    }

    public Document set(String path, Map<String, Object> incoming, boolean merge, AuthService.User user) {
        return write(path, incoming, user, merge ? WriteMode.MERGE : WriteMode.SET);
    }

    public void delete(String path, AuthService.User user) {
        String safePath = normalizePath(path);
        Document existing = getWithoutReadCheck(safePath);
        if (existing == null) return;
        if (!policy.canWrite(user, safePath, existing.data(), existing.data(), true)) throw forbidden();
        String[] segments = safePath.split("/");
        if (segments.length == 2 && "posts".equals(segments[0])) {
            turso.query("DELETE FROM social_documents WHERE path = ? OR (substr(path, 1, length(?)) = ? AND substr(path, length(?) + 1, 1) = '/')",
                    safePath, safePath, safePath, safePath);
            if (storage != null && existing.data().get("mediaUrl") != null) {
                storage.deleteAssetByUrl(String.valueOf(existing.data().get("mediaUrl")));
            }
        } else {
            turso.query("DELETE FROM social_documents WHERE path = ?", safePath);
            if (storage != null && segments.length == 2 && "stories".equals(segments[0]) && existing.data().get("mediaUrl") != null) {
                storage.deleteAssetByUrl(String.valueOf(existing.data().get("mediaUrl")));
            }
        }
    }

    public long count(String collectionPath, AuthService.User user) {
        String collection = normalizePath(collectionPath);
        if (!policy.canQueryCollection(user, collection)) throw forbidden();
        // Security fix S2: Scope counts for private collections!
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) AS count FROM social_documents WHERE collection_path = ?");
        List<Object> args = new ArrayList<>();
        args.add(collection);
        appendScopeFilter(collection, user.uid(), sql, args);
        List<Map<String, Object>> rows = turso.query(sql.toString(), args.toArray());
        return rows.isEmpty() ? 0 : number(rows.get(0).get("count"));
    }

    /** Batch hydration for feed posts — turns ~80 N+1 requests into 1 fast call. */
    public Map<String, PostEngagement> batchHydratePosts(List<String> postIds, AuthService.User user) {
        Map<String, PostEngagement> result = new LinkedHashMap<>();
        if (postIds == null || postIds.isEmpty()) return result;
        int limit = Math.min(postIds.size(), 50);
        for (int i = 0; i < limit; i++) {
            String postId = postIds.get(i);
            if (postId == null || !postId.matches("[A-Za-z0-9_-]{1,128}")) continue;
            String reactionsCol = "posts/" + postId + "/reactions";
            String commentsCol = "posts/" + postId + "/comments";
            List<Map<String, Object>> reactionRows = turso.query(
                    "SELECT doc_id, data FROM social_documents WHERE collection_path = ? ORDER BY json_extract(data, '$.createdAt') DESC LIMIT 500",
                    reactionsCol);
            long commentCount = count(commentsCol, user);
            List<Map<String, Object>> preview = new ArrayList<>();
            String mine = null;
            for (Map<String, Object> row : reactionRows) {
                Document doc = fromRow(reactionsCol + "/" + row.get("doc_id"), row);
                if (preview.size() < 3) {
                    Map<String, Object> item = new LinkedHashMap<>(doc.data());
                    item.put("id", doc.id());
                    preview.add(item);
                }
                if (user.uid().equals(doc.id()) && doc.data().get("kind") != null) {
                    mine = doc.data().get("kind").toString();
                }
            }
            result.put(postId, new PostEngagement(reactionRows.size(), mine, preview, commentCount));
        }
        return result;
    }

    private void appendScopeFilter(String collection, String uid, StringBuilder sql, List<Object> args) {
        if ("conversations".equals(collection)) {
            sql.append(" AND EXISTS (SELECT 1 FROM json_each(social_documents.data, '$.userIds') AS arr WHERE arr.value = ?)");
            args.add(uid);
        } else if ("friendRequests".equals(collection)) {
            sql.append(" AND (json_extract(data, '$.requesterId') = ? OR json_extract(data, '$.addresseeId') = ?)");
            args.add(uid);
            args.add(uid);
        } else if ("blocks".equals(collection)) {
            sql.append(" AND json_extract(data, '$.blockerId') = ?");
            args.add(uid);
        } else if ("follows".equals(collection)) {
            sql.append(" AND (json_extract(data, '$.status') = 'accepted' OR json_extract(data, '$.followerId') = ? OR json_extract(data, '$.followingId') = ?)");
            args.add(uid);
            args.add(uid);
        }
    }

    private Document write(String path, Map<String, Object> incoming, AuthService.User user, WriteMode mode) {
        String safePath = normalizePath(path);
        Document old = getWithoutReadCheck(safePath);
        if (mode == WriteMode.CREATE && old != null) throw new DocumentException(409, "That document already exists.");
        if (mode == WriteMode.MERGE && old == null) throw new DocumentException(404, "That document does not exist.");
        Map<String, Object> data = new LinkedHashMap<>();
        if ((mode == WriteMode.MERGE || mode == WriteMode.SET) && old != null) data.putAll(old.data());
        applyIncoming(data, incoming == null ? Map.of() : incoming, System.currentTimeMillis());
        if (!policy.canWrite(user, safePath, old == null ? null : old.data(), data, false)) throw forbidden();
        String[] segments = safePath.split("/");
        String docId = segments[segments.length - 1];
        String collectionPath = String.join("/", java.util.Arrays.copyOf(segments, segments.length - 1));
        // Enforce unique usernames across all profiles (case-insensitive via usernameKey).
        if (segments.length == 2 && "profiles".equals(segments[0])) {
            String nextKey = data.get("usernameKey") == null ? "" : data.get("usernameKey").toString().trim().toLowerCase();
            if (!nextKey.isBlank() && isUsernameTaken(nextKey, docId)) {
                throw new DocumentException(409, "That username is already taken. Try another one.");
            }
        }
        long now = System.currentTimeMillis();
        String json;
        try { json = mapper.writeValueAsString(data); }
        catch (Exception error) { throw new DocumentException(400, "Document data could not be encoded."); }
        if (json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_DOC_JSON_BYTES) {
            throw new DocumentException(413, "This item is too large to save.");
        }
        turso.query("INSERT INTO social_documents (path, collection_path, doc_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
                        "ON CONFLICT(path) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
                safePath, collectionPath, docId, json, old == null ? now : number(old.data().getOrDefault("createdAt", now)), now);
        return new Document(safePath, docId, data);
    }

    public Map<String, Object> getFollowStats(String targetUserId, AuthService.User viewer) {
        String target = targetUserId == null ? "" : targetUserId.trim();
        if (target.isBlank()) throw new DocumentException(400, "Missing userId.");

        boolean isSelf = viewer.uid().equals(target);
        boolean isPrivate = policy.isProfilePrivate(target);
        boolean blocked = !isSelf && policy.isBlockedBetween(viewer.uid(), target);

        List<Map<String, Object>> followerRows = turso.query(
                "SELECT json_extract(data, '$.followerId') AS uid, json_extract(data, '$.status') AS status FROM social_documents WHERE collection_path = 'follows' AND json_extract(data, '$.followingId') = ?",
                target);
        List<Map<String, Object>> followingRows = turso.query(
                "SELECT json_extract(data, '$.followingId') AS uid, json_extract(data, '$.status') AS status FROM social_documents WHERE collection_path = 'follows' AND json_extract(data, '$.followerId') = ?",
                target);

        List<String> followerIds = new ArrayList<>();
        String viewerStatus = "none";
        for (Map<String, Object> row : followerRows) {
            String uid = row.get("uid") == null ? "" : row.get("uid").toString();
            String status = row.get("status") == null ? "" : row.get("status").toString();
            if ("accepted".equals(status) && !uid.isBlank()) followerIds.add(uid);
            if (viewer.uid().equals(uid)) viewerStatus = status.isBlank() ? "none" : status;
        }
        List<String> followingIds = new ArrayList<>();
        for (Map<String, Object> row : followingRows) {
            String uid = row.get("uid") == null ? "" : row.get("uid").toString();
            String status = row.get("status") == null ? "" : row.get("status").toString();
            if ("accepted".equals(status) && !uid.isBlank()) followingIds.add(uid);
        }

        boolean followsViewer = !isSelf && policy.isAcceptedFollower(target, viewer.uid());
        boolean canViewLists = !blocked && (isSelf || !isPrivate || "accepted".equals(viewerStatus));

        return Map.of(
                "userId", target,
                "isPrivate", isPrivate,
                "followersCount", followerIds.size(),
                "followingCount", followingIds.size(),
                "viewerStatus", viewerStatus,
                "followsViewer", followsViewer,
                "canViewLists", canViewLists,
                "followers", canViewLists ? followerIds : List.of(),
                "following", canViewLists ? followingIds : List.of());
    }

    public boolean isUsernameTaken(String usernameKey, String excludeUid) {
        if (usernameKey == null || usernameKey.isBlank()) return false;
        String normalized = usernameKey.trim().toLowerCase();
        List<Map<String, Object>> rows = turso.query(
                "SELECT doc_id FROM social_documents WHERE collection_path = 'profiles' AND LOWER(COALESCE(json_extract(data, '$.usernameKey'), json_extract(data, '$.username'))) = ? AND doc_id <> ? LIMIT 1",
                normalized, excludeUid == null ? "" : excludeUid);
        return !rows.isEmpty();
    }

    private Document getWithoutReadCheck(String path) {
        List<Map<String, Object>> rows = turso.query("SELECT doc_id, data FROM social_documents WHERE path = ? LIMIT 1", path);
        return rows.isEmpty() ? null : fromRow(path, rows.get(0));
    }

    private Document fromRow(String path, Map<String, Object> row) {
        try {
            Map<String, Object> data = mapper.readValue(String.valueOf(row.get("data")), new TypeReference<>() { });
            return new Document(path, String.valueOf(row.get("doc_id")), data);
        } catch (Exception error) { throw new TursoClient.TursoUnavailableException("A saved SocialPulse document could not be read."); }
    }

    @SuppressWarnings("unchecked")
    private void applyIncoming(Map<String, Object> current, Map<String, Object> incoming, long now) {
        for (Map.Entry<String, Object> entry : incoming.entrySet()) {
            String key = safeField(entry.getKey());
            Object value = entry.getValue();
            if (value instanceof Map<?, ?> raw) {
                Map<String, Object> map = (Map<String, Object>) raw;
                if (Boolean.TRUE.equals(map.get("__socialPulseDeleteField"))) { current.remove(key); continue; }
                if (Boolean.TRUE.equals(map.get("__socialPulseServerTimestamp"))) { current.put(key, now); continue; }
                if (map.get("__socialPulseTimestamp") instanceof Number time) { current.put(key, time.longValue()); continue; }
                current.put(key, map);
            } else {
                current.put(key, value);
            }
        }
    }

    private static String normalizePath(String path) {
        if (path == null) throw new DocumentException(400, "A document path is required.");
        String value = path.trim().replaceAll("^/+|/+$", "");
        if (value.isEmpty() || value.length() > 512 || value.contains("//")) throw new DocumentException(400, "That document path is invalid.");
        for (String segment : value.split("/")) {
            if (!segment.matches("[A-Za-z0-9_-]{1,128}")) throw new DocumentException(400, "That document path is invalid.");
        }
        return value;
    }

    private static String safeField(String field) {
        if (field == null || !FIELD.matcher(field).matches()) throw new DocumentException(400, "That field name is not supported.");
        return field;
    }

    private static long number(Object value) { try { return Long.parseLong(String.valueOf(value)); } catch (Exception ignored) { return 0L; } }
    private static DocumentException forbidden() { return new DocumentException(403, "You do not have access to that SocialPulse data."); }

    public record Document(String path, String id, Map<String, Object> data) { }
    public record PostEngagement(long reactionCount, String mine, List<Map<String, Object>> reactions, long commentCount) { }
    public record Constraint(String op, String field, Object value, String cursorId) { }
    public record QueryRequest(List<Constraint> constraints, String orderField, String orderDirection, Integer limit) {
        public QueryRequest { constraints = constraints == null ? List.of() : constraints; }
    }
    private enum WriteMode { CREATE, SET, MERGE }

    public static class DocumentException extends RuntimeException {
        private final int status;
        public DocumentException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
