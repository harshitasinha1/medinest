# MediNest — Backend API Contracts & MongoDB Blueprint

This document maps every frontend call in `src/services/api/index.ts` to the expected Express + MongoDB (MERN) backend.

## Base URL & Envelopes

- Base URL: `/api/v1`
- Single response: `{ "data": T }`
- List response: `{ "data": T[], "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }`
- Error response: `{ "error": { "code": "ERROR_CODE", "message": "Human readable", "fieldErrors": {}, "requestId": "..." } }`
- Standard query params: `page`, `limit`, `sortBy`, `sortOrder`, `search`, `status`, `from`, `to`.
- Concurrency: mutable documents (`Encounter`, `MedicineBatch`, `Bill`) carry `version` (`__v` or explicit integer) for optimistic locking (`409 CONFLICT`).
- Idempotency: mutation endpoints (`POST /appointments`, `POST /encounters/walk-in`, `POST /prescriptions/sign`, `POST /pharmacy/dispense/:id`, `POST /bills/:id/payments`) accept `Idempotency-Key` headers.

## Authentication & RBAC

- `Authorization: Bearer <accessToken>` on protected routes.
- Refresh token recommended in `httpOnly`, `SameSite=Lax`, `Secure` cookie (`credentials: 'include'`).
- On `401`, client calls `POST /auth/refresh` (to be wired inside `src/services/httpClient.ts`).
- Enforce the exact permission matrix from `src/config/permissions.ts` (`ROLE_PERMISSIONS`) in Express middleware.

## Endpoints

| Method | Path | Roles | Purpose / Error Codes |
|--------|------|-------|-----------------------|
| `POST` | `/auth/login` | Public | Returns `{ data: AuthSession }`. `401 INVALID_CREDENTIALS`. |
| `POST` | `/auth/logout` | Any | Invalidates refresh cookie/session. |
| `GET` | `/staff` | Admin | List non-patient accounts. |
| `PATCH` | `/staff/:id/toggle-active` | Admin | Activate/deactivate staff account. |
| `GET` | `/clinic/settings` | Any | Runtime clinic settings. |
| `PATCH` | `/clinic/settings` | Admin | Update fees/alert thresholds. |
| `GET` | `/clinic/doctor-status` | Public/Any | `on_time`, `delayed_15`, `delayed_30`, `paused`. |
| `PATCH` | `/clinic/doctor-status` | Doctor, Admin | Updates live status & writes audit log. |
| `GET` | `/patients` | Doctor, Pharmacy, Admin | Paginated patient search. |
| `GET` | `/patients/:id` | Owner, Doctor, Admin | Single patient record. |
| `PATCH` | `/patients/:id` | Owner, Doctor, Admin | Update profile/allergies/chronic conditions. |
| `GET` | `/appointments/booked-slots?date=` | Public/Any | Returns booked `HH:mm` array. |
| `POST` | `/appointments` | Public/Patient/Admin | Book slot. **`409 SLOT_TAKEN`** inside unique compound index `(scheduledDate, slotTime)`. |
| `POST` | `/encounters/walk-in` | Doctor, Admin | Issue sequential walk-in/priority token. |
| `GET` | `/encounters` | Role-scoped | Filter by `date`, `patientId`, `status`, `search`. |
| `POST` | `/encounters/:id/transition` | Doctor, Pharmacy, Admin | Server-authoritative state machine (`{ to, note? }`). **`422 INVALID_TRANSITION`**. |
| `PUT` | `/encounters/:id/draft` | Doctor | Auto-save SOAP/vitals draft. |
| `POST` | `/prescriptions/sign` | Doctor | Signs Rx, transitions Encounter → `sent_to_pharmacy`, creates draft consultation Bill. |
| `GET` | `/patients/:id/last-prescription` | Doctor | Supports Repeat Last Rx. |
| `GET` | `/inventory/medicines` | Doctor, Pharmacy, Admin | Medicine catalog. |
| `GET` | `/inventory/batches` | Pharmacy, Admin | Batch records sorted by `expiryDate` ascending (FEFO). |
| `POST` | `/inventory/batches` | Pharmacy, Admin | Receive new batch & write `stock.adjusted` audit log. |
| `PATCH` | `/inventory/batches/:id/adjust` | Pharmacy, Admin | Stock adjustment. **`409 INSUFFICIENT_BATCH_STOCK`**. |
| `POST` | `/pharmacy/dispense/:rxId` | Pharmacy | MongoDB **multi-document transaction**: validate non-expired (`422 BATCH_EXPIRED`), atomically decrement batch qty (`409 INSUFFICIENT_BATCH_STOCK`), append pharmacy line items to Bill, update Rx status (`partially_dispensed` / `dispensed`), transition Encounter → `ready_to_bill`. |
| `GET` | `/bills` | Role-scoped | Patient sees own bills; staff sees all. |
| `POST` | `/bills/:id/payments` | Pharmacy, Admin | Record partial/split payment + optional discount reason. **`422 BILL_VOIDED`**. |
| `POST` | `/bills/:id/void` | Admin | Soft-void bill with required reason (no hard-delete). |
| `GET` | `/audit-logs` | Admin | Read-only filterable audit log. |

## MongoDB Collections & Recommended Indexes

- `users`: unique index `{ email: 1 }`
- `patients`: unique index `{ uhid: 1 }`, text index `{ name: 'text', phone: 'text' }`
- `encounters`: partial unique index `{ scheduledDate: 1, slotTime: 1 }` where `status` not in `['cancelled', 'no_show']`; index `{ scheduledDate: 1, tokenNo: 1 }`
- `medicines`: index `{ name: 1, genericName: 1 }`
- `medicine_batches`: compound FEFO index `{ medicineId: 1, expiryDate: 1, quantityOnHand: 1 }`, unique `{ medicineId: 1, batchNumber: 1 }`
- `prescriptions`: index `{ encounterId: 1 }`, `{ patientId: 1, createdAt: -1 }`, `{ status: 1 }`
- `bills`: unique `{ invoiceNo: 1 }`, index `{ encounterId: 1 }`, `{ patientId: 1, createdAt: -1 }`
- `audit_logs`: immutable append-only collection, index `{ createdAt: -1 }`, `{ entityType: 1, entityId: 1 }`
