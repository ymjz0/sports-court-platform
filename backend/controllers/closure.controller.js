const pool = require("../config/database");

let schemaInitPromise = null;

const ensureClosureCourtSchema = () => {
    if (schemaInitPromise) {
        return schemaInitPromise;
    }

    schemaInitPromise = (async () => {
        const [columns] = await pool.query(
            `SELECT COLUMN_NAME
             FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'facility_closures'
               AND COLUMN_NAME = 'court_id'`
        );

        if (columns.length === 0) {
            await pool.query(
                `ALTER TABLE facility_closures
                 ADD COLUMN court_id INT UNSIGNED NULL AFTER facility_id`
            );
            try {
                await pool.query(
                    `ALTER TABLE facility_closures
                     ADD CONSTRAINT fk_facility_closure_court
                     FOREIGN KEY (court_id) REFERENCES courts(id)
                     ON DELETE CASCADE ON UPDATE CASCADE`
                );
            } catch (fkError) {
                console.warn("fk_facility_closure_court notice:", fkError.message);
            }
        }

        const [lookupIdx] = await pool.query(
            `SHOW INDEX FROM facility_closures WHERE Key_name = 'idx_facility_closures_lookup'`
        );
        if (lookupIdx.length === 0) {
            await pool.query(
                `ALTER TABLE facility_closures
                 ADD INDEX idx_facility_closures_lookup (facility_id, court_id, closure_date)`
            );
        }

        const [oldIdx] = await pool.query(
            `SHOW INDEX FROM facility_closures WHERE Key_name = 'unique_facility_closure_date'`
        );
        if (oldIdx.length > 0) {
            await pool.query(
                `ALTER TABLE facility_closures DROP INDEX unique_facility_closure_date`
            );
        }
    })().catch((err) => {
        schemaInitPromise = null;
        throw err;
    });

    return schemaInitPromise;
};

const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);
    return date.toISOString().slice(0, 10) === value;
};

const checkFacilityAccess = async (facilityId, user) => {
    const [facilities] = await pool.query(
        "SELECT id, owner_id FROM facilities WHERE id = ? LIMIT 1",
        [facilityId]
    );

    if (facilities.length === 0) {
        return { exists: false, authorized: false };
    }

    return {
        exists: true,
        authorized: user.role === "admin" || facilities[0].owner_id === user.id
    };
};

const getClosures = async (req, res) => {
    try {
        await ensureClosureCourtSchema();
        const { facilityId } = req.params;
        const [closures] = await pool.query(
            `SELECT fc.id, fc.facility_id, fc.court_id, c.name AS court_name,
                    fc.closure_date, fc.reason, fc.created_at
             FROM facility_closures fc
             LEFT JOIN courts c ON c.id = fc.court_id
             WHERE fc.facility_id = ?
             ORDER BY fc.closure_date ASC, fc.court_id IS NOT NULL ASC`,
            [facilityId]
        );

        return res.json({ success: true, data: closures });
    } catch (error) {
        console.error("Get facility closures error:", error);
        return res.status(500).json({ success: false, message: "Failed to retrieve facility closures." });
    }
};

const createClosure = async (req, res) => {
    try {
        await ensureClosureCourtSchema();
        const { facilityId } = req.params;
        const { closure_date, reason, court_id } = req.body;
        const access = await checkFacilityAccess(facilityId, req.user);

        if (!access.exists) {
            return res.status(404).json({ success: false, message: "Facility not found." });
        }
        if (!access.authorized) {
            return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
        }
        if (!isValidDate(closure_date)) {
            return res.status(400).json({ success: false, message: "A valid closure_date is required in YYYY-MM-DD format." });
        }

        const parsedCourtId =
            court_id === undefined || court_id === null || court_id === ""
                ? null
                : Number(court_id);

        if (parsedCourtId !== null) {
            if (!Number.isInteger(parsedCourtId) || parsedCourtId <= 0) {
                return res.status(400).json({ success: false, message: "Invalid court selected." });
            }

            const [courts] = await pool.query(
                "SELECT id FROM courts WHERE id = ? AND facility_id = ? LIMIT 1",
                [parsedCourtId, facilityId]
            );
            if (courts.length === 0) {
                return res.status(404).json({ success: false, message: "Court not found in this facility." });
            }
        }

        const [existing] = parsedCourtId === null
            ? await pool.query(
                "SELECT id FROM facility_closures WHERE facility_id = ? AND court_id IS NULL AND closure_date = ? LIMIT 1",
                [facilityId, closure_date]
            )
            : await pool.query(
                "SELECT id FROM facility_closures WHERE facility_id = ? AND court_id = ? AND closure_date = ? LIMIT 1",
                [facilityId, parsedCourtId, closure_date]
            );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: parsedCourtId === null
                    ? "This facility already has a closure on this date."
                    : "This court already has a closure on this date."
            });
        }

        const [result] = await pool.query(
            `INSERT INTO facility_closures (facility_id, court_id, closure_date, reason)
             VALUES (?, ?, ?, ?)`,
            [facilityId, parsedCourtId, closure_date, reason || null]
        );

        return res.status(201).json({
            success: true,
            message: parsedCourtId === null
                ? "Facility closure created successfully."
                : "Court closure created successfully.",
            closure_id: result.insertId
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "A closure already exists for this date."
            });
        }

        console.error("Create facility closure error:", error);
        return res.status(500).json({ success: false, message: "Failed to create facility closure." });
    }
};

const deleteClosure = async (req, res) => {
    try {
        const { facilityId, closureId } = req.params;
        const access = await checkFacilityAccess(facilityId, req.user);

        if (!access.exists) {
            return res.status(404).json({ success: false, message: "Facility not found." });
        }
        if (!access.authorized) {
            return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
        }

        const [result] = await pool.query(
            "DELETE FROM facility_closures WHERE id = ? AND facility_id = ?",
            [closureId, facilityId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Closure not found." });
        }

        return res.json({ success: true, message: "Closure deleted successfully." });
    } catch (error) {
        console.error("Delete facility closure error:", error);
        return res.status(500).json({ success: false, message: "Failed to delete closure." });
    }
};

module.exports = {
    ensureClosureCourtSchema,
    getClosures,
    createClosure,
    deleteClosure
};
