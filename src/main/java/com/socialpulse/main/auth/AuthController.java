package com.socialpulse.main.auth;

import com.socialpulse.main.cloud.TursoClient;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService auth;
    private final ConcurrentHashMap<String, Window> attempts = new ConcurrentHashMap<>();

    public AuthController(AuthService auth) { this.auth = auth; }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("register:" + clientKey(httpRequest));
        AuthService.AuthResult result = auth.register(request.email(), request.password(), request.displayName());
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PostMapping("/login")
    public AuthService.AuthResult login(@RequestBody LoginRequest request, HttpServletRequest httpRequest) {
        applyRateLimit("login:" + clientKey(httpRequest));
        return auth.login(request.email(), request.password());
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

    @PostMapping("/logout")
    public Map<String, Boolean> logout(@RequestHeader(value = "Authorization", required = false) String authorization) {
        auth.logout(authorization);
        return Map.of("ok", true);
    }

    @GetMapping("/health")
    public Map<String, String> health() { return Map.of("status", "ok"); }

    private String clientKey(HttpServletRequest request) {
        // Render/proxy deployments should set trusted forwarded-header handling before relying on X-Forwarded-For.
        return request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
    }

    private void applyRateLimit(String key) {
        long now = System.currentTimeMillis();
        Window updated = attempts.compute(key, (ignored, current) -> current == null || now - current.startedAt() >= 60_000
                ? new Window(now, 1) : new Window(current.startedAt(), current.count() + 1));
        if (updated.count() > 12) throw new AuthService.AuthException(429, "Too many attempts. Wait a minute and try again.");
        if (attempts.size() > 10_000) attempts.entrySet().removeIf(entry -> now - entry.getValue().startedAt() > 120_000);
    }

    public record RegisterRequest(String email, String password, String displayName) { }
    public record LoginRequest(String email, String password) { }
    public record ProfileRequest(String displayName) { }
    private record Window(long startedAt, int count) { }
}
