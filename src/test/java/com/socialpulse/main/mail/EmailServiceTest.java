package com.socialpulse.main.mail;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.mail.javamail.JavaMailSender;

import static org.junit.jupiter.api.Assertions.*;

class EmailServiceTest {
    @Test
    void reportsUnconfiguredWhenSmtpValuesAreMissing() {
        DefaultListableBeanFactory factory = new DefaultListableBeanFactory();
        EmailService service = new EmailService(
                factory.getBeanProvider(JavaMailSender.class),
                "", "", "", "", "https://socialpulse-hub.web.app/");
        assertFalse(service.isConfigured());
        assertFalse(service.sendVerificationEmail("u@example.com", "Aarav", "tok123"));
        assertFalse(service.sendPasswordResetEmail("u@example.com", "Aarav", "tok123"));
    }

    @Test
    void buildsEncodedActionUrlsAndEscapesHtml() {
        DefaultListableBeanFactory factory = new DefaultListableBeanFactory();
        EmailService service = new EmailService(
                factory.getBeanProvider(JavaMailSender.class),
                "smtp.gmail.com", "me@gmail.com", "pass", "me@gmail.com", "https://socialpulse-hub.web.app/");
        String url = service.buildActionUrl("/verify-email", "abc+123=xyz");
        assertEquals("https://socialpulse-hub.web.app/verify-email?token=abc%2B123%3Dxyz", url);

        String escaped = EmailService.escapeHtml("<script>alert(\"x\")</script>");
        assertFalse(escaped.contains("<script>"));
        assertTrue(escaped.contains("&lt;script&gt;"));

        String html = EmailService.buildHtml("Verify", "Hi Aarav,", "Click below", "Verify Email", url, "Expires in 24h");
        assertTrue(html.contains("social<span style=\"color:#6d4aff;\">pulse</span>."));
        assertTrue(html.contains(url));
    }

    @Test
    void detectsBrevoConfigAndParsesSenderHeader() {
        DefaultListableBeanFactory factory = new DefaultListableBeanFactory();
        EmailService service = new EmailService(
                factory.getBeanProvider(JavaMailSender.class),
                "", "", "", "SocialPulse <noreply@example.com>", "https://socialpulse-hub.web.app", "xkeysib-test");
        assertTrue(service.isBrevoConfigured());
        assertTrue(service.isConfigured());
        assertFalse(service.isSmtpConfigured());
        assertEquals("noreply@example.com", EmailService.parseSenderEmail("SocialPulse <noreply@example.com>"));
        assertEquals("SocialPulse", EmailService.parseSenderName("SocialPulse <noreply@example.com>"));
        assertEquals("me@gmail.com", EmailService.parseSenderEmail("me@gmail.com"));
        assertEquals("SocialPulse", EmailService.parseSenderName("me@gmail.com"));
    }
}
