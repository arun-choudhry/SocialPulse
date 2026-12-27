package com.socialpulse.main.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.socialpulse.main.admin.AuditLogService;
import com.socialpulse.main.cloud.TursoClient;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class AuthServiceTest {
    @Test
    void validatesAdminAllowlistStrictly() {
        TursoClient turso = new NoopTurso();
        AuditLogService audit = new AuditLogService(turso, new ObjectMapper());
        AuthService service = new AuthService(turso, audit, "admin@socialpulse.in, OPS@socialpulse.in", false);

        assertTrue(service.isAdminEmail("admin@socialpulse.in"));
        assertTrue(service.isAdminEmail("ADMIN@SOCIALPULSE.IN"));
        assertTrue(service.isAdminEmail("ops@socialpulse.in"));
        assertFalse(service.isAdminEmail("attacker@evil.com"));
        assertFalse(service.isAdminEmail(""));
    }

    @Test
    void rejectsWeakPasswords() {
        assertThrows(AuthService.AuthException.class, () -> AuthService.validatePassword("short1!"));
        assertThrows(AuthService.AuthException.class, () -> AuthService.validatePassword("alllowercase123!"));
        assertThrows(AuthService.AuthException.class, () -> AuthService.validatePassword("NoNumbersHere!"));
        assertThrows(AuthService.AuthException.class, () -> AuthService.validatePassword("NoSymbolsHere123"));
        assertDoesNotThrow(() -> AuthService.validatePassword("StrongPass#2026"));
    }

    @Test
    void blocksSuspendedUserSessionAndRevokesSessions() {
        SuspendedUserTurso turso = new SuspendedUserTurso();
        AuditLogService audit = new AuditLogService(turso, new ObjectMapper());
        AuthService service = new AuthService(turso, audit, "", false);

        String validLookingToken = "a".repeat(48);
        AuthService.AuthException ex = assertThrows(
                AuthService.AuthException.class,
                () -> service.currentUser("Bearer " + validLookingToken));
        assertEquals(403, ex.status());
        assertTrue(turso.deletedSessions);
    }

    @Test
    void validatesUsernameAvailabilityAgainstExistingProfiles() {
        ExistingUsernameTurso turso = new ExistingUsernameTurso("aarav_m");
        AuditLogService audit = new AuditLogService(turso, new ObjectMapper());
        AuthService service = new AuthService(turso, audit, "", false);

        Map<String, Object> taken = service.checkUsernameAvailability("@Aarav_M");
        assertEquals(false, taken.get("available"));
        assertEquals("aarav_m", taken.get("normalized"));

        Map<String, Object> free = service.checkUsernameAvailability("new_member_26");
        assertEquals(true, free.get("available"));
        assertEquals("new_member_26", free.get("normalized"));

        Map<String, Object> invalid = service.checkUsernameAvailability("a!");
        assertEquals(false, invalid.get("available"));

        AuthService.AuthException dupEx = assertThrows(
                AuthService.AuthException.class,
                () -> service.register("new@example.com", "StrongPass#2026", "New User", "aarav_m", true, "2026-12"));
        assertEquals(409, dupEx.status());

        AuthService.AuthException badEx = assertThrows(
                AuthService.AuthException.class,
                () -> service.register("new@example.com", "StrongPass#2026", "New User", "x", true, "2026-12"));
        assertEquals(400, badEx.status());
    }

    static class NoopTurso extends TursoClient {
        NoopTurso() { super(new ObjectMapper(), "https://example.turso.io", "test-token"); }
        @Override public List<Map<String, Object>> query(String sql, Object... args) { return List.of(); }
    }

    static class ExistingUsernameTurso extends TursoClient {
        private final String existing;
        ExistingUsernameTurso(String existing) { super(new ObjectMapper(), "https://example.turso.io", "test-token"); this.existing = existing; }
        @Override public List<Map<String, Object>> query(String sql, Object... args) {
            if (sql.contains("collection_path = 'profiles'") && args.length > 0 && existing.equals(String.valueOf(args[0]))) {
                return List.of(Map.of("doc_id", "u-existing"));
            }
            return List.of();
        }
    }

    static class SuspendedUserTurso extends TursoClient {
        boolean deletedSessions = false;
        SuspendedUserTurso() { super(new ObjectMapper(), "https://example.turso.io", "test-token"); }
        @Override public List<Map<String, Object>> query(String sql, Object... args) {
            if (sql.startsWith("DELETE FROM auth_sessions")) { deletedSessions = true; return List.of(); }
            if (sql.contains("FROM auth_sessions s JOIN users u")) {
                return List.of(Map.of(
                        "id", "u-1", "email", "banned@example.com", "display_name", "Banned",
                        "created_at", 1L, "email_verified", 1L, "suspended", 1L,
                        "suspended_reason", "Spam", "warning_count", 2L, "last_seen_at", 1L
                ));
            }
            return List.of();
        }
    }
}
