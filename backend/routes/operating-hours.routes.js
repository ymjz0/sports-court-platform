const express = require("express");

const {
	getOperatingHours,
	createOperatingHours,
	updateOperatingHours,
	deleteOperatingHours
} = require("../controllers/operating-hours.controller");

const {
	authenticate,
	authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// View facility operating hours
router.get(
	"/facility/:facility_id",
	getOperatingHours
);

// Owner/Admin create hours
router.post(
	"/",
	authenticate,
	authorizeRoles("owner", "admin"),
	createOperatingHours
);

// Owner/Admin update hours
router.put(
	"/facility/:facility_id/day/:day_of_week",
	authenticate,
	authorizeRoles("owner", "admin"),
	updateOperatingHours
);

// Owner/Admin delete hours
router.delete(
	"/facility/:facility_id/day/:day_of_week",
	authenticate,
	authorizeRoles("owner", "admin"),
	deleteOperatingHours
);

module.exports = router;
