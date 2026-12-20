# KIU Unified Digital Campus (KIU-UDC)

**MVP / Pilot Prototype** for Karakoram International University (KIU), Gilgit-Baltistan (`kiu.edu.pk`, `lms.kiu.edu.pk`, `erp.kiu.edu.pk`).

> **Important Institutional Notice:** This application is a working MVP/pilot prototype seeded strictly with **synthetic demo data** (`DEMO-2026-001`, fictional users, simulated fee challans). It is **not** an authorized production replacement for existing KIU ERP/LMS services and never connects to or modifies live KIU infrastructure.

---

## Architecture Overview

1. **Frontend (`src/client/`, `src/App.tsx`)**
   - React 19 + TypeScript + Vite + Tailwind CSS v4 + React Router + TanStack Query + Recharts + `vite-plugin-pwa`.
   - WCAG 2.2 AA design system with KIU institutional tokens (`#16324F` Navy, `#256D85` Blue, `#D5A441` Gold, `#F5F7FA` Canvas, `#FFFFFF` Surface).
   - **Low-Bandwidth & Offline Resilience (Gilgit-Baltistan)**:
     - Auto-saves assignment drafts locally (`Saved on this device`).
     - Queues offline submissions (`Pending sync`) without falsely marking them submitted.
     - Displays `Syncing` and server-verified `Submitted · Receipt RCPT-2026-...` or `Needs attention`.
     - Read-only offline caching for timetable/courses with cache timestamp and optional Low-Data mode.

2. **Backend API (`server.ts`, `src/server/`)**
   - Express `/api/v1/*` modular REST API with Zod schema validation, rate limiting, correlation request IDs, and idempotency keys.
   - **Server-Side RBAC + ABAC (`src/server/auth.ts`, `src/shared/rbac.ts`)**:
     - HMAC-signed in-memory session tokens; never trusts client-supplied `role`, `studentId`, `amount`, or `resultStatus`.
     - Enforces cross-student isolation, faculty course assignment scoping, HOD/Dean unit scoping, separation of duties, and Controller-only result publication.
   - **Append-Only Audit Trail (`src/server/audit.ts`)**:
     - Every sensitive mutation (assignment submission, attendance correction, grade submission, result publication, challan reconciliation, ticket status, user lifecycle) writes an immutable `AuditEvent` and emits domain events.

3. **Persistence Abstraction & Migration Path**
   - **`src/server/repository.ts`**: `CampusRepository` interface currently backed by `JsonFileCampusRepository` (`.data/kiu-udc-store.json`) for zero-friction local/pilot execution.
   - **Firebase Integration Readiness**: Includes `firebase-blueprint.json` and defense-in-depth `firestore.rules` ready to provision via Firebase Auth + Firestore.
   - **PostgreSQL Migration Path**: Relational schema DDL documented in `docs/POSTGRESQL_MIGRATION.sql` using foreign keys, integer minor units (`BIGINT` paisa), and append-only audit tables.
   - **Legacy KIU Adapter Boundaries**: All external KIU ERP/SIS/Bank integrations are isolated behind adapter boundaries (`sourceSystemId`, `reconciliationRef`); no production endpoints are called.

---

## Roles & Workspaces Implemented

1. **Public Portal (`/`):** University structure, faculties/departments, admissions catalogue, announcements, and Unified SSO / Demo Entry.
2. **Student Portal (`/student/*`):** Dashboard, My Courses, 8-tab Course Workspace (`Overview | Materials | Lectures | Assignments | Quizzes | Attendance | Grades | Discussion`), offline-capable assignment submission, low-stakes quiz, attendance & timetable, Controller-published results & GPA, simulated fee challans, and support tickets.
3. **Faculty Workspace (`/faculty/*`):** Assigned courses, Course Builder (modules, compressed materials, announcements), Attendance Roster + controlled Correction Requests, Rubric-based Grading, and Draft-to-Submitted Gradebook.
4. **HOD & Dean Workspace (`/academic-leadership/*`):** Department/faculty-scoped oversight, attendance correction approvals, department gradebook verification, faculty workload, and CLO/PLO summary.
5. **Controller of Examinations (`/examinations/*`):** Exam calendar, student eligibility matrix (≥75% attendance + fee clearance), marks validation, and immutable Result Publication.
6. **QEC Workspace (`/qec/*`):** Anonymized course evaluation surveys, CLO/PLO attainment evidence mapping, and SAR program review action plans.
7. **Finance & Registrar (`/finance/*`):** Configurable fee heads (integer paisa), server-calculated demo challans, simulated payment reconciliation & exception handling, and academic term lifecycle.
8. **IT Support & System Admin (`/support-admin/*`):** Ticket triage & SLA tracking, user status lifecycle, and append-only audit log viewer (no access to student grades or financial ledgers).
9. **Vice Chancellor Executive Dashboard (`/executive`):** Strictly **read-only**, aggregate-only institutional KPIs with Term/Campus/Faculty/Department filters, source/period/freshness metadata, Recharts charts, and audited CSV summary export.

---

## Setup, Environment Variables & Commands

### Environment Variables (`.env.example`)
- `GEMINI_API_KEY`: Optional server-side Gemini key (never exposed to browser).
- `APP_URL`: Deployed applet URL.
- `SESSION_SECRET`: Server-side HMAC signing secret (falls back to `crypto.randomBytes(32)` in dev).
- `ALLOW_DEMO_ROLE_SWITCHER`: `"true"` in dev/pilot; set `"false"` in production to disable demo role switching.
- `DATA_STORE_PATH`: Optional path for local JSON repository (`.data/kiu-udc-store.json`).

### Commands
```bash
npm install
npm run dev       # Starts Express + Vite dev server on port 3000
npm test          # Runs unit, RBAC/ABAC negative auth, and E2E workflow tests
npm run lint      # Runs TypeScript typecheck (tsc --noEmit)
npm run build     # Builds production frontend bundle into dist/
```

---

## Known MVP Limitations & Approval Gates
- Demo role switcher is enabled only for pilot evaluation and must be disabled (`ALLOW_DEMO_ROLE_SWITCHER="false"`) and replaced with verified OIDC/SAML SSO before production.
- Fee challan payments and bank reconciliations are **simulated**; no live payment gateway or bank API is connected.
- Before campus-wide production rollout, KIU must complete discovery audit, migrate authoritative records to PostgreSQL (`docs/POSTGRESQL_MIGRATION.sql`), and obtain Registrar, Controller, Finance, QEC, and IT security sign-offs.
