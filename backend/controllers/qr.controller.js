const crypto = require("crypto");
const QRCode = require("qrcode");
const pool = require("../config/database");

let checkInSchemaEnsured = false;
const ensureMultiPlayerCheckInSchema = async () => {
	if (checkInSchemaEnsured) return;
	try {
		const [cols] = await pool.query(
			`SELECT COLUMN_NAME
			 FROM INFORMATION_SCHEMA.COLUMNS
			 WHERE TABLE_SCHEMA = DATABASE()
			   AND TABLE_NAME = 'check_ins'
			   AND COLUMN_NAME = 'user_id'`
		);

		if (cols.length === 0) {
			await pool.query(
				`ALTER TABLE check_ins ADD COLUMN user_id INT UNSIGNED NULL AFTER reservation_id`
			);
		}

		// Ensure a non-unique index on reservation_id exists before dropping any legacy UNIQUE index on reservation_id
		const [indexes] = await pool.query(`SHOW INDEX FROM check_ins`);
		const hasNonUniqueResIdx = indexes.some(
			(idx) => idx.Column_name === "reservation_id" && Number(idx.Non_unique) === 1
		);
		if (!hasNonUniqueResIdx) {
			await pool.query(`ALTER TABLE check_ins ADD INDEX idx_checkin_reservation (reservation_id)`);
		}

		const legacyUniqueIdx = indexes.find(
			(idx) =>
				idx.Column_name === "reservation_id" &&
				Number(idx.Non_unique) === 0 &&
				idx.Key_name !== "PRIMARY" &&
				idx.Key_name !== "unique_checkin_reservation_user"
		);
		if (legacyUniqueIdx) {
			await pool.query(`ALTER TABLE check_ins DROP INDEX \`${legacyUniqueIdx.Key_name}\``);
		}

		const hasCompositeUnique = indexes.some(
			(idx) => idx.Key_name === "unique_checkin_reservation_user"
		);
		if (!hasCompositeUnique) {
			await pool.query(
				`ALTER TABLE check_ins ADD UNIQUE KEY unique_checkin_reservation_user (reservation_id, user_id)`
			);
		}

		checkInSchemaEnsured = true;
	} catch (err) {
		console.error("ensureMultiPlayerCheckInSchema warning:", err.message);
	}
};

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
					DATE_FORMAT(reservations.reservation_date, '%Y-%m-%d') AS reservation_date,
					TIME_FORMAT(reservations.start_time, '%H:%i:%s') AS start_time,
					TIME_FORMAT(reservations.end_time, '%H:%i:%s') AS end_time,
					courts.name AS court_name,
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
		const [acceptedParticipantRows] = await pool.query(
			`SELECT id
			 FROM reservation_players
			 WHERE reservation_id = ? AND user_id = ? AND status = 'accepted'
			 LIMIT 1`,
			[id, req.user.id]
		);

		const isAuthorized =
			req.user.role === "admin" ||
			reservation.user_id === req.user.id ||
			acceptedParticipantRows.length > 0;

		if (!isAuthorized) {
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
		const expiresAt =
			`${reservation.reservation_date} ${reservation.end_time}`;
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
		await ensureMultiPlayerCheckInSchema();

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
					DATE_FORMAT(reservations.reservation_date, '%Y-%m-%d') AS reservation_date,
					TIME_FORMAT(reservations.start_time, '%H:%i:%s') AS start_time,
					reservations.end_time, courts.name AS court_name,
					facilities.id AS facility_id, facilities.name AS facility_name,
					facilities.owner_id,
					u.first_name AS host_first_name, u.last_name AS host_last_name
			 FROM qr_codes
			 INNER JOIN reservations ON qr_codes.reservation_id = reservations.id
			 INNER JOIN users u ON reservations.user_id = u.id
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

		if (["revoked", "expired"].includes(qrCode.qr_status)) {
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

		const [acceptedRows] = await connection.query(
			`SELECT rp.user_id, rp.role, u.first_name, u.last_name
			 FROM reservation_players rp
			 INNER JOIN users u ON u.id = rp.user_id
			 WHERE rp.reservation_id = ?
			   AND rp.status = 'accepted'
			 ORDER BY rp.role = 'host' DESC, rp.joined_at ASC`,
			[qrCode.reservation_id]
		);

		const acceptedPlayers = acceptedRows.length > 0
			? acceptedRows
			: [{
				user_id: qrCode.user_id,
				role: "host",
				first_name: qrCode.host_first_name,
				last_name: qrCode.host_last_name
			}];

		const [existingCheckIns] = await connection.query(
			`SELECT id, user_id
			 FROM check_ins
			 WHERE reservation_id = ?
			   AND status = 'verified'`,
			[qrCode.reservation_id]
		);

		const checkedInUserIds = new Set(
			existingCheckIns.map((ci) =>
				ci.user_id !== null && ci.user_id !== undefined
					? Number(ci.user_id)
					: Number(qrCode.user_id)
			)
		);

		const nextPlayer = acceptedPlayers.find(
			(p) => !checkedInUserIds.has(Number(p.user_id))
		);

		if (!nextPlayer) {
			await connection.rollback();
			return res.status(409).json({
				success: false,
				message: "All players for this reservation have already been checked in."
			});
		}

		const [result] = await connection.query(
			`INSERT INTO check_ins (reservation_id, user_id, verified_by, status, notes)
			 VALUES (?, ?, ?, 'verified', ?)`,
			[
				qrCode.reservation_id,
				nextPlayer.user_id,
				req.user.id,
				`QR code verified for ${nextPlayer.first_name || "Player"} ${nextPlayer.last_name || ""}`.trim()
			]
		);

		const newCheckedInCount = existingCheckIns.length + 1;
		const totalPlayers = acceptedPlayers.length;
		const allCheckedIn = newCheckedInCount >= totalPlayers;

		await connection.query(
			"UPDATE qr_codes SET status = ? WHERE id = ?",
			[allCheckedIn ? "used" : "active", qrCode.id]
		);
		await connection.commit();

		const playerName = `${nextPlayer.first_name || "Player"} ${nextPlayer.last_name || ""}`.trim();
		const progressMessage = allCheckedIn
			? `Checked in ${playerName} (${newCheckedInCount}/${totalPlayers}). All players checked in!`
			: `Checked in ${playerName} (${newCheckedInCount}/${totalPlayers}). Scan the shared QR again for the next player.`;

		return res.status(201).json({
			success: true,
			message: progressMessage,
			data: {
				check_in_id: result.insertId,
				reservation_id: qrCode.reservation_id,
				user_id: nextPlayer.user_id,
				player_name: playerName,
				checked_in_count: newCheckedInCount,
				total_players: totalPlayers,
				all_checked_in: allCheckedIn,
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

const getCheckInStatus = async (req, res) => {
	try {
		await ensureMultiPlayerCheckInSchema();

		const [reservationRows] = await pool.query(
			`SELECT CONCAT('res-', check_ins.id) AS check_in_id,
					'reservation' AS check_in_type,
					check_ins.status AS check_in_status,
					check_ins.checked_in_at,
					reservations.id AS reservation_id,
					NULL AS session_id,
					NULL AS session_title,
					DATE_FORMAT(reservations.reservation_date, '%Y-%m-%d') AS reservation_date,
					TIME_FORMAT(reservations.start_time, '%H:%i:%s') AS start_time,
					TIME_FORMAT(reservations.end_time, '%H:%i:%s') AS end_time,
					courts.name AS court_name,
					facilities.name AS facility_name
			 FROM check_ins
			 INNER JOIN reservations ON check_ins.reservation_id = reservations.id
			 INNER JOIN courts ON reservations.court_id = courts.id
			 INNER JOIN facilities ON courts.facility_id = facilities.id
			 WHERE (check_ins.user_id = ? OR (check_ins.user_id IS NULL AND reservations.user_id = ?))
			   AND reservations.reservation_date = CURDATE()
			   AND check_ins.status = 'verified'
			 ORDER BY check_ins.id DESC
			 LIMIT 5`,
			[req.user.id, req.user.id]
		);

		const [openPlayRows] = await pool.query(
			`SELECT CONCAT('op-', oc.id) AS check_in_id,
					'open_play' AS check_in_type,
					oc.status AS check_in_status,
					oc.checked_in_at,
					NULL AS reservation_id,
					s.id AS session_id,
					s.title AS session_title,
					DATE_FORMAT(s.session_date, '%Y-%m-%d') AS reservation_date,
					TIME_FORMAT(s.start_time, '%H:%i:%s') AS start_time,
					TIME_FORMAT(s.end_time, '%H:%i:%s') AS end_time,
					COALESCE(
						c.name,
						(SELECT GROUP_CONCAT(c2.name ORDER BY c2.name SEPARATOR ', ')
						 FROM open_play_session_courts sc2
						 INNER JOIN courts c2 ON c2.id = sc2.court_id
						 WHERE sc2.session_id = s.id),
						s.title
					) AS court_name,
					f.name AS facility_name
			 FROM open_play_check_ins oc
			 INNER JOIN open_play_participants op ON oc.participant_id = op.id
			 INNER JOIN open_play_sessions s ON oc.session_id = s.id
			 INNER JOIN facilities f ON s.facility_id = f.id
			 LEFT JOIN courts c ON c.id = s.court_id
			 WHERE op.user_id = ?
			   AND op.status = 'joined'
			   AND s.session_date = CURDATE()
			   AND oc.status = 'verified'
			 ORDER BY oc.id DESC
			 LIMIT 5`,
			[req.user.id]
		);

		const combined = [...reservationRows, ...openPlayRows].sort(
			(a, b) => new Date(b.checked_in_at || 0) - new Date(a.checked_in_at || 0)
		);

		return res.json({ success: true, data: combined });
	} catch (error) {
		console.error("Check-in status error:", error);
		return res.status(500).json({ success: false, message: "Failed to fetch check-in status." });
	}
};

module.exports = {
	ensureMultiPlayerCheckInSchema,
	generateReservationQR,
	verifyReservationQR,
	revokeReservationQR,
	getCheckInStatus
};
