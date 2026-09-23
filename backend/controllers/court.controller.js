const pool = require("../config/database");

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
				message: "Facility, sport, and court name are required."
			});
		}

		const [facilities] = await pool.query(
			"SELECT id, owner_id, status FROM facilities WHERE id = ? LIMIT 1",
			[facility_id]
		);

		if (facilities.length === 0) {
			return res.status(404).json({ success: false, message: "Facility not found." });
		}

		if (req.user.role !== "admin" && facilities[0].owner_id !== req.user.id) {
			return res.status(403).json({
				success: false,
				message: "You are not authorized to manage this facility."
			});
		}

		if (facilities[0].status !== "active") {
			return res.status(400).json({
				success: false,
				message: "This facility is not active."
			});
		}

		if (hourly_rate !== undefined && (Number.isNaN(Number(hourly_rate)) || Number(hourly_rate) < 0)) {
			return res.status(400).json({
				success: false,
				message: "hourly_rate must be a valid non-negative number."
			});
		}

		if (capacity !== undefined && (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)) {
			return res.status(400).json({
				success: false,
				message: "capacity must be a positive integer."
			});
		}

		const [sports] = await pool.query(
			"SELECT id FROM sports WHERE id = ? AND status = 'active' LIMIT 1",
			[sport_id]
		);

		if (sports.length === 0) {
			return res.status(404).json({ success: false, message: "Sport not found." });
		}

		const [result] = await pool.query(
			`INSERT INTO courts
			 (facility_id, sport_id, name, description, hourly_rate, capacity)
			 VALUES (?, ?, ?, ?, ?, ?)`,
			[facility_id, sport_id, name, description || null, hourly_rate || 0, capacity || null]
		);

		return res.status(201).json({
			success: true,
			message: "Court created successfully.",
			court_id: result.insertId
		});
	} catch (error) {
		console.error("Create court error:", error);

		return res.status(500).json({ success: false, message: "Failed to create court." });
	}
};

const getCourts = async (req, res) => {
	try {
		const params = [];
		let query = `
			SELECT courts.id, courts.facility_id, courts.sport_id, courts.name,
				   courts.description, courts.hourly_rate, courts.capacity, courts.status,
				   sports.name AS sport_name, facilities.name AS facility_name
			FROM courts
			INNER JOIN sports ON courts.sport_id = sports.id
			INNER JOIN facilities ON courts.facility_id = facilities.id
			WHERE courts.status = 'active'
			AND facilities.status = 'active'`;

		if (req.query.facility_id) {
			query += " AND courts.facility_id = ?";
			params.push(req.query.facility_id);
		}

		query += " ORDER BY courts.name ASC";
		const [courts] = await pool.query(query, params);

		return res.json({ success: true, data: courts });
	} catch (error) {
		console.error("Get courts error:", error);

		return res.status(500).json({ success: false, message: "Failed to retrieve courts." });
	}
};

const getCourtsByFacility = async (req, res) => {
	try {
		const [courts] = await pool.query(
			`SELECT courts.id, courts.facility_id, courts.sport_id,
					sports.name AS sport_name, courts.name, courts.description,
					courts.hourly_rate, courts.capacity, courts.status,
					courts.created_at, courts.updated_at
			 FROM courts
			 INNER JOIN sports ON courts.sport_id = sports.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE courts.facility_id = ?
			 AND courts.status = 'active'
			 AND facilities.status = 'active'
			 ORDER BY courts.name ASC`,
			[req.params.facility_id]
		);

		return res.json({ success: true, data: courts });
	} catch (error) {
		console.error("Get facility courts error:", error);
		return res.status(500).json({ success: false, message: "Failed to retrieve facility courts." });
	}
};

const getCourtById = async (req, res) => {
	try {
		const [courts] = await pool.query(
			`SELECT courts.id, courts.facility_id, courts.sport_id, courts.name,
					courts.description, courts.hourly_rate, courts.capacity, courts.status,
					sports.name AS sport_name, facilities.name AS facility_name
			 FROM courts
			 INNER JOIN sports ON courts.sport_id = sports.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE courts.id = ?
			 LIMIT 1`,
			[req.params.id]
		);

		if (courts.length === 0) {
			return res.status(404).json({ success: false, message: "Court not found." });
		}

		return res.json({ success: true, data: courts[0] });
	} catch (error) {
		console.error("Get court error:", error);

		return res.status(500).json({ success: false, message: "Failed to retrieve court." });
	}
};

const findCourtWithOwner = async (id) => {
	const [courts] = await pool.query(
		`SELECT courts.id, courts.facility_id, facilities.owner_id
		 FROM courts
		 INNER JOIN facilities ON courts.facility_id = facilities.id
		 WHERE courts.id = ?
		 LIMIT 1`,
		[id]
	);

	return courts[0];
};

const canManageCourt = (req, court) =>
	req.user.role === "admin" || court.owner_id === req.user.id;

const updateCourt = async (req, res) => {
	try {
		const { sport_id, name, description, hourly_rate, capacity, status } = req.body;
		const court = await findCourtWithOwner(req.params.id);

		if (!court) {
			return res.status(404).json({ success: false, message: "Court not found." });
		}

		if (!canManageCourt(req, court)) {
			return res.status(403).json({
				success: false,
				message: "You are not authorized to update this court."
			});
		}

		if (name !== undefined && (typeof name !== "string" || !name.trim())) {
			return res.status(400).json({ success: false, message: "name must be a non-empty string." });
		}

		if (sport_id) {
			const [sports] = await pool.query(
				"SELECT id FROM sports WHERE id = ? AND status = 'active' LIMIT 1",
				[sport_id]
			);

			if (sports.length === 0) {
				return res.status(404).json({ success: false, message: "Sport not found." });
			}
		}

		if (hourly_rate !== undefined && (Number.isNaN(Number(hourly_rate)) || Number(hourly_rate) < 0)) {
			return res.status(400).json({ success: false, message: "hourly_rate must be a valid non-negative number." });
		}

		if (capacity !== undefined && (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)) {
			return res.status(400).json({ success: false, message: "capacity must be a positive integer." });
		}

		if (status !== undefined && !["active", "inactive", "maintenance"].includes(status)) {
			return res.status(400).json({
				success: false,
				message: "status must be active, inactive, or maintenance."
			});
		}

		await pool.query(
			`UPDATE courts
			 SET sport_id = COALESCE(?, sport_id), name = COALESCE(?, name),
				 description = COALESCE(?, description), hourly_rate = COALESCE(?, hourly_rate),
				 capacity = COALESCE(?, capacity), status = COALESCE(?, status), updated_at = NOW()
			 WHERE id = ?`,
			[sport_id || null, name || null, description ?? null, hourly_rate ?? null,
			 capacity ?? null, status || null, req.params.id]
		);

		return res.json({ success: true, message: "Court updated successfully." });
	} catch (error) {
		console.error("Update court error:", error);

		return res.status(500).json({ success: false, message: "Failed to update court." });
	}
};

const deleteCourt = async (req, res) => {
	try {
		const court = await findCourtWithOwner(req.params.id);

		if (!court) {
			return res.status(404).json({ success: false, message: "Court not found." });
		}

		if (!canManageCourt(req, court)) {
			return res.status(403).json({
				success: false,
				message: "You are not authorized to deactivate this court."
			});
		}

		await pool.query("UPDATE courts SET status = 'inactive' WHERE id = ?", [req.params.id]);

		return res.json({ success: true, message: "Court deactivated successfully." });
	} catch (error) {
		console.error("Delete court error:", error);

		return res.status(500).json({ success: false, message: "Failed to deactivate court." });
	}
};

module.exports = {
	createCourt,
	getCourts,
	getCourtsByFacility,
	getCourtById,
	updateCourt,
	deleteCourt
};
