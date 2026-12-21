# Security Specification for GUNZ BILLING ENTERPRISE

## 1. Data Invariants
1. Workspace isolation: All client records, tickets, expenses, GIS ODP/markers, backups, and alerts live under `/workspaces/{userId}/...` where `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Identity integrity: Every document with `ownerId` must enforce `incoming().ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` on update.
3. Path variable hardening: Every single-document operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. PII Isolation: Public Client Portal lookups use `/portal_invoices/{clientId}` with non-PII fields only (`allow get` only; `allow list: if false`). Phone numbers, IP addresses, and account secrets never appear in `/portal_invoices`.
5. Temporal Integrity: Server timestamps (`request.time`) are enforced on `createdAt` / `updatedAt`.
6. Portal Ticket Integrity: Unauthenticated client trouble reports in `/portal_tickets/{ticketId}` must verify `exists(/databases/$(database)/documents/portal_invoices/$(incoming().clientId))` and lock `status == 'Menunggu'`. Only the verified workspace owner (`resource.data.ownerId == request.auth.uid`) can list or delete them.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Cross-tenant read on `/workspaces/otherUid/clients/Budi-15`
2. Unverified email user writing to `/workspaces/{uid}/clients/Budi-15`
3. Shadow update injecting `isAdmin: true` in `/users/{uid}`
4. Spoofed `ownerId` in `/workspaces/{uid}/clients/Budi-15`
5. Oversized 2KB `id` path variable (`isValidId` failure)
6. Oversized `name` string (>120 chars) on `ClientRecord`
7. Blanket `list` scraping on `/portal_invoices`
8. Updating `ownerId` on an existing `TicketRecord`
9. Client forging `status: 'Selesai'` on `/portal_tickets` create
10. Client submitting `/portal_tickets` for a non-existent `clientId`
11. Unauthenticated read/write on `/workspaces/{uid}/backups/{backupId}`
12. Client forging `updatedAt` with past timestamp instead of `request.time`
