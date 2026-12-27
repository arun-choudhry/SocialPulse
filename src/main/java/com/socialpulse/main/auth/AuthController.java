package com.socialpulse.main.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService auth;
    private final ConcurrentHashMap<String, Window> attempts = new ConcurrentHashMap<>();

    public AuthController(AuthService auth) { this.auth = auth; }

    @GetMapping("/username-available")
    public Map<String, Object> usernameAvailable(@RequestParam String username, HttpServletRequest httpRequest) {
        applyRateLimit("username:ip:" + clientKey(httpRequest), 60);
        return auth.checkUsernameAvailability(username);
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("register:ip:" + clientKey(httpRequest), 12);
        AuthService.AuthResult result = auth.register(
                request.email(), request.password(), request.displayName(), request.username(),
                !Boolean.FALSE.equals(request.rememberMe()), request.consentVersion());
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PostMapping("/login")
    public AuthService.AuthResult login(@RequestBody LoginRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("login:ip:" + clientKey(httpRequest), 15);
        String emailKey = AuthService.normalizeEmail(request.email());
        if (!emailKey.isBlank()) applyRateLimit("login:email:" + emailKey, 10);
        return auth.login(request.email(), request.password(), !Boolean.FALSE.equals(request.rememberMe()));
    }

    @GetMapping("/me")
    public Map<String, Object> me(@RequestHeader(value = "Authorization", required = false) String authorization) {
        return Map.of("user", auth.currentUser(authorization));
    }

    @PatchMapping("/profile")
    public Map<String, Object> updateProfile(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody ProfileRequest request) {
        return Map.of("user", auth.updateDisplayName(authorization, request.displayName()));
    }

    @PostMapping("/forgot-password")
    public Map<String, Object> forgotPassword(@RequestBody EmailRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("reset:ip:" + clientKey(httpRequest), 8);
        return auth.requestPasswordReset(request.email());
    }

    @PostMapping("/reset-password")
    public Map<String, Boolean> resetPassword(@RequestBody ResetPasswordRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("reset-confirm:ip:" + clientKey(httpRequest), 10);
        auth.confirmPasswordReset(request.token(), request.newPassword());
        return Map.of("ok", true);
    }

    @PostMapping("/change-password")
    public Map<String, Boolean> changePassword(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody ChangePasswordRequest request) {
        auth.changePassword(authorization, request.currentPassword(), request.newPassword());
        return Map.of("ok", true);
    }

    @PostMapping("/request-verification")
    public Map<String, Object> requestVerification(@RequestHeader(value = "Authorization", required = false) String authorization) {
        return auth.requestEmailVerification(authorization);
    }

    @PostMapping("/verify-email")
    public Map<String, Boolean> verifyEmail(@RequestBody TokenRequest request) {
        auth.verifyEmail(request.token());
        return Map.of("ok", true);
    }

    @PostMapping("/consent")
    public Map<String, Boolean> recordConsent(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody ConsentRequest request) {
        auth.recordConsent(authorization, request.version());
        return Map.of("ok", true);
    }

    @DeleteMapping("/account")
    public Map<String, Boolean> deleteAccount(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody(required = false) PasswordConfirmRequest request) {
        auth.deleteAccount(authorization, request == null ? null : request.password());
        return Map.of("ok", true);
    }

    @PostMapping("/logout")
    public Map<String, Boolean> logout(@RequestHeader(value = "Authorization", required = false) String authorization) {
        auth.logout(authorization);
        return Map.of("ok", true);
    }

    @GetMapping("/health")
    public Map<String, String> health() { return Map.of("status", "ok"); }

    private String clientKey(HttpServletRequest request) {
        return request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
    }

    private void applyRateLimit(String key, int limit) {
        long now = System.currentTimeMillis();
        Window updated = attempts.compute(key, (ignored, current) -> current == null || now - current.startedAt() >= 60_000
                ? new Window(now, 1) : new Window(current.startedAt(), current.count() + 1));
        if (updated.count() > limit) throw new AuthService.AuthException(429, "Too many attempts. Wait a minute and try again.");
        if (attempts.size() > 10_000) attempts.entrySet().removeIf(entry -> now - entry.getValue().startedAt() > 120_000);
    }

    public record RegisterRequest(String email, String password, String displayName, String username, Boolean rememberMe, String consentVersion) { }
    public record LoginRequest(String email, String password, Boolean rememberMe) { }
    public record ProfileRequest(String displayName) { }
    public record EmailRequest(String email) { }
    public record ResetPasswordRequest(String token, String newPassword) { }
    public record ChangePasswordRequest(String currentPassword, String newPassword) { }
    public record TokenRequest(String token) { }
    public record ConsentRequest(String version) { }
    public record PasswordConfirmRequest(String password) { }
    private record Window(long startedAt, int count) { }
}
