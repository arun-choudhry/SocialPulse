package com.socialpulse.main.auth;

import com.socialpulse.main.admin.AuditLogService;
import com.socialpulse.main.cloud.TursoClient;
import com.socialpulse.main.mail.EmailService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class AuthService {
    private static final int PBKDF2_ITERATIONS = 600_000;
    private static final int SESSION_DAYS_REMEMBER = 14;
    private static final int SESSION_DAYS_SHORT = 1;
    private static final long RESET_TTL_MS = 60L * 60 * 1000;
    private static final long VERIFY_TTL_MS = 24L * 60 * 60 * 1000;
    private static final long SESSION_CLEANUP_INTERVAL_MS = 10L * 60 * 1000;
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");
    private static final Pattern USERNAME = Pattern.compile("^[a-z0-9_]{3,28}$");

    private final SecureRandom random = new SecureRandom();
    private final AtomicLong lastSessionCleanup = new AtomicLong(0);
    private final TursoClient turso;
    private final AuditLogService audit;
    private final Set<String> adminEmails;
    private final EmailService emailService;
    private final boolean mailConfiguredFlag;

    @Autowired
    public AuthService(
            TursoClient turso,
            AuditLogService audit,
            EmailService emailService,
            @Value("${socialpulse.admin-emails:}") String configuredEmails) {
        this.turso = turso;
        this.audit = audit;
        this.emailService = emailService;
        this.mailConfiguredFlag = false;
        String emailList = configuredEmails == null ? "" : configuredEmails;
        this.adminEmails = Arrays.stream(emailList.split("[,;\\s]+"))
                .map(AuthService::normalizeEmail)
                .filter(value -> !value.isBlank())
                .collect(Collectors.toUnmodifiableSet());
    }

    public AuthService(TursoClient turso, AuditLogService audit, String configuredEmails, boolean mailConfigured) {
        this.turso = turso;
        this.audit = audit;
        this.emailService = null;
        this.mailConfiguredFlag = mailConfigured;
        String emailList = configuredEmails == null ? "" : configuredEmails;
        this.adminEmails = Arrays.stream(emailList.split("[,;\\s]+"))
                .map(AuthService::normalizeEmail)
                .filter(value -> !value.isBlank())
                .collect(Collectors.toUnmodifiableSet());
    }

    private boolean isMailConfigured() {
        return emailService != null ? emailService.isConfigured() : mailConfiguredFlag;
    }

    public boolean isAdminEmail(String email) {
        return !adminEmails.isEmpty() && adminEmails.contains(normalizeEmail(email));
    }

    public boolean isAdmin(User user) {
        return user != null && isAdminEmail(user.email());
    }

    public Map<String, Object> checkUsernameAvailability(String usernameInput) {
        requireDatabase();
        String normalized = normalizeUsername(usernameInput);
        if (!USERNAME.matcher(normalized).matches()) {
            return Map.of(
                    "available", false,
                    "normalized", normalized,
                    "reason", "Use 3–28 lowercase letters, numbers, or underscores.");
        }
        boolean taken = isUsernameTaken(normalized);
        return Map.of(
                "available", !taken,
                "normalized", normalized,
                "reason", taken
                        ? "@" + normalized + " is already taken. Try another one."
                        : "@" + normalized + " is available.");
    }

    public boolean isUsernameTaken(String normalizedUsername) {
        if (normalizedUsername == null || normalizedUsername.isBlank()) return false;
        String key = normalizeUsername(normalizedUsername);
        return !turso.query(
                "SELECT doc_id FROM social_documents WHERE collection_path = 'profiles' AND LOWER(COALESCE(json_extract(data, '$.usernameKey'), json_extract(data, '$.username'))) = ? LIMIT 1",
                key).isEmpty();
    }

    public AuthResult register(String emailInput, String password, String displayNameInput, boolean rememberMe, String consentVersion) {
        return register(emailInput, password, displayNameInput, null, rememberMe, consentVersion);
    }

    public AuthResult register(String emailInput, String password, String displayNameInput, String usernameInput, boolean rememberMe, String consentVersion) {
        requireDatabase();
        String email = normalizeEmail(emailInput);
        String displayName = normalizeName(displayNameInput);
        validateEmail(email);
        validatePassword(password);
        if (displayName.length() < 2 || displayName.length() > 80) {
            throw new AuthException(400, "Enter a display name between 2 and 80 characters.");
        }
        if (usernameInput != null && !usernameInput.isBlank()) {
            String username = normalizeUsername(usernameInput);
            if (!USERNAME.matcher(username).matches()) {
                throw new AuthException(400, "Username must be 3–28 lowercase letters, numbers, or underscores.");
            }
            if (isUsernameTaken(username)) {
                throw new AuthException(409, "Username @" + username + " is already taken. Choose another one.");
            }
        }
        if (!turso.query("SELECT id FROM users WHERE email = ? LIMIT 1", email).isEmpty()) {
            throw new AuthException(409, "An account already uses this email. Sign in instead.");
        }

        long now = System.currentTimeMillis();
        String safeConsent = consentVersion == null || consentVersion.isBlank() ? "2026-12" : consentVersion.trim().substring(0, Math.min(32, consentVersion.trim().length()));
        String uid = UUID.randomUUID().toString();
        try {
            turso.query(
                    "INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at, email_verified, suspended, warning_count, consent_version, consented_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)",
                    uid, email, hashPassword(password), displayName, now, now, safeConsent, now, now);
        } catch (TursoClient.TursoConstraintException duplicate) {
            throw new AuthException(409, "An account already uses this email. Sign in instead.");
        }
        User user = buildUser(uid, email, displayName, now, false, false, null, 0, now);
        audit.log(uid, email, "auth.register", "user", uid, Map.of("consentVersion", safeConsent));
        if (isMailConfigured()) {
            try {
                String verifyToken = generateSecureToken();
                turso.query("INSERT INTO email_verifications (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                        sha256(verifyToken), uid, now, now + VERIFY_TTL_MS);
                emailService.sendVerificationEmail(email, displayName, verifyToken);
            } catch (Exception ignored) { /* Non-blocking on registration */ }
        }
        return new AuthResult(user, createSession(uid, now, rememberMe));
    }

    public AuthResult login(String emailInput, String password, boolean rememberMe) {
        requireDatabase();
        String email = normalizeEmail(emailInput);
        if (password == null || password.isEmpty() || password.length() > 128) {
            throw new AuthException(401, "Email or password was not recognized.");
        }
        List<Map<String, Object>> rows = turso.query(
                "SELECT id, email, password_hash, display_name, created_at, email_verified, suspended, suspended_reason, warning_count, last_seen_at FROM users WHERE email = ? LIMIT 1",
                email);
        if (rows.isEmpty() || !verifyPassword(password, text(rows.get(0).get("password_hash")))) {
            audit.log(null, email, "auth.login_failed", "user", null, Map.of());
            throw new AuthException(401, "Email or password was not recognized.");
        }
        Map<String, Object> row = rows.get(0);
        boolean suspended = bool(row.get("suspended"));
        if (suspended) {
            String reason = text(row.get("suspended_reason"));
            throw new AuthException(403, reason.isBlank()
                    ? "Your account has been suspended. Contact support for assistance."
                    : "Your account has been suspended: " + reason);
        }
        long now = System.currentTimeMillis();
        String uid = text(row.get("id"));
        turso.query("UPDATE users SET last_seen_at = ? WHERE id = ?", now, uid);
        User user = buildUser(
                uid, text(row.get("email")), text(row.get("display_name")),
                number(row.get("created_at")), bool(row.get("email_verified")),
                false, null, (int) number(row.get("warning_count")), now);
        audit.log(uid, user.email(), "auth.login", "user", uid, Map.of());
        return new AuthResult(user, createSession(uid, now, rememberMe));
    }

    public User currentUser(String authorization) {
        requireDatabase();
        String token = bearerToken(authorization);
        long now = System.currentTimeMillis();
        List<Map<String, Object>> rows = turso.query(
                "SELECT u.id, u.email, u.display_name, u.created_at, u.email_verified, u.suspended, u.suspended_reason, u.warning_count, u.last_seen_at " +
                        "FROM auth_sessions s JOIN users u ON u.id = s.user_id " +
                        "WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1",
                sha256(token), now);
        if (rows.isEmpty()) throw new AuthException(401, "Please sign in again.");
        Map<String, Object> row = rows.get(0);
        if (bool(row.get("suspended"))) {
            String uid = text(row.get("id"));
            turso.query("DELETE FROM auth_sessions WHERE user_id = ?", uid);
            throw new AuthException(403, "Your account has been suspended. Contact support for assistance.");
        }
        long lastSeen = number(row.get("last_seen_at"));
        String uid = text(row.get("id"));
        if (now - lastSeen > 5 * 60 * 1000L) {
            try { turso.query("UPDATE users SET last_seen_at = ? WHERE id = ?", now, uid); } catch (Exception ignored) { }
            lastSeen = now;
        }
        return buildUser(
                uid, text(row.get("email")), text(row.get("display_name")),
                number(row.get("created_at")), bool(row.get("email_verified")),
                false, null, (int) number(row.get("warning_count")), lastSeen);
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
        return buildUser(user.uid(), user.email(), displayName, user.createdAt(), user.emailVerified(), user.suspended(), user.suspendedReason(), user.warningCount(), user.lastSeenAt());
    }

    public Map<String, Object> requestPasswordReset(String emailInput) {
        requireDatabase();
        String email = normalizeEmail(emailInput);
        validateEmail(email);
        boolean mailConfigured = isMailConfigured();
        boolean sent = false;
        List<Map<String, Object>> rows = turso.query("SELECT id, display_name, suspended FROM users WHERE email = ? LIMIT 1", email);
        if (!rows.isEmpty() && !bool(rows.get(0).get("suspended"))) {
            String userId = text(rows.get(0).get("id"));
            String displayName = text(rows.get(0).get("display_name"));
            long now = System.currentTimeMillis();
            String token = generateSecureToken();
            turso.query("DELETE FROM password_resets WHERE user_id = ? OR expires_at <= ?", userId, now);
            turso.query("INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                    sha256(token), userId, now, now + RESET_TTL_MS);
            if (mailConfigured && emailService != null) {
                sent = emailService.sendPasswordResetEmail(email, displayName, token);
            }
            audit.log(userId, email, "auth.password_reset_requested", "user", userId, Map.of("mailConfigured", mailConfigured, "sent", sent));
        }
        return Map.of(
                "ok", true,
                "mailConfigured", mailConfigured,
                "message", mailConfigured
                        ? "If an account uses that email, a password reset link has been sent."
                        : "Password reset token created, but outbound email (SMTP) is not yet configured on this server. Contact the SocialPulse administrator to complete recovery.");
    }

    public void confirmPasswordReset(String tokenInput, String newPassword) {
        requireDatabase();
        String token = tokenInput == null ? "" : tokenInput.trim();
        if (token.length() < 32 || token.length() > 128) throw new AuthException(400, "Invalid or expired reset token.");
        validatePassword(newPassword);
        long now = System.currentTimeMillis();
        String hash = sha256(token);
        List<Map<String, Object>> rows = turso.query(
                "SELECT user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? LIMIT 1",
                hash, now);
        if (rows.isEmpty()) throw new AuthException(400, "Invalid or expired reset token.");
        String userId = text(rows.get(0).get("user_id"));
        turso.query("UPDATE password_resets SET used_at = ? WHERE token_hash = ?", now, hash);
        turso.query("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", hashPassword(newPassword), now, userId);
        // Revoke all existing sessions after password change.
        turso.query("DELETE FROM auth_sessions WHERE user_id = ?", userId);
        audit.log(userId, null, "auth.password_reset_completed", "user", userId, Map.of());
    }

    public void changePassword(String authorization, String currentPassword, String newPassword) {
        User user = currentUser(authorization);
        if (currentPassword == null || currentPassword.isEmpty()) throw new AuthException(400, "Enter your current password.");
        validatePassword(newPassword);
        List<Map<String, Object>> rows = turso.query("SELECT password_hash FROM users WHERE id = ? LIMIT 1", user.uid());
        if (rows.isEmpty() || !verifyPassword(currentPassword, text(rows.get(0).get("password_hash")))) {
            throw new AuthException(401, "Your current password is incorrect.");
        }
        long now = System.currentTimeMillis();
        turso.query("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", hashPassword(newPassword), now, user.uid());
        String currentToken = bearerTokenOrNull(authorization);
        if (currentToken != null) {
            turso.query("DELETE FROM auth_sessions WHERE user_id = ? AND token_hash <> ?", user.uid(), sha256(currentToken));
        }
        audit.log(user.uid(), user.email(), "auth.password_changed", "user", user.uid(), Map.of());
    }

    public Map<String, Object> requestEmailVerification(String authorization) {
        User user = currentUser(authorization);
        if (user.emailVerified()) {
            return Map.of("ok", true, "alreadyVerified", true, "message", "Your email is already verified.");
        }
        long now = System.currentTimeMillis();
        String token = generateSecureToken();
        turso.query("DELETE FROM email_verifications WHERE user_id = ? OR expires_at <= ?", user.uid(), now);
        turso.query("INSERT INTO email_verifications (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                sha256(token), user.uid(), now, now + VERIFY_TTL_MS);
        boolean mailConfigured = isMailConfigured();
        boolean sent = false;
        if (mailConfigured && emailService != null) {
            sent = emailService.sendVerificationEmail(user.email(), user.displayName(), token);
        }
        audit.log(user.uid(), user.email(), "auth.email_verification_requested", "user", user.uid(), Map.of("mailConfigured", mailConfigured, "sent", sent));
        if (mailConfigured && !sent) {
            throw new AuthException(502, "Could not send verification email. Check BREVO_API_KEY (recommended on Render Free) or SMTP settings in server logs.");
        }
        return Map.of(
                "ok", true,
                "mailConfigured", mailConfigured,
                "sent", sent,
                "message", mailConfigured
                        ? "Verification email sent to " + user.email() + ". Check your inbox (and spam folder)."
                        : "Verification request logged. Outbound email (SMTP) is not yet configured on this server.");
    }

    public void verifyEmail(String tokenInput) {
        requireDatabase();
        String token = tokenInput == null ? "" : tokenInput.trim();
        if (token.length() < 32 || token.length() > 128) throw new AuthException(400, "Invalid or expired verification token.");
        long now = System.currentTimeMillis();
        String hash = sha256(token);
        List<Map<String, Object>> rows = turso.query(
                "SELECT user_id FROM email_verifications WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? LIMIT 1",
                hash, now);
        if (rows.isEmpty()) throw new AuthException(400, "Invalid or expired verification token.");
        String userId = text(rows.get(0).get("user_id"));
        turso.query("UPDATE email_verifications SET used_at = ? WHERE token_hash = ?", now, hash);
        turso.query("UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?", now, userId);
        audit.log(userId, null, "auth.email_verified", "user", userId, Map.of());
    }

    public void recordConsent(String authorization, String versionInput) {
        User user = currentUser(authorization);
        String version = versionInput == null ? "2026-12" : versionInput.trim();
        if (version.isEmpty() || version.length() > 32) throw new AuthException(400, "Invalid consent version.");
        long now = System.currentTimeMillis();
        turso.query("UPDATE users SET consent_version = ?, consented_at = ?, updated_at = ? WHERE id = ?", version, now, now, user.uid());
        audit.log(user.uid(), user.email(), "privacy.consent_recorded", "user", user.uid(), Map.of("version", version));
    }

    public void deleteAccount(String authorization, String password) {
        User user = currentUser(authorization);
        if (password == null || password.isEmpty()) throw new AuthException(400, "Confirm your password to delete your account.");
        List<Map<String, Object>> rows = turso.query("SELECT password_hash FROM users WHERE id = ? LIMIT 1", user.uid());
        if (rows.isEmpty() || !verifyPassword(password, text(rows.get(0).get("password_hash")))) {
            throw new AuthException(401, "Password confirmation failed. Account was not deleted.");
        }
        String uid = user.uid();
        // Remove all user-owned data cleanly (DPDP Act 2023 erasure compliance).
        turso.query("DELETE FROM auth_sessions WHERE user_id = ?", uid);
        turso.query("DELETE FROM password_resets WHERE user_id = ?", uid);
        turso.query("DELETE FROM email_verifications WHERE user_id = ?", uid);
        turso.query("DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", uid, uid);
        turso.query("DELETE FROM social_documents WHERE path = ? OR path LIKE ?", "profiles/" + uid, "profiles/" + uid + "/%");
        turso.query("DELETE FROM social_documents WHERE collection_path = 'posts' AND json_extract(data, '$.userId') = ?", uid);
        turso.query("DELETE FROM social_documents WHERE collection_path LIKE 'posts/%/comments' AND json_extract(data, '$.userId') = ?", uid);
        turso.query("DELETE FROM social_documents WHERE collection_path LIKE '%/reactions' AND doc_id = ?", uid);
        turso.query("DELETE FROM social_documents WHERE collection_path = 'stories' AND json_extract(data, '$.userId') = ?", uid);
        turso.query("DELETE FROM social_documents WHERE collection_path = 'friendRequests' AND (json_extract(data, '$.requesterId') = ? OR json_extract(data, '$.addresseeId') = ?)", uid, uid);
        turso.query("DELETE FROM social_documents WHERE collection_path = 'follows' AND (json_extract(data, '$.followerId') = ? OR json_extract(data, '$.followingId') = ?)", uid, uid);
        turso.query("DELETE FROM social_documents WHERE collection_path = 'blocks' AND (json_extract(data, '$.blockerId') = ? OR json_extract(data, '$.blockedId') = ?)", uid, uid);
        turso.query("DELETE FROM users WHERE id = ?", uid);
        audit.log(null, "deleted-user", "auth.account_deleted", "user", uid, Map.of());
    }

    public void revokeSessionsForUser(String userId) {
        turso.query("DELETE FROM auth_sessions WHERE user_id = ?", userId);
    }

    private User buildUser(String uid, String email, String displayName, long createdAt, boolean emailVerified,
                           boolean suspended, String suspendedReason, int warningCount, long lastSeenAt) {
        String role = isAdminEmail(email) ? "admin" : "user";
        return new User(uid, email, displayName, createdAt, emailVerified, suspended, suspendedReason, role, warningCount, lastSeenAt);
    }

    private String createSession(String userId, long now, boolean rememberMe) {
        String token = generateSecureToken();
        int days = rememberMe ? SESSION_DAYS_REMEMBER : SESSION_DAYS_SHORT;
        long expiresAt = now + days * 24L * 60 * 60 * 1000;
        long previous = lastSessionCleanup.get();
        if (now - previous > SESSION_CLEANUP_INTERVAL_MS && lastSessionCleanup.compareAndSet(previous, now)) {
            turso.query("DELETE FROM auth_sessions WHERE expires_at <= ?", now);
        }
        turso.query("INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                sha256(token), userId, now, expiresAt);
        return token;
    }

    private String generateSecureToken() {
        byte[] randomBytes = new byte[32];
        random.nextBytes(randomBytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
    }

    private void requireDatabase() {
        if (!turso.isConfigured()) throw new TursoClient.TursoUnavailableException("The cloud database is not connected yet.");
    }

    public static String normalizeEmail(String value) { return value == null ? "" : value.trim().toLowerCase(Locale.ROOT); }
    public static String normalizeUsername(String value) {
        if (value == null) return "";
        return value.trim().toLowerCase(Locale.ROOT).replaceFirst("^@+", "");
    }
    private static String normalizeName(String value) { return value == null ? "" : value.strip().replaceAll("\\s+", " "); }
    private static String text(Object value) { return value == null ? "" : value.toString(); }
    private static long number(Object value) { try { return value == null ? 0L : Long.parseLong(String.valueOf(value)); } catch (Exception ignored) { return 0L; } }
    private static boolean bool(Object value) { return value != null && ("1".equals(String.valueOf(value)) || "true".equalsIgnoreCase(String.valueOf(value))); }

    private static void validateEmail(String email) {
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) throw new AuthException(400, "Enter a valid email address.");
    }

    static void validatePassword(String password) {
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

    public static String sha256(String token) {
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

    public record User(String uid, String email, String displayName, long createdAt,
                       boolean emailVerified, boolean suspended, String suspendedReason,
                       String role, int warningCount, long lastSeenAt) { }
    public record AuthResult(User user, String token) { }

    public static class AuthException extends RuntimeException {
        private final int status;
        public AuthException(int status, String message) { super(message); this.status = status; }
        public int status() { return status; }
    }
}
