const express = require("express");

const {
    getOpenPlaySessions,
    getOpenPlaySessionById,
    createOpenPlaySession,
    joinOpenPlaySession,
    getMyOpenPlaySessions,
    generateOpenPlayParticipantQR,
    verifyOpenPlayParticipantQR,
    endOpenPlayMatch,
    submitOpenPlayScore,
    confirmOpenPlayScore,
    terminateOpenPlaySession
} = require("../controllers/openPlay.controller");

const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/", getOpenPlaySessions);
router.get("/me", authenticate, authorizeRoles("player"), getMyOpenPlaySessions);
router.get("/:id", getOpenPlaySessionById);
router.post("/", authenticate, authorizeRoles("player"), createOpenPlaySession);
router.post("/:id/join", authenticate, authorizeRoles("player"), joinOpenPlaySession);
router.post("/:id/qr", authenticate, authorizeRoles("player"), generateOpenPlayParticipantQR);
router.post("/:id/match-end", authenticate, authorizeRoles("player"), endOpenPlayMatch);
router.post("/:id/terminate", authenticate, authorizeRoles("player", "owner", "admin"), terminateOpenPlaySession);
router.post("/:id/submit-score", authenticate, authorizeRoles("player"), submitOpenPlayScore);
router.post("/:id/confirm-score", authenticate, authorizeRoles("player"), confirmOpenPlayScore);
router.post("/verify-qr", authenticate, authorizeRoles("owner", "admin"), verifyOpenPlayParticipantQR);

module.exports = router;
