const express = require("express");

const {
    checkMultiDateAvailability,
    createReservation,
    getMyReservations,
    getPendingReservations,
    getOwnerReservations,
    getCourtReservationsByDate,
    getReservationById,
    cancelReservation,
    reviewReservation,
    invitePlayerToReservation,
    respondToReservationInvite,
    endReservationMatch,
    submitReservationMatchScore,
    confirmReservationMatchScore
} = require("../controllers/reservation.controller");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

// ==========================================
// RESERVATIONS
// ==========================================

// Check multi-date availability & conflicts before submitting
router.post(
    "/check-availability",
    authenticate,
    authorizeRoles("player"),
    checkMultiDateAvailability
);

// Create reservation
router.post(
    "/",
    authenticate,
    authorizeRoles("player"),
    createReservation
);

// Get my reservations
router.get(
    "/my",
    authenticate,
    authorizeRoles("player"),
    getMyReservations
);

// Get reservations awaiting owner/admin review
router.get(
    "/pending",
    authenticate,
    authorizeRoles("owner", "admin"),
    getPendingReservations
);

router.get(
    "/owner",
    authenticate,
    authorizeRoles("owner", "admin"),
    getOwnerReservations
);

// Get active reservations for a court on a specific date (public, for checking availability)
router.get(
    "/court/:court_id/date",
    getCourtReservationsByDate
);

// Get one reservation
router.get(
    "/:id",
    authenticate,
    getReservationById
);

// Invite a player to a private reservation
router.post(
    "/:id/invite",
    authenticate,
    invitePlayerToReservation
);

// Accept or decline invite to a private reservation
router.post(
    "/:id/invite/respond",
    authenticate,
    respondToReservationInvite
);


// End a private reservation match
router.post(
    "/:id/match-end",
    authenticate,
    endReservationMatch
);

// Submit score for private reservation match
router.post(
    "/:id/submit-score",
    authenticate,
    submitReservationMatchScore
);

// Confirm private reservation score
router.post(
    "/:id/confirm-score",
    authenticate,
    confirmReservationMatchScore
);

// Cancel reservation
router.put(
    "/:id/cancel",
    authenticate,
    cancelReservation
);

// Approve or reject reservation
router.put(
    "/:id/:action",
    authenticate,
    authorizeRoles("owner", "admin"),
    reviewReservation
);

module.exports = router;
