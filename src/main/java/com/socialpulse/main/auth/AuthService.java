package com.socialpulse.main.auth;

import com.socialpulse.main.cloud.TursoClient;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class AuthService {
    private static final int PBKDF2_ITERATIONS = 600_000;
    private static final int SESSION_DAYS = 14;
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");
    private final SecureRandom random = new SecureRandom();
    private final TursoClient turso;

    public AuthService(TursoClient turso) { this.turso = turso; }

    public AuthResult register(String emailInput, String password, String displayNameInput) {
        requireDatabase();
        String email = normalizeEmail(emailInput);
        String displayName = normalizeName(displayNameInput);
        validateEmail(email);
        validatePassword(password);
        if (displayName.length() < 2 || displayName.length() > 80) {
            throw new AuthException(400, "Enter a display name between 2 and 80 characters.");
        }
        if (!turso.query("SELECT id FROM users WHERE email = ? LIMIT 1", email).isEmpty()) {
            throw new AuthException(409, "An account already uses this email. Sign in instead.");
        }

        long now = System.currentTimeMillis();
        User user = new User(UUID.randomUUID().toString(), email, displayName, now);
        turso.query("INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                user.uid(), email, hashPassword(password), displayName, now, now);
        return new AuthResult(user, createSession(user.uid(), now));
    }

    public AuthResult login(String emailInput, String password) {
        requireDatabase();
        String email = normalizeEmail(emailInput);
        if (password == null || password.isEmpty() || password.length() > 128) {
            throw new AuthException(401, "Email or password was not recognized.");
        }
        List<Map<String, Object>> rows = turso.query(
                "SELECT id, email, password_hash, display_name, created_at FROM users WHERE email = ? LIMIT 1", email);
        if (rows.isEmpty() || !verifyPassword(password, text(rows.get(0).get("password_hash")))) {
            throw new AuthException(401, "Email or password was not recognized.");
        }
        Map<String, Object> row = rows.get(0);
        User user = new User(text(row.get("id")), text(row.get("email")), text(row.get("display_name")), number(row.get("created_at")));
        return new AuthResult(user, createSession(user.uid(), System.currentTimeMillis()));
    }

    public User currentUser(String authorization) {
        requireDatabase();
        String token = bearerToken(authorization);
        long now = System.currentTimeMillis();
        List<Map<String, Object>> rows = turso.query(
                "SELECT users.id, users.email, users.display_name, users.created_at FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ? LIMIT 1",
                sha256(token), now);
        if (rows.isEmpty()) throw new AuthException(401, "Please sign in again.");
        Map<String, Object> row = rows.get(0);
        return new User(text(row.get("id")), text(row.get("email")), text(row.get("display_name")), number(row.get("created_at")));
    }

    public void logout(String authorization) {
        if (!turso.isConfigured()) return;
        String token = bearerTokenOrNull(authorization);
        if (token != null) turso.query("DELETE FROM auth_sessions WHERE token_hash = ?", sha256(token));
    }

    public User updateDisplayName(String authorization, String displayNameInput) {
        User user = currentUser(authorization);
        String displayName = normalizeName(displayNameInput);
        if (displayName.length() < 2 || displayName.length() > 80) {
            throw new AuthException(400, "Display name must be between 2 and 80 characters.");
        }
        turso.query("UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?", displayName, System.currentTimeMillis(), user.uid());
        return new User(user.uid(), user.email(), displayName, user.createdAt());
    }

    private String createSession(String userId, long now) {
        byte[] randomBytes = new byte[32];
        random.nextBytes(randomBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        long expiresAt = now + SESSION_DAYS * 24L * 60 * 60 * 1000;
        turso.query("DELETE FROM auth_sessions WHERE expires_at <= ?", now);
        turso.query("INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", sha256(token), userId, now, expiresAt);
        return token;
    }

    private void requireDatabase() {
        if (!turso.isConfigured()) throw new TursoClient.TursoUnavailableException("The new cloud database is not connected yet.");
    }

    private static String normalizeEmail(String value) { return value == null ? "" : value.trim().toLowerCase(Locale.ROOT); }
    private static String normalizeName(String value) { return value == null ? "" : value.strip().replaceAll("\\s+", " "); }
    private static String text(Object value) { return value == null ? "" : value.toString(); }
    private static long number(Object value) { try { return Long.parseLong(String.valueOf(value)); } catch (Exception ignored) { return 0L; } }

    private static void validateEmail(String email) {
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) throw new AuthException(400, "Enter a valid email address.");
    }

    private static void validatePassword(String password) {
        if (password == null || password.length() < 10 || password.length() > 128 ||
                !password.matches("(?s).*[a-z].*") || !password.matches("(?s).*[A-Z].*") ||
                !password.matches("(?s).*\\d.*") || !password.matches("(?s).*[\\p{Punct}].*")) {
            throw new AuthException(400, "Use 10–128 characters with uppercase, lowercase, a number, and a symbol.");
        }
    }

    private static String hashPassword(String password) {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        byte[] hash = derive(password, salt, PBKDF2_ITERATIONS);
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        return "pbkdf2-sha256$" + PBKDF2_ITERATIONS + "$" + encoder.encodeToString(salt) + "$" + encoder.encodeToString(hash);
    }

    private static boolean verifyPassword(String password, String encoded) {
        try {
            String[] parts = encoded.split("\\$", -1);
            if (parts.length != 4 || !"pbkdf2-sha256".equals(parts[0])) return false;
            int iterations = Integer.parseInt(parts[1]);
            if (iterations < 100_000 || iterations > 2_000_000) return false;
            Base64.Decoder decoder = Base64.getUrlDecoder();
            byte[] salt = decoder.decode(parts[2]);
            byte[] expected = decoder.decode(parts[3]);
            return MessageDigest.isEqual(expected, derive(password, salt, iterations));
        } catch (Exception ignored) { return false; }
    }

    private static byte[] derive(String password, byte[] salt, int iterations) {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); }
        catch (Exception error) { throw new IllegalStateException("Password hashing is unavailable."); }
        finally { spec.clearPassword(); }
    }

    private static String sha256(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception error) { throw new IllegalStateException("Session hashing is unavailable."); }
    }

    private static String bearerToken(String authorization) {
        String token = bearerTokenOrNull(authorization);
        if (token == null) throw new AuthException(401, "Please sign in again.");
        return token;
    }

    private static String bearerTokenOrNull(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) return null;
        String token = authorization.substring(7).trim();
        return token.length() >= 40 && token.length() <= 100 ? token : null;
    }

    public record User(String uid, String email, String displayName, long createdAt) { }
    public record AuthResult(User user, String token) { }

    public static class AuthException extends RuntimeException {
        private final int status;
        public AuthException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
