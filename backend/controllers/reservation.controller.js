const pool = require("../config/database");
const { ensureClosureCourtSchema } = require("./closure.controller");
const { ensureMultiPlayerCheckInSchema } = require("./qr.controller");

const getReservationParticipants = async (reservationId) => {
    await ensureMultiPlayerCheckInSchema();
    const [participants] = await pool.query(
        `SELECT rp.id, rp.reservation_id, rp.user_id, rp.role, rp.status, rp.joined_at,
                u.first_name, u.last_name, u.email, u.avatar_url,
                EXISTS(
                    SELECT 1 FROM check_ins ci
                    WHERE ci.reservation_id = rp.reservation_id
                      AND ci.status = 'verified'
                      AND (ci.user_id = rp.user_id OR (ci.user_id IS NULL AND rp.role = 'host'))
                ) AS checked_in
         FROM reservation_players rp
         INNER JOIN users u ON u.id = rp.user_id
         WHERE rp.reservation_id = ?
         ORDER BY rp.role = 'host' DESC, rp.joined_at ASC`,
        [reservationId]
    );

    return participants.map((p) => ({
        ...p,
        checked_in: Boolean(p.checked_in)
    }));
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

let resMatchSchemaEnsured = false;
const ensureMultiPlayerReservationMatchSchema = async () => {
    if (resMatchSchemaEnsured) return;
    try {
        const [indexes] = await pool.query(`SHOW INDEX FROM reservation_matches`);
        const hasNonUnique = indexes.some(
            (idx) => idx.Column_name === "reservation_id" && Number(idx.Non_unique) === 1
        );
        if (!hasNonUnique) {
            await pool.query(`ALTER TABLE reservation_matches ADD INDEX idx_reservation_match_session (reservation_id)`);
        }
        const uniqueIdx = indexes.find(
            (idx) =>
                idx.Column_name === "reservation_id" &&
                Number(idx.Non_unique) === 0 &&
                idx.Key_name !== "PRIMARY"
        );
        if (uniqueIdx) {
            await pool.query(`ALTER TABLE reservation_matches DROP INDEX \`${uniqueIdx.Key_name}\``);
        }
        resMatchSchemaEnsured = true;
    } catch (err) {
        console.error("ensureMultiPlayerReservationMatchSchema warning:", err.message);
    }
};

const getReservationMatchForReservation = async (reservationId, userId = null) => {
    if (userId) {
        const [userMatches] = await pool.query(
            `SELECT rm.*,
                    uh.first_name AS host_first_name,
                    uh.last_name AS host_last_name,
                    ug.first_name AS guest_first_name,
                    ug.last_name AS guest_last_name
             FROM reservation_matches rm
             LEFT JOIN users uh ON uh.id = rm.host_user_id
             LEFT JOIN users ug ON ug.id = rm.guest_user_id
             WHERE rm.reservation_id = ?
               AND (rm.host_user_id = ? OR rm.guest_user_id = ?)
             ORDER BY (rm.status IN ('waiting_for_match_end', 'match_ended', 'score_submitted')) DESC, rm.id DESC
             LIMIT 1`,
            [reservationId, userId, userId]
        );
        return userMatches[0] || null;
    }

    const [matches] = await pool.query(
        `SELECT rm.*,
                uh.first_name AS host_first_name,
                uh.last_name AS host_last_name,
                ug.first_name AS guest_first_name,
                ug.last_name AS guest_last_name
         FROM reservation_matches rm
         LEFT JOIN users uh ON uh.id = rm.host_user_id
         LEFT JOIN users ug ON ug.id = rm.guest_user_id
         WHERE rm.reservation_id = ?
         ORDER BY rm.id DESC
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

const cleanupAllExpiredReservations = async () => {
    try {
        // Mark past approved reservations as completed
        await pool.query(
            `UPDATE reservations
             SET status = 'completed', updated_at = CURRENT_TIMESTAMP
             WHERE status = 'approved'
               AND TIMESTAMP(reservation_date, end_time) <= NOW()`
        );

        // Mark past pending reservations as cancelled/expired
        await pool.query(
            `UPDATE reservations
             SET status = 'cancelled',
                 notes = CASE
                     WHEN notes IS NULL OR notes = '' THEN 'Expired pending reservation'
                     ELSE CONCAT(notes, ' [Expired]')
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE status = 'pending'
               AND TIMESTAMP(reservation_date, start_time) <= NOW()`
        );
    } catch (err) {
        console.error("Cleanup expired reservations error:", err);
    }
};

const getMyReservations = async (req, res) => {
    try {
        await cleanupAllExpiredReservations();
        await ensureMultiPlayerCheckInSchema();

        const [reservations] = await pool.query(
            `SELECT
                    reservations.id, reservations.user_id, reservations.court_id,
                    DATE_FORMAT(reservations.reservation_date, '%Y-%m-%d') AS reservation_date,
                    reservations.start_time,
                    reservations.end_time, reservations.purpose,
                    reservations.number_of_players, reservations.status,
                    reservations.notes, reservations.approved_by,
                    reservations.approved_at, reservations.created_at,
                    reservations.updated_at, courts.name AS court_name,
                    facilities.id AS facility_id, facilities.name AS facility_name, sports.name AS sport_name,
                    host_user.first_name AS host_first_name,
                    host_user.last_name AS host_last_name
             FROM reservations
             INNER JOIN courts ON reservations.court_id = courts.id
             INNER JOIN facilities ON courts.facility_id = facilities.id
             INNER JOIN sports ON courts.sport_id = sports.id
             INNER JOIN users host_user ON reservations.user_id = host_user.id
             LEFT JOIN reservation_players rp
                 ON rp.reservation_id = reservations.id
                AND rp.user_id = ?
             WHERE (reservations.user_id = ? OR (rp.user_id = ? AND rp.status IN ('pending', 'accepted')))
               AND reservations.status IN ('pending', 'approved')
               AND TIMESTAMP(reservations.reservation_date, reservations.end_time) > NOW()
             ORDER BY reservations.reservation_date ASC, reservations.start_time ASC`,
            [req.user.id, req.user.id, req.user.id]
        );

        const enriched = await Promise.all(
            reservations.map(async (r) => {
                const participants = await getReservationParticipants(r.id);
                const invites = await getReservationInvites(r.id);
                const match = await getReservationMatchForReservation(r.id, req.user.id);

                const isHost = Number(r.user_id) === Number(req.user.id);
                const myParticipant = participants.find(
                    (p) => Number(p.user_id) === Number(req.user.id)
                );
                const acceptedParticipants = participants.filter((p) => p.status === "accepted");
                const checkedInCount = acceptedParticipants.filter((p) => p.checked_in).length;

                return {
                    ...r,
                    my_role: isHost ? "host" : (myParticipant?.role || "guest"),
                    my_invite_status: isHost ? "accepted" : (myParticipant?.status || "pending"),
                    participants,
                    invites,
                    checked_in: Boolean(myParticipant?.checked_in),
                    checked_in_count: checkedInCount,
                    accepted_count: acceptedParticipants.length,
                    all_checked_in:
                        acceptedParticipants.length >= 2 &&
                        checkedInCount >= acceptedParticipants.length,
                    match
                };
            })
        );

        return res.json({ success: true, data: enriched });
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

// Generates a UUID v4 without external dependencies
const generateUUID = () => {
    const hex = () => Math.floor(Math.random() * 16).toString(16);
    const seg = (n) => Array.from({ length: n }, hex).join("");
    return `${seg(8)}-${seg(4)}-4${seg(3)}-${["8","9","a","b"][Math.floor(Math.random()*4)]}${seg(3)}-${seg(12)}`;
};

const formatTime12 = (timeStr) => {
    if (!timeStr) return "";
    const [hRaw, mRaw] = String(timeStr).split(":");
    const h = Number(hRaw);
    if (Number.isNaN(h)) return timeStr;
    return `${h % 12 || 12}:${mRaw || "00"} ${h >= 12 ? "PM" : "AM"}`;
};

// Inspects a single date against court/facility rules and returns structured availability details.
const inspectDateForReservation = async (connection, courtId, facilityId, reservationDate, startTime, endTime) => {
    // 1. Whole-day facility or court closure
    await ensureClosureCourtSchema();
    const [closures] = await connection.query(
        `SELECT id, court_id, reason
         FROM facility_closures
         WHERE facility_id = ?
           AND (court_id IS NULL OR court_id = ?)
           AND closure_date = ?
         ORDER BY court_id IS NULL DESC
         LIMIT 1`,
        [facilityId, courtId, reservationDate]
    );
    if (closures.length > 0) {
        const reason = closures[0].reason?.trim();
        const isCourtClosure = Boolean(closures[0].court_id);
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: "closed",
            occupied_slots: [],
            operating_hours: null,
            reason: isCourtClosure
                ? (reason ? `Court is closed — ${reason}` : "Court is closed on this date.")
                : (reason ? `Facility is closed — ${reason}` : "Facility is closed on this date.")
        };
    }

    // 2. Granular closures
    const [granularClosures] = await connection.query(
        `SELECT id, reason
         FROM closures
         WHERE facility_id = ?
           AND (court_id IS NULL OR court_id = ?)
           AND status = 'active'
           AND DATE(end_datetime) >= ?
           AND DATE(start_datetime) <= ?
         LIMIT 1`,
        [facilityId, courtId, reservationDate, reservationDate]
    );
    if (granularClosures.length > 0) {
        const reason = granularClosures[0].reason?.trim();
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: "closed",
            occupied_slots: [],
            operating_hours: null,
            reason: reason ? `Court closed — ${reason}` : "Court is closed on this date."
        };
    }

    // 3. Operating hours
    const [hours] = await connection.query(
        `SELECT open_time, close_time, status
         FROM operating_hours
         WHERE facility_id = ?
         AND day_of_week = ((DAYOFWEEK(?) + 5) % 7) + 1
         LIMIT 1`,
        [facilityId, reservationDate]
    );
    if (hours.length === 0) {
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: "closed",
            occupied_slots: [],
            operating_hours: null,
            reason: "No operating hours configured for this day."
        };
    }
    if (hours[0].status !== "open") {
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: "closed",
            occupied_slots: [],
            operating_hours: null,
            reason: "Facility is closed on this day."
        };
    }

    const opHours = {
        open_time: String(hours[0].open_time).slice(0, 8),
        close_time: String(hours[0].close_time).slice(0, 8)
    };

    if (startTime < opHours.open_time || endTime > opHours.close_time) {
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: "outside_hours",
            occupied_slots: [],
            operating_hours: opHours,
            reason: `Outside operating hours (${formatTime12(opHours.open_time)} – ${formatTime12(opHours.close_time)}).`
        };
    }

    // 4. All reservations on that date (for occupied slot list) + overlapping check
    const [dayReservations] = await connection.query(
        `SELECT TIME_FORMAT(start_time, '%H:%i:%s') AS start_time,
                TIME_FORMAT(end_time, '%H:%i:%s') AS end_time
         FROM reservations
         WHERE court_id = ? AND reservation_date = ?
           AND status IN ('pending','approved')
         ORDER BY start_time ASC`,
        [courtId, reservationDate]
    );

    const [dayOpenPlay] = await connection.query(
        `SELECT TIME_FORMAT(s.start_time, '%H:%i:%s') AS start_time,
                TIME_FORMAT(s.end_time, '%H:%i:%s') AS end_time
         FROM open_play_sessions s
         WHERE s.session_date = ?
           AND s.status IN ('scheduled','open','full')
           AND (s.court_id = ? OR EXISTS (
               SELECT 1 FROM open_play_session_courts sc
               WHERE sc.session_id = s.id AND sc.court_id = ?
           ))
         ORDER BY s.start_time ASC`,
        [reservationDate, courtId, courtId]
    );

    const occupiedAll = [...dayReservations, ...dayOpenPlay];
    const reqStart = String(startTime).length === 5 ? `${startTime}:00` : startTime;
    const reqEnd = String(endTime).length === 5 ? `${endTime}:00` : endTime;

    const overlappingRes = dayReservations.filter((r) => r.start_time < reqEnd && r.end_time > reqStart);
    const overlappingOp = dayOpenPlay.filter((s) => s.start_time < reqEnd && s.end_time > reqStart);
    const overlapping = [...overlappingRes, ...overlappingOp];

    if (overlapping.length > 0) {
        const occupiedText = overlapping
            .map((o) => `${formatTime12(o.start_time)} – ${formatTime12(o.end_time)} occupied`)
            .join(", ");
        return {
            date: reservationDate,
            start_time: startTime,
            end_time: endTime,
            available: false,
            conflict_type: overlappingOp.length > 0 ? "open_play" : "reservation",
            occupied_slots: occupiedAll,
            overlapping_slots: overlapping,
            operating_hours: opHours,
            reason: occupiedText
        };
    }

    return {
        date: reservationDate,
        start_time: startTime,
        end_time: endTime,
        available: true,
        conflict_type: null,
        occupied_slots: occupiedAll,
        overlapping_slots: [],
        operating_hours: opHours,
        reason: null
    };
};

// Validates a single date against court/facility rules inside a transaction connection.
// Returns null if valid, or an error message string if invalid.
const validateDateForReservation = async (connection, courtId, facilityId, reservationDate, startTime, endTime) => {
    const check = await inspectDateForReservation(connection, courtId, facilityId, reservationDate, startTime, endTime);
    if (!check.available) {
        return `${reservationDate}: ${check.reason}`;
    }
    return null;
};

const checkMultiDateAvailability = async (req, res) => {
    try {
        const {
            court_id,
            reservation_date,
            reservation_dates,
            start_time,
            end_time,
            number_of_players
        } = req.body;

        const rawDates = Array.isArray(reservation_dates) && reservation_dates.length > 0
            ? reservation_dates
            : reservation_date ? [reservation_date] : [];

        const uniqueDates = [...new Set(rawDates.filter((d) => isValidDate(d)))].sort();

        if (!court_id || uniqueDates.length === 0 || !start_time || !end_time) {
            return res.status(400).json({
                success: false,
                message: "court_id, reservation_dates, start_time, and end_time are required."
            });
        }

        if (!isValidTime(start_time) || !isValidTime(end_time) || start_time >= end_time) {
            return res.status(400).json({
                success: false,
                message: "Valid start_time and end_time (with end_time after start_time) are required."
            });
        }

        const [courts] = await pool.query(
            `SELECT c.id, c.facility_id, c.capacity, c.status AS court_status, f.status AS facility_status
             FROM courts c
             INNER JOIN facilities f ON f.id = c.facility_id
             WHERE c.id = ?
             LIMIT 1`,
            [court_id]
        );

        if (courts.length === 0) {
            return res.status(404).json({ success: false, message: "Court not found." });
        }

        const court = courts[0];
        if (court.court_status !== "active" || court.facility_status !== "active") {
            return res.status(400).json({ success: false, message: "This court or facility is not currently active." });
        }

        if (court.capacity && number_of_players && Number(number_of_players) > court.capacity) {
            return res.status(400).json({ success: false, message: "Number of players exceeds court capacity." });
        }

        const results = [];
        for (const dateStr of uniqueDates) {
            const detail = await inspectDateForReservation(
                pool,
                court_id,
                court.facility_id,
                dateStr,
                start_time,
                end_time
            );
            results.push(detail);
        }

        const availableDates = results.filter((r) => r.available).map((r) => r.date);
        const conflictingDates = results.filter((r) => !r.available).map((r) => r.date);

        return res.json({
            success: true,
            all_available: conflictingDates.length === 0,
            has_conflicts: conflictingDates.length > 0,
            available_dates: availableDates,
            conflicting_dates: conflictingDates,
            results
        });
    } catch (error) {
        console.error("Check multi-date availability error:", error);
        return res.status(500).json({ success: false, message: "Failed to check availability." });
    }
};

const createReservation = async (req, res) => {
    let connection;

    try {
        connection = await pool.getConnection();
        const {
            court_id,
            reservation_date,
            reservation_dates, // array of dates for multi-date booking
            date_slots,        // optional array of { reservation_date, start_time, end_time } for Option B
            start_time,
            end_time,
            purpose,
            number_of_players,
            notes
        } = req.body;

        let slotEntries = [];
        if (Array.isArray(date_slots) && date_slots.length > 0) {
            const seen = new Set();
            for (const s of date_slots) {
                const dk = s?.reservation_date;
                if (!dk || !isValidDate(dk) || seen.has(dk)) continue;
                seen.add(dk);
                slotEntries.push({
                    date: dk,
                    start_time: s.start_time || start_time,
                    end_time: s.end_time || end_time
                });
            }
            slotEntries.sort((a, b) => a.date.localeCompare(b.date));
        } else {
            let datesToBook = [];
            if (Array.isArray(reservation_dates) && reservation_dates.length > 0) {
                datesToBook = reservation_dates;
            } else if (reservation_date) {
                datesToBook = [reservation_date];
            }

            if (datesToBook.length === 0) {
                return res.status(400).json({ success: false, message: "At least one reservation date is required." });
            }

            if (datesToBook.length > 30) {
                return res.status(400).json({ success: false, message: "Cannot book more than 30 dates at once." });
            }

            for (const d of datesToBook) {
                if (!isValidDate(d)) {
                    return res.status(400).json({ success: false, message: `Invalid date format: ${d}. Use YYYY-MM-DD.` });
                }
            }

            const uniqueDates = [...new Set(datesToBook)].sort();
            slotEntries = uniqueDates.map((dk) => ({
                date: dk,
                start_time,
                end_time
            }));
        }

        if (slotEntries.length === 0) {
            return res.status(400).json({ success: false, message: "At least one reservation date is required." });
        }

        if (slotEntries.length > 30) {
            return res.status(400).json({ success: false, message: "Cannot book more than 30 dates at once." });
        }

        const uniqueDates = slotEntries.map((s) => s.date);

        if (!court_id) {
            return res.status(400).json({
                success: false,
                message: "Court is required."
            });
        }

        for (const entry of slotEntries) {
            if (!entry.start_time || !entry.end_time || !isValidTime(entry.start_time) || !isValidTime(entry.end_time)) {
                return res.status(400).json({
                    success: false,
                    message: `Valid start time and end time are required for ${entry.date}.`
                });
            }
            if (entry.start_time >= entry.end_time) {
                return res.status(400).json({
                    success: false,
                    message: `End time must be later than start time for ${entry.date}.`
                });
            }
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
            `SELECT id, facility_id, capacity, status AS court_status
             FROM courts
             WHERE id = ?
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

        const [facilities] = await connection.query(
            "SELECT id, status FROM facilities WHERE id = ? FOR UPDATE",
            [court.facility_id]
        );

        if (facilities.length === 0 || facilities[0].status !== "active") {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "This facility is not currently available." });
        }

        if (court.capacity && number_of_players && Number(number_of_players) > court.capacity) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: "Number of players exceeds court capacity." });
        }

        // Validate every date/slot before inserting any
        const inspectionResults = [];
        const validationErrors = [];
        for (const entry of slotEntries) {
            const detail = await inspectDateForReservation(
                connection, court_id, court.facility_id, entry.date,
                entry.start_time, entry.end_time
            );
            inspectionResults.push(detail);
            if (!detail.available) {
                validationErrors.push(`${entry.date}: ${detail.reason}`);
            }
        }

        if (validationErrors.length > 0) {
            await connection.rollback();
            const availableDates = inspectionResults.filter((r) => r.available).map((r) => r.date);
            const conflictingDates = inspectionResults.filter((r) => !r.available).map((r) => r.date);
            return res.status(409).json({
                success: false,
                message: validationErrors.join(" | "),
                errors: validationErrors,
                has_conflicts: true,
                available_dates: availableDates,
                conflicting_dates: conflictingDates,
                results: inspectionResults
            });
        }

        // Generate a batch_id when booking multiple dates
        const batchId = slotEntries.length > 1 ? generateUUID() : null;

        // Insert one row per date
        const insertedIds = [];
        for (const entry of slotEntries) {
            const [result] = await connection.query(
                `INSERT INTO reservations
                 (user_id, court_id, reservation_date, start_time, end_time, purpose,
                  number_of_players, status, notes, batch_id, approved_by, approved_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, NOW())`,
                [req.user.id, court_id, entry.date, entry.start_time, entry.end_time,
                    purpose || null, number_of_players || 1, notes || null, batchId, req.user.id]
            );

            await connection.query(
                `INSERT INTO reservation_players (reservation_id, user_id, role, status)
                 VALUES (?, ?, 'host', 'accepted')`,
                [result.insertId, req.user.id]
            );

            insertedIds.push(result.insertId);
        }

        await connection.commit();

        const isMultiple = uniqueDates.length > 1;
        return res.status(201).json({
            success: true,
            message: isMultiple
                ? `${uniqueDates.length} reservations created successfully and automatically approved.`
                : "Reservation created successfully and automatically approved.",
            reservation_id: insertedIds[0],
            reservation_ids: insertedIds,
            batch_id: batchId,
            dates: uniqueDates,
            status: "approved"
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
        let inviteeUserId = req.body.user_id ? Number(req.body.user_id) : null;
        const inviteEmail = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";

        if (!Number.isInteger(reservationId) || reservationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid reservation ID." });
        }

        if ((!inviteeUserId || !Number.isInteger(inviteeUserId) || inviteeUserId <= 0) && !inviteEmail) {
            return res.status(400).json({ success: false, message: "Player email or user_id is required." });
        }

        let inviteeUser = null;
        if (inviteEmail) {
            const [userRows] = await pool.query(
                `SELECT id, first_name, last_name, email, role, status
                 FROM users
                 WHERE LOWER(email) = ?
                 LIMIT 1`,
                [inviteEmail]
            );
            if (userRows.length === 0) {
                return res.status(404).json({ success: false, message: "No player account found with that email." });
            }
            if (userRows[0].role !== "player") {
                return res.status(400).json({ success: false, message: "Only player accounts can be invited to a match." });
            }
            if (userRows[0].status !== "active") {
                return res.status(400).json({ success: false, message: "That player account is not active." });
            }
            inviteeUser = userRows[0];
            inviteeUserId = Number(inviteeUser.id);
        } else {
            const [userRows] = await pool.query(
                `SELECT id, first_name, last_name, email, role, status
                 FROM users
                 WHERE id = ?
                 LIMIT 1`,
                [inviteeUserId]
            );
            if (userRows.length === 0 || userRows[0].role !== "player") {
                return res.status(404).json({ success: false, message: "Player not found." });
            }
            inviteeUser = userRows[0];
        }

        const [reservations] = await pool.query(
            `SELECT id, user_id, status, number_of_players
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

        if (reservations[0].status !== "approved") {
            return res.status(400).json({ success: false, message: "Only approved reservations can invite players." });
        }

        if (inviteeUserId === Number(reservations[0].user_id)) {
            return res.status(400).json({ success: false, message: "The host cannot invite themselves." });
        }

        const totalAllowedPlayers = Math.max(1, Number(reservations[0].number_of_players || 1));
        const maxGuests = Math.max(0, totalAllowedPlayers - 1);

        if (maxGuests === 0) {
            return res.status(400).json({
                success: false,
                message: "This reservation is for 1 player only. Increase the number of players to invite others."
            });
        }

        const [activeGuests] = await pool.query(
            `SELECT id FROM reservation_players
             WHERE reservation_id = ? AND user_id != ? AND status IN ('pending', 'accepted')`,
            [reservationId, reservations[0].user_id]
        );

        if (activeGuests.length >= maxGuests) {
            return res.status(409).json({
                success: false,
                message: `Maximum of ${maxGuests} invited player${maxGuests === 1 ? "" : "s"} reached for this ${totalAllowedPlayers}-player reservation.`
            });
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
            `INSERT INTO reservation_invites (reservation_id, inviter_user_id, invitee_user_id, email, status)
             VALUES (?, ?, ?, ?, 'pending')
             ON DUPLICATE KEY UPDATE
             status = 'pending',
             email = VALUES(email),
             inviter_user_id = VALUES(inviter_user_id),
             updated_at = CURRENT_TIMESTAMP`,
            [reservationId, req.user.id, inviteeUserId, inviteeUser.email]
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
            message: `Invitation sent to ${inviteeUser.first_name} ${inviteeUser.last_name}.`,
            data: {
                reservation_id: reservationId,
                invitee_user_id: inviteeUserId,
                invitee_name: `${inviteeUser.first_name} ${inviteeUser.last_name}`.trim(),
                email: inviteeUser.email,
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

        await ensureMultiPlayerReservationMatchSchema();

        const [reservation] = await pool.query(
            `SELECT id, user_id, status, number_of_players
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
               AND status = 'accepted'
             ORDER BY role = 'host' DESC, joined_at ASC`,
            [reservationId]
        );

        if (players.length < 2) {
            return res.status(400).json({
                success: false,
                message: "At least two players must accept the private reservation before a match can start."
            });
        }

        const hostUserId = Number(reservation[0].user_id);

        if (!players.some((player) => Number(player.user_id) === Number(req.user.id))) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

        // All accepted players must be checked in via QR scan before starting/ending a match
        await ensureMultiPlayerCheckInSchema();
        const [checkInRows] = await pool.query(
            `SELECT user_id
             FROM check_ins
             WHERE reservation_id = ?
               AND status = 'verified'`,
            [reservationId]
        );
        const checkedInIds = new Set(
            checkInRows.map((ci) =>
                ci.user_id !== null && ci.user_id !== undefined
                    ? Number(ci.user_id)
                    : hostUserId
            )
        );
        const uncheckedCount = players.filter((p) => !checkedInIds.has(Number(p.user_id))).length;
        if (uncheckedCount > 0) {
            return res.status(403).json({
                success: false,
                message: "All accepted players must be checked in via QR scan before starting a match."
            });
        }

        let match = await getReservationMatchForReservation(reservationId, req.user.id);
        if (match && match.status === "confirmed") {
            match = null;
        }

        if (!match) {
            const candidateIds = players
                .map((p) => Number(p.user_id))
                .filter((id) => id !== Number(req.user.id));

            const [activeMatches] = await pool.query(
                `SELECT host_user_id, guest_user_id
                 FROM reservation_matches
                 WHERE reservation_id = ?
                   AND status IN ('waiting_for_match_end', 'match_ended', 'score_submitted')`,
                [reservationId]
            );
            const busyIds = new Set();
            for (const m of activeMatches) {
                if (m.host_user_id) busyIds.add(Number(m.host_user_id));
                if (m.guest_user_id) busyIds.add(Number(m.guest_user_id));
            }

            const availableOpponents = candidateIds.filter((id) => !busyIds.has(id));
            if (availableOpponents.length === 0) {
                return res.status(409).json({
                    success: false,
                    message: "All other checked-in players are currently in an active match. Please wait for a match to finish."
                });
            }

            // Smart auto-pairing: prefer an available opponent played fewest times in this reservation
            const [pastMatches] = await pool.query(
                `SELECT host_user_id, guest_user_id
                 FROM reservation_matches
                 WHERE reservation_id = ?
                   AND status = 'confirmed'
                   AND (host_user_id = ? OR guest_user_id = ?)`,
                [reservationId, req.user.id, req.user.id]
            );
            const matchupCounts = new Map();
            for (const m of pastMatches) {
                const otherId = Number(m.host_user_id) === Number(req.user.id)
                    ? Number(m.guest_user_id)
                    : Number(m.host_user_id);
                if (otherId) {
                    matchupCounts.set(otherId, (matchupCounts.get(otherId) || 0) + 1);
                }
            }
            const opponentId = availableOpponents.reduce((bestId, candidateId) => {
                const bestCount = matchupCounts.get(bestId) || 0;
                const candidateCount = matchupCounts.get(candidateId) || 0;
                return candidateCount < bestCount ? candidateId : bestId;
            }, availableOpponents[0]);

            const [insertResult] = await pool.query(
                `INSERT INTO reservation_matches
                 (reservation_id, host_user_id, guest_user_id, status)
                 VALUES (?, ?, ?, 'waiting_for_match_end')`,
                [reservationId, req.user.id, opponentId]
            );
            match = {
                id: insertResult.insertId,
                host_user_id: req.user.id,
                guest_user_id: opponentId,
                status: "waiting_for_match_end"
            };
        }

        const isHost = Number(req.user.id) === Number(match.host_user_id);
        const isGuest = Number(req.user.id) === Number(match.guest_user_id);

        if (!isHost && !isGuest) {
            return res.status(403).json({ success: false, message: "You are not a participant in this reservation match." });
        }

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

        const updatedMatch = await getReservationMatchForReservation(reservationId, req.user.id);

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

        const match = await getReservationMatchForReservation(reservationId, req.user.id);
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

        const match = await getReservationMatchForReservation(reservationId, req.user.id);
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

        const requestedAction = String(req.body?.action || "confirm").toLowerCase();

        if (requestedAction === "dispute" || requestedAction === "reject") {
            await pool.query(
                `UPDATE reservation_matches
                 SET host_score = NULL,
                     guest_score = NULL,
                     submitted_by_user_id = NULL,
                     submitted_at = NULL,
                     winner_user_id = NULL,
                     status = 'match_ended',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [match.id]
            );

            return res.json({
                success: true,
                message: "Score disputed. Players can now submit the corrected score.",
                data: {
                    reservation_id: reservationId,
                    match_id: match.id,
                    status: "match_ended"
                }
            });
        }

        const hostUserId = Number(match.host_user_id);
        const guestUserId = Number(match.guest_user_id);
        const hostScore = match.host_score !== null && match.host_score !== undefined ? Number(match.host_score) : NaN;
        const guestScore = match.guest_score !== null && match.guest_score !== undefined ? Number(match.guest_score) : NaN;

        if (!Number.isInteger(hostScore) || !Number.isInteger(guestScore)) {
            return res.status(400).json({
                success: false,
                message: "The result cannot be confirmed until a valid score is submitted."
            });
        }

        const winnerUserId = match.winner_user_id ? Number(match.winner_user_id) : null;

        await pool.query(
            `UPDATE reservation_matches
             SET confirmed_by_user_id = ?,
                 confirmed_at = NOW(),
                 status = 'confirmed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [currentUserId, match.id]
        );

        const [resCountRows] = await pool.query(
            `SELECT number_of_players FROM reservations WHERE id = ? LIMIT 1`,
            [reservationId]
        );
        const resMaxPlayers = Number(resCountRows[0]?.number_of_players || 2);
        if (resMaxPlayers <= 2) {
            await pool.query(
                `UPDATE reservations
                 SET status = 'completed',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [reservationId]
            );
        }

        // Update player_stats and player_profiles for both host and guest (same as Open Play)
        const statEntries = [
            {
                userId: hostUserId,
                matches: 1,
                wins: winnerUserId === hostUserId ? 1 : 0,
                losses: winnerUserId !== null && winnerUserId !== hostUserId ? 1 : 0,
                points: hostScore
            },
            {
                userId: guestUserId,
                matches: 1,
                wins: winnerUserId === guestUserId ? 1 : 0,
                losses: winnerUserId !== null && winnerUserId !== guestUserId ? 1 : 0,
                points: guestScore
            }
        ];

        for (const entry of statEntries) {
            const [existingStats] = await pool.query(
                `SELECT id FROM player_stats WHERE user_id = ? LIMIT 1`,
                [entry.userId]
            );
            if (existingStats.length > 0) {
                await pool.query(
                    `UPDATE player_stats
                     SET matches_played = matches_played + ?,
                         wins = wins + ?,
                         losses = losses + ?,
                         points_scored = points_scored + ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE user_id = ?`,
                    [entry.matches, entry.wins, entry.losses, entry.points, entry.userId]
                );
            } else {
                await pool.query(
                    `INSERT INTO player_stats (user_id, matches_played, wins, losses, points_scored)
                     VALUES (?, ?, ?, ?, ?)`,
                    [entry.userId, entry.matches, entry.wins, entry.losses, entry.points]
                );
            }

            const [existingProfile] = await pool.query(
                `SELECT id FROM player_profiles WHERE user_id = ? LIMIT 1`,
                [entry.userId]
            );
            if (existingProfile.length > 0) {
                await pool.query(
                    `UPDATE player_profiles
                     SET number_of_plays = number_of_plays + ?,
                         wins = wins + ?,
                         losses = losses + ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE user_id = ?`,
                    [entry.matches, entry.wins, entry.losses, entry.userId]
                );
            } else {
                await pool.query(
                    `INSERT INTO player_profiles (user_id, number_of_plays, wins, losses, player_rank)
                     VALUES (?, ?, ?, ?, 'Novice')`,
                    [entry.userId, entry.matches, entry.wins, entry.losses]
                );
            }
        }

        return res.json({
            success: true,
            message: "Reservation score confirmed and player stats updated!",
            data: {
                reservation_id: reservationId,
                match_id: match.id,
                confirmed_by_user_id: currentUserId,
                winner_user_id: winnerUserId,
                status: "confirmed"
            }
        });
    } catch (error) {
        console.error("Confirm reservation match score error:", error);
        return res.status(500).json({ success: false, message: "Failed to confirm reservation score." });
    }
};

const getOwnerReservations = async (req, res) => {
    try {
        await cleanupAllExpiredReservations();

        const params = [req.user.id];

        let query = `
            SELECT
                reservations.id,
                reservations.user_id,
                reservations.court_id,
                DATE_FORMAT(reservations.reservation_date, '%Y-%m-%d') AS reservation_date,
                TIME_FORMAT(reservations.start_time, '%H:%i:%s') AS start_time,
                TIME_FORMAT(reservations.end_time, '%H:%i:%s') AS end_time,
                reservations.purpose,
                reservations.number_of_players,
                reservations.status,
                reservations.notes,
                reservations.approved_by,
                reservations.approved_at,
                reservations.created_at,

                users.first_name AS player_first_name,
                users.last_name AS player_last_name,
                users.email AS player_email,

                courts.name AS court_name,

                facilities.id AS facility_id,
                facilities.name AS facility_name,

                sports.name AS sport_name

            FROM reservations

            INNER JOIN users
                ON reservations.user_id = users.id

            INNER JOIN courts
                ON reservations.court_id = courts.id

            INNER JOIN facilities
                ON courts.facility_id = facilities.id

            INNER JOIN sports
                ON courts.sport_id = sports.id

            WHERE facilities.owner_id = ?
        `;

        if (req.query.status) {
            const allowedStatuses = [
                "pending",
                "approved",
                "rejected",
                "cancelled",
                "completed"
            ];

            if (!allowedStatuses.includes(req.query.status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid reservation status."
                });
            }

            query += " AND reservations.status = ?";
            params.push(req.query.status);
        }

        query += `
            ORDER BY
                reservations.reservation_date ASC,
                reservations.start_time ASC
        `;

        const [reservations] = await pool.query(
            query,
            params
        );

        return res.json({
            success: true,
            data: reservations
        });

    } catch (error) {
        console.error(
            "Get owner reservations error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve owner reservations."
        });
    }
};

const getCourtReservationsByDate = async (req, res) => {
    try {
        const courtId = Number(req.params.court_id);
        const { date } = req.query;

        if (!Number.isInteger(courtId) || courtId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid court ID." });
        }

        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ success: false, message: "Valid date in YYYY-MM-DD format is required." });
        }

        const [reservations] = await pool.query(
            `SELECT
                r.id,
                r.start_time,
                r.end_time,
                r.status,
                u.first_name,
                u.last_name
             FROM reservations r
             INNER JOIN users u ON u.id = r.user_id
             WHERE r.court_id = ?
               AND r.reservation_date = ?
               AND r.status IN ('pending', 'approved')
             ORDER BY r.start_time ASC`,
            [courtId, date]
        );

        return res.json({
            success: true,
            data: { count: reservations.length, reservations }
        });
    } catch (error) {
        console.error("Get court reservations by date error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve reservations." });
    }
};

module.exports = {
    cleanupAllExpiredReservations,
    checkMultiDateAvailability,
    createReservation,
    getMyReservations,
    getReservations: getMyReservations,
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
};
