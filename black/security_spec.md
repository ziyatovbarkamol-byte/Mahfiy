# Security Specification (ADDS Himoya & Server Audit v5)

## 1. Data Invariants
1. **Strict RBAC Separation**: User profiles (`/users/{userId}`) NEVER store `role` or `isAdmin`. Roles live solely in `/roles/{userId}` and can only be written by an Admin.
2. **Verified Identity**: All reads/writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Bootstrapped Admin**: `ziyatovbarkamol@gmail.com` (only when `email_verified == true`) holds baseline Admin authority.
4. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`update: if false`, `delete: if false`) for every caller including Admins.
5. **Immutable Audit Reports**: `/auditReports/{reportId}` snapshots cannot be modified after creation (`update: if false`), and only Admins can delete snapshots.
6. **PII Isolation**: `/users/{userId}` contains email addresses and is strictly readable only by the owner (`userId == request.auth.uid`) or an Admin.
7. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Role Self-Escalation on Profile**: `POST /users/{uid}` with `{ "role": "admin" }` -> DENIED (extra key rejected by `hasOnly`).
2. **Role Tampering**: `POST /roles/{uid}` by Analyst/Viewer with `{ "role": "admin" }` -> DENIED (requires `isAdmin()`).
3. **Email Spoofing**: Token with `email: "ziyatovbarkamol@gmail.com"` and `email_verified: false` -> DENIED (`isVerified()` gate).
4. **Audit Log Deletion**: `DELETE /auditLogs/{id}` as Admin -> DENIED (`allow delete: if false`).
5. **Audit Log Forgery**: `POST /auditLogs/{id}` with `actorUid: "other_uid"` -> DENIED (`actorUid == request.auth.uid`).
6. **Audit Log Modification**: `PATCH /auditLogs/{id}` changing `details` -> DENIED (`allow update: if false`).
7. **Shadow Field Injection**: `POST /auditReports/{id}` with extra field `isVerified: true` -> DENIED (`hasOnly`).
8. **Fake Timestamp**: `POST /auditLogs/{id}` with backdated `createdAt` -> DENIED (`createdAt == request.time`).
9. **ID Poisoning**: `POST /auditReports/<2000-char-id>` -> DENIED (`isValidId` <= 128 chars, regex `^[a-zA-Z0-9_\-]+$`).
10. **PII Scraping**: `GET /users/{otherUid}` or `LIST /users` as non-Admin -> DENIED.
11. **Value Poisoning on Event Update**: `PATCH /securityEvents/{id}` with `humanApproval: 12345` or 5000-char `nextAction` -> DENIED (`isValidSecurityEvent`).
12. **Unbounded Array Exhaustion**: `POST /auditReports/{id}` with `summaryFindings.size() == 500` -> DENIED (capped at `<= 100`).
