const crypto = require("crypto");
const QRCode = require("qrcode");
const pool = require("../config/database");

const normalizeSessionDate = (sessionDate) => {
    if (sessionDate instanceof Date) {
        const pad = (value) => String(value).padStart(2, "0");
        return `${sessionDate.getFullYear()}-${pad(sessionDate.getMonth() + 1)}-${pad(sessionDate.getDate())}`;
    }

    return String(sessionDate).slice(0, 10);
};

const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);
    return date.toISOString().slice(0, 10) === value;
};

const isValidTime = (value) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value || "");

const timeToSeconds = (value) => {
    const [hours, minutes, seconds = "00"] = value.split(":").map(Number);
    return (hours * 60 * 60) + (minutes * 60) + seconds;
};

const isWithinTimeWindow = (sessionDate, startTime, endTime) => {
    const now = new Date();
    const normalizedDate = normalizeSessionDate(sessionDate);
    const start = new Date(`${normalizedDate}T${startTime}`);
    const end = new Date(`${normalizedDate}T${endTime}`);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return false;
    }

    return now >= start && now <= end;
};

const cleanupAllExpiredOpenPlaySessions = async () => {
    try {
        const [expiredSessions] = await pool.query(
            `SELECT id
             FROM open_play_sessions
             WHERE status IN ('scheduled', 'open', 'full')
               AND TIMESTAMP(session_date, end_time) <= NOW()`
        );

        for (const session of expiredSessions) {
            await terminateExpiredOpenPlayMatchesForSession(session.id);
        }
    } catch (error) {
        console.error("Cleanup expired open play sessions error:", error);
    }
};

const terminateExpiredOpenPlayMatchesForSession = async (sessionId) => {
    const [sessionRows] = await pool.query(
        `SELECT id, session_date, end_time, status,
                (TIMESTAMP(session_date, end_time) <= NOW()) AS is_expired
         FROM open_play_sessions
         WHERE id = ?
         LIMIT 1`,
        [sessionId]
    );

    if (sessionRows.length === 0) {
        return { sessionId, terminatedMatches: 0, completed: false };
    }

    const session = sessionRows[0];

    if (
        ["cancelled", "completed"].includes(session.status) ||
        !session.is_expired
    ) {
        return { sessionId, terminatedMatches: 0, completed: session.status === 'completed' };
    }

    const [matches] = await pool.query(
        `SELECT id
         FROM open_play_matches
         WHERE session_id = ?
           AND status IN ('waiting', 'waiting_for_match_end', 'active', 'match_ended', 'score_submitted')`,
        [sessionId]
    );

    for (const match of matches) {
        await pool.query(
            `UPDATE open_play_matches
             SET status = 'terminated',
                 ended_reason = 'session_time_expired',
                 actual_end_time = NOW(),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [match.id]
        );

        await pool.query(
            `UPDATE open_play_match_players
             SET status = 'terminated'
             WHERE match_id = ?
               AND status = 'active'`,
            [match.id]
        );
    }

    await pool.query(
        `UPDATE open_play_sessions
         SET status = 'completed', updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [sessionId]
    );

    return {
        sessionId,
        terminatedMatches: matches.length,
        completed: true
    };
};

const getOpenPlayMatchForUser = async (sessionId, userId) => {
    const [matches] = await pool.query(
        `SELECT m.*
         FROM open_play_matches m
         INNER JOIN open_play_match_players mp
            ON mp.match_id = m.id
         WHERE m.session_id = ?
           AND mp.user_id = ?
           AND m.status IN ('waiting', 'waiting_for_match_end', 'active', 'match_ended', 'score_submitted')
         ORDER BY m.created_at DESC
         LIMIT 1`,
        [sessionId, userId]
    );

    return matches[0] || null;
};

const generateOpenPlayQRForParticipant = async (sessionId, participantId, database = pool) => {
    const qrToken = crypto.randomBytes(32).toString("hex");
    const expiresAtDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (value) => String(value).padStart(2, "0");
    const expiresAt =
        `${expiresAtDate.getFullYear()}-` +
        `${pad(expiresAtDate.getMonth() + 1)}-` +
        `${pad(expiresAtDate.getDate())} ` +
        `${pad(expiresAtDate.getHours())}:` +
        `${pad(expiresAtDate.getMinutes())}:` +
        `${pad(expiresAtDate.getSeconds())}`;

    const qrPayload = JSON.stringify({
        type: "open_play",
        session_id: sessionId,
        participant_id: participantId,
        qr_token: qrToken
    });

    const qrData = await QRCode.toDataURL(qrPayload);

    await database.query(
        `INSERT INTO open_play_qr_codes
         (session_id, participant_id, qr_token, qr_data, status, expires_at)
         VALUES (?, ?, ?, ?, 'active', ?)
         ON DUPLICATE KEY UPDATE
         qr_token = VALUES(qr_token),
         qr_data = VALUES(qr_data),
         status = 'active',
         expires_at = VALUES(expires_at),
         generated_at = CURRENT_TIMESTAMP`,
        [sessionId, participantId, qrToken, qrData, expiresAt]
    );

    return {
        qr_token: qrToken,
        qr_data: qrData,
        status: "active",
        expires_at: expiresAt
    };
};

const getOpenPlayMatchForSession = async (sessionId) => {
    const [matches] = await pool.query(
        `SELECT *
         FROM open_play_matches
         WHERE session_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
        [sessionId]
    );

    return matches[0] || null;
};

const terminateOpenPlaySession = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        const result = await terminateExpiredOpenPlayMatchesForSession(sessionId);

        return res.json({
            success: true,
            message: result.completed
                ? "Open Play session terminated successfully."
                : "Open Play session is still active.",
            data: {
                session_id: sessionId,
                terminated_matches: result.terminatedMatches,
                completed: result.completed
            }
        });
    } catch (error) {
        console.error("Terminate Open Play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to terminate Open Play session."
        });
    }
};

const getOpenPlaySessions = async (req, res) => {
    try {
        const { sport_id, facility_id, date } = req.query;

        let query = `
            SELECT
                s.id,
                s.facility_id,
                COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id)
                     FROM open_play_session_courts sc
                     WHERE sc.session_id = s.id)
                ) AS court_id,
                s.sport_id,
                s.title,
                s.description,
                s.session_date,
                s.start_time,
                s.end_time,
                s.max_players,
                s.current_players,
                s.status,
                f.name AS facility_name,
                f.city AS facility_city,
                f.latitude,
                f.longitude,
                c.name AS court_name,
                (SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
                 FROM open_play_session_courts sc2
                 INNER JOIN courts c2 ON c2.id = sc2.court_id
                 WHERE sc2.session_id = s.id) AS court_names,
                sp.name AS sport_name
            FROM open_play_sessions s
            INNER JOIN facilities f
                ON f.id = s.facility_id
                AND f.status = 'active'
            LEFT JOIN courts c
                ON c.id = COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id)
                     FROM open_play_session_courts sc
                     WHERE sc.session_id = s.id)
                )
                AND c.status = 'active'
            INNER JOIN sports sp
                ON sp.id = s.sport_id
                AND sp.status = 'active'
            WHERE s.status IN ('scheduled', 'open', 'full')
              AND TIMESTAMP(s.session_date, s.end_time) > NOW()
        `;

        const params = [];

        if (sport_id !== undefined) {
            const parsedSportId = Number(sport_id);

            if (!Number.isInteger(parsedSportId) || parsedSportId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid sport_id."
                });
            }

            query += " AND s.sport_id = ?";
            params.push(parsedSportId);
        }

        if (facility_id !== undefined) {
            const parsedFacilityId = Number(facility_id);

            if (!Number.isInteger(parsedFacilityId) || parsedFacilityId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid facility_id."
                });
            }

            query += " AND s.facility_id = ?";
            params.push(parsedFacilityId);
        }

        if (date) {
            query += " AND s.session_date = ?";
            params.push(date);
        }

        query += " ORDER BY s.session_date ASC, s.start_time ASC";

        const [sessions] = await pool.query(query, params);

        if (sessions.length > 0) {
            const sessionIds = sessions.map((s) => s.id);
            const [participants] = await pool.query(
                `SELECT
                    p.session_id,
                    p.user_id,
                    p.status AS participant_status,
                    u.first_name,
                    u.last_name,
                    u.avatar_url,
                    CASE WHEN oc.id IS NOT NULL AND oc.status = 'verified' THEN 1 ELSE 0 END AS checked_in
                 FROM open_play_participants p
                 INNER JOIN users u ON u.id = p.user_id
                 LEFT JOIN open_play_check_ins oc
                    ON oc.session_id = p.session_id AND oc.participant_id = p.id
                 WHERE p.session_id IN (?)
                   AND p.status = 'joined'
                 ORDER BY p.joined_at ASC`,
                [sessionIds]
            );

            const pMap = {};
            for (const p of participants) {
                if (!pMap[p.session_id]) pMap[p.session_id] = [];
                pMap[p.session_id].push({
                    user_id: p.user_id,
                    first_name: p.first_name,
                    last_name: p.last_name,
                    avatar_url: p.avatar_url || null,
                    participant_status: p.participant_status,
                    checked_in: Boolean(p.checked_in)
                });
            }

            for (const s of sessions) {
                s.participants = pMap[s.id] || [];
            }
        }

        return res.json({
            success: true,
            data: sessions
        });
    } catch (error) {
        console.error("Get open play sessions error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve Open Play sessions."
        });
    }
};

const getOpenPlaySessionById = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        await terminateExpiredOpenPlayMatchesForSession(sessionId);

        const [sessions] = await pool.query(
            `SELECT
                s.id,
                s.facility_id,
                COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id)
                     FROM open_play_session_courts sc
                     WHERE sc.session_id = s.id)
                ) AS court_id,
                s.sport_id,
                s.title,
                s.description,
                s.session_date,
                s.start_time,
                s.end_time,
                s.max_players,
                s.current_players,
                s.status,
                f.name AS facility_name,
                f.city AS facility_city,
                f.address AS facility_address,
                f.latitude,
                f.longitude,
                c.name AS court_name,
                (SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
                 FROM open_play_session_courts sc2
                 INNER JOIN courts c2 ON c2.id = sc2.court_id
                 WHERE sc2.session_id = s.id) AS court_names,
                c.capacity,
                sp.name AS sport_name
            FROM open_play_sessions s
            INNER JOIN facilities f
                ON f.id = s.facility_id
                AND f.status = 'active'
            LEFT JOIN courts c
                ON c.id = COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id)
                     FROM open_play_session_courts sc
                     WHERE sc.session_id = s.id)
                )
                AND c.status = 'active'
            INNER JOIN sports sp
                ON sp.id = s.sport_id
                AND sp.status = 'active'
            WHERE s.id = ?
              AND s.status IN ('scheduled', 'open', 'full')
            LIMIT 1`,
            [sessionId]
        );

        if (sessions.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        const session = sessions[0];

        if (req.user) {
            const [participants] = await pool.query(
                `SELECT
                    p.session_id,
                    p.user_id,
                    p.status AS participant_status,
                    u.first_name,
                    u.last_name,
                    u.avatar_url,
                    CASE WHEN oc.id IS NOT NULL AND oc.status = 'verified' THEN 1 ELSE 0 END AS checked_in
                 FROM open_play_participants p
                 INNER JOIN users u ON u.id = p.user_id
                 LEFT JOIN open_play_check_ins oc
                    ON oc.session_id = p.session_id AND oc.participant_id = p.id
                 WHERE p.session_id = ?
                   AND p.status = 'joined'
                 ORDER BY p.joined_at ASC`,
                [sessionId]
            );

            session.participants = participants.map((p) => ({
                user_id: p.user_id,
                first_name: p.first_name,
                last_name: p.last_name,
                avatar_url: p.avatar_url || null,
                participant_status: p.participant_status,
                checked_in: Boolean(p.checked_in)
            }));
        }

        return res.json({
            success: true,
            data: session
        });
    } catch (error) {
        console.error("Get open play session by id error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve Open Play session."
        });
    }
};

const createOpenPlaySession = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const {
            facility_id,
            court_id,
            court_ids,
            sport_id,
            title,
            description,
            session_date,
            start_time,
            end_time,
            max_players
        } = req.body;

        if (!facility_id || !sport_id || typeof title !== "string" || !title.trim() || !session_date || !start_time || !end_time) {
            return res.status(400).json({
                success: false,
                message: "facility_id, sport_id, title, session_date, start_time, and end_time are required."
            });
        }

        const facilityId = Number(facility_id);
        const sportId = Number(sport_id);
        const requestedMaxPlayers = Number(max_players ?? 8);
        const selectedCourtIds = Array.isArray(court_ids)
            ? court_ids
            : court_id !== undefined && court_id !== null && court_id !== ""
                ? [court_id]
                : [];

        if (!Number.isInteger(facilityId) || facilityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid facility_id."
            });
        }

        if (!Number.isInteger(sportId) || sportId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid sport_id."
            });
        }

        if (req.user.role !== "owner") {
            return res.status(403).json({
                success: false,
                message: "Only facility owners can create Open Play sessions."
            });
        }

        if (
            !Number.isInteger(requestedMaxPlayers) ||
            requestedMaxPlayers < 2 ||
            requestedMaxPlayers > 8
        ) {
            return res.status(400).json({
                success: false,
                message: "max_players must be an integer between 2 and 8."
            });
        }

        if (!isValidDate(session_date)) {
            return res.status(400).json({
                success: false,
                message: "session_date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (!isValidTime(start_time) || !isValidTime(end_time)) {
            return res.status(400).json({
                success: false,
                message: "start_time and end_time must be valid times in HH:MM or HH:MM:SS format."
            });
        }

        if (timeToSeconds(start_time) >= timeToSeconds(end_time)) {
            return res.status(400).json({
                success: false,
                message: "end_time must be later than start_time."
            });
        }

        const normalizedCourtIds = selectedCourtIds.map(Number);

        if (
            normalizedCourtIds.length === 0 ||
            normalizedCourtIds.some((id) => !Number.isInteger(id) || id <= 0)
        ) {
            return res.status(400).json({
                success: false,
                message: "Select at least one valid court for the Open Play session."
            });
        }

        const uniqueCourtIds = [...new Set(normalizedCourtIds)].sort((a, b) => a - b);

        const [facility] = await pool.query(
            "SELECT id, owner_id, status FROM facilities WHERE id = ? LIMIT 1",
            [facilityId]
        );

        if (facility.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        if (Number(facility[0].owner_id) !== Number(req.user.id)) {
            return res.status(403).json({
                success: false,
                message: "You can only create Open Play sessions at your own facilities."
            });
        }

        if (facility[0].status !== "active") {
            return res.status(400).json({
                success: false,
                message: "Only active facilities can host Open Play sessions."
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [courts] = await connection.query(
            `SELECT id, facility_id, sport_id, status
                 FROM courts
                 WHERE id IN (?)
                 AND facility_id = ?
                 ORDER BY id
                 FOR UPDATE`,
            [uniqueCourtIds, facilityId]
        );

        if (courts.length !== uniqueCourtIds.length) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "One or more selected courts do not belong to this facility."
            });
        }

        const invalidCourt = courts.find(
            (court) => court.status !== "active" || Number(court.sport_id) !== sportId
        );

        if (invalidCourt) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "Each selected court must be active and match the chosen sport."
            });
        }

        const [lockedFacilities] = await connection.query(
            "SELECT id, owner_id, status FROM facilities WHERE id = ? FOR UPDATE",
            [facilityId]
        );

        if (
            lockedFacilities.length === 0 ||
            Number(lockedFacilities[0].owner_id) !== Number(req.user.id)
        ) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(403).json({
                success: false,
                message: "You can only create Open Play sessions at your own facilities."
            });
        }

        if (lockedFacilities[0].status !== "active") {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "Only active facilities can host Open Play sessions."
            });
        }

        for (const selectedCourtId of uniqueCourtIds) {
            const [reservationConflicts] = await connection.query(
                `SELECT id, start_time, end_time, status
                 FROM reservations
                 WHERE court_id = ?
                   AND reservation_date = ?
                   AND status IN ('pending', 'approved')
                   AND start_time < ?
                   AND end_time > ?
                 LIMIT 1`,
                [selectedCourtId, session_date, end_time, start_time]
            );

            if (reservationConflicts.length > 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "A reservation already occupies one of the selected courts during this time.",
                    conflict: {
                        type: "reservation",
                        court_id: selectedCourtId,
                        reservation_id: reservationConflicts[0].id,
                        status: reservationConflicts[0].status,
                        start_time: reservationConflicts[0].start_time,
                        end_time: reservationConflicts[0].end_time
                    }
                });
            }

            const [sessionConflicts] = await connection.query(
                `SELECT s.id, s.title, s.start_time, s.end_time
                 FROM open_play_sessions s
                 WHERE s.session_date = ?
                   AND s.status IN ('scheduled', 'open', 'full')
                   AND s.start_time < ?
                   AND s.end_time > ?
                   AND (
                       s.court_id = ?
                       OR EXISTS (
                           SELECT 1
                           FROM open_play_session_courts sc
                           WHERE sc.session_id = s.id
                             AND sc.court_id = ?
                       )
                   )
                 LIMIT 1`,
                [
                    session_date,
                    end_time,
                    start_time,
                    selectedCourtId,
                    selectedCourtId
                ]
            );

            if (sessionConflicts.length > 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "Another Open Play session already occupies one of the selected courts.",
                    conflict: {
                        type: "open_play",
                        court_id: selectedCourtId,
                        session_id: sessionConflicts[0].id,
                        title: sessionConflicts[0].title,
                        start_time: sessionConflicts[0].start_time,
                        end_time: sessionConflicts[0].end_time
                    }
                });
            }
        }

        const [result] = await connection.query(
            `INSERT INTO open_play_sessions
            (facility_id, court_id, sport_id, title, description, session_date, start_time, end_time, max_players, current_players, status, created_by)
            VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, 'scheduled', ?)`,
            [
                facilityId,
                sportId,
                title.trim(),
                typeof description === "string" ? description.trim() || null : null,
                session_date,
                start_time,
                end_time,
                requestedMaxPlayers,
                req.user.id
            ]
        );

        const sessionCourtValues = uniqueCourtIds.map((selectedCourtId) => [
            result.insertId,
            selectedCourtId,
            "available"
        ]);
        await connection.query(
            `INSERT INTO open_play_session_courts (session_id, court_id, status)
             VALUES ?`,
            [sessionCourtValues]
        );

        const [sessions] = await connection.query(
            `SELECT
                s.id,
                s.facility_id,
                s.court_id,
                s.sport_id,
                s.title,
                s.description,
                s.session_date,
                s.start_time,
                s.end_time,
                s.max_players,
                s.current_players,
                s.status,
                s.created_by
            FROM open_play_sessions s
            WHERE s.id = ?
            LIMIT 1`,
            [result.insertId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "Open Play session created successfully.",
            data: {
                ...sessions[0],
                eligible_court_ids: uniqueCourtIds
            }
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Create Open Play rollback error:", rollbackError);
            }
        }

        console.error("Create open play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create Open Play session."
        });
    } finally {
        connection?.release();
    }
};

const joinOpenPlaySession = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only registered players can join Open Play sessions."
            });
        }

        await terminateExpiredOpenPlayMatchesForSession(sessionId);

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [sessions] = await connection.query(
            `SELECT id, facility_id, court_id, sport_id, status, max_players, current_players
             FROM open_play_sessions
             WHERE id = ?
             LIMIT 1
             FOR UPDATE`,
            [sessionId]
        );

        if (sessions.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        const session = sessions[0];

        if (!['scheduled', 'open'].includes(session.status)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "This Open Play session is no longer accepting players."
            });
        }

        const sessionCapacity = Math.min(Number(session.max_players), 8);
        const currentPlayers = Number(session.current_players);

        if (!Number.isInteger(sessionCapacity) || sessionCapacity < 2) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "This Open Play session has an invalid player limit."
            });
        }

        if (Number(session.max_players) > 8) {
            await connection.query(
                "UPDATE open_play_sessions SET max_players = 8 WHERE id = ?",
                [sessionId]
            );
        }

        if (currentPlayers >= sessionCapacity) {
            await connection.query(
                `UPDATE open_play_sessions
                 SET current_players = ?, max_players = ?, status = 'full'
                 WHERE id = ?`,
                [currentPlayers, sessionCapacity, sessionId]
            );
            await connection.commit();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "This Open Play session is full or has reached its eight-player limit."
            });
        }

        const [existingParticipant] = await connection.query(
            `SELECT id, status
             FROM open_play_participants
             WHERE session_id = ? AND user_id = ?
             LIMIT 1`,
            [sessionId, req.user.id]
        );

        let participantId;

        if (existingParticipant.length > 0) {
            if (existingParticipant[0].status === "joined") {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "You have already joined this Open Play session."
                });
            }

            participantId = existingParticipant[0].id;
            await connection.query(
                `UPDATE open_play_participants
                 SET status = 'joined', joined_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [participantId]
            );
        } else {
            const [insertResult] = await connection.query(
                `INSERT INTO open_play_participants (session_id, user_id, status)
                 VALUES (?, ?, 'joined')`,
                [sessionId, req.user.id]
            );
            participantId = insertResult.insertId;
        }

        const nextCurrentPlayers = currentPlayers + 1;

        await connection.query(
            `UPDATE open_play_sessions
             SET current_players = ?,
                 max_players = ?,
                 status = CASE
                     WHEN ? >= ? THEN 'full'
                     ELSE 'open'
                 END
             WHERE id = ?`,
            [
                nextCurrentPlayers,
                sessionCapacity,
                nextCurrentPlayers,
                sessionCapacity,
                sessionId
            ]
        );

        const qr = await generateOpenPlayQRForParticipant(
            sessionId,
            participantId,
            connection
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "You joined the Open Play session successfully.",
            qr
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Join Open Play rollback error:", rollbackError);
            }
        }

        console.error("Join open play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to join Open Play session."
        });
    } finally {
        connection?.release();
    }
};

const leaveOpenPlaySession = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can leave an Open Play session."
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [sessions] = await connection.query(
            `SELECT id, status, max_players, current_players
             FROM open_play_sessions
             WHERE id = ?
             LIMIT 1
             FOR UPDATE`,
            [sessionId]
        );

        if (sessions.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        const session = sessions[0];

        if (["cancelled", "completed"].includes(session.status)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "Cannot leave a completed or cancelled Open Play session."
            });
        }

        const [participants] = await connection.query(
            `SELECT id, status
             FROM open_play_participants
             WHERE session_id = ? AND user_id = ? AND status = 'joined'
             LIMIT 1`,
            [sessionId, req.user.id]
        );

        if (participants.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "You are not currently registered in this Open Play session."
            });
        }

        const participantId = participants[0].id;

        const [checkIns] = await connection.query(
            `SELECT id
             FROM open_play_check_ins
             WHERE session_id = ? AND participant_id = ? AND status = 'verified'
             LIMIT 1`,
            [sessionId, participantId]
        );

        if (checkIns.length > 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "You have already checked in for this session and cannot leave."
            });
        }

        const [matches] = await connection.query(
            `SELECT id
             FROM open_play_matches
             WHERE session_id = ?
               AND (player_one_user_id = ? OR player_two_user_id = ?)
               AND status IN ('waiting_for_match_end', 'active', 'match_ended', 'score_submitted', 'confirmed')
             LIMIT 1`,
            [sessionId, req.user.id, req.user.id]
        );

        if (matches.length > 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "You cannot leave a session with an active or recorded match."
            });
        }

        await connection.query(
            `UPDATE open_play_participants
             SET status = 'left'
             WHERE id = ?`,
            [participantId]
        );

        await connection.query(
            `UPDATE open_play_qr_codes
             SET status = 'revoked'
             WHERE session_id = ? AND participant_id = ? AND status = 'active'`,
            [sessionId, participantId]
        );

        const [countRows] = await connection.query(
            `SELECT COUNT(*) AS joined_count
             FROM open_play_participants
             WHERE session_id = ? AND status = 'joined'`,
            [sessionId]
        );

        const joinedCount = Number(countRows[0]?.joined_count || 0);
        const maxPlayers = Number(session.max_players || 8);

        await connection.query(
            `UPDATE open_play_sessions
             SET current_players = ?,
                 status = CASE
                     WHEN ? = 0 THEN 'scheduled'
                     WHEN ? >= ? THEN 'full'
                     ELSE 'open'
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [joinedCount, joinedCount, joinedCount, maxPlayers, sessionId]
        );

        await connection.commit();
        transactionStarted = false;

        return res.json({
            success: true,
            message: "You have left the Open Play session."
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Leave Open Play rollback error:", rollbackError);
            }
        }

        console.error("Leave Open Play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to leave Open Play session."
        });
    } finally {
        connection?.release();
    }
};

const generateOpenPlayParticipantQR = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can generate an Open Play QR code."
            });
        }

        const [participants] = await pool.query(
            `SELECT id
             FROM open_play_participants
             WHERE session_id = ? AND user_id = ? AND status = 'joined'
             LIMIT 1`,
            [sessionId, req.user.id]
        );

        if (participants.length === 0) {
            return res.status(404).json({
                success: false,
                message: "You have not joined this Open Play session yet."
            });
        }

        const qr = await generateOpenPlayQRForParticipant(sessionId, participants[0].id);

        return res.json({
            success: true,
            message: "Open Play QR code generated successfully.",
            data: qr
        });
    } catch (error) {
        console.error("Generate Open Play QR error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to generate Open Play QR code."
        });
    }
};

const verifyOpenPlayParticipantQR = async (req, res) => {
    try {
        const qrToken = typeof req.body.qr_token === "string"
            ? req.body.qr_token.trim()
            : "";

        if (!qrToken) {
            return res.status(400).json({
                success: false,
                message: "QR token is required."
            });
        }

        const [qrRows] = await pool.query(
            `SELECT
                oq.id,
                oq.session_id,
                oq.participant_id,
                oq.qr_token,
                oq.status AS qr_status,
                oq.expires_at,
                op.user_id,
                op.status AS participant_status,
                s.status AS session_status,
                s.facility_id,
                COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id)
                     FROM open_play_session_courts sc
                     WHERE sc.session_id = s.id)
                ) AS court_id,
                COALESCE(
                    c.name,
                    (SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
                     FROM open_play_session_courts sc2
                     INNER JOIN courts c2 ON c2.id = sc2.court_id
                     WHERE sc2.session_id = s.id)
                ) AS court_name,
                s.title AS session_title,
                s.session_date,
                s.start_time,
                s.end_time,
                f.owner_id,
                f.name AS facility_name,
                u.first_name,
                u.last_name
             FROM open_play_qr_codes oq
             INNER JOIN open_play_participants op
                ON op.id = oq.participant_id
             INNER JOIN open_play_sessions s
                ON s.id = oq.session_id
             INNER JOIN facilities f
                ON f.id = s.facility_id
             LEFT JOIN courts c
                ON c.id = s.court_id
             INNER JOIN users u
                ON u.id = op.user_id
             WHERE oq.qr_token = ?
               AND op.status = 'joined'
             LIMIT 1`,
            [qrToken]
        );

        if (qrRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Invalid Open Play QR code."
            });
        }

        const qrRecord = qrRows[0];

        if (
            req.user.role !== "admin" &&
            Number(qrRecord.owner_id) !== Number(req.user.id)
        ) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to verify this Open Play QR code."
            });
        }

        await terminateExpiredOpenPlayMatchesForSession(qrRecord.session_id);

        const [currentSessions] = await pool.query(
            "SELECT status FROM open_play_sessions WHERE id = ? LIMIT 1",
            [qrRecord.session_id]
        );
        const currentSessionStatus =
            currentSessions[0]?.status || qrRecord.session_status;

        if (qrRecord.qr_status !== "active") {
            return res.status(409).json({
                success: false,
                message: `This Open Play QR code is ${qrRecord.qr_status}.`
            });
        }

        if (!['scheduled', 'open', 'full'].includes(currentSessionStatus)) {
            return res.status(409).json({
                success: false,
                message: "This Open Play session is no longer active."
            });
        }

        if (qrRecord.expires_at && new Date(qrRecord.expires_at) <= new Date()) {
            await pool.query(
                "UPDATE open_play_qr_codes SET status = 'expired' WHERE id = ?",
                [qrRecord.id]
            );
            return res.status(409).json({
                success: false,
                message: "This Open Play QR code has expired."
            });
        }

        if (!isWithinTimeWindow(qrRecord.session_date, qrRecord.start_time, qrRecord.end_time)) {
            return res.status(409).json({
                success: false,
                message: "This QR code is only valid during the Open Play session time window."
            });
        }

        const [existingCheckIn] = await pool.query(
            `SELECT id
             FROM open_play_check_ins
             WHERE session_id = ? AND participant_id = ?
             LIMIT 1`,
            [qrRecord.session_id, qrRecord.participant_id]
        );

        if (existingCheckIn.length > 0) {
            return res.status(409).json({
                success: false,
                message: "This player has already checked in for this Open Play session."
            });
        }

        const [result] = await pool.query(
            `INSERT INTO open_play_check_ins
             (session_id, participant_id, verified_by, status, notes)
             VALUES (?, ?, ?, 'verified', 'QR code verified successfully.')`,
            [qrRecord.session_id, qrRecord.participant_id, req.user.id]
        );

        await pool.query(
            "UPDATE open_play_qr_codes SET status = 'used' WHERE id = ?",
            [qrRecord.id]
        );

        return res.status(201).json({
            success: true,
            message: "Open Play QR verified and attendance recorded successfully.",
            data: {
                check_in_id: result.insertId,
                session_id: qrRecord.session_id,
                session_title: qrRecord.session_title,
                facility_id: qrRecord.facility_id,
                facility_name: qrRecord.facility_name,
                court_id: qrRecord.court_id,
                court_name: qrRecord.court_name || qrRecord.session_title || "Open Play Court",
                participant_id: qrRecord.participant_id,
                user_id: qrRecord.user_id,
                player_name: `${qrRecord.first_name} ${qrRecord.last_name}`.trim(),
                session_date: qrRecord.session_date,
                start_time: qrRecord.start_time,
                end_time: qrRecord.end_time,
                status: "verified"
            }
        });
    } catch (error) {
        console.error("Verify Open Play QR error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to verify Open Play QR code."
        });
    }
};

const endOpenPlayMatch = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can end an Open Play match."
            });
        }

        await terminateExpiredOpenPlayMatchesForSession(sessionId);

        const [sessionRows] = await pool.query(
            `SELECT id, status
             FROM open_play_sessions
             WHERE id = ?
             LIMIT 1`,
            [sessionId]
        );

        if (sessionRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        const session = sessionRows[0];

        if (session.status === "cancelled" || session.status === "completed") {
            return res.status(400).json({
                success: false,
                message: "This Open Play session is no longer eligible for a match end action."
            });
        }

        // Only checked-in participants may enter a match
        const [checkedInRows] = await pool.query(
            `SELECT op.user_id
             FROM open_play_participants op
             INNER JOIN open_play_check_ins ci
                 ON ci.session_id = op.session_id
                AND ci.user_id   = op.user_id
             WHERE op.session_id = ?
               AND op.status = 'joined'
             ORDER BY op.joined_at ASC`,
            [sessionId]
        );

        const participantUserIds = checkedInRows.map((r) => Number(r.user_id));

        if (!participantUserIds.includes(Number(req.user.id))) {
            return res.status(403).json({
                success: false,
                message: "You must be checked in by the facility owner before you can start a match."
            });
        }

        let match = await getOpenPlayMatchForUser(sessionId, req.user.id);

        if (!match) {
            const pair = participantUserIds.filter((userId) => userId !== Number(req.user.id));

            if (pair.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Open Play match requires at least two participants."
                });
            }

            let opponentId;
            const requestedOpponentId = req.body?.opponent_user_id ? Number(req.body.opponent_user_id) : null;

            if (requestedOpponentId) {
                if (!pair.includes(requestedOpponentId)) {
                    return res.status(400).json({
                        success: false,
                        message: "Selected opponent is not an eligible participant in this session."
                    });
                }

                const existingOpponentMatch = await getOpenPlayMatchForUser(sessionId, requestedOpponentId);
                if (existingOpponentMatch) {
                    return res.status(409).json({
                        success: false,
                        message: "Selected opponent already has an active match in this session."
                    });
                }

                opponentId = requestedOpponentId;
            } else {
                const [activeMatches] = await pool.query(
                    `SELECT player_one_user_id, player_two_user_id
                     FROM open_play_matches
                     WHERE session_id = ?
                       AND status IN ('waiting', 'waiting_for_match_end', 'active', 'match_ended', 'score_submitted')`,
                    [sessionId]
                );

                const busyIds = new Set();
                for (const m of activeMatches) {
                    if (m.player_one_user_id) busyIds.add(Number(m.player_one_user_id));
                    if (m.player_two_user_id) busyIds.add(Number(m.player_two_user_id));
                }

                const availableOpponents = pair.filter((id) => !busyIds.has(id));
                if (availableOpponents.length === 0) {
                    return res.status(409).json({
                        success: false,
                        message: "All other checked-in players are currently in an active match. Please wait for a match to finish."
                    });
                }

                // Prefer an available opponent the current player hasn't played yet (or played fewest times) in this session
                const [pastMatches] = await pool.query(
                    `SELECT player_one_user_id, player_two_user_id
                     FROM open_play_matches
                     WHERE session_id = ?
                       AND status = 'confirmed'
                       AND (player_one_user_id = ? OR player_two_user_id = ?)`,
                    [sessionId, req.user.id, req.user.id]
                );

                const matchupCounts = new Map();
                for (const m of pastMatches) {
                    const otherId = Number(m.player_one_user_id) === Number(req.user.id)
                        ? Number(m.player_two_user_id)
                        : Number(m.player_one_user_id);
                    if (otherId) {
                        matchupCounts.set(otherId, (matchupCounts.get(otherId) || 0) + 1);
                    }
                }

                opponentId = availableOpponents.reduce((bestId, candidateId) => {
                    const bestCount = matchupCounts.get(bestId) || 0;
                    const candidateCount = matchupCounts.get(candidateId) || 0;
                    return candidateCount < bestCount ? candidateId : bestId;
                }, availableOpponents[0]);
            }

            const [courtRows] = await pool.query(
                `SELECT COALESCE(
                    s.court_id,
                    (SELECT MIN(sc.court_id) FROM open_play_session_courts sc WHERE sc.session_id = s.id)
                ) AS resolved_court_id
                 FROM open_play_sessions s
                 WHERE s.id = ?
                 LIMIT 1`,
                [sessionId]
            );
            const resolvedCourtId = courtRows[0]?.resolved_court_id || null;

            const [insertResult] = await pool.query(
                `INSERT INTO open_play_matches
                 (session_id, court_id, status, player_one_user_id, player_two_user_id, player_one_ended_at, player_two_ended_at)
                 VALUES (?, ?, 'waiting_for_match_end', ?, ?, NULL, NULL)`,
                [sessionId, resolvedCourtId, req.user.id, opponentId]
            );

            await pool.query(
                `INSERT INTO open_play_match_players (match_id, user_id, team, status)
                 VALUES (?, ?, 'A', 'active'), (?, ?, 'B', 'active')`,
                [insertResult.insertId, req.user.id, insertResult.insertId, opponentId]
            );

            match = {
                id: insertResult.insertId,
                session_id: sessionId,
                court_id: resolvedCourtId,
                status: "waiting_for_match_end",
                player_one_user_id: req.user.id,
                player_two_user_id: opponentId,
                player_one_ended_at: null,
                player_two_ended_at: null
            };
        }

        if (req.user.id === Number(match.player_one_user_id) && match.player_one_ended_at) {
            return res.status(409).json({
                success: false,
                message: "You have already ended this match."
            });
        }

        if (req.user.id === Number(match.player_two_user_id) && match.player_two_ended_at) {
            return res.status(409).json({
                success: false,
                message: "You have already ended this match."
            });
        }

        await pool.query(
            `UPDATE open_play_matches
             SET player_one_ended_at = CASE WHEN ? = player_one_user_id THEN NOW() ELSE player_one_ended_at END,
                 player_two_ended_at = CASE WHEN ? = player_two_user_id THEN NOW() ELSE player_two_ended_at END,
                 status = CASE
                    WHEN player_one_ended_at IS NOT NULL AND player_two_ended_at IS NOT NULL THEN 'match_ended'
                    ELSE 'waiting_for_match_end'
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [req.user.id, req.user.id, match.id]
        );

        const updatedMatch = await getOpenPlayMatchForUser(sessionId, req.user.id);

        return res.json({
            success: true,
            message: "Match end confirmed by a player.",
            data: {
                match_id: updatedMatch.id,
                session_id: sessionId,
                status: updatedMatch.status,
                player_one_ended_at: updatedMatch.player_one_ended_at,
                player_two_ended_at: updatedMatch.player_two_ended_at,
                score_submission_ready: updatedMatch.status === "match_ended"
            }
        });
    } catch (error) {
        console.error("End Open Play match error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to end Open Play match."
        });
    }
};

const submitOpenPlayScore = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can submit Open Play scores."
            });
        }

        const match =
            (await getOpenPlayMatchForUser(sessionId, req.user.id)) ||
            (await getOpenPlayMatchForSession(sessionId));

        if (!match) {
            return res.status(404).json({
                success: false,
                message: "No Open Play match has been started for this session."
            });
        }

        const userId = Number(req.user.id);
        const playerOneId = Number(match.player_one_user_id);
        const playerTwoId = Number(match.player_two_user_id);

        if (userId !== playerOneId && userId !== playerTwoId) {
            return res.status(403).json({
                success: false,
                message: "You are not a participant in this Open Play match."
            });
        }

        if (!match.player_one_ended_at || !match.player_two_ended_at) {
            return res.status(400).json({
                success: false,
                message: "Both players must click Match End before score submission is allowed."
            });
        }

        const scorePlayerOne = Number(req.body.score_player_one);
        const scorePlayerTwo = Number(req.body.score_player_two);

        if (!Number.isInteger(scorePlayerOne) || !Number.isInteger(scorePlayerTwo) || scorePlayerOne < 0 || scorePlayerTwo < 0) {
            return res.status(400).json({
                success: false,
                message: "Both score_player_one and score_player_two must be non-negative integers."
            });
        }

        if (match.submitted_by_user_id && Number(match.submitted_by_user_id) !== userId) {
            return res.status(409).json({
                success: false,
                message: "A score has already been submitted by the other player for this match."
            });
        }

        const winnerUserId = scorePlayerOne > scorePlayerTwo ? playerOneId : scorePlayerTwo > scorePlayerOne ? playerTwoId : null;

        await pool.query(
            `UPDATE open_play_matches
             SET player_one_score = ?,
                 player_two_score = ?,
                 submitted_by_user_id = ?,
                 submitted_at = NOW(),
                 winner_user_id = ?,
                 status = 'score_submitted',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [scorePlayerOne, scorePlayerTwo, userId, winnerUserId, match.id]
        );

        return res.json({
            success: true,
            message: "Open Play score submitted successfully.",
            data: {
                session_id: sessionId,
                match_id: match.id,
                score_player_one: scorePlayerOne,
                score_player_two: scorePlayerTwo,
                winner_user_id: winnerUserId,
                status: "score_submitted"
            }
        });
    } catch (error) {
        console.error("Submit Open Play score error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to submit Open Play score."
        });
    }
};

const confirmOpenPlayScore = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can confirm Open Play scores."
            });
        }

        const match =
            (await getOpenPlayMatchForUser(sessionId, req.user.id)) ||
            (await getOpenPlayMatchForSession(sessionId));

        if (!match) {
            return res.status(404).json({
                success: false,
                message: "No Open Play match found for this session."
            });
        }

        const userId = Number(req.user.id);
        const playerOneId = Number(match.player_one_user_id);
        const playerTwoId = Number(match.player_two_user_id);

        if (userId !== playerOneId && userId !== playerTwoId) {
            return res.status(403).json({
                success: false,
                message: "You are not a participant in this Open Play match."
            });
        }

        if (!match.submitted_by_user_id) {
            return res.status(400).json({
                success: false,
                message: "The score must be submitted before it can be confirmed."
            });
        }

        if (Number(match.submitted_by_user_id) === userId) {
            return res.status(403).json({
                success: false,
                message: "The player who submitted the score cannot confirm it."
            });
        }

        if (match.confirmed_by_user_id) {
            return res.status(409).json({
                success: false,
                message: "This score has already been confirmed."
            });
        }

        if (match.status !== "score_submitted") {
            return res.status(400).json({
                success: false,
                message: "This Open Play result is not ready for confirmation."
            });
        }

        const requestedAction = String(req.body?.action || "confirm").toLowerCase();

        if (requestedAction === "dispute" || requestedAction === "reject") {
            await pool.query(
                `UPDATE open_play_matches
                 SET player_one_score = NULL,
                     player_two_score = NULL,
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
                    session_id: sessionId,
                    match_id: match.id,
                    status: "match_ended"
                }
            });
        }

        const winnerUserId = match.winner_user_id ? Number(match.winner_user_id) : null;
        const scorePlayerOne = match.player_one_score !== null && match.player_one_score !== undefined
            ? Number(match.player_one_score)
            : NaN;
        const scorePlayerTwo = match.player_two_score !== null && match.player_two_score !== undefined
            ? Number(match.player_two_score)
            : NaN;

        if (!Number.isInteger(scorePlayerOne) || !Number.isInteger(scorePlayerTwo)) {
            return res.status(400).json({
                success: false,
                message: "The result cannot be confirmed until a valid score is submitted."
            });
        }

        await pool.query(
            `UPDATE open_play_matches
             SET confirmed_by_user_id = ?,
                 confirmed_at = NOW(),
                 actual_end_time = COALESCE(actual_end_time, NOW()),
                 status = 'confirmed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [userId, match.id]
        );

        await pool.query(
            `UPDATE open_play_match_players
             SET status = 'completed'
             WHERE match_id = ?`,
            [match.id]
        );

        const [sessionRows] = await pool.query(
            `SELECT max_players, current_players
             FROM open_play_sessions
             WHERE id = ?
             LIMIT 1`,
            [sessionId]
        );
        const maxPlayers = Number(sessionRows[0]?.max_players || 2);
        const currentPlayers = Number(sessionRows[0]?.current_players || 2);

        if (maxPlayers <= 2 || currentPlayers <= 2) {
            await pool.query(
                `UPDATE open_play_sessions
                 SET status = 'completed',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [sessionId]
            );
        }

        const points = [
            {
                userId: playerOneId,
                matches: 1,
                wins: winnerUserId === playerOneId ? 1 : 0,
                losses: winnerUserId !== null && winnerUserId !== playerOneId ? 1 : 0,
                points: scorePlayerOne
            },
            {
                userId: playerTwoId,
                matches: 1,
                wins: winnerUserId === playerTwoId ? 1 : 0,
                losses: winnerUserId !== null && winnerUserId !== playerTwoId ? 1 : 0,
                points: scorePlayerTwo
            }
        ];

        for (const entry of points) {
            const [existingStats] = await pool.query(
                `SELECT id, matches_played, wins, losses, points_scored
                 FROM player_stats
                 WHERE user_id = ?
                 LIMIT 1`,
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
                `SELECT id, number_of_plays, wins, losses
                 FROM player_profiles
                 WHERE user_id = ?
                 LIMIT 1`,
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
                    `INSERT INTO player_profiles (user_id, number_of_plays, wins, losses)
                     VALUES (?, ?, ?, ?)`,
                    [entry.userId, entry.matches, entry.wins, entry.losses]
                );
            }
        }

        return res.json({
            success: true,
            message: "Open Play result confirmed and player stats updated.",
            data: {
                session_id: sessionId,
                match_id: match.id,
                confirmed_by_user_id: userId,
                winner_user_id: winnerUserId,
                score_player_one: scorePlayerOne,
                score_player_two: scorePlayerTwo,
                status: "confirmed"
            }
        });
    } catch (error) {
        console.error("Confirm Open Play score error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to confirm Open Play score."
        });
    }
};

const getMyOpenPlaySessions = async (req, res) => {
    try {
        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only players can view their Open Play sessions."
            });
        }

        await cleanupAllExpiredOpenPlaySessions();

        const baseSelect = `
            SELECT
                s.id,
                s.title,
                s.description,
                s.session_date,
                s.start_time,
                s.end_time,
                s.status,
                s.max_players,
                s.current_players,
                f.id AS facility_id,
                f.name AS facility_name,
                c.id AS court_id,
                c.name AS court_name,
                (SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
                 FROM open_play_session_courts sc2
                 INNER JOIN courts c2 ON c2.id = sc2.court_id
                 WHERE sc2.session_id = s.id) AS court_names,
                sp.id AS sport_id,
                sp.name AS sport_name,
                p.id AS participant_id,
                p.status AS participant_status,
                CASE WHEN oc.id IS NOT NULL AND oc.status = 'verified' THEN 1 ELSE 0 END AS checked_in,
                oc.checked_in_at,
                oq.qr_token,
                oq.qr_data,
                oq.status AS qr_status,
                oq.expires_at AS qr_expires_at
             FROM open_play_participants p
             INNER JOIN open_play_sessions s
                ON s.id = p.session_id
             INNER JOIN facilities f
                ON f.id = s.facility_id
             LEFT JOIN courts c
                ON c.id = COALESCE(
                     s.court_id,
                     (SELECT MIN(sc.court_id)
                      FROM open_play_session_courts sc
                      WHERE sc.session_id = s.id)
                )
             INNER JOIN sports sp
                ON sp.id = s.sport_id
             LEFT JOIN open_play_check_ins oc
                ON oc.session_id = s.id AND oc.participant_id = p.id
             LEFT JOIN open_play_qr_codes oq
                ON oq.session_id = s.id AND oq.participant_id = p.id
        `;

        const [sessions] = await pool.query(
            `${baseSelect}
             WHERE p.user_id = ?
               AND p.status = 'joined'
               AND s.status IN ('scheduled', 'open', 'full')
               AND TIMESTAMP(s.session_date, s.end_time) > NOW()
             ORDER BY s.session_date ASC, s.start_time ASC`,
            [req.user.id]
        );

        const [pastSessions] = await pool.query(
            `${baseSelect}
             WHERE p.user_id = ?
               AND p.status = 'joined'
               AND (s.status IN ('completed', 'cancelled') OR TIMESTAMP(s.session_date, s.end_time) <= NOW())
             ORDER BY s.session_date DESC, s.start_time DESC
             LIMIT 20`,
            [req.user.id]
        );

        for (const session of sessions) {
            await terminateExpiredOpenPlayMatchesForSession(session.id);

            session.checked_in = Boolean(session.checked_in);

            if (!session.qr_data && session.participant_id) {
                try {
                    const generatedQr = await generateOpenPlayQRForParticipant(session.id, session.participant_id);
                    session.qr_data = generatedQr.qr_data;
                    session.qr_token = generatedQr.qr_token;
                    session.qr_status = generatedQr.status;
                    session.qr_expires_at = generatedQr.expires_at;
                } catch (qrError) {
                    console.warn("Auto generate QR error:", qrError);
                }
            }
        }

        const allSessions = [...sessions, ...pastSessions];

        for (const session of allSessions) {
            session.checked_in = Boolean(session.checked_in);

            const [matches] = await pool.query(
                `SELECT
                    m.id,
                    m.status,
                    m.player_one_user_id,
                    m.player_two_user_id,
                    m.player_one_ended_at,
                    m.player_two_ended_at,
                    m.player_one_score,
                    m.player_two_score,
                    m.submitted_by_user_id,
                    m.confirmed_by_user_id,
                    m.winner_user_id,
                    m.ended_reason,
                    u1.first_name AS player_one_first_name,
                    u1.last_name AS player_one_last_name,
                    u2.first_name AS player_two_first_name,
                    u2.last_name AS player_two_last_name
                 FROM open_play_matches m
                 LEFT JOIN users u1 ON u1.id = m.player_one_user_id
                 LEFT JOIN users u2 ON u2.id = m.player_two_user_id
                 WHERE m.session_id = ?
                   AND (m.player_one_user_id = ? OR m.player_two_user_id = ?)
                 ORDER BY m.created_at DESC
                 LIMIT 1`,
                [session.id, req.user.id, req.user.id]
            );

            session.match = matches[0] || null;
        }

        if (allSessions.length > 0) {
            const sessionIds = [...new Set(allSessions.map((s) => s.id))];
            const [participants] = await pool.query(
                `SELECT
                    p.session_id,
                    p.user_id,
                    p.status AS participant_status,
                    u.first_name,
                    u.last_name,
                    u.avatar_url,
                    CASE WHEN oc.id IS NOT NULL AND oc.status = 'verified' THEN 1 ELSE 0 END AS checked_in
                 FROM open_play_participants p
                 INNER JOIN users u ON u.id = p.user_id
                 LEFT JOIN open_play_check_ins oc
                    ON oc.session_id = p.session_id AND oc.participant_id = p.id
                 WHERE p.session_id IN (?)
                   AND p.status = 'joined'
                 ORDER BY p.joined_at ASC`,
                [sessionIds]
            );

            const pMap = {};
            for (const p of participants) {
                if (!pMap[p.session_id]) pMap[p.session_id] = [];
                pMap[p.session_id].push({
                    user_id: p.user_id,
                    first_name: p.first_name,
                    last_name: p.last_name,
                    avatar_url: p.avatar_url || null,
                    participant_status: p.participant_status,
                    checked_in: Boolean(p.checked_in)
                });
            }

            for (const s of allSessions) {
                s.participants = pMap[s.id] || [];
            }
        }

        return res.json({
            success: true,
            data: sessions,
            history: pastSessions
        });
    } catch (error) {
        console.error("Get my open play sessions error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your Open Play sessions."
        });
    }
};

const getOwnerOpenPlaySessions = async (req, res) => {
    try {
        await cleanupAllExpiredOpenPlaySessions();

        const isAdmin = req.user.role === "admin";
        const [sessions] = await pool.query(
            `SELECT
                s.id,
                s.facility_id,
                s.sport_id,
                s.title,
                s.description,
                s.session_date,
                s.start_time,
                s.end_time,
                s.max_players,
                s.current_players,
                s.status,
                s.created_at,
                f.name AS facility_name,
                sp.name AS sport_name,
                COALESCE(
                    (SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
                     FROM open_play_session_courts sc2
                     INNER JOIN courts c2 ON c2.id = sc2.court_id
                     WHERE sc2.session_id = s.id),
                    c.name
                ) AS court_names
             FROM open_play_sessions s
             INNER JOIN facilities f ON f.id = s.facility_id
             INNER JOIN sports sp ON sp.id = s.sport_id
             LEFT JOIN courts c ON c.id = s.court_id
             ${isAdmin ? "" : "WHERE f.owner_id = ?"}
             ORDER BY
                CASE WHEN s.status IN ('scheduled', 'open', 'full') THEN 0 ELSE 1 END ASC,
                s.session_date ASC,
                s.start_time ASC`,
            isAdmin ? [] : [req.user.id]
        );

        if (sessions.length > 0) {
            const sessionIds = sessions.map((s) => s.id);

            const [participants] = await pool.query(
                `SELECT
                    p.session_id,
                    p.id AS participant_id,
                    p.user_id,
                    p.status AS participant_status,
                    p.joined_at,
                    u.first_name,
                    u.last_name,
                    u.email,
                    u.avatar_url,
                    CASE WHEN oc.id IS NOT NULL AND oc.status = 'verified' THEN 1 ELSE 0 END AS checked_in,
                    oc.checked_in_at
                 FROM open_play_participants p
                 INNER JOIN users u ON u.id = p.user_id
                 LEFT JOIN open_play_check_ins oc
                    ON oc.session_id = p.session_id AND oc.participant_id = p.id
                 WHERE p.session_id IN (?)
                   AND p.status = 'joined'
                 ORDER BY p.joined_at ASC`,
                [sessionIds]
            );

            const [matches] = await pool.query(
                `SELECT
                    m.id,
                    m.session_id,
                    m.status,
                    m.player_one_user_id,
                    m.player_two_user_id,
                    m.player_one_score,
                    m.player_two_score,
                    m.winner_user_id,
                    m.ended_reason,
                    u1.first_name AS player_one_first_name,
                    u1.last_name AS player_one_last_name,
                    u2.first_name AS player_two_first_name,
                    u2.last_name AS player_two_last_name
                 FROM open_play_matches m
                 LEFT JOIN users u1 ON u1.id = m.player_one_user_id
                 LEFT JOIN users u2 ON u2.id = m.player_two_user_id
                 WHERE m.session_id IN (?)
                 ORDER BY m.created_at DESC`,
                [sessionIds]
            );

            const pMap = {};
            for (const p of participants) {
                if (!pMap[p.session_id]) pMap[p.session_id] = [];
                pMap[p.session_id].push({
                    participant_id: p.participant_id,
                    user_id: p.user_id,
                    first_name: p.first_name,
                    last_name: p.last_name,
                    email: p.email,
                    avatar_url: p.avatar_url || null,
                    participant_status: p.participant_status,
                    checked_in: Boolean(p.checked_in),
                    checked_in_at: p.checked_in_at || null
                });
            }

            const mMap = {};
            for (const m of matches) {
                if (!mMap[m.session_id]) mMap[m.session_id] = [];
                mMap[m.session_id].push(m);
            }

            for (const s of sessions) {
                s.participants = pMap[s.id] || [];
                s.matches = mMap[s.id] || [];
            }
        }

        return res.json({
            success: true,
            data: sessions
        });
    } catch (error) {
        console.error("Get owner open play sessions error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve owner Open Play sessions."
        });
    }
};

const cancelOpenPlaySession = async (req, res) => {
    try {
        const sessionId = Number(req.params.id);

        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid session ID."
            });
        }

        const [sessions] = await pool.query(
            `SELECT s.id, s.status, f.owner_id
             FROM open_play_sessions s
             INNER JOIN facilities f ON f.id = s.facility_id
             WHERE s.id = ?
             LIMIT 1`,
            [sessionId]
        );

        if (sessions.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        const session = sessions[0];

        if (req.user.role !== "admin" && Number(session.owner_id) !== Number(req.user.id)) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to cancel this Open Play session."
            });
        }

        if (["cancelled", "completed"].includes(session.status)) {
            return res.status(400).json({
                success: false,
                message: `This Open Play session is already ${session.status}.`
            });
        }

        await pool.query(
            `UPDATE open_play_sessions
             SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [sessionId]
        );

        await pool.query(
            `UPDATE open_play_matches
             SET status = 'terminated',
                 ended_reason = 'cancelled',
                 actual_end_time = COALESCE(actual_end_time, NOW()),
                 updated_at = CURRENT_TIMESTAMP
             WHERE session_id = ?
               AND status IN ('waiting', 'waiting_for_match_end', 'active', 'match_ended', 'score_submitted')`,
            [sessionId]
        );

        await pool.query(
            `UPDATE open_play_qr_codes
             SET status = 'revoked'
             WHERE session_id = ? AND status = 'active'`,
            [sessionId]
        );

        return res.json({
            success: true,
            message: "Open Play session cancelled successfully."
        });
    } catch (error) {
        console.error("Cancel Open Play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to cancel Open Play session."
        });
    }
};

module.exports = {
    getOpenPlaySessions,
    getOpenPlaySessionById,
    createOpenPlaySession,
    joinOpenPlaySession,
    leaveOpenPlaySession,
    generateOpenPlayParticipantQR,
    verifyOpenPlayParticipantQR,
    endOpenPlayMatch,
    submitOpenPlayScore,
    confirmOpenPlayScore,
    getMyOpenPlaySessions,
    getOwnerOpenPlaySessions,
    cancelOpenPlaySession,
    terminateOpenPlaySession,
    terminateExpiredOpenPlayMatchesForSession,
    cleanupAllExpiredOpenPlaySessions
};
