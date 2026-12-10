const express = require("express");
const { authenticate } = require("../middleware/auth.middleware");
const {
    getPlayerProfile,
    updatePlayerAvatar,
    updatePlayerProfile
} = require("../controllers/player.controller");

const router = express.Router();

// All player routes require authentication
router.use(authenticate);

// GET  /api/player/profile  – fetch full profile + stats + recent matches
router.get("/profile", getPlayerProfile);

// PUT  /api/player/profile  – update name / phone
router.put("/profile", updatePlayerProfile);

// PUT  /api/player/avatar   – update avatar (base64 or preset)
router.put("/avatar", updatePlayerAvatar);

module.exports = router;
