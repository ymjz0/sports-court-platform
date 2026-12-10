const express = require("express");

const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const {
    getPendingOwners,
    getOwnerVerificationDocument,
    getOwnerVerificationDocuments,
    getAllOwners,
    approveOwner,
    rejectOwner,
    deactivateOwner,
    activateOwner,
    deleteOwner
} = require("../controllers/admin.controller");

const router = express.Router();


/*
=====================================================
OWNER MANAGEMENT
=====================================================
*/


/*
GET ALL REGISTERED OWNERS
*/

router.get(
    "/owners",
    authenticate,
    authorizeRoles("admin"),
    getAllOwners
);


/*
GET PENDING OWNERS
*/

router.get(
    "/owners/pending",
    authenticate,
    authorizeRoles("admin"),
    getPendingOwners
);

router.get(
    "/owners/:id/verification",
    authenticate,
    authorizeRoles("admin"),
    getOwnerVerificationDocuments
);

router.get(
    "/owners/:id/verification/:documentType",
    authenticate,
    authorizeRoles("admin"),
    getOwnerVerificationDocument
);


/*
APPROVE OWNER
*/

router.patch(
    "/owners/:id/approve",
    authenticate,
    authorizeRoles("admin"),
    approveOwner
);


/*
REJECT OWNER
*/

router.patch(
    "/owners/:id/reject",
    authenticate,
    authorizeRoles("admin"),
    rejectOwner
);


/*
DEACTIVATE OWNER
*/

router.patch(
    "/owners/:id/deactivate",
    authenticate,
    authorizeRoles("admin"),
    deactivateOwner
);


/*
ACTIVATE OWNER
*/

router.patch(
    "/owners/:id/activate",
    authenticate,
    authorizeRoles("admin"),
    activateOwner
);


/*
DELETE OWNER
*/

router.delete(
    "/owners/:id",
    authenticate,
    authorizeRoles("admin"),
    deleteOwner
);


module.exports = router;