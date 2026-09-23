const pool = require("../config/database");

const isValidDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

const getCourtAvailability = async (req, res) => {
    try {
        const courtId = Number(req.params.id);
        const { date } = req.query;

        if (!Number.isInteger(courtId) || courtId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid court ID."
            });
        }

        if (!date || !isValidDate(date)) {
            return res.status(400).json({
                success: false,
                message: "A valid date in YYYY-MM-DD format is required."
            });
        }

        const [courts] = await pool.query(
            `SELECT
                c.id,
                c.facility_id,
                c.sport_id,
                c.name,
                c.price_per_hour,
                c.status,
                f.name AS facility_name
             FROM courts c
             INNER JOIN facilities f
                 ON f.id = c.facility_id
             WHERE c.id = ?
               AND c.status = 'active'
               AND f.status = 'active'`,
            [courtId]
        );

        if (courts.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Court not found."
            });
        }

        const court = courts[0];

        const [[dayResult]] = await pool.query(
            `SELECT DAYOFWEEK(?) AS day_of_week`,
            [date]
        );

        const dayOfWeek = dayResult.day_of_week;

        const [hours] = await pool.query(
            `SELECT
                open_time,
                close_time,
                status
             FROM operating_hours
             WHERE facility_id = ?
               AND day_of_week = ?
             LIMIT 1`,
            [court.facility_id, dayOfWeek]
        );

        if (hours.length === 0 || hours[0].status !== "open") {
            return res.json({
                success: true,
                data: {
                    court,
                    date,
                    operating_hours: null,
                    available_slots: []
                }
            });
        }

        const operatingHours = hours[0];

        const [reservations] = await pool.query(
            `SELECT
                start_time,
                end_time,
                status
             FROM reservations
             WHERE court_id = ?
               AND reservation_date = ?
               AND status IN ('pending', 'approved')
             ORDER BY start_time ASC`,
            [courtId, date]
        );

        const availableSlots = [];

        const toMinutes = (time) => {
            const [hours, minutes] = String(time)
                .substring(0, 5)
                .split(":")
                .map(Number);

            return hours * 60 + minutes;
        };

        const toTimeString = (minutes) => {
            const hours = Math.floor(minutes / 60);
            const mins = minutes % 60;

            return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
        };

        const openingMinutes = toMinutes(operatingHours.open_time);
        const closingMinutes = toMinutes(operatingHours.close_time);

        for (
            let start = openingMinutes;
            start + 60 <= closingMinutes;
            start += 60
        ) {
            const end = start + 60;

            const startTime = toTimeString(start);
            const endTime = toTimeString(end);

            const hasConflict = reservations.some((reservation) => {
                const reservationStart = toMinutes(reservation.start_time);
                const reservationEnd = toMinutes(reservation.end_time);

                return start < reservationEnd && end > reservationStart;
            });

            if (!hasConflict) {
                availableSlots.push({
                    start_time: startTime,
                    end_time: endTime
                });
            }
        }

        return res.json({
            success: true,
            data: {
                court,
                date,
                operating_hours: {
                    open_time: operatingHours.open_time,
                    close_time: operatingHours.close_time
                },
                available_slots: availableSlots
            }
        });
    } catch (error) {
        console.error("Get court availability error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve court availability."
        });
    }
};

module.exports = {
    getCourtAvailability
};
