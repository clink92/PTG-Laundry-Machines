# Copilot instructions for Laundry Machines

## Project overview
- Static HTML pages in the repo root; shared JS/CSS lives in `assets/`.
- Serverless APIs live in `api/` and are routed by `vercel.json` (all non‑matched routes fall back to `index.html`).
- Client data flow uses `/api/reports`, `/api/feedback`, `/api/qr-log`, and `/api/verify-pin`; helpers live in `assets/utils.js` (`fetchReports()`, `isDownReport()`).
- Reporting requires QR query params (`building`, `machine`, optional `machineCode`) as enforced in `assets/app.js` and `index.html`.

## Key files to follow
- `index.html` + `assets/app.js`: report flow and management modes (report/reported/resolve) with PIN validation.
- `status.html` + `assets/status.js`: status grid, management modal, and Fowler escalation/closure actions.
- `dashboard.html` + `assets/dashboard.js`: metrics, trend charts, and the “AI Analysis” summary logic.
- `assets/style.css`: global UI patterns and component styling.

## API + storage conventions
- `api/reports.js`, `api/feedback.js`, `api/qr-log.js` use Vercel KV (Upstash) when `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set; otherwise they fall back to in‑memory storage (non‑persistent).
- Management PIN is validated via `/api/verify-pin` and `MANAGEMENT_PIN` (defaults to `5678` in code).
- API responses consistently return `{ success: true|false, ... }` and include permissive CORS headers.

## Domain rules worth keeping
- “Down” is only for management reports (`reporterType === 'management'`) and is computed by `isDownReport()` in `assets/utils.js`.
- Fowler lifecycle fields: `fowlerOpenedAt`, `fowlerClosedAt`, `ticketNumber`, `fowlerNotes`; resolution uses `resolvedAt` and optional notes.
- Machine identity is a `building` + `machine` string pair; QR registrations are tracked via `/api/qr-log`.

## Developer workflow notes
- No build/dev/test scripts are defined (see `package.json`); this is a static site + Vercel functions setup.
- If adjusting routes or adding new pages, update `vercel.json` to keep explicit routes aligned.
