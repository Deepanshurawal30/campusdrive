# CampusDrive — Fast-Track 48-Hour Checklist (Minimum Time Plan)

Every requirement from the PDF's **Hours 0–8**, **Hours 8–36**, **Hours 36–48**, and **After Submitting** checklists is preserved below, compressed into a **single focused ~4–6 hour sprint** while keeping clean, steady Git commits.

> **Golden Rules (never skip):**
> - Never enter a credit/debit card on any platform.
> - Commit **after every working milestone** (never one giant final commit).
> - Never push or redeploy **after hour 48** — `/health` commit must be before the deadline.
> - Do not store secrets in Git — only in Vercel/Render env vars (`.env.example` holds names only).

---

## Sprint 1 · Setup & Hello-World Deploy (PDF: Hours 0–8 → Target: ~45 min)
- [x] Read problem statement & put all 4 system parameters in [`config/system_parameters.json`](../config/system_parameters.json) (`15 MB`, `10 min`, `3 versions`, `PDF/PNG/JPG/DOCX`).
- [x] Draft architecture diagram ([`docs/architecture.svg`](./architecture.svg) + [`docs/architecture.md`](./architecture.md)).
- [ ] Export `docs/architecture.svg` to **PDF or PNG** (open in browser → Print → Save as PDF).
- [ ] Sign up with **college email** (NO card) on:
  - [ ] GitHub (create public repo `campusdrive`)
  - [ ] Supabase (create project → note `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, create **private** bucket `campusdrive-files`)
  - [ ] Render (free web service)
  - [ ] Vercel (Hobby free)
- [ ] Fill in your **Name, Roll No, Section** in `config/system_parameters.json` and `README.md`.
- [ ] Push initial commit (`chore: config, architecture diagram, README template, .env.example`).
- [ ] Deploy minimal backend with working `GET /health` returning:
  ```json
  { "roll_no": "YOUR_ROLL_NO", "problem": 3, "commit": "<short-git-sha>" }
  ```
- [ ] Verify `GET /health` live on Render before moving to Sprint 2.

---

## Sprint 2 · Must-Have Features in Order (PDF: Hours 8–36 → Target: ~2.5–3.5 hrs)
Build, test with page 1 parameter values, **commit**, and let Render/Vercel auto-redeploy after each block:

- [ ] **1. Auth & Tenant Signup** — `owner` creates tenant (gets invite code); `member` joins via invite code. Commit #2.
- [ ] **2. Tenant Isolation Middleware** — Every query/storage path strictly scoped to JWT `tenant_id` (changing an ID in URL/API returns `403`/`404`). Commit #3.
- [ ] **3. Object Storage Upload** — Upload/download via Supabase Storage bucket (zero files on Render disk). Reject non-`PDF/PNG/JPG/DOCX`. Commit #4.
- [ ] **4. Quota Meter** — `GET /api/tenants/{id}/usage` + exact-number rejection when crossing `15 MB` + immediate free on delete. Commit #5.
- [ ] **5. Versioning** — Re-uploading same filename creates new version; view & restore old versions; auto-delete beyond latest `3` versions; quota counts all stored versions. Commit #6.
- [ ] **6. Expiring Share Links** — `POST /api/files/{id}/share` + `GET /s/{token}` working for `10 min`, then returning `HTTP 410` (or `403`) with a clear message. Commit #7.
- [ ] **7. Activity Log** — Record `upload`, `download`, `share`, `restore`, `delete` with user & timestamp per tenant. Commit #8.
- [ ] **8. Clean Frontend UI** — Login/signup/join, quota meter bar, upload form, file list with version modal, share-link copy button, activity log tab, crisp error banners. Commit #9.

---

## Sprint 3 · Bonus, Edge Cases, README & Video (PDF: Hours 36–48 → Target: ~1–1.5 hrs)
*Only start bonuses after all 8 must-haves work end-to-end!*

- [ ] **Pick at least 2 Bonus Features (for 10/10 Innovation marks):**
  - [ ] **Deduplication** (SHA-256 hash — identical file stored once & counted once)
  - [ ] **Browser Previews** for PDFs and images (iframe / `<img>` via signed URL)
  - [ ] **Usage Chart** per tenant over time (Recharts / Chart.js)
  - [ ] *(Optional AI)* Auto-tags/summary for uploaded PDFs via free Hugging Face API
- [ ] **Edge-Case Self-Test:**
  - [ ] Upload `.exe` / `.txt` / `.zip` → rejected with clear message
  - [ ] Upload file crossing `15 MB` → rejected with exact used/remaining/needed numbers
  - [ ] Upload same filename 4 times → only latest 3 kept; quota matches stored versions
  - [ ] Restore v1 → works and logs `restore`
  - [ ] Open share link after `10 min` → returns `410` / `403` with clear message *(test by temporarily setting `share_link_expiry_minutes: 0.5`, then revert to `10`!)*
  - [ ] Try Tenant B accessing Tenant A's file ID & usage ID → blocked (`403`/`404`)
  - [ ] Delete file → quota freed immediately
  - [ ] Confirm **zero secrets** in repo (`git grep -i "service_role\|secret\|password"`)
- [ ] Update [`README.md`](../README.md) with live URLs, evaluator test login, and final API/setup commands.
- [ ] Record **2–3 min Demo Video** (unlisted YouTube or Google Drive with **Anyone with link can view**):
  1. Quick intro + problem & architecture (20s)
  2. Tenant signup + member join (20s)
  3. Upload + reject wrong type + quota bar + versioning/restore (45s)
  4. Tenant isolation check (20s)
  5. Expiring share link + activity log + bonus features (35s)
  6. Show live `GET /health` matching GitHub commit (15s)
- [ ] **Submit the Form early** (before hour 48): roll no, name, section, Problem 3, frontend URL, `/health` URL, GitHub URL, video link, architecture PNG/PDF, cloud services list, evaluator test login, AI tools used, declaration checkbox.

---

## After Submitting (Until Evaluation Ends)
- [ ] **Do NOT push or redeploy** after hour 48 (`/health` commit must be pre-deadline).
- [ ] Open your live app & Supabase **once a day for 7 days** so free tiers don't sleep/pause.
- [ ] **Viva prep (3 min):** Be ready to explain any file, explain the 800-user scaling section, and make one quick live change (e.g., changing `quota_per_tenant_mb` in `config/system_parameters.json`) and redeploy while they watch.
