const express = require("express");

const router = express.Router();

const {
	getFacilityReservations
} = require("../controllers/reservationapproval.controller");

const {
	authenticate,
	authorizeRoles
} = require("../middleware/auth.middleware");

router.get(
	"/facilities/:facilityId/reservations",
	authenticate,
	authorizeRoles("owner", "admin"),
	getFacilityReservations
);

module.exports = router;
