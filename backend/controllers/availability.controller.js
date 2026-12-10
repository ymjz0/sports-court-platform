const pool = require("../config/database");
const { ensureClosureCourtSchema } = require("./closure.controller");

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

const getCourtAvailabilityRange = async (req, res) => {
    try {
        const courtId = Number(req.params.id);
        const { start, end } = req.query;

        if (!Number.isInteger(courtId) || courtId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid court ID." });
        }

        if (!start || !isValidDate(start) || !end || !isValidDate(end)) {
            return res.status(400).json({ success: false, message: "Valid start and end dates in YYYY-MM-DD format are required." });
        }

        if (start > end) {
            return res.status(400).json({ success: false, message: "Start date must be on or before end date." });
        }

        // Limit range to 90 days to avoid abuse
        const startMs = new Date(start + "T00:00:00Z").getTime();
        const endMs = new Date(end + "T00:00:00Z").getTime();
        const diffDays = (endMs - startMs) / (1000 * 60 * 60 * 24);
        if (diffDays > 90) {
            return res.status(400).json({ success: false, message: "Date range cannot exceed 90 days." });
        }

        const [courts] = await pool.query(
            `SELECT c.id, c.facility_id, c.name, c.status, f.status AS facility_status
             FROM courts c
             INNER JOIN facilities f ON f.id = c.facility_id
             WHERE c.id = ? AND c.status = 'active' AND f.status = 'active'`,
            [courtId]
        );

        if (courts.length === 0) {
            return res.status(404).json({ success: false, message: "Court not found." });
        }

        const court = courts[0];

        // Load operating hours for this facility (all days at once)
        const [opHours] = await pool.query(
            `SELECT day_of_week, open_time, close_time, status
             FROM operating_hours
             WHERE facility_id = ?`,
            [court.facility_id]
        );
        const opHoursMap = {};
        for (const row of opHours) {
            opHoursMap[row.day_of_week] = row;
        }

        // Load facility/court closures in range
        await ensureClosureCourtSchema();
        const [closureDates] = await pool.query(
            `SELECT closure_date FROM facility_closures
             WHERE facility_id = ?
               AND (court_id IS NULL OR court_id = ?)
               AND closure_date BETWEEN ? AND ?`,
            [court.facility_id, courtId, start, end]
        );
        const closureSet = new Set(closureDates.map((r) => {
            const d = new Date(r.closure_date);
            const y = d.getUTCFullYear();
            const m = String(d.getUTCMonth() + 1).padStart(2, "0");
            const dy = String(d.getUTCDate()).padStart(2, "0");
            return `${y}-${m}-${dy}`;
        }));

        // Load granular closures in range (court-specific or facility-wide)
        const [granularClosures] = await pool.query(
            `SELECT DATE_FORMAT(start_datetime, '%Y-%m-%d') AS start_date,
                    DATE_FORMAT(end_datetime, '%Y-%m-%d') AS end_date
             FROM closures
             WHERE facility_id = ?
               AND (court_id IS NULL OR court_id = ?)
               AND status = 'active'
               AND DATE(end_datetime) >= ?
               AND DATE(start_datetime) <= ?`,
            [court.facility_id, courtId, start, end]
        );

        // Load approved/pending reservations in range for this court
        const [reservations] = await pool.query(
            `SELECT reservation_date, start_time, end_time
             FROM reservations
             WHERE court_id = ?
               AND reservation_date BETWEEN ? AND ?
               AND status IN ('pending', 'approved')`,
            [courtId, start, end]
        );

        // Build reservation map: date -> array of {start_time, end_time}
        const reservationMap = {};
        for (const r of reservations) {
            const dk = typeof r.reservation_date === "string"
                ? r.reservation_date.slice(0, 10)
                : new Date(r.reservation_date).toISOString().slice(0, 10);
            if (!reservationMap[dk]) reservationMap[dk] = [];
            reservationMap[dk].push(r);
        }

        // Build result for each date in range
        const result = {};
        const toMinutes = (time) => {
            const [h, m] = String(time).substring(0, 5).split(":").map(Number);
            return h * 60 + m;
        };

        const current = new Date(start + "T00:00:00Z");
        const endDate = new Date(end + "T00:00:00Z");

        while (current <= endDate) {
            const year = current.getUTCFullYear();
            const month = String(current.getUTCMonth() + 1).padStart(2, "0");
            const day = String(current.getUTCDate()).padStart(2, "0");
            const dateKey = `${year}-${month}-${day}`;

            // MySQL DAYOFWEEK: 1=Sunday, 7=Saturday
            const dow = current.getUTCDay() + 1; // JS 0=Sun -> MySQL 1=Sun

            // Check facility closure (whole-day)
            if (closureSet.has(dateKey)) {
                result[dateKey] = "closed";
                current.setUTCDate(current.getUTCDate() + 1);
                continue;
            }

            // Check granular closures (all-day)
            const hasGranularClosure = granularClosures.some((gc) => {
                return dateKey >= gc.start_date && dateKey <= gc.end_date;
            });
            if (hasGranularClosure) {
                result[dateKey] = "closed";
                current.setUTCDate(current.getUTCDate() + 1);
                continue;
            }

            // Check operating hours
            const oh = opHoursMap[dow];
            if (!oh || oh.status !== "open") {
                result[dateKey] = "closed";
                current.setUTCDate(current.getUTCDate() + 1);
                continue;
            }

            // Check if fully booked
            const openMin = toMinutes(oh.open_time);
            const closeMin = toMinutes(oh.close_time);
            const totalSlots = Math.floor((closeMin - openMin) / 60);

            const dayReservations = reservationMap[dateKey] || [];
            let bookedSlots = 0;
            for (let s = openMin; s + 60 <= closeMin; s += 60) {
                const hasConflict = dayReservations.some((r) => {
                    return s < toMinutes(r.end_time) && s + 60 > toMinutes(r.start_time);
                });
                if (hasConflict) bookedSlots++;
            }

            if (totalSlots === 0) {
                result[dateKey] = "closed";
            } else if (bookedSlots >= totalSlots) {
                result[dateKey] = "fully_booked";
            } else if (bookedSlots > 0) {
                result[dateKey] = "partial";
            } else {
                result[dateKey] = "available";
            }

            current.setUTCDate(current.getUTCDate() + 1);
        }

        const reservedSlotsByDate = {};
        for (const [dk, list] of Object.entries(reservationMap)) {
            reservedSlotsByDate[dk] = list
                .map((r) => ({
                    start_time: String(r.start_time).slice(0, 8),
                    end_time: String(r.end_time).slice(0, 8)
                }))
                .sort((a, b) => a.start_time.localeCompare(b.start_time));
        }

        return res.json({ success: true, data: result, reserved_slots: reservedSlotsByDate });
    } catch (error) {
        console.error("Get court availability range error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve availability." });
    }
};

module.exports = {
    getCourtAvailability,
    getCourtAvailabilityRange
};
