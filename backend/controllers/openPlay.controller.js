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

const terminateExpiredOpenPlayMatchesForSession = async (sessionId) => {
    const [sessionRows] = await pool.query(
        `SELECT id, session_date, end_time, status
         FROM open_play_sessions
         WHERE id = ?
         LIMIT 1`,
        [sessionId]
    );

    if (sessionRows.length === 0) {
        return { sessionId, terminatedMatches: 0, completed: false };
    }

    const session = sessionRows[0];
    const now = new Date();
    const end = new Date(`${normalizeSessionDate(session.session_date)}T${session.end_time}`);

    if (session.status === 'completed' || Number.isNaN(end.getTime()) || now < end) {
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

const generateOpenPlayQRForParticipant = async (sessionId, participantId) => {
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

    await pool.query(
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

        const [activeSessions] = await pool.query(
            `SELECT id, session_date, end_time, status FROM open_play_sessions WHERE status IN ('scheduled', 'open')`
        );

        for (const session of activeSessions) {
            const end = new Date(`${normalizeSessionDate(session.session_date)}T${session.end_time}`);
            if (!Number.isNaN(end.getTime()) && new Date() >= end) {
                await terminateExpiredOpenPlayMatchesForSession(session.id);
            }
        }

        let query = `
            SELECT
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
                f.name AS facility_name,
                f.city AS facility_city,
                f.latitude,
                f.longitude,
                c.name AS court_name,
                sp.name AS sport_name
            FROM open_play_sessions s
            INNER JOIN facilities f
                ON f.id = s.facility_id
                AND f.status = 'active'
            INNER JOIN courts c
                ON c.id = s.court_id
                AND c.status = 'active'
            INNER JOIN sports sp
                ON sp.id = s.sport_id
                AND sp.status = 'active'
            WHERE s.status IN ('scheduled', 'open')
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
                f.name AS facility_name,
                f.city AS facility_city,
                f.address AS facility_address,
                f.latitude,
                f.longitude,
                c.name AS court_name,
                c.capacity,
                sp.name AS sport_name
            FROM open_play_sessions s
            INNER JOIN facilities f
                ON f.id = s.facility_id
                AND f.status = 'active'
            INNER JOIN courts c
                ON c.id = s.court_id
                AND c.status = 'active'
            INNER JOIN sports sp
                ON sp.id = s.sport_id
                AND sp.status = 'active'
            WHERE s.id = ?
              AND s.status IN ('scheduled', 'open')
            LIMIT 1`,
            [sessionId]
        );

        if (sessions.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Open Play session not found."
            });
        }

        return res.json({
            success: true,
            data: sessions[0]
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

        if (!facility_id || !sport_id || !title || !session_date || !start_time || !end_time) {
            return res.status(400).json({
                success: false,
                message: "facility_id, sport_id, title, session_date, start_time, and end_time are required."
            });
        }

        const facilityId = Number(facility_id);
        const sportId = Number(sport_id);
        const cap = Number(max_players ?? 8);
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

        if (!Number.isInteger(cap) || cap < 2) {
            return res.status(400).json({
                success: false,
                message: "max_players must be an integer of at least 2."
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

        if (facility[0].status !== "active") {
            return res.status(400).json({
                success: false,
                message: "Only active facilities can host Open Play sessions."
            });
        }

        if (req.user.role !== "player") {
            return res.status(403).json({
                success: false,
                message: "Only a registered player can create Open Play sessions."
            });
        }

        const normalizedCourtIds = [...new Set(selectedCourtIds.map((value) => Number(value)).filter((id) => Number.isInteger(id) && id > 0))];

        if (normalizedCourtIds.length > 0) {
            const [courts] = await pool.query(
                `SELECT id, facility_id, sport_id, status
                 FROM courts
                 WHERE id IN (?)
                 AND facility_id = ?`,
                [normalizedCourtIds, facilityId]
            );

            if (courts.length !== normalizedCourtIds.length) {
                return res.status(400).json({
                    success: false,
                    message: "One or more selected courts do not belong to this facility."
                });
            }

            const invalidCourt = courts.find((court) => court.status !== "active" || court.sport_id !== sportId);
            if (invalidCourt) {
                return res.status(400).json({
                    success: false,
                    message: "Each selected court must be active and match the chosen sport."
                });
            }
        }

        const [result] = await pool.query(
            `INSERT INTO open_play_sessions
            (facility_id, court_id, sport_id, title, description, session_date, start_time, end_time, max_players, current_players, status, created_by)
            VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, 'scheduled', ?)`,
            [
                facilityId,
                sportId,
                title.trim(),
                description?.trim() || null,
                session_date,
                start_time,
                end_time,
                cap,
                req.user.id
            ]
        );

        if (normalizedCourtIds.length > 0) {
            const sessionCourtValues = normalizedCourtIds.map((courtId) => [result.insertId, courtId, "available"]);
            await pool.query(
                `INSERT INTO open_play_session_courts (session_id, court_id, status)
                 VALUES ?`,
                [sessionCourtValues]
            );
        }

        const [sessions] = await pool.query(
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

        return res.status(201).json({
            success: true,
            message: "Open Play session created successfully.",
            data: {
                ...sessions[0],
                eligible_court_ids: normalizedCourtIds
            }
        });
    } catch (error) {
        console.error("Create open play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create Open Play session."
        });
    }
};

const joinOpenPlaySession = async (req, res) => {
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

        const [sessions] = await pool.query(
            `SELECT id, facility_id, court_id, sport_id, status, max_players, current_players
             FROM open_play_sessions
             WHERE id = ?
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

        if (!['scheduled', 'open'].includes(session.status)) {
            return res.status(400).json({
                success: false,
                message: "This Open Play session is no longer accepting players."
            });
        }

        if (session.current_players >= session.max_players) {
            return res.status(400).json({
                success: false,
                message: "This Open Play session is already full."
            });
        }

        const [existingParticipant] = await pool.query(
            `SELECT id
             FROM open_play_participants
             WHERE session_id = ? AND user_id = ?
             LIMIT 1`,
            [sessionId, req.user.id]
        );

        if (existingParticipant.length > 0) {
            return res.status(409).json({
                success: false,
                message: "You have already joined this Open Play session."
            });
        }

        const [insertResult] = await pool.query(
            `INSERT INTO open_play_participants (session_id, user_id, status)
             VALUES (?, ?, 'joined')`,
            [sessionId, req.user.id]
        );

        const nextCurrentPlayers = Number(session.current_players) + 1;

        await pool.query(
            `UPDATE open_play_sessions
             SET current_players = ?,
                 status = CASE
                     WHEN ? >= max_players THEN 'full'
                     ELSE 'open'
                 END
             WHERE id = ?`,
            [nextCurrentPlayers, nextCurrentPlayers, sessionId]
        );

        const participantId = insertResult.insertId;
        const qr = await generateOpenPlayQRForParticipant(sessionId, participantId);

        return res.status(201).json({
            success: true,
            message: "You joined the Open Play session successfully.",
            qr
        });
    } catch (error) {
        console.error("Join open play session error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to join Open Play session."
        });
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
             WHERE session_id = ? AND user_id = ?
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
                s.court_id,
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
             INNER JOIN users u
                ON u.id = op.user_id
             WHERE oq.qr_token = ?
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

        if (req.user.role !== "admin" && qrRecord.owner_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to verify this Open Play QR code."
            });
        }

        if (qrRecord.qr_status !== "active") {
            return res.status(409).json({
                success: false,
                message: `This Open Play QR code is ${qrRecord.qr_status}.`
            });
        }

        if (!['scheduled', 'open'].includes(qrRecord.session_status)) {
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

        await terminateExpiredOpenPlayMatchesForSession(qrRecord.session_id);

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
                facility_id: qrRecord.facility_id,
                facility_name: qrRecord.facility_name,
                court_id: qrRecord.court_id,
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

        const participants = await pool.query(
            `SELECT user_id
             FROM open_play_participants
             WHERE session_id = ?
               AND status = 'joined'
             ORDER BY joined_at ASC`,
            [sessionId]
        );

        const participantRows = participants[0] || [];
        const participantUserIds = participantRows.map((participant) => Number(participant.user_id));

        if (!participantUserIds.includes(req.user.id)) {
            return res.status(403).json({
                success: false,
                message: "You are not a participant in this Open Play match."
            });
        }

        let match = await getOpenPlayMatchForUser(sessionId, req.user.id);

        if (!match) {
            const pair = participantUserIds.filter((userId) => userId !== req.user.id);
            const opponentId = pair[0];

            if (!opponentId) {
                return res.status(400).json({
                    success: false,
                    message: "Open Play match requires at least two participants."
                });
            }

            const [insertResult] = await pool.query(
                `INSERT INTO open_play_matches
                 (session_id, court_id, status, player_one_user_id, player_two_user_id, player_one_ended_at, player_two_ended_at)
                 VALUES (?, NULL, 'waiting_for_match_end', ?, ?, NULL, NULL)`,
                [sessionId, req.user.id, opponentId]
            );

            await pool.query(
                `INSERT INTO open_play_match_players (match_id, user_id, team, status)
                 VALUES (?, ?, 'A', 'active'), (?, ?, 'B', 'active')`,
                [insertResult.insertId, req.user.id, insertResult.insertId, opponentId]
            );

            match = {
                id: insertResult.insertId,
                session_id: sessionId,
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

        const match = await getOpenPlayMatchForSession(sessionId);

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

        const match = await getOpenPlayMatchForSession(sessionId);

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

        const winnerUserId = match.winner_user_id;
        const scorePlayerOne = Number(match.player_one_score);
        const scorePlayerTwo = Number(match.player_two_score);

        if (winnerUserId === null || !Number.isInteger(scorePlayerOne) || !Number.isInteger(scorePlayerTwo)) {
            return res.status(400).json({
                success: false,
                message: "The result cannot be confirmed until a valid score is submitted."
            });
        }

        await pool.query(
            `UPDATE open_play_matches
             SET confirmed_by_user_id = ?,
                 confirmed_at = NOW(),
                 status = 'confirmed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [userId, match.id]
        );

        await pool.query(
            `UPDATE open_play_sessions
             SET status = 'completed',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [sessionId]
        );

        const points = [
            { userId: playerOneId, matches: 1, wins: winnerUserId === playerOneId ? 1 : 0, losses: winnerUserId === playerOneId ? 0 : 1, points: scorePlayerOne },
            { userId: playerTwoId, matches: 1, wins: winnerUserId === playerTwoId ? 1 : 0, losses: winnerUserId === playerTwoId ? 0 : 1, points: scorePlayerTwo }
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

        const [sessions] = await pool.query(
            `SELECT
                s.id,
                s.title,
                s.session_date,
                s.start_time,
                s.end_time,
                s.status,
                f.name AS facility_name,
                c.name AS court_name,
                sp.name AS sport_name,
                p.status AS participant_status
             FROM open_play_participants p
             INNER JOIN open_play_sessions s
                ON s.id = p.session_id
             INNER JOIN facilities f
                ON f.id = s.facility_id
             INNER JOIN courts c
                ON c.id = s.court_id
             INNER JOIN sports sp
                ON sp.id = s.sport_id
             WHERE p.user_id = ?
             ORDER BY s.session_date ASC, s.start_time ASC`,
            [req.user.id]
        );

        return res.json({
            success: true,
            data: sessions
        });
    } catch (error) {
        console.error("Get my open play sessions error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your Open Play sessions."
        });
    }
};

module.exports = {
    getOpenPlaySessions,
    getOpenPlaySessionById,
    createOpenPlaySession,
    joinOpenPlaySession,
    generateOpenPlayParticipantQR,
    verifyOpenPlayParticipantQR,
    endOpenPlayMatch,
    submitOpenPlayScore,
    confirmOpenPlayScore,
    getMyOpenPlaySessions,
    terminateOpenPlaySession,
    terminateExpiredOpenPlayMatchesForSession
};
