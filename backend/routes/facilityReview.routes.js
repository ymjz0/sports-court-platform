const express = require("express");

const {
    createFacilityReview,
    getFacilityReviews,
    getFacilityRating,
    canReviewReservation
} = require("../controllers/facilityReview.controller");

const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();


// --------------------------------------------------
// PUBLIC
// --------------------------------------------------

// Get all reviews for a facility
router.get(
    "/facility/:facility_id",
    getFacilityReviews
);

// Get average rating and review count
router.get(
    "/facility/:facility_id/rating",
    getFacilityRating
);


// --------------------------------------------------
// PLAYER
// --------------------------------------------------

// Check if player can review reservation
router.get(
    "/reservation/:reservation_id/can-review",
    authenticate,
    authorizeRoles("player"),
    canReviewReservation
);

// Submit facility review
router.post(
    "/",
    authenticate,
    authorizeRoles("player"),
    createFacilityReview
);


module.exports = router;