# OneFris DataLab — Production Architecture, Deployment & Operations Guide

**Company:** OneFris Data Solutions  
**Tagline:** Transforming Data into Intelligence.  
**Stage:** Development Stage 7 (Enterprise Deployment, Commercialization, Security & Launch Readiness)

---

## 1. Architecture Overview

OneFris DataLab combines a client-first analytical workspace with a multi-tenant Express + Node.js platform backend:

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Leaflet/GIS, native PDF/DOCX/XLSX/PPTX export engines.
- **Local Workspace Storage:** IndexedDB stores datasets, cleaning pipelines, statistical analyses, M&E indicators, dashboards, and reports locally for responsive, offline-capable analytics.
- **Multi-Tenant Platform Backend (`server.ts`, `server/platformStore.ts`, `server/platformRoutes.ts`):**
  - Handles authentication (`scrypt` salted hashes + timing-safe compare), HMAC-SHA256 Bearer sessions, 9-role RBAC, tenant isolation on every org route, server-side AI quota metering, plan limits, support tickets, announcements, enquiries, and atomic backups.
- **AI Integration:** Server-side Gemini Interactions API proxy (`/api/ai/*`); `GEMINI_API_KEY` stays strictly server-side.

---

## 2. Database & Storage Structure

| Layer | Location | Purpose | Production Scaling Path |
| --- | --- | --- | --- |
| Multi-tenant platform state | `server/data/platform-store.json` | Users, orgs, memberships, teams, resource registry, plans, invoices, AI usage ledger, tickets, enquiries, announcements, audit logs | Managed PostgreSQL / Cloud SQL or Firestore |
| Snapshots / backups | `server/data/backups/*.json` | Admin-created backups with strict path confinement | Cloud object storage bucket |
| Analytical workspace | Browser IndexedDB | Uploaded datasets, statistical runs, M&E frameworks, reports, dashboards | Optional encrypted cloud sync |

---

## 3. Environment Variables

Configure via host secrets (never commit live values; see `.env.example`):

- `GEMINI_API_KEY` — Server-side AI analyst & decision support key.
- `APP_URL` — Public canonical URL.
- `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` — Optional server-managed Super Admin credentials (when unset, the one-time **First-Run Admin Setup** form locks permanently after first use).
- `PAYCHANGU_SECRET_KEY` — Optional PayChangu (MWK) merchant secret key.
- `STRIPE_SECRET_KEY` — Optional Stripe merchant secret key.
- `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` — Optional transactional email credentials.

When payment merchant keys are absent, paid subscription requests return HTTP `503` (`PAYMENT_GATEWAY_NOT_CONFIGURED`) and log a `pending_gateway` invoice without simulating payment.

---

## 4. Roles & Subscription Plans

- **9-Role RBAC:** `super_admin`, `org_admin`, `org_manager`, `data_analyst`, `me_officer`, `researcher`, `project_manager`, `report_viewer`, `read_only`.
- **Configurable Plans (MWK/USD/EUR/GBP):** Free Starter, Professional, Research & M&E, Institutional, Enterprise — editable live from **Super Admin → Live Plan Pricing Editor**.

---

## 5. Free & Paid Hosting Options

- **Zero-cost preview sharing:** Share the AI Studio preview link directly.
- **No-card container hosting:** Deploy `server.ts` to Render's free Web Service (pair with a free managed PostgreSQL database such as Neon/Supabase so platform records persist across restarts).
- **Frontend-only static hosting:** Deploy the built client to Vercel or Netlify (local browser analytics work offline; backend AI/platform routes require a Node host).
- **Cloud Run / Production:** Build with `npm run build`, start with `npm start`, attach persistent storage or migrate `server/platformStore.ts` to a managed database before multi-instance autoscaling.

---

## 6. Security Safeguards & Launch Checklist

### Safeguards
- Salted `scrypt` password hashing with timing-safe verification.
- HMAC-signed Bearer session tokens held strictly in browser memory (never in `localStorage`/`sessionStorage`).
- Server-side tenant membership and role checks on every organization endpoint.
- Path confinement inside `server/data/backups` for backup creation and restore.
- Protective HTTP headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).
- Honest fail-closed payment gateway handling (`503` until live keys are configured).

### Launch Checklist
- [ ] Claim First-Run Super Admin or set `SUPER_ADMIN_EMAIL` & `SUPER_ADMIN_PASSWORD`.
- [ ] Set `GEMINI_API_KEY` for AI Analyst & Decision Support.
- [ ] Move `server/data/platform-store.json` to managed PostgreSQL/Firestore for multi-instance durability.
- [ ] Configure `PAYCHANGU_SECRET_KEY` and/or `STRIPE_SECRET_KEY` and verify sandbox webhooks.
- [ ] Configure `SMTP_*` credentials for transactional email delivery.
- [ ] Complete legal review of Privacy Policy & Terms of Service for target jurisdictions.
- [ ] Run automated tenant-isolation verification on staging before onboarding customers.
