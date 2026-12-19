# MediNest Backend (Node.js + Express + MongoDB)

Production-structured REST API implementing [`../docs/API_CONTRACTS.md`](../docs/API_CONTRACTS.md) with strict RBAC, FEFO pharmacy batch safety, atomic concurrency, idempotency keys, and immutable audit logging.

## Setup

```bash
cd server
cp .env.example .env
npm install
```

Set `MONGODB_URI` in `.env` (local `mongod` or MongoDB Atlas URI — Atlas / Replica Set enables full multi-document transactions automatically; standalone local MongoDB uses atomic conditional updates).

## Seed & Run

```bash
# Seed sample clinic data (add --reset to wipe and re-seed)
npm run seed

# Development server with auto-reload
npm run dev

# Type-check & production build
npm run typecheck
npm run build
npm start
```

Health check: `GET http://localhost:5000/api/v1/health`

## Connecting the React Frontend

In the root `medinest/.env.local`, set:

```env
VITE_USE_MOCKS=false
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_API_CREDENTIALS=include
VITE_ENABLE_DEMO_ROLE_SWITCH=false
```

## Real-Clinic Production Checklist

- Generate strong random 64-byte strings for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and `ALLOW_DEMO_ROLE_SWITCH=false`.
- Use **MongoDB Atlas (replica set)** so `/pharmacy/dispense/:id` runs inside full ACID transactions with automated backups.
- Restrict `CORS_ORIGIN` to your exact HTTPS frontend domain.
