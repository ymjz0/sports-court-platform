const express = require("express");

const {
    getOwnerMonthlyStats,
    getOwnerTransactions
} = require("../controllers/owner.controller");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get(
    "/stats",
    authenticate,
    authorizeRoles("owner"),
    getOwnerMonthlyStats
);

router.get(
    "/transactions",
    authenticate,
    authorizeRoles("owner"),
    getOwnerTransactions
);

module.exports = router;
