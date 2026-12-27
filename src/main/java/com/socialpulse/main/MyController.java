package com.socialpulse.main;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Forwards SPA deep-link routes to index.html while leaving /api/** and static assets untouched. */
@Controller
public class MyController {
    @GetMapping({
            "/",
            "/login", "/Login",
            "/register", "/signup", "/Signup",
            "/forgot-password", "/reset-password", "/verify-email",
            "/feed", "/reels", "/friends", "/followers", "/following", "/people", "/messages", "/calls",
            "/saved", "/profile", "/profile/{id}", "/notifications",
            "/search", "/settings", "/privacy-settings",
            "/privacy", "/terms", "/guidelines", "/support", "/grievance",
            "/admin", "/admin/{section}"
    })
    public String app() {
        return "forward:/index.html";
    }
}
