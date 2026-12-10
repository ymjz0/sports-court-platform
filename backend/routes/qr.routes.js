const express = require("express");

const {
	generateReservationQR,
	verifyReservationQR,
	revokeReservationQR,
	getCheckInStatus
} = require("../controllers/qr.controller");
const {
	authenticate,
	authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// Generate QR for reservation
router.post(
	"/reservations/:id/qr",
	authenticate,
	generateReservationQR
);

// Owner/admin controlled QR revocation
router.put(
	"/reservations/:id/qr/revoke",
	authenticate,
	authorizeRoles("owner", "admin"),
	revokeReservationQR
);

// Player check-in status (for notification polling)
router.get(
	"/check-in-status",
	authenticate,
	getCheckInStatus
);

// Verify QR and record check-in
router.post(
	"/reservations/verify-qr",
	authenticate,
	authorizeRoles("owner", "admin"),
	verifyReservationQR
);

module.exports = router;