const pool = require("../config/database");

const getReservationParticipants = async (reservationId) => {
    const [participants] = await pool.query(
        `SELECT rp.id, rp.reservation_id, rp.user_id, rp.role, rp.status, rp.joined_at,
                u.first_name, u.last_name, u.email
         FROM reservation_players rp
         INNER JOIN users u ON u.id = rp.user_id
         WHERE rp.reservation_id = ?
         ORDER BY rp.role = 'host' DESC, rp.joined_at ASC`,
        [reservationId]
    );

    return participants;
};

const getReservationInvites = async (reservationId) => {
    const [invites] = await pool.query(
        `SELECT ri.id, ri.reservation_id, ri.inviter_user_id, ri.invitee_user_id, ri.email, ri.status,
                ri.created_at, ri.updated_at,
                inviter.first_name AS inviter_first_name,
                inviter.last_name AS inviter_last_name,
                invitee.first_name AS invitee_first_name,
                invitee.last_name AS invitee_last_name
         FROM reservation_invites ri
         LEFT JOIN users inviter ON inviter.id = ri.inviter_user_id
         LEFT JOIN users invitee ON invitee.id = ri.invitee_user_id
         WHERE ri.reservation_id = ?
         ORDER BY ri.created_at DESC`,
        [reservationId]
    );

    return invites;
};

const getReservationMatchForReservation = async (reservationId) => {
    const [matches] = await pool.query(
        `SELECT *
         FROM reservation_matches
         WHERE reservation_id = ?
         LIMIT 1`,
        [reservationId]
    );

    return matches[0] || null;
};

const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);
    return date.toISOString().slice(0, 10) === value;
};
const isValidTime = (value) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value || "");

const getMyReservations = async (req, res) => {
    try {
        const [reservations] = await pool.query(
            `SELECT reservations.id, reservations.user_id, reservations.court_id,
                    reservations.reservation_date, reservations.start_time,
                    reservations.end_time, reservations.purpose,
                    reservations.number_of_players, reservations.status,
                    reservations.notes, reservations.approved_by,
                    reservations.approved_at, reservations.created_at,
                    reservations.updated_at, courts.name AS court_name,
                    facilities.name AS facility_name, sports.name AS sport_name
             FROM reservations
             INNER JOIN courts ON reservations.court_id = courts.id
             INNER JOIN facilities ON courts.facility_id = facilities.id
             INNER JOIN sports ON courts.sport_id = sports.id
             WHERE reservations.user_id = ?
             ORDER BY reservations.reservation_date DESC, reservations.start_time DESC`,
            [req.user.id]
        );

        return res.json({ success: true, data: reservations });
    } catch (error) {
        console.error("Get reservations error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve reservations." });
    }
};

const getPendingReservations = async (req, res) => {
    try {
        const params = [];
        let query = `
            SELECT reservations.id, reservations.user_id, reservations.court_id,
                   reservations.reservation_date, reservations.start_time,
                   reservations.end_time, reservations.purpose,
                   reservations.number_of_players, reservations.status,
                   reservations.notes, reservations.created_at,
                   users.first_name AS player_first_name, users.last_name AS player_last_name,
                   users.email AS player_email, courts.name AS court_name,
                   facilities.id AS facility_id, facilities.name AS facility_name,
                   sports.name AS sport_name
            FROM reservations
            INNER JOIN users ON reservations.user_id = users.id
            INNER JOIN courts ON reservations.court_id = courts.id
            INNER JOIN facilities ON courts.facility_id = facilities.id
            INNER JOIN sports ON courts.sport_id = sports.id
            WHERE reservations.status = 'pending'`;

        if (req.user.role !== "admin") {
            query += " AND facilities.owner_id = ?";
            params.push(req.user.id);
        }

        query += " ORDER BY reservations.reservation_date ASC, reservations.start_time ASC";
        const [reservations] = await pool.query(query, params);

        return res.json({ success: true, data: reservations });
    } catch (error) {
        console.error("Get pending reservations error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve pending reservations." });
    }
};

const getReservationById = async (req, res) => {
    try {
        const [reservations] = await pool.query(
            `SELECT reservations.id, reservations.user_id, reservations.court_id,
                    reservations.reservation_date, reservations.start_time,
                    reservations.end_time, reservations.purpose,
                    reservations.number_of_players, reservations.status,
                    reservations.notes, reservations.created_at,
                    courts.name AS court_name, facilities.id AS facility_id,
                    facilities.name AS facility_name, facilities.owner_id
             FROM reservations
             INNER JOIN courts ON reservations.court_id = courts.id
             INNER JOIN facilities ON courts.facility_id = facilities.id
             WHERE reservations.id = ?
             LIMIT 1`,
            [req.params.id]
        );

        if (reservations.length === 0) {
            return res.status(404).json({ success: false, message: "Reservation not found." });
        }

        const reservation = reservations[0];
        const canView = req.user.role === "admin" ||
            reservation.user_id === req.user.id;

        if (!canView) {
            return res.status(403).json({ success: false, message: "You are not authorized to view this reservation." });
        }

        const participants = await getReservationParticipants(reservation.id);
        const invites = await getReservationInvites(reservation.id);

        return res.json({
            success: true,
            data: {
                ...reservation,
                participants,
                invites
            }
        });
    } catch (error) {
        console.error("Get reservation error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve reservation." });
    }
};

const createReservation = async (req, res) => {
    let connection;

    try {
        connection = await pool.getConnection();
        const {
            court_id,
            reservation_date,
            start_time,
            end_time,
            purpose,
            number_of_players,
            notes
        } = req.body;

        if (!court_id || !reservation_date || !start_time || !end_time) {
            return res.status(400).json({
                success: false,
                message: "Court, date, start time, and end time are required."
            });
        }

        if (!isValidDate(reservation_date) || !isValidTime(start_time) || !isValidTime(end_time)) {
            return res.status(400).json({
                success: false,
                message: "Court, date, start time, and end time must be valid."
            });
        }

        if (start_time >= end_time) {
            return res.status(400).json({
                success: false,
                message: "End time must be later than start time."
            });
        }

        if (number_of_players !== undefined &&
            (!Number.isInteger(Number(number_of_players)) || Number(number_of_players) < 1)) {
            return res.status(400).json({
                success: false,
                message: "number_of_players must be a positive integer."
            });
        }

        await connection.beginTransaction();

        const [courts] = await connection.query(
            `SELECT courts.id, courts.capacity, courts.status AS court_status,
                    facilities.id AS facility_id, facilities.status AS facility_status
             FROM courts
             INNER JOIN facilities ON courts.facility_id = facilities.id
             WHERE courts.id = ?
             FOR UPDATE`,
            [court_id]
        );

        if (courts.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: "Court not found." });
        }

        const court = courts[0];
        if (court.court_status !== "active") {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "This court is not currently available for reservation." });
        }

        if (court.facility_status !== "active") {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "This facility is not currently available." });
        }

        if (court.capacity && number_of_players && Number(number_of_players) > court.capacity) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "Number of players exceeds court capacity." });
        }

        const [closures] = await connection.query(
            "SELECT id FROM facility_closures WHERE facility_id = ? AND closure_date = ? LIMIT 1",
            [court.facility_id, reservation_date]
        );
        if (closures.length > 0) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: "The facility is closed on this date." });
        }

        const [hours] = await connection.query(
            `SELECT open_time, close_time, status
             FROM operating_hours
             WHERE facility_id = ?
             AND day_of_week = ((DAYOFWEEK(?) + 5) % 7) + 1
             LIMIT 1`,
            [court.facility_id, reservation_date]
        );
        if (hours.length === 0) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "The facility has no operating hours configured for this day." });
        }

        if (hours[0].status !== "open") {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "The facility is closed on this day." });
        }

        if (start_time < hours[0].open_time || end_time > hours[0].close_time) {
            await connection.rollback();
            return res.status(400).json({
                success: false,
                message: `Reservation must be within operating hours: ${hours[0].open_time} - ${hours[0].close_time}.`
            });
        }

        const [overlaps] = await connection.query(
            `SELECT id, start_time, end_time
             FROM reservations
             WHERE court_id = ?
             AND reservation_date = ?
             AND status IN ('pending', 'approved')
             AND start_time < ?
             AND end_time > ?
             LIMIT 1`,
            [court_id, reservation_date, end_time, start_time]
        );
        if (overlaps.length > 0) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "This court is already reserved during the selected time.",
                conflict: {
                    reservation_id: overlaps[0].id,
                    start_time: overlaps[0].start_time,
                    end_time: overlaps[0].end_time
                }
            });
        }

        const [result] = await connection.query(
            `INSERT INTO reservations
             (user_id, court_id, reservation_date, start_time, end_time, purpose, number_of_players, status, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
            [req.user.id, court_id, reservation_date, start_time, end_time,
                purpose || null, number_of_players || 1, notes || null]
        );

        await connection.query(
            `INSERT INTO reservation_players (reservation_id, user_id, role, status)
             VALUES (?, ?, 'host', 'accepted')`,
            [result.insertId, req.user.id]
        );

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: "Reservation created successfully.",
            reservation_id: result.insertId,
            status: "pending"
        });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            console.error("Reservation rollback error:", rollbackError);
        }
        console.error("Create reservation error:", error);
        return res.status(500).json({ success: false, message: "Failed to create reservation." });
    } finally {
        if (connection) {
            connection.release();
        }
    }
};

const cancelReservation = async (req, res) => {
    try {
        const [reservations] = await pool.query(
            "SELECT id, user_id, status FROM reservations WHERE id = ? LIMIT 1",
            [req.params.id]
        );

        if (reservations.length === 0) {
            return res.status(404).json({ success: false, message: "Reservation not found." });
        }

        const reservation = reservations[0];
        if (req.user.role !== "admin" && reservation.user_id !== req.user.id) {
            return res.status(403).json({ success: false, message: "You are not authorized to cancel this reservation." });
        }
        if (["cancelled", "rejected", "completed"].includes(reservation.status)) {
            return res.status(409).json({ success: false, message: "This reservation cannot be cancelled." });
        }

        await pool.query("UPDATE reservations SET status = 'cancelled' WHERE id = ?", [req.params.id]);
        return res.json({ success: true, message: "Reservation cancelled successfully." });
    } catch (error) {
        console.error("Cancel reservation error:", error);
        return res.status(500).json({ success: false, message: "Failed to cancel reservation." });
    }
};

const reviewReservation = async (req, res) => {
    const connection = await pool.getConnection();
    const nextStatus = req.params.action === "approve" ? "approved" : "rejected";

    try {
        await connection.beginTransaction();

        const [reservations] = await connection.query(
            `SELECT reservations.id, reservations.status, reservations.court_id,
                    reservations.reservation_date, reservations.start_time,
                    reservations.end_time, facilities.owner_id
             FROM reservations
             INNER JOIN courts ON reservations.court_id = courts.id
             INNER JOIN facilities ON courts.facility_id = facilities.id
             WHERE reservations.id = ?
             FOR UPDATE`,
            [req.params.id]
        );

        if (reservations.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: "Reservation not found." });
        }

        const reservation = reservations[0];
        if (req.user.role !== "admin" && reservation.owner_id !== req.user.id) {
            await connection.rollback();
            return res.status(403).json({ success: false, message: "You are not authorized to review this reservation." });
        }

        if (reservation.status !== "pending") {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: `Only pending reservations can be ${nextStatus === "approved" ? "approved" : "rejected"}.`
            });
        }

        if (nextStatus === "approved") {
            await connection.query("SELECT id FROM courts WHERE id = ? FOR UPDATE", [reservation.court_id]);

            const [overlaps] = await connection.query(
                `SELECT id
                 FROM reservations
                 WHERE court_id = ?
                 AND reservation_date = ?
                 AND status = 'approved'
                 AND id <> ?
                 AND start_time < ?
                 AND end_time > ?
                 LIMIT 1`,
                [reservation.court_id, reservation.reservation_date, reservation.id,
                    reservation.end_time, reservation.start_time]
            );

            if (overlaps.length > 0) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: "This reservation conflicts with an approved reservation.",
                    conflict: { reservation_id: overlaps[0].id }
                });
            }
        }

        await connection.query(
            "UPDATE reservations SET status = ?, approved_by = ?, approved_at = NOW() WHERE id = ? AND status = 'pending'",
            [nextStatus, req.user.id, reservation.id]
        );
        await connection.commit();

        return res.json({
            success: true,
            message: `Reservation ${nextStatus} successfully.`,
            reservation_id: reservation.id,
            status: nextStatus
        });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            console.error("Review reservation rollback error:", rollbackError);
        }
        console.error("Review reservation error:", error);
        return res.status(500).json({ success: false, message: "Failed to review reservation." });
    } finally {
        connection.release();
    }
};

const invitePlayerToReservation = async (req, res) => {
    try {
        const reservationId = Number(req.params.id);
        const inviteeUserId = Number(req.body.user_id);

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        if (!Number.isInteger(inviteeUserId) || inviteeUserId <= 0) {
            return res.status(400).json({ success: false, message: "Valid invitee user_id is required." });
        }

        const [reservations] = await pool.query(
            `SELECT id, user_id, status
             FROM reservations
             WHERE id = ?
             LIMIT 1`,
            [reservationId]
        );

        if (reservations.length === 0) {
            return res.status(404).json({ success: false, message: "Reservation not found." });
        }

        if (reservations[0].user_id !== req.user.id && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Only the reservation host can invite players." });
        }

        if (inviteeUserId === req.user.id) {
            return res.status(400).json({ success: false, message: "The host cannot invite themselves." });
        }

        const [existingInvite] = await pool.query(
            `SELECT id, status
             FROM reservation_invites
             WHERE reservation_id = ? AND invitee_user_id = ?
             LIMIT 1`,
            [reservationId, inviteeUserId]
        );

        if (existingInvite.length > 0 && existingInvite[0].status !== "declined") {
            return res.status(409).json({
                success: false,
                message: "This player already has a reservation invite for this booking."
            });
        }

        await pool.query(
            `INSERT INTO reservation_invites (reservation_id, inviter_user_id, invitee_user_id, status)
             VALUES (?, ?, ?, 'pending')
             ON DUPLICATE KEY UPDATE
             status = 'pending',
             inviter_user_id = VALUES(inviter_user_id),
             updated_at = CURRENT_TIMESTAMP`,
            [reservationId, req.user.id, inviteeUserId]
        );

        await pool.query(
            `INSERT INTO reservation_players (reservation_id, user_id, role, status)
             VALUES (?, ?, 'guest', 'pending')
             ON DUPLICATE KEY UPDATE
             role = 'guest',
             status = 'pending',
             joined_at = CURRENT_TIMESTAMP`,
            [reservationId, inviteeUserId]
        );

        return res.status(201).json({
            success: true,
            message: "Player invite sent successfully.",
            data: {
                reservation_id: reservationId,
                invitee_user_id: inviteeUserId,
                status: "pending"
            }
        });
    } catch (error) {
        console.error("Invite player to reservation error:", error);
        return res.status(500).json({ success: false, message: "Failed to invite player." });
    }
};

const respondToReservationInvite = async (req, res) => {
    try {
        const reservationId = Number(req.params.id);
        const inviteeUserId = Number(req.user.id);
        const status = String(req.body.status || "").toLowerCase();

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        if (!['accepted', 'declined'].includes(status)) {
            return res.status(400).json({ success: false, message: "status must be either accepted or declined." });
        }

        const [inviteRows] = await pool.query(
            `SELECT id, status
             FROM reservation_invites
             WHERE reservation_id = ? AND invitee_user_id = ?
             LIMIT 1`,
            [reservationId, inviteeUserId]
        );

        if (inviteRows.length === 0) {
            return res.status(404).json({ success: false, message: "No invitation found for this player." });
        }

        await pool.query(
            `UPDATE reservation_invites
             SET status = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [status, inviteRows[0].id]
        );

        await pool.query(
            `UPDATE reservation_players
             SET status = ?, joined_at = CURRENT_TIMESTAMP
             WHERE reservation_id = ? AND user_id = ?`,
            [status === "accepted" ? "accepted" : "declined", reservationId, inviteeUserId]
        );

        return res.json({
            success: true,
            message: `Invitation ${status} successfully.`,
            data: {
                reservation_id: reservationId,
                user_id: inviteeUserId,
                status
            }
        });
    } catch (error) {
        console.error("Respond to reservation invite error:", error);
        return res.status(500).json({ success: false, message: "Failed to update invite response." });
    }
};

const endReservationMatch = async (req, res) => {
    try {
        const reservationId = Number(req.params.id);

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        const [reservation] = await pool.query(
            `SELECT id, user_id, status
             FROM reservations
             WHERE id = ?
             LIMIT 1`,
            [reservationId]
        );

        if (reservation.length === 0) {
            return res.status(404).json({ success: false, message: "Reservation not found." });
        }

        const [players] = await pool.query(
            `SELECT user_id, role, status
             FROM reservation_players
             WHERE reservation_id = ?
               AND status = 'accepted'`,
            [reservationId]
        );

        if (players.length !== 2) {
            return res.status(400).json({
                success: false,
                message: "Both players must accept the private reservation before match end can be recorded."
            });
        }

        const hostUserId = Number(reservation[0].user_id);
        const guestUserId = players.find((player) => Number(player.user_id) !== hostUserId)?.user_id;

        if (!guestUserId) {
            return res.status(400).json({ success: false, message: "No guest player is assigned to this reservation." });
        }

        if (!players.some((player) => Number(player.user_id) === req.user.id)) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

        let match = await getReservationMatchForReservation(reservationId);

        if (!match) {
            const [insertResult] = await pool.query(
                `INSERT INTO reservation_matches
                 (reservation_id, host_user_id, guest_user_id, status)
                 VALUES (?, ?, ?, 'waiting_for_match_end')`,
                [reservationId, hostUserId, guestUserId]
            );
            match = { id: insertResult.insertId, host_user_id: hostUserId, guest_user_id: guestUserId, status: 'waiting_for_match_end' };
        }

        const isHost = Number(req.user.id) === Number(match.host_user_id);
        const isGuest = Number(req.user.id) === Number(match.guest_user_id);

        if (!isHost && !isGuest) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

        const updateColumns = isHost
            ? { host_ended_at: "NOW()" }
            : { guest_ended_at: "NOW()" };

        await pool.query(
            `UPDATE reservation_matches
             SET ${isHost ? "host_ended_at = NOW()" : "guest_ended_at = NOW()"},
                 status = CASE
                    WHEN host_ended_at IS NOT NULL AND guest_ended_at IS NOT NULL THEN 'match_ended'
                    ELSE 'waiting_for_match_end'
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [match.id]
        );

        const updatedMatch = await getReservationMatchForReservation(reservationId);

        return res.json({
            success: true,
            message: "Match end confirmed by a player.",
            data: {
                reservation_id: reservationId,
                match_id: updatedMatch.id,
                status: updatedMatch.status,
                host_ended_at: updatedMatch.host_ended_at,
                guest_ended_at: updatedMatch.guest_ended_at,
                score_submission_ready: updatedMatch.status === "match_ended"
            }
        });
    } catch (error) {
        console.error("End reservation match error:", error);
        return res.status(500).json({ success: false, message: "Failed to end reservation match." });
    }
};

const submitReservationMatchScore = async (req, res) => {
    try {
        const reservationId = Number(req.params.id);
        const hostScore = Number(req.body.host_score);
        const guestScore = Number(req.body.guest_score);

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        if (!Number.isInteger(hostScore) || !Number.isInteger(guestScore) || hostScore < 0 || guestScore < 0) {
            return res.status(400).json({ success: false, message: "Scores must be non-negative integers." });
        }

        const match = await getReservationMatchForReservation(reservationId);
        if (!match) {
            return res.status(404).json({ success: false, message: "No reservation match found." });
        }

        if (!match.host_ended_at || !match.guest_ended_at) {
            return res.status(400).json({ success: false, message: "Both players must click Match End before score submission is allowed." });
        }

        if (req.user.id !== match.host_user_id && req.user.id !== match.guest_user_id) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

        if (match.submitted_by_user_id && Number(match.submitted_by_user_id) !== req.user.id) {
            return res.status(409).json({ success: false, message: "A score has already been submitted by the other player." });
        }

        const winnerUserId = hostScore > guestScore ? match.host_user_id : guestScore > hostScore ? match.guest_user_id : null;

        await pool.query(
            `UPDATE reservation_matches
             SET host_score = ?,
                 guest_score = ?,
                 submitted_by_user_id = ?,
                 submitted_at = NOW(),
                 winner_user_id = ?,
                 status = 'score_submitted',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [hostScore, guestScore, req.user.id, winnerUserId, match.id]
        );

        return res.json({
            success: true,
            message: "Reservation score submitted successfully.",
            data: {
                reservation_id: reservationId,
                match_id: match.id,
                host_score: hostScore,
                guest_score: guestScore,
                winner_user_id: winnerUserId,
                status: "score_submitted"
            }
        });
    } catch (error) {
        console.error("Submit reservation match score error:", error);
        return res.status(500).json({ success: false, message: "Failed to submit reservation score." });
    }
};

const confirmReservationMatchScore = async (req, res) => {
    try {
        const reservationId = Number(req.params.id);

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        const match = await getReservationMatchForReservation(reservationId);
        if (!match) {
            return res.status(404).json({ success: false, message: "No reservation match found." });
        }

        const currentUserId = Number(req.user.id);
        if (currentUserId !== Number(match.host_user_id) && currentUserId !== Number(match.guest_user_id)) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

        if (!match.submitted_by_user_id) {
            return res.status(400).json({ success: false, message: "The score must be submitted before it can be confirmed." });
        }

        if (Number(match.submitted_by_user_id) === currentUserId) {
            return res.status(403).json({ success: false, message: "The player who submitted the score cannot confirm it." });
        }

        if (match.confirmed_by_user_id) {
            return res.status(409).json({ success: false, message: "This reservation score has already been confirmed." });
        }

        await pool.query(
            `UPDATE reservation_matches
             SET confirmed_by_user_id = ?,
                 confirmed_at = NOW(),
                 status = 'confirmed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [currentUserId, match.id]
        );

        await pool.query(
            `UPDATE reservations
             SET status = 'completed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [reservationId]
        );

        return res.json({
            success: true,
            message: "Reservation score confirmed successfully.",
            data: {
                reservation_id: reservationId,
                match_id: match.id,
                confirmed_by_user_id: currentUserId,
                winner_user_id: match.winner_user_id,
                status: "confirmed"
            }
        });
    } catch (error) {
        console.error("Confirm reservation match score error:", error);
        return res.status(500).json({ success: false, message: "Failed to confirm reservation score." });
    }
};

module.exports = {
    createReservation,
    getMyReservations,
    getReservations: getMyReservations,
    getPendingReservations,
    getReservationById,
    cancelReservation,
    reviewReservation,
    invitePlayerToReservation,
    respondToReservationInvite,
    endReservationMatch,
    submitReservationMatchScore,
    confirmReservationMatchScore
};
