const express = require("express");

const {
    createCourt,
    getCourts,
    getCourtsByFacility,
    getCourtById,
    updateCourt,
    deleteCourt
} = require("../controllers/court.controller");
const {
    getCourtAvailability
} = require("../controllers/availability.controller");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// ==========================================
// PUBLIC
// ==========================================

// Get all courts
// Optional: ?facility_id=1
router.get("/", getCourts);

// Get active courts for one facility
router.get("/facility/:facility_id", getCourtsByFacility);

// Get one court
router.get("/:id", getCourtById);

// Get availability for one court on a date
router.get("/:id/availability", getCourtAvailability);

// ==========================================
// PROTECTED
// ==========================================

// Create court
router.post("/", authenticate, authorizeRoles("owner", "admin"), createCourt);

// Update court
router.put("/:id", authenticate, authorizeRoles("owner", "admin"), updateCourt);

// Deactivate court
router.delete("/:id", authenticate, authorizeRoles("owner", "admin"), deleteCourt);

module.exports = router;
