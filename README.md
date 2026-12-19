# MediNest — Clinic Management System (Frontend)

Warm editorial React + Vite + TypeScript frontend for **MediNest** (*Trusted care, close to home*). Built strictly **contract-first** so connecting a Node.js + Express + MongoDB (MERN) backend later requires minimal changes outside `.env` and implementing the server routes in [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md).

## Quick Start

```bash
npm install
npm run dev
```

Build & type-check:

```bash
npm run typecheck
npm run build
```

## Demo Login Credentials (Mock Mode)

Any password with 4+ characters works while `VITE_USE_MOCKS=true`. You can also use the **Quick Demo Switch** cards on `/login`.

| Role | Email | Default Route |
|------|-------|---------------|
| Doctor | `doctor@medinest.in` | `/doctor` |
| Pharmacy | `pharmacy@medinest.in` | `/pharmacy` |
| Admin | `admin@medinest.in` | `/admin` |
| Patient | `patient@medinest.in` | `/patient` |

Use **User Menu → Reset Demo Data** anytime to restore the original seeded dataset.

## Environment Variables

Copy `.env.example` to `.env.local`:

| Variable | Default | Purpose |
|----------|---------|---------|
| `VITE_USE_MOCKS` | `true` | `true` uses `localStorage` mock adapter; `false` uses HTTP `apiServices`. |
| `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` | Express backend base URL. |
| `VITE_API_CREDENTIALS` | `include` | Set `include` when using httpOnly refresh cookies. |
| `VITE_MOCK_LATENCY_MS` | `180` | Simulated latency (ms) for skeletons & loading states. |
| `VITE_MOCK_ERROR_RATE` | `0` | `0`–`1` probability of simulated transient 503 errors. |
| `VITE_ENABLE_DEMO_ROLE_SWITCH` | `true` | Shows quick role switcher on `/login`. Set `false` in production. |

## Optional Local Images

No fragile external stock URLs are hotlinked. Add local images under `public/images/` to replace the styled warm editorial fallbacks automatically:

- `public/images/clinic-hero.jpg` (4:3 clinic reception / hero)
- `public/images/doctor-portrait.jpg` (4:5 doctor portrait)
- `public/images/pharmacy-counter.jpg` (pharmacy section)

## Connecting a MERN Backend Later

1. Implement the REST endpoints and MongoDB/Mongoose collections documented in [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md).
2. Reuse pure business calculators directly from `src/domain/` (`fefo.ts`, `billing.ts`, `queue.ts`, `dosage.ts`).
3. Set `VITE_USE_MOCKS=false`, `VITE_ENABLE_DEMO_ROLE_SWITCH=false`, and point `VITE_API_BASE_URL` to your Express API.
4. Implement the `401` refresh call inside `src/services/httpClient.ts` if using httpOnly refresh cookies.
