const pool = require("../config/database");

const getMonthRange = (monthValue) => {
    const selectedMonth = /^\d{4}-\d{2}$/.test(monthValue || "")
        ? monthValue
        : new Date().toISOString().slice(0, 7);

    const start = new Date(`${selectedMonth}-01T00:00:00Z`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);

    return {
        month: selectedMonth,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10)
    };
};

const getOwnerMonthlyStats = async (req, res) => {
    try {
        const { month } = req.query;
        const { month: selectedMonth, startDate, endDate } = getMonthRange(month);

        const [summaryRows] = await pool.query(
            `SELECT
                COUNT(*) AS total_bookings,
                SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END) AS pending_bookings,
                SUM(CASE WHEN r.status = 'approved' THEN 1 ELSE 0 END) AS approved_bookings,
                SUM(CASE WHEN r.status = 'completed' THEN 1 ELSE 0 END) AS completed_bookings,
                COALESCE(
                    SUM(
                        CASE WHEN r.status IN ('approved', 'completed') THEN
                            (TIMESTAMPDIFF(MINUTE, CONCAT(r.reservation_date, ' ', r.start_time), CONCAT(r.reservation_date, ' ', r.end_time)) / 60.0) * c.hourly_rate
                        ELSE 0 END
                    ),
                    0
                ) AS total_revenue
             FROM reservations r
             INNER JOIN courts c ON c.id = r.court_id
             INNER JOIN facilities f ON f.id = c.facility_id
             WHERE f.owner_id = ?
               AND r.reservation_date >= ?
               AND r.reservation_date < ?`,
            [req.user.id, startDate, endDate]
        );

        const [monthlyTrendRows] = await pool.query(
            `SELECT
                DATE_FORMAT(r.reservation_date, '%Y-%m') AS month,
                COUNT(*) AS bookings,
                COALESCE(
                    SUM(
                        CASE WHEN r.status IN ('approved', 'completed') THEN
                            (TIMESTAMPDIFF(MINUTE, CONCAT(r.reservation_date, ' ', r.start_time), CONCAT(r.reservation_date, ' ', r.end_time)) / 60.0) * c.hourly_rate
                        ELSE 0 END
                    ),
                    0
                ) AS revenue
             FROM reservations r
             INNER JOIN courts c ON c.id = r.court_id
             INNER JOIN facilities f ON f.id = c.facility_id
             WHERE f.owner_id = ?
               AND r.reservation_date >= DATE_SUB(?, INTERVAL 11 MONTH)
             GROUP BY DATE_FORMAT(r.reservation_date, '%Y-%m')
             ORDER BY month ASC`,
            [req.user.id, `${selectedMonth}-01`]
        );

        const [facilityRows] = await pool.query(
            `SELECT COUNT(*) AS active_facilities
             FROM facilities
             WHERE owner_id = ?
               AND status = 'active'`,
            [req.user.id]
        );

        const summary = summaryRows[0] || {};

        return res.json({
            success: true,
            data: {
                month: selectedMonth,
                summary: {
                    total_bookings: Number(summary.total_bookings || 0),
                    pending_bookings: Number(summary.pending_bookings || 0),
                    approved_bookings: Number(summary.approved_bookings || 0),
                    completed_bookings: Number(summary.completed_bookings || 0),
                    total_revenue: Number(summary.total_revenue || 0),
                    active_facilities: Number(facilityRows[0]?.active_facilities || 0)
                },
                monthly_trend: monthlyTrendRows.map((row) => ({
                    month: row.month,
                    bookings: Number(row.bookings || 0),
                    revenue: Number(row.revenue || 0)
                }))
            }
        });
    } catch (error) {
        console.error("Get owner monthly stats error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve monthly statistics."
        });
    }
};

const getOwnerTransactions = async (req, res) => {
    try {
        const { month } = req.query;
        const { month: selectedMonth, startDate, endDate } = getMonthRange(month);

        const [transactions] = await pool.query(
            `SELECT
                r.id AS reservation_id,
                f.name AS facility_name,
                c.name AS court_name,
                s.name AS sport_name,
                CONCAT(u.first_name, ' ', u.last_name) AS player_name,
                r.status,
                r.reservation_date,
                r.start_time,
                r.end_time,
                TIMESTAMPDIFF(MINUTE, CONCAT(r.reservation_date, ' ', r.start_time), CONCAT(r.reservation_date, ' ', r.end_time)) AS duration_minutes,
                ROUND(
                    (
                        TIMESTAMPDIFF(MINUTE, CONCAT(r.reservation_date, ' ', r.start_time), CONCAT(r.reservation_date, ' ', r.end_time)) / 60.0
                    ) * c.hourly_rate,
                    2
                ) AS amount,
                r.created_at
             FROM reservations r
             INNER JOIN courts c ON c.id = r.court_id
             INNER JOIN facilities f ON f.id = c.facility_id
             INNER JOIN sports s ON s.id = c.sport_id
             LEFT JOIN users u ON u.id = r.user_id
             WHERE f.owner_id = ?
               AND r.reservation_date >= ?
               AND r.reservation_date < ?
             ORDER BY r.created_at DESC`,
            [req.user.id, startDate, endDate]
        );

        return res.json({
            success: true,
            data: {
                month: selectedMonth,
                transactions: transactions.map((row) => ({
                    reservation_id: row.reservation_id,
                    facility_name: row.facility_name,
                    court_name: row.court_name,
                    sport_name: row.sport_name,
                    player_name: row.player_name || "Unknown player",
                    status: row.status,
                    reservation_date: row.reservation_date,
                    start_time: row.start_time,
                    end_time: row.end_time,
                    duration_minutes: Number(row.duration_minutes || 0),
                    amount: Number(row.amount || 0),
                    created_at: row.created_at
                }))
            }
        });
    } catch (error) {
        console.error("Get owner transactions error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve transaction history."
        });
    }
};

module.exports = {
    getOwnerMonthlyStats,
    getOwnerTransactions
};
