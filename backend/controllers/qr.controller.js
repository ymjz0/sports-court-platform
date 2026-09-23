const crypto = require("crypto");
const QRCode = require("qrcode");
const pool = require("../config/database");

const isWithinTimeWindow = (sessionDate, startTime, endTime) => {
	const now = new Date();
	const start = new Date(`${sessionDate}T${startTime}`);
	const end = new Date(`${sessionDate}T${endTime}`);

	if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
		return false;
	}

	return now >= start && now <= end;
};

const generateReservationQR = async (req, res) => {
	try {
		const { id } = req.params;
		const [reservations] = await pool.query(
			`SELECT reservations.id, reservations.user_id, reservations.status,
					reservations.reservation_date, reservations.start_time,
					reservations.end_time, courts.name AS court_name,
					facilities.name AS facility_name
			 FROM reservations
			 INNER JOIN courts ON reservations.court_id = courts.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE reservations.id = ?
			 LIMIT 1`,
			[id]
		);

		if (reservations.length === 0) {
			return res.status(404).json({ success: false, message: "Reservation not found." });
		}

		const reservation = reservations[0];
		if (req.user.role !== "admin" && reservation.user_id !== req.user.id) {
			return res.status(403).json({ success: false, message: "You are not authorized to generate this QR code." });
		}

		if (reservation.status !== "approved") {
			return res.status(400).json({
				success: false,
				message: "QR code can only be generated for an approved reservation."
			});
		}

		const [existingQR] = await pool.query(
			`SELECT id, reservation_id, qr_token, qr_data,
					status, generated_at, expires_at
			 FROM qr_codes
			 WHERE reservation_id = ?
			 LIMIT 1`,
			[id]
		);

		if (existingQR.length > 0) {
			return res.json({ success: true, message: "QR code already exists.", data: existingQR[0] });
		}

		const qrToken = crypto.randomBytes(32).toString("hex");
		const expiresAtDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
		const pad = (value) => String(value).padStart(2, "0");
		const expiresAt =
			`${expiresAtDate.getFullYear()}-` +
			`${pad(expiresAtDate.getMonth() + 1)}-` +
			`${pad(expiresAtDate.getDate())} ` +
			`${pad(expiresAtDate.getHours())}:` +
			`${pad(expiresAtDate.getMinutes())}:` +
			`${pad(expiresAtDate.getSeconds())}`;
		const qrPayload = JSON.stringify({ reservation_id: reservation.id, qr_token: qrToken });
		const qrData = await QRCode.toDataURL(qrPayload);

		await pool.query(
			`INSERT INTO qr_codes
			 (reservation_id, qr_token, qr_data, status, expires_at)
			 VALUES (?, ?, ?, 'active', ?)`,
			[reservation.id, qrToken, qrData, expiresAt]
		);

		return res.status(201).json({
			success: true,
			message: "QR code generated successfully.",
			data: {
				reservation_id: reservation.id,
				qr_token: qrToken,
				qr_data: qrData,
				status: "active",
				expires_at: expiresAt
			}
		});
	} catch (error) {
		console.error("Generate QR error:", error);
		return res.status(500).json({ success: false, message: "Failed to generate QR code." });
	}
};

const verifyReservationQR = async (req, res) => {
	let connection;

	try {
		const qrToken = typeof req.body.qr_token === "string"
			? req.body.qr_token.trim()
			: "";

		if (!qrToken) {
			return res.status(400).json({
				success: false,
				message: "QR token is required."
			});
		}

		connection = await pool.getConnection();
		await connection.beginTransaction();

		const [qrCodes] = await connection.query(
			`SELECT qr_codes.id, qr_codes.reservation_id, qr_codes.qr_token,
					qr_codes.status AS qr_status,
					qr_codes.expires_at, reservations.status AS reservation_status,
					reservations.user_id, reservations.court_id,
					reservations.reservation_date, reservations.start_time,
					reservations.end_time, courts.name AS court_name,
					facilities.id AS facility_id, facilities.name AS facility_name,
					facilities.owner_id
			 FROM qr_codes
			 INNER JOIN reservations ON qr_codes.reservation_id = reservations.id
			 INNER JOIN courts ON reservations.court_id = courts.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE qr_codes.qr_token = ?
			 FOR UPDATE`,
			[qrToken]
		);

		if (qrCodes.length === 0) {
			await connection.rollback();
			return res.status(404).json({ success: false, message: "Invalid QR code." });
		}

		const qrCode = qrCodes[0];
		if (req.user.role !== "admin" && qrCode.owner_id !== req.user.id) {
			await connection.rollback();
			return res.status(403).json({
				success: false,
				message: "You are not authorized to verify this reservation."
			});
		}

		if (qrCode.qr_status !== "active") {
			await connection.rollback();
			return res.status(409).json({
				success: false,
				message: `QR code is ${qrCode.qr_status}.`
			});
		}

		if (qrCode.reservation_status !== "approved") {
			await connection.rollback();
			return res.status(409).json({
				success: false,
				message: `This reservation is ${qrCode.reservation_status} and cannot be checked in.`
			});
		}

		if (qrCode.expires_at && new Date(qrCode.expires_at) <= new Date()) {
			await connection.query(
				"UPDATE qr_codes SET status = 'expired' WHERE id = ?",
				[qrCode.id]
			);
			await connection.commit();
			return res.status(409).json({ success: false, message: "This QR code has expired." });
		}

		if (!isWithinTimeWindow(qrCode.reservation_date, qrCode.start_time, qrCode.end_time)) {
			await connection.rollback();
			return res.status(409).json({
				success: false,
				message: "This QR code is only valid during the reservation time window."
			});
		}

		const [existingCheckIns] = await connection.query(
			"SELECT id FROM check_ins WHERE reservation_id = ? LIMIT 1",
			[qrCode.reservation_id]
		);

		if (existingCheckIns.length > 0) {
			await connection.rollback();
			return res.status(409).json({ success: false, message: "This reservation has already been checked in." });
		}

		const [result] = await connection.query(
			`INSERT INTO check_ins (reservation_id, verified_by, status, notes)
			 VALUES (?, ?, 'verified', ?)`,
			[qrCode.reservation_id, req.user.id, "QR code verified successfully."]
		);

		await connection.query("UPDATE qr_codes SET status = 'used' WHERE id = ?", [qrCode.id]);
		await connection.commit();

		return res.status(201).json({
			success: true,
			message: "QR code verified and check-in recorded successfully.",
			data: {
				check_in_id: result.insertId,
				reservation_id: qrCode.reservation_id,
				facility_id: qrCode.facility_id,
				facility_name: qrCode.facility_name,
				court_id: qrCode.court_id,
				court_name: qrCode.court_name,
				reservation_date: qrCode.reservation_date,
				start_time: qrCode.start_time,
				end_time: qrCode.end_time,
				status: "verified"
			}
		});
	} catch (error) {
		if (connection) {
			try {
				await connection.rollback();
			} catch (rollbackError) {
				console.error("Verify QR rollback error:", rollbackError);
			}
		}
		console.error("Verify QR error:", error);
		return res.status(500).json({ success: false, message: "Failed to verify QR code." });
	} finally {
		if (connection) {
			connection.release();
		}
	}
};

const revokeReservationQR = async (req, res) => {
	try {
		const [qrCodes] = await pool.query(
			`SELECT qr_codes.id, qr_codes.status, facilities.owner_id
			 FROM qr_codes
			 INNER JOIN reservations ON qr_codes.reservation_id = reservations.id
			 INNER JOIN courts ON reservations.court_id = courts.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE qr_codes.reservation_id = ?
			 LIMIT 1`,
			[req.params.id]
		);

		if (qrCodes.length === 0) {
			return res.status(404).json({ success: false, message: "QR code not found." });
		}

		if (req.user.role !== "admin" && qrCodes[0].owner_id !== req.user.id) {
			return res.status(403).json({
				success: false,
				message: "You are not authorized to revoke this QR code."
			});
		}

		if (qrCodes[0].status !== "active") {
			return res.status(409).json({
				success: false,
				message: `QR code is ${qrCodes[0].status} and cannot be revoked.`
			});
		}

		await pool.query(
			"UPDATE qr_codes SET status = 'revoked' WHERE id = ? AND status = 'active'",
			[qrCodes[0].id]
		);

		return res.json({ success: true, message: "QR code revoked successfully.", status: "revoked" });
	} catch (error) {
		console.error("Revoke QR error:", error);
		return res.status(500).json({ success: false, message: "Failed to revoke QR code." });
	}
};

module.exports = {
	generateReservationQR,
	verifyReservationQR,
	revokeReservationQR
};
