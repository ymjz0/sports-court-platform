const express = require("express");

const {
	login,
	getMe
} = require("../controllers/auth.controller");
const {
	requestOwnerVerificationCode,
	verifyOwnerEmailCode
} = require("../controllers/ownerVerification.controller");
const {
	requestPlayerVerificationCode,
	verifyPlayerEmailCode
} = require("../controllers/playerVerification.controller");
const ownerVerificationUpload = require("../middleware/ownerVerificationUpload.middleware");
const {
	authenticate
} = require("../middleware/auth.middleware");
const {
	createRateLimiter
} = require("../middleware/rateLimit.middleware");

const router = express.Router();

const loginLimiter = createRateLimiter({
	windowMs: 15 * 60 * 1000,
	max: 20,
	message: "Too many login attempts. Please wait 15 minutes and try again."
});

const verificationRequestLimiter = createRateLimiter({
	windowMs: 15 * 60 * 1000,
	max: 10,
	message: "Too many verification code requests. Please try again later."
});

const verificationAttemptLimiter = createRateLimiter({
	windowMs: 15 * 60 * 1000,
	max: 15,
	message: "Too many verification attempts. Please try again later."
});

// Owner email verification
router.post(
	"/owner/request-code",
	verificationRequestLimiter,
	ownerVerificationUpload,
	requestOwnerVerificationCode
);
router.post("/owner/verify-code", verificationAttemptLimiter, verifyOwnerEmailCode);

// Player email verification
router.post("/player/request-code", verificationRequestLimiter, requestPlayerVerificationCode);
router.post("/player/verify-code", verificationAttemptLimiter, verifyPlayerEmailCode);

// POST /api/auth/login
router.post("/login", loginLimiter, login);

// GET /api/auth/me
router.get("/me", authenticate, getMe);

module.exports = router;
