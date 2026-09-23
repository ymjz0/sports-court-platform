const pool = require("../config/database");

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

const getOperatingHours = async (req, res) => {
	try {
		const [hours] = await pool.query(
			`SELECT id, facility_id, day_of_week, open_time, close_time, status
			 FROM operating_hours
			 WHERE facility_id = ?
			 ORDER BY day_of_week ASC`,
			[req.params.facilityId]
		);

		return res.json({ success: true, data: hours });
	} catch (error) {
		console.error("Get operating hours error:", error);
		return res.status(500).json({ success: false, message: "Failed to retrieve operating hours." });
	}
};

const createOperatingHours = async (req, res) => {
	try {
		const { facilityId } = req.params;
		const { day_of_week, open_time, close_time, status } = req.body;

		if (!Number.isInteger(Number(day_of_week)) || day_of_week < 1 || day_of_week > 7) {
			return res.status(400).json({ success: false, message: "day_of_week must be between 1 and 7." });
		}

		const scheduleStatus = status || "open";

		if (!["open", "closed"].includes(scheduleStatus)) {
			return res.status(400).json({
				success: false,
				message: "status must be open or closed."
			});
		}

		if (scheduleStatus === "open" && (!open_time || !close_time)) {
			return res.status(400).json({ success: false, message: "Open time and close time are required." });
		}

		const access = await checkFacilityAccess(facilityId, req.user);
		if (!access.exists) {
			return res.status(404).json({ success: false, message: "Facility not found." });
		}
		if (!access.authorized) {
			return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
		}

		const [existing] = await pool.query(
			"SELECT id FROM operating_hours WHERE facility_id = ? AND day_of_week = ? LIMIT 1",
			[facilityId, day_of_week]
		);
		if (existing.length > 0) {
			return res.status(409).json({ success: false, message: "Operating hours for this day already exist." });
		}

		const [result] = await pool.query(
			`INSERT INTO operating_hours (facility_id, day_of_week, open_time, close_time, status)
			 VALUES (?, ?, ?, ?, ?)`,
			[facilityId, day_of_week, scheduleStatus === "closed" ? null : open_time, scheduleStatus === "closed" ? null : close_time, scheduleStatus]
		);

		return res.status(201).json({
			success: true,
			message: "Operating hours created successfully.",
			id: result.insertId
		});
	} catch (error) {
		console.error("Create operating hours error:", error);
		return res.status(500).json({ success: false, message: "Failed to create operating hours." });
	}
};

const updateOperatingHours = async (req, res) => {
	try {
		const { facilityId, day } = req.params;
		const { open_time, close_time, status } = req.body;
		const access = await checkFacilityAccess(facilityId, req.user);

		if (!access.exists) {
			return res.status(404).json({ success: false, message: "Facility not found." });
		}
		if (!access.authorized) {
			return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
		}

		const nextOpenTime = status === "closed" ? null : open_time || null;
		const nextCloseTime = status === "closed" ? null : close_time || null;

		const [result] = await pool.query(
			`UPDATE operating_hours
			 SET open_time = CASE WHEN ? = 'closed' THEN NULL ELSE COALESCE(?, open_time) END,
				 close_time = CASE WHEN ? = 'closed' THEN NULL ELSE COALESCE(?, close_time) END,
				 status = COALESCE(?, status)
			 WHERE facility_id = ? AND day_of_week = ?`,
			[status || null, nextOpenTime, status || null, nextCloseTime, status || null, facilityId, day]
		);

		if (result.affectedRows === 0) {
			return res.status(404).json({ success: false, message: "Operating hours not found." });
		}

		return res.json({ success: true, message: "Operating hours updated successfully." });
	} catch (error) {
		console.error("Update operating hours error:", error);
		return res.status(500).json({ success: false, message: "Failed to update operating hours." });
	}
};

const deleteOperatingHours = async (req, res) => {
	try {
		const { facilityId, day } = req.params;
		const access = await checkFacilityAccess(facilityId, req.user);

		if (!access.exists) {
			return res.status(404).json({ success: false, message: "Facility not found." });
		}
		if (!access.authorized) {
			return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
		}

		const [result] = await pool.query(
			"DELETE FROM operating_hours WHERE facility_id = ? AND day_of_week = ?",
			[facilityId, day]
		);

		if (result.affectedRows === 0) {
			return res.status(404).json({ success: false, message: "Operating hours not found." });
		}

		return res.json({ success: true, message: "Operating hours deleted successfully." });
	} catch (error) {
		console.error("Delete operating hours error:", error);
		return res.status(500).json({ success: false, message: "Failed to delete operating hours." });
	}
};

module.exports = {
	getOperatingHours,
	createOperatingHours,
	updateOperatingHours,
	deleteOperatingHours
};
