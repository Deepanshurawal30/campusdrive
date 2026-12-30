# CampusDrive

## 1. Project Overview
- **Project Name:** CampusDrive
- **Name:** Deepanshu Rawal
- **Roll Number:** 2500320100422
- **Problem Chosen:** Problem 3 — CampusDrive (Multi-Tenant SaaS File Vault)
- **Summary:** Multi-tenant SaaS file vault with cloud storage, quotas, versioning, and expiring share links.

## 2. System Parameters
All system parameters are centralized in [`backend/src/config/systemParams.js`](backend/src/config/systemParams.js):

| Parameter | Value |
|---|---|
| Quota per tenant | `15 MB` (`15 * 1024 * 1024` bytes) |
| Share-link expiry | `10 minutes` |
| Versions kept | `3` (older versions pruned automatically) |
| Allowed file types | `PDF`, `PNG`, `JPG`, `DOCX` (all others rejected) |

## 3. Technical Architecture

```mermaid
flowchart LR
    U[Student Browser] -->|HTTPS / Static SPA| FE[React + Vite on Vercel]
    FE -->|REST API + JWT| BE[Node.js + Express on Render]
    BE -->|Mongoose ODM| DB[(MongoDB Atlas M0)]
    BE -->|Upload / Stream / Delete| OS[Cloudinary Object Storage]
    U -->|GET /s/:token| BE
```

| Layer | Platform | Service Model | Why |
|---|---|---|---|
| **Frontend (UI)** | Vercel (Hobby) | **PaaS / Static Edge** | Zero-config Vite React builds, global CDN, automatic HTTPS, no server management. |
| **Backend (API)** | Render (Free Web Service) | **PaaS** | Managed Node.js runtime with environment-variable config and stateless scaling; no OS/VM patching needed. |
| **Database** | MongoDB Atlas (M0 Free) | **DBaaS (PaaS/SaaS)** | Managed multi-tenant metadata (tenants, users, file versions, share links, activity logs) with persistent storage. |
| **Object Storage** | Cloudinary (Free Tier) | **SaaS / Cloud Storage** | Durable off-instance blob storage so files survive Render restarts and redeploys. |

The application itself is delivered to ABES clubs and departments as **SaaS** (multi-tenant shared deployment with strict tenant isolation).

## 4. Proof of Zero Cost
- **Vercel Hobby:** Free plan (100 GB bandwidth/month).
- **Render Free:** Free web service (750 instance hours/month).
- **MongoDB Atlas M0:** Free forever cluster (512 MB storage).
- **Cloudinary Free:** Free plan (25 credits/month).
- **GitHub:** Public repository on free account.
- **Confirmation:** No credit or debit card was entered on any platform, and no paid or pay-as-you-go plan was started.

## 5. Scaling to 800 Users
If all 800 CSE students use CampusDrive simultaneously:
- **What fails first:**
  1. **Render Free single-instance CPU/memory & cold start:** A single 512 MB RAM instance handling concurrent `multer` memory-buffered uploads (up to 15 MB each) can hit memory pressure or request timeouts; plus `express-rate-limit` (300 req/15 min/IP) may throttle shared college Wi-Fi NAT IPs.
  2. **MongoDB Atlas M0 connection & IOPS limits:** Free tier caps concurrent connections and throughput.
  3. **Cloudinary free bandwidth:** Heavy simultaneous downloads/uploads can exhaust the 25-credit monthly quota.
- **How elasticity handles it:**
  - Because the Express API is **stateless** (JWT auth, metadata in MongoDB Atlas, blobs in Cloudinary), we can horizontally scale behind a load balancer (auto-scaling multiple Render/container instances or serverless functions) without session affinity.
  - Using **direct-to-object-storage presigned uploads** removes file bytes from the API server's RAM entirely.
  - Upgrading the database to an auto-scaling cluster and putting a CDN in front of public share links absorbs read spikes.

## 6. Setup and API

### Run Locally
1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env
   # Fill in MONGODB_URI, JWT_SECRET, and CLOUDINARY_* values
   npm install
   npm run dev
   ```
2. **Frontend:**
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev
   ```

### Environment Variables (`.env.example`)
- **Backend (`backend/.env.example`):** `PORT`, `NODE_ENV`, `FRONTEND_URL`, `ROLL_NO`, `PROBLEM_NO`, `GIT_COMMIT`, `JWT_SECRET`, `MONGODB_URI`, `STORAGE_PROVIDER`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`
- **Frontend (`frontend/.env.example`):** `VITE_API_BASE_URL`

### API Endpoints
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Returns `{ roll_no, problem, commit }` |
| `GET` | `/api/config` | No | Returns non-secret system parameters |
| `POST` | `/api/auth/register-tenant` | No | Create tenant + owner account |
| `POST` | `/api/auth/join-tenant` | No | Join tenant via invite code (`member`) |
| `POST` | `/api/auth/login` | No | Sign in and receive JWT |
| `GET` | `/api/auth/me` | JWT | Current user & tenant info |
| `GET` | `/api/tenants/:id/usage` | JWT | Tenant quota meter, dedup savings & usage history |
| `GET` | `/api/tenants/:id/activity` | JWT | Tenant activity log |
| `GET` | `/api/tenants/:id/members` | JWT | Tenant members list |
| `GET` | `/api/files` | JWT | List files in current tenant |
| `POST` | `/api/files` | JWT | Upload file (validates type, quota, dedup, versioning) |
| `GET` | `/api/files/:id/download` | JWT | Download or preview (`?preview=1&version=N`) |
| `POST` | `/api/files/:id/restore` | JWT | Restore an older version as latest |
| `POST` | `/api/files/:id/share` | JWT | Create 10-minute expiring share link |
| `DELETE` | `/api/files/:id` | JWT | Delete file and free quota immediately |
| `GET` | `/s/:token` | No | Download via share link (returns `410` after expiry) |

## 7. Important Links
- **Live Demo (Frontend):** https://campusdrive-three.vercel.app/
- **Backend `/health`:** https://campusdrive-three.vercel.app/health
- **GitHub Repository:** https://github.com/Deepanshurawal30/campusdrive
- **Architecture Diagram:** https://github.com/Deepanshurawal30/campusdrive/blob/main/docs/architecture.png
- **Demo Video (2–3 min):** https://drive.google.com/file/d/1CYUKYhGOv5eQpTZD6o4jfJ_oAAlv5MQ9/view?usp=drive_link

## 8. Declaration
This work is my own individual work completed within the 48-hour hackathon window, and I can explain every part of the codebase.
- **AI Tools Used:** Antigravity AI coding assistant used for project scaffolding, boilerplate generation, and debugging assistance.
