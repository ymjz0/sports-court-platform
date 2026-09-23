const pool = require("../config/database");

const getFacilityReservations = async (req, res) => {
	try {
		const { facilityId } = req.params;
		const [facilities] = await pool.query(
			"SELECT id, owner_id FROM facilities WHERE id = ? LIMIT 1",
			[facilityId]
		);

		if (facilities.length === 0) {
			return res.status(404).json({ success: false, message: "Facility not found." });
		}

		if (req.user.role !== "admin" && facilities[0].owner_id !== req.user.id) {
			return res.status(403).json({ success: false, message: "You are not authorized to manage this facility." });
		}

		const [reservations] = await pool.query(
			`SELECT reservations.id, reservations.user_id, reservations.court_id,
					reservations.reservation_date, reservations.start_time,
					reservations.end_time, reservations.purpose,
					reservations.number_of_players, reservations.status,
					reservations.notes, reservations.approved_by,
					reservations.approved_at, reservations.created_at,
					users.first_name, users.last_name, users.email,
					courts.name AS court_name
			 FROM reservations
			 INNER JOIN users ON reservations.user_id = users.id
			 INNER JOIN courts ON reservations.court_id = courts.id
			 WHERE courts.facility_id = ?
			 ORDER BY reservations.reservation_date ASC, reservations.start_time ASC`,
			[facilityId]
		);

		return res.json({ success: true, data: reservations });
	} catch (error) {
		console.error("Get facility reservations error:", error);
		return res.status(500).json({ success: false, message: "Failed to retrieve facility reservations." });
	}
};

const reviewReservation = async (req, res, nextStatus) => {
	let connection;

	try {
		connection = await pool.getConnection();
		await connection.beginTransaction();

		const [reservations] = await connection.query(
			`SELECT reservations.id, reservations.court_id,
					reservations.reservation_date, reservations.start_time,
					reservations.end_time, reservations.status,
					facilities.owner_id
			 FROM reservations
			 INNER JOIN courts ON reservations.court_id = courts.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE reservations.id = ?
			 FOR UPDATE`,
			[req.params.id]
		);

		if (reservations.length === 0) {
			await connection.rollback();
			return res.status(404).json({ success: false, message: "Reservation not found." });
		}

		const reservation = reservations[0];
		if (req.user.role !== "admin" && reservation.owner_id !== req.user.id) {
			await connection.rollback();
			return res.status(403).json({ success: false, message: `You are not authorized to ${nextStatus} this reservation.` });
		}

		if (reservation.status !== "pending") {
			await connection.rollback();
			return res.status(409).json({
				success: false,
				message: `Only pending reservations can be ${nextStatus}. Current status: ${reservation.status}.`
			});
		}

		if (nextStatus === "approve") {
			await connection.query("SELECT id FROM courts WHERE id = ? FOR UPDATE", [reservation.court_id]);
			const [conflicts] = await connection.query(
				`SELECT id
				 FROM reservations
				 WHERE court_id = ? AND reservation_date = ?
				   AND id <> ? AND status = 'approved'
				   AND start_time < ? AND end_time > ?
				 LIMIT 1`,
				[reservation.court_id, reservation.reservation_date, reservation.id,
					reservation.end_time, reservation.start_time]
			);

			if (conflicts.length > 0) {
				await connection.rollback();
				return res.status(409).json({
					success: false,
					message: "This reservation cannot be approved because it conflicts with an approved reservation.",
					conflict: { reservation_id: conflicts[0].id }
				});
			}
		}

		await connection.query(
			`UPDATE reservations
			 SET status = ?, approved_by = ?, approved_at = NOW()
			 WHERE id = ? AND status = 'pending'`,
			[nextStatus === "approve" ? "approved" : "rejected", req.user.id, reservation.id]
		);
		await connection.commit();

		return res.json({
			success: true,
			message: `Reservation ${nextStatus === "approve" ? "approved" : "rejected"} successfully.`,
			reservation_id: reservation.id,
			status: nextStatus === "approve" ? "approved" : "rejected"
		});
	} catch (error) {
		if (connection) {
			try {
				await connection.rollback();
			} catch (rollbackError) {
				console.error("Review reservation rollback error:", rollbackError);
			}
		}
		console.error(`Reservation ${nextStatus} error:`, error);
		return res.status(500).json({ success: false, message: `Failed to ${nextStatus} reservation.` });
	} finally {
		if (connection) {
			connection.release();
		}
	}
};

const approveReservation = (req, res) => reviewReservation(req, res, "approve");
const rejectReservation = (req, res) => reviewReservation(req, res, "reject");

module.exports = {
	getFacilityReservations,
	approveReservation,
	rejectReservation
};
