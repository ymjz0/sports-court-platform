const pool = require("../config/database");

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
        const { facilityId } = req.params;
        const [closures] = await pool.query(
            `SELECT id, facility_id, closure_date, reason, created_at
             FROM facility_closures
             WHERE facility_id = ?
             ORDER BY closure_date ASC`,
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
        const { facilityId } = req.params;
        const { closure_date, reason } = req.body;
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

        const [result] = await pool.query(
            `INSERT INTO facility_closures (facility_id, closure_date, reason)
             VALUES (?, ?, ?)`,
            [facilityId, closure_date, reason || null]
        );

        return res.status(201).json({
            success: true,
            message: "Facility closure created successfully.",
            closure_id: result.insertId
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "This facility already has a closure on this date."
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

        return res.json({ success: true, message: "Facility closure deleted successfully." });
    } catch (error) {
        console.error("Delete facility closure error:", error);
        return res.status(500).json({ success: false, message: "Failed to delete facility closure." });
    }
};

module.exports = {
    getClosures,
    createClosure,
    deleteClosure
};
