const OPEN_PLAY_ACTIVE_STATUSES = "'scheduled', 'open', 'full'";

const describeBlockers = (reservations, openPlaySessions, subject) => {
    const parts = [];

    if (reservations > 0) {
        parts.push(`${reservations} upcoming reservation${reservations === 1 ? "" : "s"}`);
    }

    if (openPlaySessions > 0) {
        parts.push(`${openPlaySessions} upcoming Open Play session${openPlaySessions === 1 ? "" : "s"}`);
    }

    return `This ${subject} has ${parts.join(" and ")}. Cancel or complete them before deleting it.`;
};

// Counts pending/approved reservations and live Open Play sessions that have not ended yet.
const getFacilityBlockers = async (pool, facilityId) => {
    const [[reservations]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM reservations r
         INNER JOIN courts c ON c.id = r.court_id
         WHERE c.facility_id = ?
           AND r.status IN ('pending', 'approved')
           AND TIMESTAMP(r.reservation_date, r.end_time) > NOW()`,
        [facilityId]
    );

    const [[openPlay]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM open_play_sessions s
         WHERE s.facility_id = ?
           AND s.status IN (${OPEN_PLAY_ACTIVE_STATUSES})
           AND TIMESTAMP(s.session_date, s.end_time) > NOW()`,
        [facilityId]
    );

    return {
        reservations: Number(reservations.total),
        openPlaySessions: Number(openPlay.total),
        message: describeBlockers(
            Number(reservations.total),
            Number(openPlay.total),
            "facility"
        )
    };
};

const getCourtBlockers = async (pool, courtId) => {
    const [[reservations]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM reservations r
         WHERE r.court_id = ?
           AND r.status IN ('pending', 'approved')
           AND TIMESTAMP(r.reservation_date, r.end_time) > NOW()`,
        [courtId]
    );

    const [[openPlay]] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM open_play_sessions s
         WHERE s.status IN (${OPEN_PLAY_ACTIVE_STATUSES})
           AND TIMESTAMP(s.session_date, s.end_time) > NOW()
           AND (
               s.court_id = ?
               OR EXISTS (
                   SELECT 1
                   FROM open_play_session_courts sc
                   WHERE sc.session_id = s.id
                     AND sc.court_id = ?
               )
           )`,
        [courtId, courtId]
    );

    return {
        reservations: Number(reservations.total),
        openPlaySessions: Number(openPlay.total),
        message: describeBlockers(
            Number(reservations.total),
            Number(openPlay.total),
            "court"
        )
    };
};

const hasBlockers = ({ reservations, openPlaySessions }) =>
    reservations > 0 || openPlaySessions > 0;

module.exports = {
    getFacilityBlockers,
    getCourtBlockers,
    hasBlockers
};
