# CampusDrive

## 1. Project Overview
- **Project Name:** CampusDrive
- **Student Name:** Deepanshu Rawal
- **Roll Number:** `2500320100422`
- **Section:** `CSE 15`
- **Problem Chosen:** Problem 3 — CampusDrive (Multi-Tenant SaaS File Vault)
- **Summary:** Multi-tenant SaaS file vault with quotas, versioning, expiring links, and cloud object storage.

---

## 2. System Parameters
All required parameters are stored in a single configuration file: [`config/system_parameters.json`](./config/system_parameters.json).

| Parameter | Value | Config Key |
| --- | --- | --- |
| Quota per tenant | `15 MB` (`15728640` bytes) | `quota_per_tenant_mb` / `quota_per_tenant_bytes` |
| Share-link expiry | `10 minutes` | `share_link_expiry_minutes` |
| Versions kept | `3` (older auto-deleted; quota counts all stored versions) | `max_versions_kept` |
| Allowed file types | `PDF`, `PNG`, `JPG`, `DOCX` (anything else rejected) | `allowed_extensions` / `allowed_mime_types` |

---

## 3. Technical Architecture
![CampusDrive Architecture](./docs/architecture.svg)

*(Source diagram: [`docs/architecture.svg`](./docs/architecture.svg) · Mermaid source: [`docs/architecture.md`](./docs/architecture.md))*

| Layer | Technology & Platform | Service Model | Why Chosen |
| --- | --- | --- | --- |
| **Application (Overall)** | CampusDrive multi-tenant vault | **SaaS** | Multiple ABES clubs/departments (tenants) share one deployment with strict data isolation and per-tenant quotas. |
| **Frontend (UI)** | React (Vite) on **Vercel Hobby** | **PaaS** | Zero server management, automatic HTTPS, global CDN, instant Git-based deploys. |
| **Backend (API)** | Node.js (Express) / FastAPI on **Render Free** | **PaaS** | Stateless REST API; no local disk persistence (ephemeral container restarts lose zero data). |
| **Database** | **Supabase Postgres** | **PaaS (DBaaS)** | Managed relational DB for tenants, users, file metadata, version history, share links, and activity logs. |
| **Object Storage** | **Supabase Storage** (private bucket) | **Cloud Object Storage (SaaS/PaaS storage service)** | Real durable object storage keyed by `{tenant_id}/...`; avoids losing files on PaaS container restarts. |
| **Optional AI Bonus** | Hugging Face Inference API | **SaaS / Managed API** | Free, card-free API to generate tags/summaries for uploaded PDFs (if enabled). |

**Deployment Model:** Public Cloud · **Stateless Design:** Sessions use signed JWTs and all files/metadata live in Supabase Storage and Supabase Postgres—never in server memory or local disk.

---

## 4. Proof of Zero Cost
| Service | Plan / Free Tier Used | Cost |
| --- | --- | --- |
| GitHub | Public repository (Free) | `$0` |
| Vercel | Hobby Free (100 GB bandwidth / month) | `$0` |
| Render | Free Web Service (750 instance hrs/month) | `$0` |
| Supabase | Free Tier (500 MB Postgres, 1 GB Storage, 5 GB egress) | `$0` |
| Hugging Face *(optional)* | Free Inference API (no card) | `$0` |

**Confirmation:** No credit or debit card was entered on any platform, and no paid or pay-as-you-go plan or trial was started.

---

## 5. Scaling to 800 Users
If all 800 students use CampusDrive simultaneously:
1. **What fails first:**
   - **Render Free single instance** (cold-start wake latency ~1 min after 15 min idle, limited CPU/RAM under concurrent file upload/proxy streaming).
   - **Database connection limits** on Supabase Free Postgres if each API request opens a new connection without pooling.
   - **Egress / bandwidth limits** (Supabase 5 GB free egress) if many large PDFs/DOCX files are downloaded repeatedly.
2. **How elasticity handles it:**
   - **Horizontal scaling / serverless compute:** Deploy the stateless backend across multiple instances behind a load balancer (or move to serverless functions) so traffic spreads evenly—safe because zero state lives on local disk.
   - **Direct object storage transfers:** Use short-lived **pre-signed upload/download URLs** so file bytes flow directly between browsers and cloud object storage instead of bottlenecking the API server.
   - **Connection pooling + caching:** Use PgBouncer/transaction pooling for Postgres and CDN caching for read-heavy assets.
   - **Rate limiting & deduplication:** Per-tenant rate limiting prevents noisy-neighbor abuse, and SHA-256 deduplication reduces redundant storage and transfer.

---

## 6. Setup and API

### Local Setup
```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/campusdrive.git
cd campusdrive

# 2. Copy environment variable template and fill in values locally (never commit .env)
cp .env.example .env

# 3. Create database tables in Supabase SQL Editor using backend/db/schema.sql
#    and create a PRIVATE Supabase Storage bucket named: campusdrive-files

# 4. Run backend (http://localhost:8000)
cd backend
npm install
npm start

# 5. Run frontend (http://localhost:5173) in a second terminal
cd frontend
npm install
npm run dev
```

### Environment Variables (from `.env.example`)
Only variable names are committed; actual values live in platform dashboards:
- `PORT`
- `ROLL_NO`
- `GIT_COMMIT`
- `JWT_SECRET`
- `CORS_ALLOWED_ORIGIN`
- `DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET`
- `HF_API_TOKEN` *(optional AI bonus)*
- `VITE_API_BASE_URL` *(frontend)*

### REST API Endpoints
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ "roll_no", "problem": 3, "commit" }` matching deployed repo commit |
| `POST` | `/api/auth/signup` | Public | Create a new tenant (user becomes `owner`) and return invite code |
| `POST` | `/api/auth/join` | Public | Join an existing tenant using invite code (`member` role) |
| `POST` | `/api/auth/login` | Public | Authenticate user and issue JWT containing `user_id`, `tenant_id`, `role` |
| `POST` | `/api/files` | JWT | Upload file (validates type & 15 MB quota, versions existing name, keeps latest 3) |
| `GET` | `/api/files` | JWT | List files belonging strictly to the caller's tenant |
| `GET` | `/api/files/{id}/download` | JWT | Download a tenant-scoped file (blocks cross-tenant access) |
| `GET` | `/api/files/{id}/versions` | JWT | List up to 3 stored versions of a file |
| `POST` | `/api/files/{id}/restore/{version}` | JWT | Restore an older version as current |
| `DELETE` | `/api/files/{id}` | JWT | Delete file and immediately free tenant quota |
| `POST` | `/api/files/{id}/share` | JWT | Create a share link expiring in 10 minutes |
| `GET` | `/s/{token}` | Public | Download shared file; returns HTTP `410` or `403` after 10 minutes |
| `GET` | `/api/tenants/{id}/usage` | JWT | Return used bytes, remaining bytes, quota limit (enforces tenant isolation) |
| `GET` | `/api/tenants/{id}/activity` | JWT | Activity log (`upload`, `download`, `share`, `restore`, `delete`) with user & time |

---

## 7. Important Links
- **Live Demo (Frontend):** `https://REPLACE_WITH_VERCEL_URL`
- **Backend `/health`:** `https://REPLACE_WITH_RENDER_URL/health`
- **GitHub Repository:** `https://github.com/REPLACE_WITH_USERNAME/campusdrive`
- **Demo Video (2–3 min):** `https://REPLACE_WITH_YOUTUBE_OR_DRIVE_LINK`

---

## 8. Declaration
I declare that this project is my own individual work completed within the 48-hour hackathon window, and I can explain every file and make live changes during the viva.

- **AI Tools Used:** Antigravity (Gemini) — used for planning, architecture diagram template, README structure, and development assistance. *(Update this line with any other AI tools you use.)*
