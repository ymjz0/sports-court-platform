const pool = require("../config/database");

/*
    CREATE FACILITY REVIEW

    Player requirements:
    - Must be authenticated
    - Must have a completed reservation
    - Reservation must belong to the player
    - Reservation must belong to the selected facility
    - Player can only review the reservation once
*/
const createFacilityReview = async (req, res) => {
    try {
        const {
            facility_id,
            reservation_id,
            rating,
            review
        } = req.body;

        const playerId = req.user.id;

        // --------------------------------------------------
        // VALIDATE REQUIRED FIELDS
        // --------------------------------------------------

        if (!facility_id || !reservation_id || rating === undefined) {
            return res.status(400).json({
                success: false,
                message: "Facility, reservation, and rating are required."
            });
        }

        // --------------------------------------------------
        // VALIDATE RATING
        // --------------------------------------------------

        const numericRating = Number(rating);

        if (
            !Number.isInteger(numericRating) ||
            numericRating < 1 ||
            numericRating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Rating must be a whole number from 1 to 5."
            });
        }

        // --------------------------------------------------
        // CHECK RESERVATION
        // --------------------------------------------------

        const [reservations] = await pool.query(
            `SELECT
                r.id,
                r.user_id,
                r.status,
                c.facility_id
             FROM reservations r
             INNER JOIN courts c
                 ON r.court_id = c.id
             WHERE r.id = ?
             LIMIT 1`,
            [reservation_id]
        );

        if (reservations.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Reservation not found."
            });
        }

        const reservation = reservations[0];

        // --------------------------------------------------
        // MAKE SURE RESERVATION BELONGS TO PLAYER
        // --------------------------------------------------

        if (reservation.user_id !== playerId) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to review this reservation."
            });
        }

        // --------------------------------------------------
        // MAKE SURE RESERVATION BELONGS TO FACILITY
        // --------------------------------------------------

        if (Number(reservation.facility_id) !== Number(facility_id)) {
            return res.status(400).json({
                success: false,
                message: "This reservation does not belong to the selected facility."
            });
        }

        // --------------------------------------------------
        // ONLY COMPLETED RESERVATIONS CAN BE REVIEWED
        // --------------------------------------------------

        if (reservation.status !== "completed") {
            return res.status(400).json({
                success: false,
                message: "You can only review a completed reservation."
            });
        }

        // --------------------------------------------------
        // CHECK FOR EXISTING REVIEW
        // --------------------------------------------------

        const [existingReviews] = await pool.query(
            `SELECT id
             FROM facility_reviews
             WHERE reservation_id = ?
             AND player_id = ?
             LIMIT 1`,
            [reservation_id, playerId]
        );

        if (existingReviews.length > 0) {
            return res.status(409).json({
                success: false,
                message: "You have already reviewed this reservation."
            });
        }

        // --------------------------------------------------
        // CREATE REVIEW
        // --------------------------------------------------

        const [result] = await pool.query(
            `INSERT INTO facility_reviews
                (
                    facility_id,
                    reservation_id,
                    player_id,
                    rating,
                    review
                )
             VALUES (?, ?, ?, ?, ?)`,
            [
                facility_id,
                reservation_id,
                playerId,
                numericRating,
                review?.trim() || null
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Facility review submitted successfully.",
            review_id: result.insertId
        });

    } catch (error) {
        console.error("Create facility review error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit facility review."
        });
    }
};


/*
    GET FACILITY REVIEWS

    PUBLIC

    Example:
    GET /api/facility-reviews/facility/1
*/
const getFacilityReviews = async (req, res) => {
    try {
        const facilityId = req.params.facility_id;

        const [reviews] = await pool.query(
            `SELECT
                fr.id,
                fr.facility_id,
                fr.reservation_id,
                fr.player_id,
                fr.rating,
                fr.review,
                fr.created_at,
                fr.updated_at,
                CONCAT(
                    u.first_name,
                    ' ',
                    u.last_name
                ) AS player_name
             FROM facility_reviews fr
             INNER JOIN users u
                 ON fr.player_id = u.id
             WHERE fr.facility_id = ?
             ORDER BY fr.created_at DESC`,
            [facilityId]
        );

        return res.json({
            success: true,
            data: reviews
        });

    } catch (error) {
        console.error("Get facility reviews error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve facility reviews."
        });
    }
};


/*
    GET FACILITY RATING SUMMARY

    PUBLIC

    Example:
    GET /api/facility-reviews/facility/1/rating
*/
const getFacilityRating = async (req, res) => {
    try {
        const facilityId = req.params.facility_id;

        const [ratingResult] = await pool.query(
            `SELECT
                COALESCE(ROUND(AVG(rating), 1), 0) AS average_rating,
                COUNT(*) AS total_reviews
             FROM facility_reviews
             WHERE facility_id = ?`,
            [facilityId]
        );

        return res.json({
            success: true,
            data: {
                average_rating: Number(
                    ratingResult[0].average_rating
                ),
                total_reviews: Number(
                    ratingResult[0].total_reviews
                )
            }
        });

    } catch (error) {
        console.error("Get facility rating error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve facility rating."
        });
    }
};


/*
    CHECK WHETHER CURRENT PLAYER CAN REVIEW A RESERVATION
*/
const canReviewReservation = async (req, res) => {
    try {
        const reservationId = req.params.reservation_id;
        const playerId = req.user.id;

        const [reservations] = await pool.query(
            `SELECT
                r.id,
                r.status,
                r.user_id,
                c.facility_id,
                f.name AS facility_name
             FROM reservations r
             INNER JOIN courts c
                 ON r.court_id = c.id
             INNER JOIN facilities f
                 ON c.facility_id = f.id
             WHERE r.id = ?
             LIMIT 1`,
            [reservationId]
        );

        if (reservations.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Reservation not found."
            });
        }

        const reservation = reservations[0];

        if (reservation.user_id !== playerId) {
            return res.json({
                success: true,
                data: {
                    can_review: false,
                    reason: "This reservation does not belong to you."
                }
            });
        }

        if (reservation.status !== "completed") {
            return res.json({
                success: true,
                data: {
                    can_review: false,
                    reason: "Reservation is not completed yet."
                }
            });
        }

        const [existingReviews] = await pool.query(
            `SELECT id
             FROM facility_reviews
             WHERE reservation_id = ?
             AND player_id = ?
             LIMIT 1`,
            [reservationId, playerId]
        );

        if (existingReviews.length > 0) {
            return res.json({
                success: true,
                data: {
                    can_review: false,
                    already_reviewed: true,
                    reason: "You have already reviewed this reservation."
                }
            });
        }

        return res.json({
            success: true,
            data: {
                can_review: true,
                already_reviewed: false,
                facility_id: reservation.facility_id,
                facility_name: reservation.facility_name
            }
        });

    } catch (error) {
        console.error("Check review eligibility error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to check review eligibility."
        });
    }
};


module.exports = {
    createFacilityReview,
    getFacilityReviews,
    getFacilityRating,
    canReviewReservation
};