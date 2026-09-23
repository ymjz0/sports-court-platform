const express = require("express");

const {
    getClosures,
    createClosure,
    deleteClosure
} = require("../controllers/closure.controller");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// ==========================================
// FACILITY CLOSURES
// ==========================================

// Public - view closures
router.get(
    "/facilities/:facilityId/closures",
    getClosures
);

// Owner/Admin - create closure
router.post(
    "/facilities/:facilityId/closures",
    authenticate,
    authorizeRoles("owner", "admin"),
    createClosure
);

// Owner/Admin - delete closure
router.delete(
    "/facilities/:facilityId/closures/:closureId",
    authenticate,
    authorizeRoles("owner", "admin"),
    deleteClosure
);

module.exports = router;
