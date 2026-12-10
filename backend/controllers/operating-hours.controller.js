const pool = require("../config/database");

const isValidDay = (value) =>
    Number.isInteger(Number(value)) &&
    Number(value) >= 1 &&
    Number(value) <= 7;

const isValidTime = (value) =>
    /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value || "");

const getFacility = async (facilityId) => {
    const [facilities] = await pool.query(
        `
        SELECT
            id,
            owner_id
        FROM facilities
        WHERE id = ?
        LIMIT 1
        `,
        [facilityId]
    );

    return facilities[0];
};

const canManageFacility = (facility, user) => {
    if (!facility || !user) {
        return false;
    }

    if (user.role === "admin") {
        return true;
    }

    return Number(facility.owner_id) === Number(user.id);
};

const getOperatingHours = async (req, res) => {
    try {
        const { facility_id } = req.params;

        const [hours] = await pool.query(
            `
            SELECT
                facility_id,
                day_of_week,
                open_time,
                close_time,
                status
            FROM operating_hours
            WHERE facility_id = ?
            ORDER BY day_of_week ASC
            `,
            [facility_id]
        );

        return res.json({
            success: true,
            data: hours
        });

    } catch (error) {
        console.error(
            "Get operating hours error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve operating hours."
        });
    }
};

const createOperatingHours = async (req, res) => {
    try {
        const {
            facility_id,
            day_of_week,
            open_time,
            close_time,
            status = "open"
        } = req.body;

        if (!facility_id) {
            return res.status(400).json({
                success: false,
                message:
                    "facility_id is required."
            });
        }

        if (!isValidDay(day_of_week)) {
            return res.status(400).json({
                success: false,
                message:
                    "day_of_week must be between 1 and 7."
            });
        }

        if (
            !["open", "closed"].includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "status must be open or closed."
            });
        }

        if (
            status === "open" &&
            (
                !isValidTime(open_time) ||
                !isValidTime(close_time)
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Valid open_time and close_time are required when the day is open."
            });
        }

        if (
            status === "open" &&
            open_time >= close_time
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "close_time must be later than open_time."
            });
        }

        const facility =
            await getFacility(facility_id);

        if (!facility) {
            return res.status(404).json({
                success: false,
                message:
                    "Facility not found."
            });
        }

        if (
            !canManageFacility(
                facility,
                req.user
            )
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to manage this facility's operating hours."
            });
        }

        const [existing] =
            await pool.query(
                `
                SELECT id
                FROM operating_hours
                WHERE facility_id = ?
                AND day_of_week = ?
                LIMIT 1
                `,
                [
                    facility_id,
                    day_of_week
                ]
            );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message:
                    "Operating hours for this day already exist."
            });
        }

        const [result] =
            await pool.query(
                `
                INSERT INTO operating_hours
                (
                    facility_id,
                    day_of_week,
                    open_time,
                    close_time,
                    status
                )
                VALUES (?, ?, ?, ?, ?)
                `,
                [
                    facility_id,
                    day_of_week,
                    status === "open"
                        ? open_time
                        : null,
                    status === "open"
                        ? close_time
                        : null,
                    status
                ]
            );

        return res.status(201).json({
            success: true,
            message:
                "Operating hours created successfully.",
            id: result.insertId
        });

    } catch (error) {
        console.error(
            "Create operating hours error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to create operating hours."
        });
    }
};

const updateOperatingHours = async (req, res) => {
    try {
        const {
            facility_id,
            day_of_week
        } = req.params;

        const {
            open_time,
            close_time,
            status = "open"
        } = req.body;

        if (!isValidDay(day_of_week)) {
            return res.status(400).json({
                success: false,
                message:
                    "day_of_week must be between 1 and 7."
            });
        }

        if (
            !["open", "closed"].includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "status must be open or closed."
            });
        }

        if (
            status === "open" &&
            (
                !isValidTime(open_time) ||
                !isValidTime(close_time)
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Valid open_time and close_time are required when the day is open."
            });
        }

        if (
            status === "open" &&
            open_time >= close_time
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "close_time must be later than open_time."
            });
        }

        const facility =
            await getFacility(facility_id);

        if (!facility) {
            return res.status(404).json({
                success: false,
                message:
                    "Facility not found."
            });
        }

        if (
            !canManageFacility(
                facility,
                req.user
            )
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to manage this facility's operating hours."
            });
        }

        const [result] =
            await pool.query(
                `
                UPDATE operating_hours
                SET
                    open_time = ?,
                    close_time = ?,
                    status = ?
                WHERE facility_id = ?
                AND day_of_week = ?
                `,
                [
                    status === "open"
                        ? open_time
                        : null,
                    status === "open"
                        ? close_time
                        : null,
                    status,
                    facility_id,
                    day_of_week
                ]
            );

        if (result.affectedRows === 0) {
            const [existing] =
                await pool.query(
                    `
                    SELECT facility_id
                    FROM operating_hours
                    WHERE facility_id = ?
                    AND day_of_week = ?
                    LIMIT 1
                    `,
                    [
                        facility_id,
                        day_of_week
                    ]
                );

            if (existing.length === 0) {
                return res.status(404).json({
                    success: false,
                    message:
                        "Operating hours for this day were not found."
                });
            }
        }

        return res.json({
            success: true,
            message:
                "Operating hours updated successfully."
        });

    } catch (error) {
        console.error(
            "Update operating hours error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to update operating hours."
        });
    }
};

const deleteOperatingHours = async (req, res) => {
    try {
        const {
            facility_id,
            day_of_week
        } = req.params;

        if (!isValidDay(day_of_week)) {
            return res.status(400).json({
                success: false,
                message:
                    "day must be between 1 and 7."
            });
        }

        const facility =
            await getFacility(facility_id);

        if (!facility) {
            return res.status(404).json({
                success: false,
                message:
                    "Facility not found."
            });
        }

        if (
            !canManageFacility(
                facility,
                req.user
            )
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to manage this facility's operating hours."
            });
        }

        const [result] =
            await pool.query(
                `
                DELETE FROM operating_hours
                WHERE facility_id = ?
                AND day_of_week = ?
                `,
                [
                    facility_id,
                    day_of_week
                ]
            );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Operating hours for this day were not found."
            });
        }

        return res.json({
            success: true,
            message:
                "Operating hours deleted successfully."
        });

    } catch (error) {
        console.error(
            "Delete operating hours error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to delete operating hours."
        });
    }
};

module.exports = {
    getOperatingHours,
    createOperatingHours,
    updateOperatingHours,
    deleteOperatingHours
};