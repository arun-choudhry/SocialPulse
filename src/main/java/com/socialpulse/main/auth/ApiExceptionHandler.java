package com.socialpulse.main.auth;

import com.socialpulse.main.cloud.TursoClient;
import com.socialpulse.main.cloud.CloudinaryStorageService;
import com.socialpulse.main.data.DocumentStore;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(AuthService.AuthException.class)
    public ResponseEntity<Map<String, String>> auth(AuthService.AuthException error) {
        return ResponseEntity.status(error.status()).body(Map.of("message", error.getMessage()));
    }

    @ExceptionHandler(TursoClient.TursoUnavailableException.class)
    public ResponseEntity<Map<String, String>> database(TursoClient.TursoUnavailableException error) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", error.getMessage()));
    }

    @ExceptionHandler(DocumentStore.DocumentException.class)
    public ResponseEntity<Map<String, String>> document(DocumentStore.DocumentException error) {
        return ResponseEntity.status(error.status()).body(Map.of("message", error.getMessage()));
    }

    @ExceptionHandler(CloudinaryStorageService.StorageException.class)
    public ResponseEntity<Map<String, String>> media(CloudinaryStorageService.StorageException error) {
        return ResponseEntity.status(error.status()).body(Map.of("message", error.getMessage()));
    }
}
