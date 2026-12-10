"use strict";

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const { sendPlayerVerificationCode } = require("../utils/email.service");

const CODE_EXPIRY_MINUTES = 10;
const RESEND_DELAY_MS = 60 * 1000; // 1 minute
const MAX_ATTEMPTS = 5;

const normalizeEmail = (v) =>
    typeof v === "string" ? v.trim().toLowerCase() : "";

// HMAC-hash the code so we never store it in plaintext
const hashCode = (email, code) => {
    const secret =
        process.env.PLAYER_EMAIL_CODE_SECRET ||
        process.env.OWNER_EMAIL_CODE_SECRET ||
        process.env.JWT_SECRET;
    if (!secret) throw new Error("Email verification secret is not configured.");
    return crypto
        .createHmac("sha256", secret)
        .update(`${email}:${code}`)
        .digest("hex");
};

// ---------------------------------------------------------------------------
// POST /api/auth/player/request-code
// Body: { first_name, last_name, email, password }
// Saves the pending registration in a temp table and emails a 6-digit code.
// ---------------------------------------------------------------------------
const requestPlayerVerificationCode = async (req, res) => {
    const { first_name, last_name, password } = req.body;
    const email = normalizeEmail(req.body.email);

    // --- Validate inputs ---
    if (
        typeof first_name !== "string" || !first_name.trim() ||
        typeof last_name !== "string"  || !last_name.trim()  ||
        !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)  ||
        typeof password !== "string"   || password.length < 6
    ) {
        return res.status(400).json({
            success: false,
            message: "First name, last name, valid email, and a password of at least 6 characters are required."
        });
    }

    // --- Check mailer is configured ---
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        return res.status(503).json({
            success: false,
            message: "Email verification is not configured on the server."
        });
    }

    try {
        // --- Email must not already be a registered user ---
        const [existingUsers] = await pool.query(
            "SELECT id FROM users WHERE email = ? LIMIT 1",
            [email]
        );
        if (existingUsers.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        // --- Rate-limit resends ---
        const [pending] = await pool.query(
            "SELECT code_sent_at FROM player_verification_pending WHERE email = ? LIMIT 1",
            [email]
        );
        if (pending.length > 0 && pending[0].code_sent_at) {
            const elapsed = Date.now() - new Date(pending[0].code_sent_at).getTime();
            if (elapsed < RESEND_DELAY_MS) {
                return res.status(429).json({
                    success: false,
                    message: "A verification code was just sent. Wait one minute before requesting another."
                });
            }
        }

        // --- Generate code and hash ---
        const code = String(crypto.randomInt(100000, 1000000));
        const codeHash = hashCode(email, code);
        const passwordHash = await bcrypt.hash(password, 10);

        // --- Upsert pending record ---
        await pool.query(
            `INSERT INTO player_verification_pending
                (email, first_name, last_name, password_hash,
                 verification_code_hash, code_expires_at, code_sent_at, failed_attempts)
             VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ${CODE_EXPIRY_MINUTES} MINUTE), NOW(), 0)
             ON DUPLICATE KEY UPDATE
                first_name             = VALUES(first_name),
                last_name              = VALUES(last_name),
                password_hash          = VALUES(password_hash),
                verification_code_hash = VALUES(verification_code_hash),
                code_expires_at        = VALUES(code_expires_at),
                code_sent_at           = VALUES(code_sent_at),
                failed_attempts        = 0`,
            [email, first_name.trim(), last_name.trim(), passwordHash, codeHash]
        );

        // --- Send email ---
        try {
            await sendPlayerVerificationCode(email, code);
        } catch (mailErr) {
            // Roll back the pending record so user can try again
            await pool.query(
                "DELETE FROM player_verification_pending WHERE email = ?",
                [email]
            );
            console.error("[PlayerVerify] Email send failed:", mailErr.message);
            return res.status(503).json({
                success: false,
                message: "Could not send the verification email. Please try again."
            });
        }

        return res.status(200).json({
            success: true,
            message: `A 6-digit verification code was sent to ${email}. It expires in ${CODE_EXPIRY_MINUTES} minutes.`
        });

    } catch (err) {
        console.error("[PlayerVerify] requestCode error:", err);
        return res.status(500).json({
            success: false,
            message: "Unable to start player verification."
        });
    }
};

// ---------------------------------------------------------------------------
// POST /api/auth/player/verify-code
// Body: { email, code }
// Verifies the code, creates the user, returns a JWT (logs them in).
// ---------------------------------------------------------------------------
const verifyPlayerEmailCode = async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const code  = typeof req.body.code === "string" ? req.body.code.trim() : "";

    if (!email || !/^\d{6}$/.test(code)) {
        return res.status(400).json({
            success: false,
            message: "Enter your email address and the 6-digit code."
        });
    }

    let connection;
    let txStarted = false;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        txStarted = true;

        const [rows] = await connection.query(
            "SELECT * FROM player_verification_pending WHERE email = ? LIMIT 1 FOR UPDATE",
            [email]
        );
        const pending = rows[0];

        if (!pending) {
            await connection.rollback();
            txStarted = false;
            return res.status(404).json({
                success: false,
                message: "No pending registration found for this email. Please register again."
            });
        }

        // --- Too many wrong attempts ---
        if (pending.failed_attempts >= MAX_ATTEMPTS) {
            await connection.rollback();
            txStarted = false;
            return res.status(429).json({
                success: false,
                message: "Too many incorrect attempts. Please request a new code."
            });
        }

        // --- Expired? ---
        const expiresAt = pending.code_expires_at ? new Date(pending.code_expires_at) : null;
        if (!pending.verification_code_hash || !expiresAt || expiresAt <= new Date()) {
            await connection.query(
                "DELETE FROM player_verification_pending WHERE email = ?",
                [email]
            );
            await connection.commit();
            txStarted = false;
            return res.status(410).json({
                success: false,
                message: "Verification code has expired. Please register again to get a new code."
            });
        }

        // --- Timing-safe compare ---
        const submittedHash = Buffer.from(hashCode(email, code), "hex");
        const storedHash    = Buffer.from(pending.verification_code_hash, "hex");
        const matches =
            submittedHash.length === storedHash.length &&
            crypto.timingSafeEqual(submittedHash, storedHash);

        if (!matches) {
            await connection.query(
                "UPDATE player_verification_pending SET failed_attempts = failed_attempts + 1 WHERE email = ?",
                [email]
            );
            await connection.commit();
            txStarted = false;
            return res.status(400).json({
                success: false,
                message: "Incorrect verification code."
            });
        }

        // --- Check the email hasn't been taken while they were verifying ---
        const [taken] = await connection.query(
            "SELECT id FROM users WHERE email = ? LIMIT 1",
            [email]
        );
        if (taken.length > 0) {
            await connection.rollback();
            txStarted = false;
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        // --- Create the user ---
        const [result] = await connection.query(
            `INSERT INTO users (first_name, last_name, email, password, phone, role, status)
             VALUES (?, ?, ?, ?, NULL, 'player', 'active')`,
            [pending.first_name, pending.last_name, email, pending.password_hash]
        );
        const userId = result.insertId;

        // --- Clean up pending record ---
        await connection.query(
            "DELETE FROM player_verification_pending WHERE email = ?",
            [email]
        );

        await connection.commit();
        txStarted = false;

        return res.status(201).json({
            success: true,
            message: "Email verified! Your account is ready. Please sign in."
        });

    } catch (err) {
        if (connection && txStarted) {
            try { await connection.rollback(); } catch (_) {}
        }
        if (err.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ success: false, message: "Email is already registered." });
        }
        console.error("[PlayerVerify] verifyCode error:", err);
        return res.status(500).json({ success: false, message: "Unable to verify email." });
    } finally {
        connection?.release();
    }
};

module.exports = {
    requestPlayerVerificationCode,
    verifyPlayerEmailCode
};
