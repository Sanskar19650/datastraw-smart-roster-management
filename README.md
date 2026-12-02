# DataStraw Smart Roster Management System

A starter implementation for the DataStraw internship assessment.

## Stack
- Frontend: React (Create React App), JavaScript, plain CSS
- Backend: Node.js, Express
- Data: Firebase Firestore when configured; in-memory demo data otherwise

## Features in this MVP
- 30 sample employees, 20 brands, 5 pods and multiple processes
- Brand/process working-day rules and minimum coverage
- Monthly roster generation
- Employee weekly offs, leave and availability
- Coverage gap and scheduling conflict detection
- Company-wide, pod, brand and employee filters
- Manual day-status changes and revalidation

## Run locally

### 1. Requirements
Install Node.js 20+ and npm.

### 2. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Backend runs at http://localhost:5000.

### 3. Frontend
Open a second terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm start
```
Frontend runs at http://localhost:3000.

The app uses demo data automatically if Firebase credentials are not configured.

## Firebase setup (optional for local demo)
1. Create a Firebase project and enable Cloud Firestore.
2. Create a service account in Firebase Console > Project settings > Service accounts.
3. Put the service-account JSON path in `GOOGLE_APPLICATION_CREDENTIALS` in `backend/.env`.
4. Set `USE_FIREBASE=true`.
5. The backend will persist generated roster documents to Firestore. Never commit service-account credentials.

## Important assumptions
- A roster cell is one employee's daily status: WORK, OFF, LEAVE or HOLIDAY.
- Each brand-process requirement is validated independently.
- One employee can cover only one brand-process assignment per day in this MVP. This prevents accidental double-booking; the data model supports multiple assignments for future scheduling improvements.
- Employee weekly-off day is a preferred recurring off day, but the generator may override it only when required coverage would otherwise fail; such overrides are flagged.
- Public holidays and approved leave are hard unavailability constraints.
- The generator uses deterministic greedy allocation, not an optimisation solver. Unresolved requirements are reported as coverage gaps, never silently ignored.

## Next improvements
- Replace greedy allocation with Google OR-Tools for larger teams.
- Add authentication and role-based permissions.
- Add approval workflow, audit log, CSV/XLSX export and notification integration.
- Add shift durations and time-overlap constraints.

## Brand & Process Management update

The updated frontend adds a separate **Brand Management** workspace while retaining the existing Company, Pod, Brand (roster filter), and Employee views. Brand Management supports creating and editing brands, assigning each brand to a pod, enabling processes, setting minimum staff and operating calendars, and assigning one or more active employees to each process. Brands and employees can be deactivated/reactivated.

The backend now includes employee and brand CRUD/status endpoints. The demo data is held in memory; restarting the backend resets demo edits. Firebase configuration in this starter persists roster snapshots only, not the employee/brand master data. For persistent master data, the next step is to migrate these collections to Firestore.

### New API endpoints

- `POST /api/employees`, `PUT /api/employees/:id`, `PATCH /api/employees/:id/status`
- `POST /api/brands`, `PUT /api/brands/:id`, `PATCH /api/brands/:id/status`
- Existing `/api/bootstrap`, `/api/roster/generate`, and `/api/roster/status` remain available.

When configuring a process, select its employees using Ctrl-click (Windows) or Cmd-click (Mac) in the multi-select list. Each active process should have enough assigned employees to meet its minimum staffing requirement; otherwise roster validation will report a coverage gap.
