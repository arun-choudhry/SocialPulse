package com.socialpulse.main.mail;

import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/** Standard SMTP mailer for email verification and password reset links. */
@Service
public class EmailService {
    private static final Logger log = LoggerFactory.getLogger(EmailService.class);
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final String smtpHost;
    private final String smtpUsername;
    private final String smtpPassword;
    private final String fromAddress;
    private final String publicAppUrl;

    public EmailService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${spring.mail.host:}") String smtpHost,
            @Value("${spring.mail.username:}") String smtpUsername,
            @Value("${spring.mail.password:}") String smtpPassword,
            @Value("${socialpulse.mail-from:}") String fromAddress,
            @Value("${socialpulse.public-app-url:https://socialpulse-hub.web.app}") String publicAppUrl) {
        this.mailSenderProvider = mailSenderProvider;
        this.smtpHost = clean(smtpHost);
        this.smtpUsername = clean(smtpUsername);
        this.smtpPassword = smtpPassword == null ? "" : smtpPassword;
        this.fromAddress = clean(fromAddress).isBlank() ? this.smtpUsername : clean(fromAddress);
        String trimmedUrl = clean(publicAppUrl);
        this.publicAppUrl = trimmedUrl.endsWith("/") ? trimmedUrl.substring(0, trimmedUrl.length() - 1) : trimmedUrl;
    }

    public boolean isConfigured() {
        return !smtpHost.isBlank()
                && !smtpUsername.isBlank()
                && !smtpPassword.isBlank()
                && !fromAddress.isBlank()
                && mailSenderProvider.getIfAvailable() != null;
    }

    public boolean sendVerificationEmail(String toEmail, String displayName, String token) {
        if (!isConfigured()) return false;
        String link = buildActionUrl("/verify-email", token);
        String safeName = escapeHtml(displayName == null || displayName.isBlank() ? "there" : displayName);
        String html = buildHtml(
                "Verify your SocialPulse email",
                "Hi " + safeName + ",",
                "Please confirm your email address to complete your SocialPulse account setup and keep account recovery working.",
                "Verify Email",
                link,
                "This link expires in 24 hours. If you did not create a SocialPulse account, you can safely ignore this email.");
        return sendHtml(toEmail, "Verify your SocialPulse email", html);
    }

    public boolean sendPasswordResetEmail(String toEmail, String displayName, String token) {
        if (!isConfigured()) return false;
        String link = buildActionUrl("/reset-password", token);
        String safeName = escapeHtml(displayName == null || displayName.isBlank() ? "there" : displayName);
        String html = buildHtml(
                "Reset your SocialPulse password",
                "Hi " + safeName + ",",
                "We received a request to reset the password for your SocialPulse account.",
                "Reset Password",
                link,
                "This link expires in 1 hour and can only be used once. If you did not request a password reset, you can safely ignore this email.");
        return sendHtml(toEmail, "Reset your SocialPulse password", html);
    }

    String buildActionUrl(String path, String token) {
        String encoded = URLEncoder.encode(token == null ? "" : token, StandardCharsets.UTF_8);
        return publicAppUrl + path + "?token=" + encoded;
    }

    private boolean sendHtml(String toEmail, String subject, String htmlBody) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null) return false;
        try {
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, "UTF-8");
            helper.setFrom(fromAddress);
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlBody, true);
            sender.send(message);
            return true;
        } catch (Exception error) {
            log.warn("SMTP send failed ({}): {}", error.getClass().getSimpleName(), error.getMessage());
            return false;
        }
    }

    static String buildHtml(String heading, String greeting, String intro, String buttonLabel, String link, String footnote) {
        String safeLink = escapeHtml(link);
        return "<!doctype html><html><body style=\"font-family:system-ui,-apple-system,sans-serif;background:#f5f5fa;padding:28px;color:#1d1b28;\">"
                + "<div style=\"max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e6e4ef;border-radius:14px;padding:28px;\">"
                + "<div style=\"font-size:20px;font-weight:800;color:#1d1b28;margin-bottom:18px;\">social<span style=\"color:#6d4aff;\">pulse</span>.</div>"
                + "<h1 style=\"font-size:20px;margin:0 0 12px;\">" + escapeHtml(heading) + "</h1>"
                + "<p style=\"font-size:15px;line-height:1.5;margin:0 0 10px;\">" + greeting + "</p>"
                + "<p style=\"font-size:15px;line-height:1.55;color:#4e4b5e;margin:0 0 22px;\">" + escapeHtml(intro) + "</p>"
                + "<a href=\"" + safeLink + "\" style=\"display:inline-block;background:#6d4aff;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;\">"
                + escapeHtml(buttonLabel) + "</a>"
                + "<p style=\"font-size:12px;color:#6c6a7d;margin:22px 0 6px;word-break:break-all;\">Or paste this link in your browser:<br/>" + safeLink + "</p>"
                + "<p style=\"font-size:12px;color:#6c6a7d;margin:14px 0 0;border-top:1px solid #e6e4ef;padding-top:14px;\">" + escapeHtml(footnote) + "</p>"
                + "</div></body></html>";
    }

    static String escapeHtml(String input) {
        if (input == null) return "";
        return input
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    private static String clean(String value) {
        return value == null ? "" : value.trim();
    }
}
