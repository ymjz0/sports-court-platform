# Sports Court Platform Chat Summary

## Project

Sports Court Platform using Node.js, Express, MySQL, JWT, bcryptjs, QRCode, React, and Vite.

## Final Product Rules

- Visitors can browse sports, facilities, courts, maps, and Open Play sessions without logging in.
- Login is required to reserve courts, join Open Play, invite players, submit scores, and confirm scores.
- Owners approve or reject private reservations for their facilities.
- Admins can approve facilities and deactivate facilities when required.
- Facility owners provide address and coordinates; latitude and longitude are stored in the database.
- Private reservations have a host and invited participants.
- The reservation host invites other players.
- Accepted participants share the reservation QR flow.
- QR codes are valid only during the reservation or Open Play time window.
- Open Play participants receive QR codes and owners verify them at check-in.
- Both players must click Match End before score submission.
- One player submits the score and the other player confirms it.
- Player statistics are updated only after score confirmation.
- Open Play session end time is authoritative. Expired active matches are terminated with `ended_reason = 'session_time_expired'` and an `actual_end_time`.
- Match roster records are the source of truth for affected Open Play players.

## Database

Canonical schema: [sports_court_db/schema.sql](sports_court_db/schema.sql)

ERD files:

- Mermaid ERD: [sports_court_db/database-erd.md](sports_court_db/database-erd.md)
- dbdiagram.io ERD: [sports_court_db/database-erd.dbml](sports_court_db/database-erd.dbml)

Important schema corrections:

- `player_profiles.rank` was renamed to `player_rank` because `rank` is reserved by MySQL.
- Courts use `hourly_rate`, not `price_per_hour`.
- Open Play session courts require a `status` value.

Main database areas:

- Users, player profiles, and player statistics
- Sports, facilities, courts, operating hours, and closures
- Private reservations, invites, participants, matches, QR codes, and check-ins
- Open Play sessions, session courts, participants, matches, match rosters, QR codes, and check-ins
- Notifications and audit logs

## Backend

Backend entry point: [backend/server.js](backend/server.js)

Important routes:

- `GET /api/sports`
- `GET /api/facilities`
- `GET /api/facilities/:id?sport_id=:sportId`
- `GET /api/courts`
- `POST /api/reservations`
- `PUT /api/reservations/:id/approve`
- `POST /api/reservations/:id/invite`
- `POST /api/reservations/:id/invite/respond`
- `POST /api/reservations/:id/match-end`
- `POST /api/reservations/:id/submit-score`
- `POST /api/reservations/:id/confirm-score`
- `GET /api/open-play`
- `POST /api/open-play`
- `POST /api/open-play/:id/join`
- `POST /api/open-play/:id/qr`
- `POST /api/open-play/verify-qr`
- `POST /api/open-play/:id/match-end`
- `POST /api/open-play/:id/submit-score`
- `POST /api/open-play/:id/confirm-score`
- `POST /api/open-play/:id/terminate`

Backend fixes made during validation:

- Corrected reservation invite result-array handling.
- Added Open Play session-court status during insertion.
- Normalized MySQL DATE values before Open Play time comparisons.
- Corrected facility court pricing field to `hourly_rate`.

## Validation

The following were validated against the local MySQL database and API:

- Full schema migration and seed data
- Database connectivity
- Public sports, facilities, and Open Play discovery
- Private reservation creation and owner approval
- Reservation invite and acceptance
- Mutual match end
- Private score submission and confirmation
- Open Play creation and joining
- Open Play QR generation
- Open Play match end
- Open Play score submission and confirmation
- Expired Open Play session termination
- Frontend production build

## Frontend

Public facility browsing is available at `/facilities`.

Frontend files updated:

- [frontend/src/App.jsx](frontend/src/App.jsx)
- [frontend/src/pages/player/Facilities.jsx](frontend/src/pages/player/Facilities.jsx)
- [frontend/src/services/api.js](frontend/src/services/api.js)

The frontend supports public facility browsing, sport filtering, map display, and facility court details.

## Postman

Postman collection folder:

[postman/collections/Sports Court Platform API](postman/collections/Sports%20Court%20Platform%20API)

Environment:

[postman/environments/Sports Court Platform - Local.environment.yaml](postman/environments/Sports%20Court%20Platform%20-%20Local.environment.yaml)

The collection includes:

- Authentication for Player 1, Player 2, Owner, and Admin
- Facility and court discovery
- Private reservation approval
- Reservation invitations and acceptance
- Private match-end and score confirmation
- Open Play creation and discovery
- Player 1 and Player 2 joining
- Open Play QR generation and owner verification
- Open Play match-end, score submission, and confirmation
- Open Play termination
- Negative tests

Before running Postman, set the account credentials in the local environment. Postman does not automatically update an already-imported collection; re-import the collection folder and environment when files change.

## Local Commands

Backend:

```powershell
node backend/server.js
```

Frontend:

```powershell
Set-Location frontend
npm run dev -- --host localhost
```

Frontend URL: `http://localhost:5173/`
Backend URL: `http://localhost:5000/`

Demo seeded password: `password123`

## Current Note

The database contains the original seed data plus records created during API validation. The schema is correct, but the database is not currently seed-only.
