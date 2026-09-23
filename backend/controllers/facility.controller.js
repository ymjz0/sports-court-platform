const pool = require("../config/database");

const parseCoordinate = (value, type) => {
	if (value === undefined || value === null || value === "") {
		return null;
	}

	if (typeof value === "number" || /^[-+]?\d+(?:\.\d+)?$/.test(String(value).trim())) {
		const decimal = Number(value);
		const limit = type === "latitude" ? 90 : 180;
		return Number.isFinite(decimal) && Math.abs(decimal) <= limit ? decimal : null;
	}

	const dms = String(value).trim().match(
		/^(\d+(?:\.\d+)?)°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]\s*([NSEW])$/i
	);
	if (!dms) {
		return null;
	}

	const degrees = Number(dms[1]);
	const minutes = Number(dms[2]);
	const seconds = Number(dms[3]);
	const direction = dms[4].toUpperCase();
	const maxDegrees = type === "latitude" ? 90 : 180;

	if (
		minutes >= 60 ||
		seconds >= 60 ||
		degrees > maxDegrees ||
		(type === "latitude" && !["N", "S"].includes(direction)) ||
		(type === "longitude" && !["E", "W"].includes(direction)) ||
		(degrees === maxDegrees && (minutes > 0 || seconds > 0))
	) {
		return null;
	}

	const decimal = degrees + minutes / 60 + seconds / 3600;
	return ["S", "W"].includes(direction) ? -decimal : decimal;
};

const parseFacilityCoordinates = (latitude, longitude) => {
	const parsedLatitude = parseCoordinate(latitude, "latitude");
	const parsedLongitude = parseCoordinate(longitude, "longitude");

	if ((latitude !== undefined && latitude !== null && latitude !== "" && parsedLatitude === null) ||
		(longitude !== undefined && longitude !== null && longitude !== "" && parsedLongitude === null)) {
		return null;
	}

	return { latitude: parsedLatitude, longitude: parsedLongitude };
};

const isValidContactNumber = (value) =>
	value === undefined || value === null || value === "" ||
	(typeof value === "string" && value.trim().length <= 30 && /^[\d+()\-\s]+$/.test(value.trim()));

const isValidEmail = (value) =>
	value === undefined || value === null || value === "" ||
	(typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()));

const createFacility = async (req, res) => {
	try {
		const {
			name,
			description,
			address, 
			city,
			latitude,
			longitude,
			contact_number,
			email
		} = req.body;

		if (!name || !address || !city) {
			return res.status(400).json({
				success: false,
				message: "Facility name, address, and city are required."
			});
		}

		if (!isValidContactNumber(contact_number)) {
			return res.status(400).json({
				success: false,
				message: "contact_number must be a quoted string with up to 30 characters."
			});
		}

		if (!isValidEmail(email)) {
			return res.status(400).json({
				success: false,
				message: "email must be a valid email address."
			});
		}

		const coordinates = parseFacilityCoordinates(latitude, longitude);
		if (!coordinates) {
			return res.status(400).json({
				success: false,
				message: "latitude and longitude must be decimal degrees or valid DMS coordinates."
			});
		}

		const [result] = await pool.query(
			`INSERT INTO facilities
			(owner_id, name, description, address, city, latitude, longitude, contact_number, email)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[
				req.user.id,
				name,
				description || null,
				address,
				city,
				coordinates.latitude,
				coordinates.longitude,
				contact_number?.trim() || null,
				email?.trim() || null
			]
		);

		const [facilities] = await pool.query(
			`SELECT id, owner_id, name, description, address, city,
					latitude, longitude, contact_number, email, status, created_at, updated_at
			 FROM facilities
			 WHERE id = ?
			 LIMIT 1`,
			[result.insertId]
		);

		return res.status(201).json({
			success: true,
			message: "Facility created successfully.",
			facility_id: result.insertId,
			data: facilities[0]
		});
	} catch (error) {
		console.error("Create facility error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to create facility."
		});
	}
};

const getFacilities = async (req, res) => {
	try {
		const { sport_id } = req.query;

		let query = `
			SELECT DISTINCT
				f.id,
				f.owner_id,
				f.name,
				f.description,
				f.address,
				f.city,
				f.latitude,
				f.longitude,
				f.contact_number,
				f.email,
				f.status,
				f.created_at,
				f.updated_at
			FROM facilities f
		`;

		const params = [];

		if (sport_id !== undefined) {
			const sportId = Number(sport_id);

			if (!Number.isInteger(sportId) || sportId <= 0) {
				return res.status(400).json({
					success: false,
					message: "Invalid sport_id."
				});
			}

			query += `
				INNER JOIN courts c
					ON c.facility_id = f.id
					AND c.status = 'active'
				INNER JOIN sports s
					ON s.id = c.sport_id
					AND s.status = 'active'
			`;

			query += `
				WHERE f.status = 'active'
				  AND c.sport_id = ?
			`;

			params.push(sportId);
		} else {
			query += `
				WHERE f.status = 'active'
			`;
		}

		query += `
			ORDER BY f.name ASC
		`;

		const [facilities] = await pool.query(query, params);

		return res.json({
			success: true,
			data: facilities
		});
	} catch (error) {
		console.error("Get facilities error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to retrieve facilities."
		});
	}
};

const getFacilitiesMap = async (req, res) => {
	try {
		const [facilities] = await pool.query(
			`SELECT
				id,
				owner_id,
				name,
				address,
				city,
				latitude,
				longitude,
				status
			 FROM facilities
			 WHERE status = 'active'
			   AND latitude IS NOT NULL
			   AND longitude IS NOT NULL
			 ORDER BY city ASC, name ASC`
		);

		return res.json({
			success: true,
			data: facilities
		});
	} catch (error) {
		console.error("Get facilities map error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to retrieve facility map data."
		});
	}
};

const getFacilityById = async (req, res) => {
	try {
		const facilityId = Number(req.params.id);
		const { sport_id } = req.query;

		if (!Number.isInteger(facilityId) || facilityId <= 0) {
			return res.status(400).json({
				success: false,
				message: "Invalid facility ID."
			});
		}

		if (sport_id === undefined) {
			return res.status(400).json({
				success: false,
				message: "sport_id is required."
			});
		}

		const sportId = Number(sport_id);

		if (!Number.isInteger(sportId) || sportId <= 0) {
			return res.status(400).json({
				success: false,
				message: "Invalid sport_id."
			});
		}

		const [facilities] = await pool.query(
			`SELECT
				id,
				owner_id,
				name,
				description,
				address,
				city,
				latitude,
				longitude,
				contact_number,
				email,
				status,
				created_at,
				updated_at
			 FROM facilities
			 WHERE id = ?
			   AND status = 'active'`,
			[facilityId]
		);

		if (facilities.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Facility not found."
			});
		}

		const [courts] = await pool.query(
			`SELECT
				c.id,
				c.facility_id,
				c.sport_id,
				c.name,
				c.description,
				c.hourly_rate,
				c.capacity,
				c.status,
				s.name AS sport_name
			 FROM courts c
			 INNER JOIN sports s
				ON s.id = c.sport_id
			 WHERE c.facility_id = ?
			   AND c.sport_id = ?
			   AND c.status = 'active'
			   AND s.status = 'active'
			 ORDER BY c.name ASC`,
			[facilityId, sportId]
		);

		if (courts.length === 0) {
			return res.status(404).json({
				success: false,
				message: "No available courts found for this sport at this facility."
			});
		}

		return res.json({
			success: true,
			data: {
				facility: facilities[0],
				courts
			}
		});
	} catch (error) {
		console.error("Get facility details error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to retrieve facility details."
		});
	}
};

const updateFacility = async (req, res) => {
	try {
		const { id } = req.params;
		const {
			name,
			description,
			address,
			city,
			latitude,
			longitude,
			contact_number,
			email
		} = req.body;
		const [facilities] = await pool.query(
			"SELECT id, owner_id FROM facilities WHERE id = ? LIMIT 1",
			[id]
		);

		if (facilities.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Facility not found."
			});
		}

		if (facilities[0].owner_id !== req.user.id) {
			return res.status(403).json({
				success: false,
				message: "Only the facility owner can update this facility."
			});
		}

		if (!isValidContactNumber(contact_number)) {
			return res.status(400).json({
				success: false,
				message: "contact_number must be a quoted string with up to 30 characters."
			});
		}

		if (!isValidEmail(email)) {
			return res.status(400).json({
				success: false,
				message: "email must be a valid email address."
			});
		}

		const coordinates = parseFacilityCoordinates(latitude, longitude);
		if (!coordinates) {
			return res.status(400).json({
				success: false,
				message: "latitude and longitude must be decimal degrees or valid DMS coordinates."
			});
		}

		await pool.query(
			`UPDATE facilities
			 SET name = ?, description = ?, address = ?, city = ?, latitude = ?,
				 longitude = ?, contact_number = ?, email = ?
			 WHERE id = ?`,
			[name, description || null, address, city, coordinates.latitude,
				coordinates.longitude, contact_number?.trim() || null, email?.trim() || null, id]
		);

		return res.json({
			success: true,
			message: "Facility updated successfully."
		});
	} catch (error) {
		console.error("Update facility error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to update facility."
		});
	}
};

const approveFacility = async (req, res) => {
	try {
		const id = Number(req.params.id);

		console.log("Approve facility request");
		console.log("Facility ID:", id);

		if (!Number.isInteger(id) || id <= 0) {
			return res.status(400).json({
				success: false,
				message: "Invalid facility ID."
			});
		}

		const [facilities] = await pool.query(
			"SELECT id, name, status FROM facilities WHERE id = ?",
			[id]
		);

		console.log("Facility query result:", facilities);

		if (facilities.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Facility not found.",
				facility_id: id
			});
		}

		if (facilities[0].status === "active") {
			return res.status(400).json({
				success: false,
				message: "Facility is already active."
			});
		}

		const [result] = await pool.query(
			"UPDATE facilities SET status = 'active' WHERE id = ?",
			[id]
		);

		console.log("Update result:", result);

		return res.json({
			success: true,
			message: "Facility approved successfully.",
			facility_id: id
		});
	} catch (error) {
		console.error("Approve facility error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to approve facility."
		});
	}
};

const deleteFacility = async (req, res) => {
	try {
		const id = Number(req.params.id);

		if (!Number.isInteger(id) || id <= 0) {
			return res.status(400).json({
				success: false,
				message: "Invalid facility ID."
			});
		}

		if (req.user.role !== "admin") {
			return res.status(403).json({
				success: false,
				message: "Only admins can take down facilities."
			});
		}

		const [facilities] = await pool.query(
			"SELECT id, status FROM facilities WHERE id = ? LIMIT 1",
			[id]
		);

		if (facilities.length === 0) {
			return res.status(404).json({
				success: false,
				message: "Facility not found."
			});
		}

		if (facilities[0].status === "inactive") {
			return res.status(400).json({
				success: false,
				message: "Facility is already inactive."
			});
		}

		await pool.query(
			"UPDATE facilities SET status = 'inactive' WHERE id = ?",
			[id]
		);

		return res.json({
			success: true,
			message: "Facility taken down successfully."
		});
	} catch (error) {
		console.error("Delete facility error:", error);

		return res.status(500).json({
			success: false,
			message: "Failed to deactivate facility."
		});
	}
};

module.exports = {
	createFacility,
	getFacilities,
	getFacilitiesMap,
	getFacilityById,
	updateFacility,
	approveFacility,
	deleteFacility
};
