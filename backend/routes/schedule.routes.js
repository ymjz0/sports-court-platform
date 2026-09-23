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

// ==========================================
// OPERATING HOURS
// ==========================================

// Public - view schedule
router.get(
    "/facility/:facility_id",
    getOperatingHours
);

// Owner/Admin - create schedule
router.post(
    "/",
    authenticate,
    authorizeRoles("owner", "admin"),
    createOperatingHours
);

// Owner/Admin - update schedule
router.put(
    "/facility/:facility_id/day/:day_of_week",
    authenticate,
    authorizeRoles("owner", "admin"),
    updateOperatingHours
);

// Owner/Admin - delete schedule
router.delete(
    "/facility/:facility_id/day/:day_of_week",
    authenticate,
    authorizeRoles("owner", "admin"),
    deleteOperatingHours
);

module.exports = router;
