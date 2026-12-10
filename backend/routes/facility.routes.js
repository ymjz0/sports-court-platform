const express = require("express");

const {
    createFacility,
    getFacilities,
    getMyFacilities,
    getFacilitiesMap,
    getFacilityById,
    updateFacility,
    getFacilityProofDocument,
    approveFacility,
    rejectFacility,
    deleteFacility,
    deactivateFacility,
    reactivateFacility
} = require("../controllers/facility.controller");

const {
    authenticate,
    optionalAuthenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const facilityProofUpload = require("../middleware/facilityUpload.middleware");

const router = express.Router();

// =====================================================
// ADMIN
// =====================================================

router.get(
    "/map",
    authenticate,
    authorizeRoles("admin"),
    getFacilitiesMap
);

// =====================================================
// PUBLIC
// =====================================================

router.get(
    "/",
    getFacilities
);

// =====================================================
// OWNER
// =====================================================

router.get(
    "/my",
    authenticate,
    authorizeRoles("owner"),
    getMyFacilities
);

router.post(
    "/",
    authenticate,
    authorizeRoles("owner"),
    facilityProofUpload,
    createFacility
);

router.put(
    "/:id",
    authenticate,
    authorizeRoles("owner"),
    updateFacility
);

// Soft delete, admin only. Owners submit a deletion request instead (/api/deletion-requests).
router.delete(
    "/:id",
    authenticate,
    authorizeRoles("admin"),
    deleteFacility
);

// =====================================================
// PROOF DOCUMENT (ADMIN ONLY — owners only upload)
// =====================================================

router.get(
    "/:id/document",
    authenticate,
    authorizeRoles("admin"),
    getFacilityProofDocument
);

router.get(
    "/:id/proof",
    authenticate,
    authorizeRoles("admin"),
    getFacilityProofDocument
);

// =====================================================
// PUBLIC
// =====================================================

router.get(
    "/:id",
    optionalAuthenticate,
    getFacilityById
);

// =====================================================
// ADMIN FACILITY MANAGEMENT
// =====================================================

router.put(
    "/:id/approve",
    authenticate,
    authorizeRoles("admin"),
    approveFacility
);

router.put(
    "/:id/reject",
    authenticate,
    authorizeRoles("admin"),
    rejectFacility
);

router.put(
    "/:id/deactivate",
    authenticate,
    authorizeRoles("admin"),
    deactivateFacility
);

router.put(
    "/:id/reactivate",
    authenticate,
    authorizeRoles("admin"),
    reactivateFacility
);

module.exports = router;
