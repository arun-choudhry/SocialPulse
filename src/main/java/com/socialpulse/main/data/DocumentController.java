package com.socialpulse.main.data;

import com.socialpulse.main.auth.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/data")
public class DocumentController {
    private final AuthService auth;
    private final DocumentStore store;

    public DocumentController(AuthService auth, DocumentStore store) {
        this.auth = auth;
        this.store = store;
    }

    @PostMapping("/query")
    public Map<String, Object> query(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody QueryBody body) {
        AuthService.User user = auth.currentUser(authorization);
        List<DocumentStore.Document> docs = store.query(body.collectionPath(), body.query(), user);
        return Map.of("docs", docs);
    }

    @GetMapping("/doc")
    public Map<String, Object> get(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String path) {
        AuthService.User user = auth.currentUser(authorization);
        DocumentStore.Document document = store.get(path, user);
        return Map.of("document", document == null ? Map.of("exists", false) : Map.of("exists", true, "id", document.id(), "data", document.data()));
    }

    @PostMapping("/doc")
    public ResponseEntity<?> create(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        DocumentStore.Document document = store.create(body.collectionPath(), body.data(), user);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("document", document));
    }

    @PutMapping("/doc")
    public Map<String, Object> set(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        return Map.of("document", store.set(body.path(), body.data(), Boolean.TRUE.equals(body.merge()), user));
    }

    @PatchMapping("/doc")
    public Map<String, Object> update(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody WriteBody body) {
        AuthService.User user = auth.currentUser(authorization);
        return Map.of("document", store.set(body.path(), body.data(), true, user));
    }

    @DeleteMapping("/doc")
    public Map<String, Boolean> delete(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String path) {
        AuthService.User user = auth.currentUser(authorization);
        store.delete(path, user);
        return Map.of("ok", true);
    }

    @GetMapping("/count")
    public Map<String, Long> count(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestParam String collectionPath) {
        AuthService.User user = auth.currentUser(authorization);
        return Map.of("count", store.count(collectionPath, user));
    }

    public record QueryBody(String collectionPath, DocumentStore.QueryRequest query) { }
    public record WriteBody(String collectionPath, String path, Map<String, Object> data, Boolean merge) { }
}
