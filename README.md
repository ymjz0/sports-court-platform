# sports-court-platform
Web-Based Sports Court Discovery and Reservation Platform with QR Verification

## Owner verification setup

Owner registration requires a Gmail-delivered verification code and identity/business documents: the front and back of a valid government ID, a selfie holding that ID, a business permit, and optionally up to two supporting documents (5 MB each). Submitted files are stored in the MySQL database and can only be retrieved through the admin-authenticated review endpoints. An admin must review the documents and approve the application before the owner can log in.

Configure these values in `backend/.env` for Gmail delivery:

```env
GMAIL_USER=your-gmail-address@gmail.com
GMAIL_APP_PASSWORD=your-google-app-password
OWNER_EMAIL_CODE_SECRET=use-a-long-random-secret
```

Create a Google App Password from an account with 2-Step Verification enabled. Do not use the normal Gmail password. Never commit `.env` or its secrets.

For an existing database, apply `backend/scripts/add-owner-verification.sql`, then `backend/scripts/add-owner-verification-documents.sql` (the server also applies the latter automatically on startup). New databases receive these tables through `sports_court_db/schema.sql`. Owner applications remain unavailable for login until email verification and subsequent admin approval are complete.

## Service area

The platform focuses on Panay Island (Aklan, Antique, Capiz and Iloilo, including Boracay). Every map opens framed on Panay, dims everything outside the island's coastline, highlights the coast in green, and cannot be panned far from it. Facility locations are validated both in the pin-location map and on the server against the real Panay and Boracay coastlines (`backend/utils/panay.js`, mirrored in `frontend/src/services/panay.js`; the shared coastline data is `panayIslands.json` in both `backend/utils/` and `frontend/src/services/`, derived from OpenStreetMap, so keep the two copies identical). A pin up to 2 km offshore is still accepted for beaches and piers, and creating or editing a facility outside Panay is rejected.

The location picker has a floating place search (`frontend/src/components/PlaceSearchControl.jsx`, backed by `frontend/src/services/placeSearch.js`). Typing a province, city or barangay (for example "Capiz", then "Capiz Roxas City", then "Brgy. Tabuc Roxas City") smoothly flies the map to that area and outlines it; the dropdown lists other matches, and the owner then clicks the map to pin the exact spot. It uses OpenStreetMap Nominatim, so it is rate-limited to one request per second with caching and cancellation; for heavy production traffic, point `ENDPOINT` at a dedicated geocoding service. Existing facilities saved outside Panay are not plotted on the maps and must be re-pinned on Panay. All maps share one Leaflet setup (`frontend/src/components/PanayMapLayers.jsx`, `panayMap.css` and `mapIcons.js`) that gives them a mapcn-style look: a light basemap (OpenStreetMap tiles softened with CSS), rounded controls, card-style popups, dot markers and a "Focus on Panay" button. To use another tile provider, change `MAP_TILES` in `frontend/src/services/panay.js`.

## Deletion requests

Owners cannot delete facilities or courts directly. They send a deletion request with a reason (`POST /api/deletion-requests`), and an admin approves or rejects it from the **Deletion Requests** section of the admin dashboard. Approval soft-deletes the record (status becomes `inactive`) and is blocked while the facility or court still has upcoming pending/approved reservations or live Open Play sessions. The `deletion_requests` table comes from `sports_court_db/schema.sql`; for an existing database the server creates it on startup, or apply `backend/scripts/add-deletion-requests.sql`.
