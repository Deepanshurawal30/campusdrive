# CampusDrive — Architecture Diagram

The vector diagram is saved at [`architecture.svg`](./architecture.svg). Open it in Chrome/Edge and press `Ctrl+P` → **Save as PDF** (or take a clean screenshot / export to PNG) for the submission form upload.

```mermaid
flowchart LR
    U["Users & Evaluators\n(Browser / HTTPS)"] --> FE["Frontend UI\nReact (Vite) on Vercel\n[PaaS · Free Hobby]"]
    FE -->|"REST API + JWT"| BE["Backend API\nNode.js / FastAPI on Render\n[PaaS · Stateless]"]
    U -.->|"GET /health, GET /s/{token}"| BE
    BE -->|"SQL (TLS)\ntenant_id scoped"| DB["Database\nSupabase Postgres\n[Managed DB / PaaS]"]
    BE -->|"Put / Get / Delete\nPrivate Bucket"| OBJ["Object Storage\nSupabase Storage\n[Cloud Object Storage]"]
    BE -.->|"Optional PDF text"| AI["Hugging Face API\n[Free · No Card]"]
```

## Export to PNG/PDF (10 seconds)
1. Open `docs/architecture.svg` in any browser.
2. Print → **Save as PDF** (Landscape, Background graphics ON), or save as `architecture.png`.
3. Upload that PNG/PDF to the submission form and embed it in the `README.md`.
