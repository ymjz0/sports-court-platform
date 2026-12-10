const express = require("express");

const {
    createCourt,
    getCourts,
    getCourtsByFacility,
    getOwnerCourtsByFacility,
    getCourtById,
    updateCourt,
    deleteCourt,
    getPendingCourts,
    approveCourt,
    rejectCourt
} = require("../controllers/court.controller");

const {
    getCourtAvailability,
    getCourtAvailabilityRange
} = require("../controllers/availability.controller");

const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();


/*
=====================================================
ADMIN COURT APPROVAL
=====================================================
IMPORTANT:
These routes must come before /:id
=====================================================
*/

router.get(
    "/admin/pending",
    authenticate,
    authorizeRoles("admin"),
    getPendingCourts
);

router.put(
    "/admin/:id/approve",
    authenticate,
    authorizeRoles("admin"),
    approveCourt
);

router.put(
    "/admin/:id/reject",
    authenticate,
    authorizeRoles("admin"),
    rejectCourt
);


/*
=====================================================
OWNER COURTS
=====================================================
Owner can see ALL courts belonging to their facility.
Admin can also access this endpoint.
=====================================================
*/

router.get(
    "/owner/facility/:facility_id",
    authenticate,
    authorizeRoles("owner", "admin"),
    getOwnerCourtsByFacility
);


/*
=====================================================
PUBLIC COURTS
=====================================================
=====================================================
*/

router.get(
    "/",
    getCourts
);

router.get(
    "/facility/:facility_id",
    getCourtsByFacility
);

router.get(
    "/:id",
    getCourtById
);

router.get(
    "/:id/availability",
    getCourtAvailability
);

router.get(
    "/:id/availability/range",
    getCourtAvailabilityRange
);


/*
=====================================================
CREATE COURT
=====================================================
=====================================================
*/

router.post(
    "/",
    authenticate,
    authorizeRoles(
        "owner",
        "admin"
    ),
    createCourt
);


/*
=====================================================
UPDATE COURT
=====================================================
=====================================================
*/

router.put(
    "/:id",
    authenticate,
    authorizeRoles(
        "owner",
        "admin"
    ),
    updateCourt
);


/*
=====================================================
DELETE COURT (ADMIN ONLY)
=====================================================
Owners submit a deletion request instead (/api/deletion-requests).
=====================================================
*/

router.delete(
    "/:id",
    authenticate,
    authorizeRoles("admin"),
    deleteCourt
);


module.exports = router;