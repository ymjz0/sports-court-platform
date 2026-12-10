const pool = require("../config/database");
const {
    getCourtBlockers,
    hasBlockers
} = require("../utils/deletionGuards");


/*
=====================================================
CREATE COURT
=====================================================
*/

const createCourt = async (req, res) => {
    try {
        const {
            facility_id,
            sport_id,
            name,
            description,
            hourly_rate,
            capacity
        } = req.body;

        if (!facility_id || !sport_id || !name) {
            return res.status(400).json({
                success: false,
                message:
                    "Facility, sport, and court name are required."
            });
        }

        const [facilities] = await pool.query(
            `SELECT
                id,
                owner_id,
                status
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [facility_id]
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        const facility = facilities[0];

        if (
            req.user.role !== "admin" &&
            Number(facility.owner_id) !== Number(req.user.id)
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to manage this facility."
            });
        }

        if (facility.status !== "active") {
            return res.status(400).json({
                success: false,
                message:
                    "This facility is not active."
            });
        }

        if (
            hourly_rate !== undefined &&
            (
                Number.isNaN(Number(hourly_rate)) ||
                Number(hourly_rate) < 0
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "hourly_rate must be a valid non-negative number."
            });
        }

        if (
            capacity !== undefined &&
            capacity !== null &&
            (
                !Number.isInteger(Number(capacity)) ||
                Number(capacity) < 1
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "capacity must be a positive integer."
            });
        }

        const [sports] = await pool.query(
            `SELECT id
             FROM sports
             WHERE id = ?
             AND status = 'active'
             LIMIT 1`,
            [sport_id]
        );

        if (sports.length === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Sport not found."
            });
        }

        /*
         * Admin-created courts are immediately active.
         * Owner-created courts require admin approval.
         */
        const courtStatus =
            req.user.role === "admin"
                ? "active"
                : "pending";

        const [result] = await pool.query(
            `INSERT INTO courts
             (
                 facility_id,
                 sport_id,
                 name,
                 description,
                 hourly_rate,
                 capacity,
                 status
             )
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                facility_id,
                sport_id,
                name.trim(),
                description || null,
                hourly_rate !== undefined
                    ? Number(hourly_rate)
                    : 0,
                capacity !== undefined &&
                capacity !== null &&
                capacity !== ""
                    ? Number(capacity)
                    : null,
                courtStatus
            ]
        );

        return res.status(201).json({
            success: true,
            message:
                req.user.role === "admin"
                    ? "Court created successfully."
                    : "Court submitted successfully and is waiting for admin approval.",
            court_id: result.insertId,
            status: courtStatus
        });

    } catch (error) {
        console.error(
            "Create court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to create court."
        });
    }
};


/*
=====================================================
PUBLIC COURTS
=====================================================
Only active courts in active facilities.
=====================================================
*/

const getCourts = async (req, res) => {
    try {
        const params = [];

        let query = `
            SELECT
                courts.id,
                courts.facility_id,
                courts.sport_id,
                courts.name,
                courts.description,
                courts.hourly_rate,
                courts.capacity,
                courts.status,
                sports.name AS sport_name,
                facilities.name AS facility_name
            FROM courts

            INNER JOIN sports
                ON courts.sport_id = sports.id

            INNER JOIN facilities
                ON courts.facility_id = facilities.id

            WHERE courts.status = 'active'
            AND facilities.status = 'active'
        `;

        if (req.query.facility_id) {
            query += `
                AND courts.facility_id = ?
            `;

            params.push(
                req.query.facility_id
            );
        }

        query += `
            ORDER BY courts.name ASC
        `;

        const [courts] =
            await pool.query(
                query,
                params
            );

        return res.json({
            success: true,
            data: courts
        });

    } catch (error) {
        console.error(
            "Get courts error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve courts."
        });
    }
};


/*
=====================================================
PUBLIC COURTS BY FACILITY
=====================================================
Only active courts.
=====================================================
*/

const getCourtsByFacility = async (
    req,
    res
) => {
    try {
        const [courts] =
            await pool.query(
                `SELECT
                    courts.id,
                    courts.facility_id,
                    courts.sport_id,
                    sports.name AS sport_name,
                    courts.name,
                    courts.description,
                    courts.hourly_rate,
                    courts.capacity,
                    courts.status,
                    courts.created_at,
                    courts.updated_at

                 FROM courts

                 INNER JOIN sports
                    ON courts.sport_id = sports.id

                 INNER JOIN facilities
                    ON courts.facility_id = facilities.id

                 WHERE courts.facility_id = ?
                 AND courts.status = 'active'
                 AND facilities.status = 'active'

                 ORDER BY courts.name ASC`,
                [req.params.facility_id]
            );

        return res.json({
            success: true,
            data: courts
        });

    } catch (error) {
        console.error(
            "Get facility courts error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve facility courts."
        });
    }
};


/*
=====================================================
OWNER COURTS BY FACILITY
=====================================================
Returns ALL courts belonging to the authenticated
owner's facility.

Includes:
- pending
- active
- inactive
- maintenance
- rejected
=====================================================
*/

const getOwnerCourtsByFacility = async (
    req,
    res
) => {
    try {
        const facilityId =
            Number(req.params.facility_id);

        if (
            !Number.isInteger(facilityId) ||
            facilityId < 1
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Invalid facility ID."
            });
        }

        const [facilities] =
            await pool.query(
                `SELECT
                    id,
                    owner_id,
                    name,
                    status
                 FROM facilities
                 WHERE id = ?
                 LIMIT 1`,
                [facilityId]
            );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Facility not found."
            });
        }

        const facility =
            facilities[0];

        /*
         * Admin may access any facility.
         * Owner may access only their own facility.
         */
        if (
            req.user.role !== "admin" &&
            Number(facility.owner_id) !==
                Number(req.user.id)
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to view courts for this facility."
            });
        }

        const [courts] =
            await pool.query(
                `SELECT
                    courts.id,
                    courts.facility_id,
                    courts.sport_id,
                    sports.name AS sport_name,
                    courts.name,
                    courts.description,
                    courts.hourly_rate,
                    courts.capacity,
                    courts.status,
                    courts.created_at,
                    courts.updated_at

                 FROM courts

                 INNER JOIN sports
                    ON courts.sport_id = sports.id

                 WHERE courts.facility_id = ?

                 ORDER BY
                    CASE courts.status
                        WHEN 'pending' THEN 1
                        WHEN 'active' THEN 2
                        WHEN 'maintenance' THEN 3
                        WHEN 'inactive' THEN 4
                        WHEN 'rejected' THEN 5
                        ELSE 6
                    END,
                    courts.name ASC`,
                [facilityId]
            );

        return res.json({
            success: true,
            data: courts
        });

    } catch (error) {
        console.error(
            "Get owner facility courts error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve your facility courts."
        });
    }
};


/*
=====================================================
GET COURT BY ID
=====================================================
*/

const getCourtById = async (
    req,
    res
) => {
    try {
        const [courts] =
            await pool.query(
                `SELECT
                    courts.id,
                    courts.facility_id,
                    courts.sport_id,
                    courts.name,
                    courts.description,
                    courts.hourly_rate,
                    courts.capacity,
                    courts.status,
                    sports.name AS sport_name,
                    facilities.name AS facility_name
                 FROM courts

                 INNER JOIN sports
                    ON courts.sport_id = sports.id

                 INNER JOIN facilities
                    ON courts.facility_id = facilities.id

                 WHERE courts.id = ?
                 LIMIT 1`,
                [req.params.id]
            );

        if (courts.length === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Court not found."
            });
        }

        return res.json({
            success: true,
            data: courts[0]
        });

    } catch (error) {
        console.error(
            "Get court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve court."
        });
    }
};


/*
=====================================================
FIND COURT WITH OWNER
=====================================================
*/

const findCourtWithOwner = async (
    id
) => {
    const [courts] =
        await pool.query(
            `SELECT
                courts.id,
                courts.facility_id,
                courts.status,
                facilities.owner_id
             FROM courts

             INNER JOIN facilities
                ON courts.facility_id =
                   facilities.id

             WHERE courts.id = ?
             LIMIT 1`,
            [id]
        );

    return courts[0];
};


/*
=====================================================
COURT MANAGEMENT AUTHORIZATION
=====================================================
*/

const canManageCourt = (
    req,
    court
) => {
    return (
        req.user.role === "admin" ||
        Number(court.owner_id) ===
            Number(req.user.id)
    );
};


/*
=====================================================
UPDATE COURT
=====================================================
*/

const updateCourt = async (
    req,
    res
) => {
    try {
        const {
            sport_id,
            name,
            description,
            hourly_rate,
            capacity,
            status
        } = req.body;

        const court =
            await findCourtWithOwner(
                req.params.id
            );

        if (!court) {
            return res.status(404).json({
                success: false,
                message:
                    "Court not found."
            });
        }

        if (
            !canManageCourt(
                req,
                court
            )
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to update this court."
            });
        }

        if (
            name !== undefined &&
            (
                typeof name !== "string" ||
                !name.trim()
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "name must be a non-empty string."
            });
        }

        if (sport_id !== undefined) {
            const [sports] =
                await pool.query(
                    `SELECT id
                     FROM sports
                     WHERE id = ?
                     AND status = 'active'
                     LIMIT 1`,
                    [sport_id]
                );

            if (sports.length === 0) {
                return res.status(404).json({
                    success: false,
                    message:
                        "Sport not found."
                });
            }
        }

        if (
            hourly_rate !== undefined &&
            (
                Number.isNaN(
                    Number(hourly_rate)
                ) ||
                Number(hourly_rate) < 0
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "hourly_rate must be a valid non-negative number."
            });
        }

        if (
            capacity !== undefined &&
            capacity !== null &&
            (
                !Number.isInteger(
                    Number(capacity)
                ) ||
                Number(capacity) < 1
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "capacity must be a positive integer."
            });
        }

        /*
         * Only admin can change status.
         */
        if (
            status !== undefined &&
            req.user.role !== "admin"
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "Only administrators can change court status."
            });
        }

        if (
            status !== undefined &&
            ![
                "pending",
                "active",
                "inactive",
                "maintenance",
                "rejected"
            ].includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Invalid court status."
            });
        }

        const fields = [];
        const values = [];

        if (sport_id !== undefined) {
            fields.push(
                "sport_id = ?"
            );
            values.push(sport_id);
        }

        if (name !== undefined) {
            fields.push(
                "name = ?"
            );
            values.push(
                name.trim()
            );
        }

        if (description !== undefined) {
            fields.push(
                "description = ?"
            );
            values.push(
                description || null
            );
        }

        if (hourly_rate !== undefined) {
            fields.push(
                "hourly_rate = ?"
            );
            values.push(
                Number(hourly_rate)
            );
        }

        if (capacity !== undefined) {
            fields.push(
                "capacity = ?"
            );
            values.push(
                capacity === null ||
                capacity === ""
                    ? null
                    : Number(capacity)
            );
        }

        if (
            status !== undefined &&
            req.user.role === "admin"
        ) {
            fields.push(
                "status = ?"
            );
            values.push(status);
        }

        if (fields.length === 0) {
            return res.status(400).json({
                success: false,
                message:
                    "No fields to update."
            });
        }

        fields.push(
            "updated_at = NOW()"
        );

        values.push(
            req.params.id
        );

        await pool.query(
            `UPDATE courts
             SET ${fields.join(", ")}
             WHERE id = ?`,
            values
        );

        return res.json({
            success: true,
            message:
                "Court updated successfully."
        });

    } catch (error) {
        console.error(
            "Update court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to update court."
        });
    }
};


/*
=====================================================
DELETE / DEACTIVATE COURT
=====================================================
=====================================================
*/

const deleteCourt = async (
    req,
    res
) => {
    try {
        const court =
            await findCourtWithOwner(
                req.params.id
            );

        if (!court) {
            return res.status(404).json({
                success: false,
                message:
                    "Court not found."
            });
        }

        if (
            !canManageCourt(
                req,
                court
            )
        ) {
            return res.status(403).json({
                success: false,
                message:
                    "You are not authorized to delete this court."
            });
        }

        if (court.status === "inactive") {
            return res.status(409).json({
                success: false,
                message:
                    "This court is already deleted."
            });
        }

        const blockers =
            await getCourtBlockers(
                pool,
                req.params.id
            );

        if (hasBlockers(blockers)) {
            return res.status(409).json({
                success: false,
                message:
                    blockers.message
            });
        }

        await pool.query(
            `UPDATE courts
             SET status = 'inactive',
                 updated_at = NOW()
             WHERE id = ?`,
            [req.params.id]
        );

        return res.json({
            success: true,
            message:
                "Court deleted successfully."
        });

    } catch (error) {
        console.error(
            "Delete court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to delete court."
        });
    }
};


/*
=====================================================
ADMIN
GET PENDING COURTS
=====================================================
*/

const getPendingCourts = async (
    req,
    res
) => {
    try {
        const [courts] =
            await pool.query(
                `SELECT
                    courts.id,
                    courts.facility_id,
                    courts.sport_id,
                    courts.name,
                    courts.description,
                    courts.hourly_rate,
                    courts.capacity,
                    courts.status,
                    courts.created_at,
                    courts.updated_at,

                    sports.name AS sport_name,

                    facilities.name AS facility_name,
                    facilities.address AS facility_address,
                    facilities.city AS facility_city,
                    facilities.owner_id,

                    CONCAT(
                        users.first_name,
                        ' ',
                        users.last_name
                    ) AS owner_name,

                    users.email AS owner_email

                 FROM courts

                 INNER JOIN sports
                    ON courts.sport_id =
                       sports.id

                 INNER JOIN facilities
                    ON courts.facility_id =
                       facilities.id

                 INNER JOIN users
                    ON facilities.owner_id =
                       users.id

                 WHERE courts.status =
                       'pending'

                 ORDER BY
                    courts.created_at ASC`
            );

        return res.json({
            success: true,
            data: courts
        });

    } catch (error) {
        console.error(
            "Get pending courts error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve pending courts."
        });
    }
};


/*
=====================================================
ADMIN APPROVE COURT
=====================================================
*/

const approveCourt = async (
    req,
    res
) => {
    try {
        const [courts] =
            await pool.query(
                `SELECT
                    courts.id,
                    courts.status,
                    facilities.status AS
                        facility_status

                 FROM courts

                 INNER JOIN facilities
                    ON courts.facility_id =
                       facilities.id

                 WHERE courts.id = ?
                 LIMIT 1`,
                [req.params.id]
            );

        if (courts.length === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Court not found."
            });
        }

        const court =
            courts[0];

        if (
            court.status !== "pending"
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Only pending courts can be approved."
            });
        }

        if (
            court.facility_status !==
            "active"
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "The facility must be active before the court can be approved."
            });
        }

        await pool.query(
            `UPDATE courts
             SET status = 'active',
                 updated_at = NOW()
             WHERE id = ?`,
            [req.params.id]
        );

        return res.json({
            success: true,
            message:
                "Court approved successfully."
        });

    } catch (error) {
        console.error(
            "Approve court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to approve court."
        });
    }
};


/*
=====================================================
ADMIN REJECT COURT
=====================================================
*/

const rejectCourt = async (
    req,
    res
) => {
    try {
        const [courts] =
            await pool.query(
                `SELECT
                    id,
                    status
                 FROM courts
                 WHERE id = ?
                 LIMIT 1`,
                [req.params.id]
            );

        if (courts.length === 0) {
            return res.status(404).json({
                success: false,
                message:
                    "Court not found."
            });
        }

        if (
            courts[0].status !==
            "pending"
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Only pending courts can be rejected."
            });
        }

        await pool.query(
            `UPDATE courts
             SET status = 'rejected',
                 updated_at = NOW()
             WHERE id = ?`,
            [req.params.id]
        );

        return res.json({
            success: true,
            message:
                "Court rejected successfully."
        });

    } catch (error) {
        console.error(
            "Reject court error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to reject court."
        });
    }
};


module.exports = {
    createCourt,
    getCourts,
    getCourtsByFacility,
    getOwnerCourtsByFacility,
    getCourtById,
    updateCourt,
    deleteCourt,
    getPendingCourts,
    approveCourt,
    rejectCourt
};