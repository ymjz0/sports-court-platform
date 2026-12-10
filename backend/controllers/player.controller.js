const pool = require("../config/database");

/* =========================================================
   GET PLAYER PROFILE
   GET /api/player/profile
   Returns: user info + player_profiles + player_stats + recent matches
========================================================= */
const getPlayerProfile = async (req, res) => {
    const userId = req.user?.id;

    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    try {
        // 1. Fetch user row
        const [userRows] = await pool.query(
            `SELECT id, first_name, last_name, email, phone, role, avatar_url
             FROM users WHERE id = ? LIMIT 1`,
            [userId]
        );

        if (!userRows.length) {
            return res.status(404).json({ success: false, message: "User not found." });
        }

        const userRow = userRows[0];

        // 2. Fetch or create player_profiles row
        const [profileRows] = await pool.query(
            `SELECT id, number_of_plays, wins, losses, player_rank
             FROM player_profiles WHERE user_id = ? LIMIT 1`,
            [userId]
        );

        let profile;
        if (profileRows.length) {
            profile = profileRows[0];
        } else {
            await pool.query(
                `INSERT INTO player_profiles (user_id, number_of_plays, wins, losses, player_rank)
                 VALUES (?, 0, 0, 0, 'Novice')`,
                [userId]
            );
            profile = { number_of_plays: 0, wins: 0, losses: 0, player_rank: "Novice" };
        }

        // 3. Fetch or create player_stats row
        const [statsRows] = await pool.query(
            `SELECT id, matches_played, wins, losses, points_scored
             FROM player_stats WHERE user_id = ? LIMIT 1`,
            [userId]
        );

        let stats;
        if (statsRows.length) {
            stats = statsRows[0];
        } else {
            await pool.query(
                `INSERT INTO player_stats (user_id, matches_played, wins, losses, points_scored)
                 VALUES (?, 0, 0, 0, 0)`,
                [userId]
            );
            stats = { matches_played: 0, wins: 0, losses: 0, points_scored: 0 };
        }

        // 4. Calculate win rate
        const winRate = stats.matches_played > 0
            ? Math.round((stats.wins / stats.matches_played) * 100)
            : 0;

        // 5. Fetch recent confirmed open-play & private reservation matches (last 5 combined)
        const [recentOpenPlay] = await pool.query(
            `SELECT
                m.id,
                m.status,
                m.winner_user_id,
                m.player_one_user_id,
                m.player_two_user_id,
                m.player_one_score,
                m.player_two_score,
                m.confirmed_at,
                m.created_at,
                s.title        AS session_title,
                s.session_date,
                f.name         AS facility_name,
                sp.name        AS sport_name,
                u1.first_name  AS p1_first,
                u1.last_name   AS p1_last,
                u2.first_name  AS p2_first,
                u2.last_name   AS p2_last
             FROM open_play_matches m
             JOIN open_play_sessions s ON s.id = m.session_id
             JOIN facilities f         ON f.id = s.facility_id
             JOIN sports sp            ON sp.id = s.sport_id
             LEFT JOIN users u1        ON u1.id = m.player_one_user_id
             LEFT JOIN users u2        ON u2.id = m.player_two_user_id
             WHERE (m.player_one_user_id = ? OR m.player_two_user_id = ?)
               AND m.status = 'confirmed'
             ORDER BY m.confirmed_at DESC
             LIMIT 5`,
            [userId, userId]
        );

        const [recentReservationMatches] = await pool.query(
            `SELECT
                rm.id,
                rm.status,
                rm.winner_user_id,
                rm.host_user_id       AS player_one_user_id,
                rm.guest_user_id      AS player_two_user_id,
                rm.host_score         AS player_one_score,
                rm.guest_score        AS player_two_score,
                rm.confirmed_at,
                rm.created_at,
                COALESCE(r.purpose, 'Private Reservation') AS session_title,
                r.reservation_date    AS session_date,
                f.name                AS facility_name,
                sp.name               AS sport_name,
                u1.first_name         AS p1_first,
                u1.last_name          AS p1_last,
                u2.first_name         AS p2_first,
                u2.last_name          AS p2_last
             FROM reservation_matches rm
             JOIN reservations r   ON r.id = rm.reservation_id
             JOIN courts c         ON c.id = r.court_id
             JOIN facilities f     ON f.id = c.facility_id
             JOIN sports sp        ON sp.id = c.sport_id
             LEFT JOIN users u1    ON u1.id = rm.host_user_id
             LEFT JOIN users u2    ON u2.id = rm.guest_user_id
             WHERE (rm.host_user_id = ? OR rm.guest_user_id = ?)
               AND rm.status = 'confirmed'
             ORDER BY rm.confirmed_at DESC
             LIMIT 5`,
            [userId, userId]
        );

        const recentMatches = [...recentOpenPlay, ...recentReservationMatches]
            .sort((a, b) => new Date(b.confirmed_at || b.created_at) - new Date(a.confirmed_at || a.created_at))
            .slice(0, 5);

        return res.json({
            success: true,
            data: {
                user: {
                    id: userRow.id,
                    first_name: userRow.first_name,
                    last_name: userRow.last_name,
                    email: userRow.email,
                    phone: userRow.phone,
                    role: userRow.role,
                    avatar_url: userRow.avatar_url || null
                },
                profile: {
                    number_of_plays: profile.number_of_plays,
                    wins: profile.wins,
                    losses: profile.losses,
                    player_rank: profile.player_rank
                },
                stats: {
                    matches_played: stats.matches_played,
                    wins: stats.wins,
                    losses: stats.losses,
                    points_scored: stats.points_scored,
                    win_rate: winRate
                },
                recent_matches: recentMatches.map((m) => ({
                    id: m.id,
                    session_title: m.session_title,
                    session_date: m.session_date,
                    facility_name: m.facility_name,
                    sport_name: m.sport_name,
                    status: m.status,
                    is_winner: m.winner_user_id === userId,
                    my_score: m.player_one_user_id === userId
                        ? m.player_one_score
                        : m.player_two_score,
                    opponent_score: m.player_one_user_id === userId
                        ? m.player_two_score
                        : m.player_one_score,
                    opponent_name: m.player_one_user_id === userId
                        ? `${m.p2_first || ""} ${m.p2_last || ""}`.trim()
                        : `${m.p1_first || ""} ${m.p1_last || ""}`.trim(),
                    confirmed_at: m.confirmed_at
                }))
            }
        });
    } catch (err) {
        console.error("[player.controller] getPlayerProfile:", err);
        return res.status(500).json({ success: false, message: "Server error." });
    }
};

/* =========================================================
   UPDATE PLAYER AVATAR
   PUT /api/player/avatar
   Body: { avatar_url: <base64 data URL or preset key> }
========================================================= */
const updatePlayerAvatar = async (req, res) => {
    const userId = req.user?.id;

    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const { avatar_url } = req.body;

    if (avatar_url !== null && typeof avatar_url !== "string") {
        return res.status(400).json({ success: false, message: "avatar_url must be a string or null." });
    }

    try {
        await pool.query(
            `UPDATE users SET avatar_url = ? WHERE id = ?`,
            [avatar_url || null, userId]
        );

        return res.json({
            success: true,
            message: "Avatar updated.",
            data: { avatar_url: avatar_url || null }
        });
    } catch (err) {
        console.error("[player.controller] updatePlayerAvatar:", err);
        return res.status(500).json({ success: false, message: "Server error." });
    }
};

/* =========================================================
   UPDATE PLAYER PROFILE INFO
   PUT /api/player/profile
   Body: { first_name, last_name, phone }
========================================================= */
const updatePlayerProfile = async (req, res) => {
    const userId = req.user?.id;

    if (!userId) {
        return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const { first_name, last_name, phone } = req.body;

    if (!first_name?.trim() || !last_name?.trim()) {
        return res.status(400).json({ success: false, message: "First name and last name are required." });
    }

    try {
        await pool.query(
            `UPDATE users SET first_name = ?, last_name = ?, phone = ? WHERE id = ?`,
            [first_name.trim(), last_name.trim(), phone?.trim() || null, userId]
        );

        const [rows] = await pool.query(
            `SELECT id, first_name, last_name, email, phone, role, avatar_url FROM users WHERE id = ? LIMIT 1`,
            [userId]
        );

        return res.json({
            success: true,
            message: "Profile updated.",
            data: { user: rows[0] }
        });
    } catch (err) {
        console.error("[player.controller] updatePlayerProfile:", err);
        return res.status(500).json({ success: false, message: "Server error." });
    }
};

module.exports = {
    getPlayerProfile,
    updatePlayerAvatar,
    updatePlayerProfile
};
