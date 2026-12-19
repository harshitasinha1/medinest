# MediNest — Real-World Deployment Guide (MongoDB Atlas + Render + Vercel)

This checklist takes MediNest from local development to a **live, HTTPS, production clinic link** you can hand to your client doctor.

---

## Accounts You Need to Create (all have free tiers to start)

1. **GitHub** (`https://github.com`) — hosts your code so Vercel & Render auto-deploy on every push.
2. **MongoDB Atlas** (`https://www.mongodb.com/cloud/atlas`) — cloud MongoDB with replica set (enables full ACID transactions for pharmacy FEFO stock deduction + automated backups).
3. **Render** (`https://render.com`) *(or Railway)* — hosts your Node.js + Express backend API.
4. **Vercel** (`https://vercel.com`) — hosts your React + Vite frontend with global HTTPS and instant SPA routing (`vercel.json` is already included).

*(Optional when ready: a custom domain like `medinestclinic.in` connected inside Vercel & Render.)*

---

## Step 1 — Set Up MongoDB Atlas (5 minutes)

1. Sign in to **MongoDB Atlas** → create a **Free M0 Cluster** (pick a region close to your clinic, e.g. `Mumbai ap-south-1`).
2. **Database Access** → Add Database User (username + strong password, role: *Read and write to any database*). Save the password.
3. **Network Access** → Add IP Address → allow Render's outbound IPs (or `0.0.0.0/0` initially while testing, then tighten to Render static IPs for production).
4. Click **Connect → Drivers → Node.js** and copy the URI:
   ```text
   mongodb+srv://<USERNAME>:<PASSWORD>@cluster0.xxxxx.mongodb.net/medinest?retryWrites=true&w=majority
   ```
5. Put that URI in `server/.env` as `MONGODB_URI` to test locally first:
   ```powershell
   cd server
   npm run seed
   npm run dev
   ```
   Confirm `http://localhost:5000/api/v1/health` shows `"status": "ok"` and your console logs **`transactions enabled`**.

---

## Step 2 — Push Code to GitHub

> `.gitignore` already excludes `.env`, `server/.env`, and `node_modules` so secrets are never pushed.

```powershell
cd "C:\Users\Harshita Sinha\.gemini\antigravity\scratch\medinest"
git init
git add .
git commit -m "Initial production-ready MediNest MERN app"
git branch -M main
git remote add origin https://github.com/<YOU>/medinest.git
git push -u origin main
```

---

## Step 3 — Deploy Backend API on Render

1. In **Render**, click **New → Blueprint** (or **New → Web Service**) and connect your GitHub repo.
   - `render.yaml` is pre-configured with `rootDir: server`, `healthCheckPath: /api/v1/health`, `COOKIE_SECURE=true`, `ALLOW_DEMO_ROLE_SWITCH=false`, and auto-generated strong `JWT_ACCESS_SECRET` + `JWT_REFRESH_SECRET`.
2. Fill in the two synced env vars:
   - `MONGODB_URI`: your Atlas `mongodb+srv://...` URI
   - `CORS_ORIGIN`: your Vercel frontend URL (e.g. `https://medinest.vercel.app` — add your custom domain comma-separated later)
3. Deploy and verify `https://<YOUR-RENDER-URL>/api/v1/health` returns `"status": "ok"`.
4. Seed initial clinic accounts once from Render Shell (or your local PC pointing at Atlas):
   ```bash
   SEED_DEFAULT_PASSWORD='YourStrongInitialPassword!' npm run seed:prod
   ```
   **Immediately change passwords** after first login.

---

## Step 4 — Deploy Frontend on Vercel

1. In **Vercel**, click **Add New → Project** and import your GitHub repo (root directory = `.`).
2. Add these **Environment Variables**:
   ```env
   VITE_USE_MOCKS=false
   VITE_API_BASE_URL=https://<YOUR-RENDER-URL>/api/v1
   VITE_API_CREDENTIALS=include
   VITE_ENABLE_DEMO_ROLE_SWITCH=false
   ```
3. Click **Deploy**.
4. Copy the live Vercel URL (`https://<your-app>.vercel.app`) back into Render's `CORS_ORIGIN` env var so httpOnly cookies & API calls work cleanly.

---

## Security & JWT Protections Built In

- **Production Fail-Closed Env Guard (`server/src/config/env.ts`):** Server **refuses to start** in `NODE_ENV=production` if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` are missing, under 32 chars, identical, contain placeholder words, or if `ALLOW_DEMO_ROLE_SWITCH=true`.
- **Short-Lived Access JWT (`15m`) + Rotating `httpOnly` Refresh Cookie (`7d`):** Refresh tokens are stored as SHA-256 hashes in MongoDB and automatically rotated on `/api/v1/auth/refresh`.
- **Startup Session Verification (`src/context/AuthContext.tsx`):** Every page reload verifies the user against `GET /api/v1/auth/me` so deactivated staff or expired tokens are evicted immediately.
- **Role-Based Access Control (RBAC):** Every route enforces permissions server-side (`server/src/config/permissions.ts`). Patients can only read/update their own records.
- **Atomic Concurrency & Idempotency:** Partial unique slot index blocks double-booking (`409`), atomic batch decrement blocks negative stock (`409`), expired batches are blocked (`422`), allergy conflicts require a clinician override note (`422`), and `Idempotency-Key` blocks duplicate bookings/dispenses/payments.
- **Real-World Account Management:** Patient Sign Up (`/auth/register`), Staff Onboarding (`/admin/staff` → `POST /staff`), Staff Deactivation (revokes refresh token instantly), and Password Change (`/auth/change-password`).

---

## Client Handoff Checklist (Before Sharing Link with Doctor)

- [ ] Replace clinic name, doctor name, registration no., phone, address, and fees in `src/config/clinic.ts` (and **Admin → Settings**).
- [ ] Add real local photos in `public/images/clinic-hero.jpg` and `public/images/doctor-portrait.jpg`.
- [ ] Confirm `VITE_ENABLE_DEMO_ROLE_SWITCH=false` (Vercel) and `ALLOW_DEMO_ROLE_SWITCH=false` (Render).
- [ ] Create real Doctor, Pharmacy, and Admin staff accounts via **Admin → Staff → Add Staff**, then deactivate seeded demo accounts.
- [ ] Enable **MongoDB Atlas Backups** (M2+ or scheduled export) for real patient data.
- [ ] Note for India/regulated clinics: ensure patient consent & local healthcare data privacy compliance (e.g. DPDP Act / ABDM rules) before storing live PII.
