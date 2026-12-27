# SocialPulse — Commercial Launch Readiness & Deployment Guide

> **Safety Note:** No production infrastructure, databases, or Firebase security rules were modified or deployed during this transformation. All changes live on the `commercial-transformation` Git branch.

---

## 1. Architecture Summary

| Layer | Technology | Location |
|---|---|---|
| Frontend SPA | React 19 + Vite 8 (lazy code-splitting) | `frontend/` → built to `src/main/resources/static/` |
| Hosting | Firebase Hosting (`mysocialpulse`) | `firebase.json` (with security headers, SPA rewrites & 301 redirects from old sites) |
| Backend API | Spring Boot 3.3.4 (Java 17+ / Docker non-root) | `src/main/java/com/socialpulse/main/` |
| Database | Turso (libSQL over HTTPS) | Auto-migrated via `CloudSchemaInitializer.java` |
| Media Storage | Cloudinary (server-signed uploads) | `CloudinaryStorageService.java` |
| Legacy Backup Rules | Hardened deny-by-default rules (not deployed) | `firestore.rules`, `storage.rules` |

---

## 2. Environment Variables Checklist

### Backend (Render / Container Host — NEVER in React frontend)
| Variable | Purpose |
|---|---|
| `TURSO_DATABASE_URL` | `libsql://...` database URL |
| `TURSO_AUTH_TOKEN` | Turso database auth token |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name (move out of `render.yaml` literal if switching accounts) |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `SOCIALPULSE_ALLOWED_ORIGINS` | `https://mysocialpulse.web.app,https://socialpulse-hub.web.app,https://your-custom-domain.com` |
| `SOCIALPULSE_ADMIN_EMAILS` | Comma-separated allowlist of verified admin login emails |
| `SOCIALPULSE_MAIL_CONFIGURED` | Set to `true` only once outbound SMTP/Resend/Postmark email sending is wired |

### Frontend (`frontend/.env.local` — public build-time only)
| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Public HTTPS URL of your Spring Boot API |

> **Cleanup Tip:** Remove legacy unused `VITE_FIREBASE_*` and `VITE_CLOUDINARY_*` keys from your local `frontend/.env.local` when convenient.

---

## 3. Staging Verification & Deployment Steps

1. **Review & merge branch** after approving all changes:
   ```powershell
   git checkout main
   git merge commercial-transformation
   ```
2. **Run backend tests:**
   ```powershell
   .\mvnw.cmd test
   ```
3. **Run frontend tests & production build:**
   ```powershell
   cd frontend
   npm ci
   npm test
   npm run build
   cd ..
   ```
4. **Deploy backend API (Render)** — confirm `/api/auth/health` returns `{"status":"ok"}`. Turso schema upgrades run idempotently on startup (`CloudSchemaInitializer`).
5. **Deploy frontend (Firebase Hosting):**
   ```powershell
   firebase deploy --only hosting:mysocialpulse,hosting:socialpulse-hub,hosting:default
   ```
6. **Optional (only if reusing legacy Firebase backup project):** Test `firestore.rules` and `storage.rules` in the **Firebase Emulator Suite** before any production publish.

---

## 4. Custom Domain Setup

1. In **Firebase Console → Hosting → Add custom domain**, add your domain (e.g., `socialpulse.in`).
2. Add the DNS `A` and `TXT` verification records provided by Firebase at your registrar.
3. Update `SOCIALPULSE_ALLOWED_ORIGINS` on Render to include `https://socialpulse.in`.
4. Update canonical URL & Open Graph URLs in `frontend/index.html`, `frontend/public/robots.txt`, and `frontend/public/sitemap.xml`.

---

## 5. Monitoring, Backups & Budget Alerts

- **Uptime & health monitoring:** Configure UptimeRobot / Better Stack to ping `GET /api/auth/health` every 5 minutes (also reduces cold starts on hosted containers).
- **Render plan upgrade:** Free-tier web services sleep on inactivity; upgrade to a paid always-on instance before commercial traffic.
- **Error tracking:** Integrate Sentry (both React frontend and Spring Boot) before public launch.
- **Database backups:** Enable Turso Point-in-Time Recovery (PITR) or scheduled `turso db dump` exports to encrypted cloud storage; test restore quarterly.
- **Media backups:** Track Cloudinary credit usage monthly; consider automated backup/retention policy for deleted account media.
- **Budget alerts:** Set alerts in Google Cloud Billing (Firebase), Render, Turso, and Cloudinary at 50%, 80%, and 100% of monthly spend thresholds.

---

## 6. Indian Legal & Regulatory Readiness Checklist

This codebase now includes UI routes and backend support for key requirements, **subject to final legal counsel review**:

- [x] **Privacy Policy (`/privacy`)** — plain-language disclosures for DPDP Act, 2023.
- [x] **Terms & Conditions (`/terms`)** — eligibility, acceptable use, content license, Indian governing law.
- [x] **Community Guidelines (`/guidelines`)** — safety standards and reporting workflow.
- [x] **Grievance Redressal (`/grievance`)** — working backend submission (`POST /api/grievances`) with tracking reference ID & admin review queue.
- [x] **Explicit Consent Tracking** — registration checkbox + server-side `consent_version` / `consented_at`.
- [x] **Data Portability & Erasure** — Settings → Export JSON & permanent password-confirmed Account Deletion (`DELETE /api/auth/account`).
- [ ] **Action required before launch:** Publish the real **Grievance Officer name, Indian postal address, and official email** in `LegalPages.jsx`.
- [ ] **Action required before launch:** Implement **verifiable parental consent** workflow if allowing users under 18 (DPDP Act, 2023 Section 9).
- [ ] **Action required before launch:** Wire **outbound SMTP/transactional email** (e.g., Resend/SES/Postmark) so password reset and email verification links actually deliver, and flip `SOCIALPULSE_MAIL_CONFIGURED=true`.
- [ ] **Action required before launch:** Add **automated Cloudinary asset cleanup** when posts/accounts are deleted so erased media doesn't linger in Cloudinary.
- [ ] **Action required before launch:** Add **TURN relay credentials** (e.g., Metered/Coturn) for reliable WebRTC calls across strict mobile/corporate NATs.
