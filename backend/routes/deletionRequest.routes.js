const express = require("express");

const {
    createDeletionRequest,
    getMyDeletionRequests,
    getDeletionRequests,
    approveDeletionRequest,
    rejectDeletionRequest
} = require("../controllers/deletionRequest.controller");

const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// OWNER
router.post(
    "/",
    authenticate,
    authorizeRoles("owner"),
    createDeletionRequest
);

router.get(
    "/my",
    authenticate,
    authorizeRoles("owner"),
    getMyDeletionRequests
);

// ADMIN
router.get(
    "/",
    authenticate,
    authorizeRoles("admin"),
    getDeletionRequests
);

router.patch(
    "/:id/approve",
    authenticate,
    authorizeRoles("admin"),
    approveDeletionRequest
);

router.patch(
    "/:id/reject",
    authenticate,
    authorizeRoles("admin"),
    rejectDeletionRequest
);

module.exports = router;
