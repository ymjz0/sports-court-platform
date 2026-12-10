const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/database");
const { sendOwnerVerificationCode } = require("../utils/email.service");
const {
    ID_TYPES,
    collectSubmittedDocuments,
    hasValidFileSignature
} = require("../utils/ownerVerificationDocuments");

const MAX_VERIFICATION_ATTEMPTS = 5;
const RESEND_DELAY_MS = 60 * 1000;

const normalizeEmail = (value) =>
    typeof value === "string" ? value.trim().toLowerCase() : "";

const safeFileName = (value) =>
    String(value || "upload")
        .replace(/[\r\n"\\/]/g, "_")
        .slice(0, 255);

const hashVerificationCode = (email, code) => {
    const secret = process.env.OWNER_EMAIL_CODE_SECRET || process.env.JWT_SECRET;

    if (!secret) {
        const error = new Error("Email verification is not configured.");
        error.code = "EMAIL_VERIFICATION_NOT_CONFIGURED";
        throw error;
    }

    return crypto
        .createHmac("sha256", secret)
        .update(`${email}:${code}`)
        .digest("hex");
};

const requestOwnerVerificationCode = async (req, res) => {
    const { first_name, last_name, password, id_type } = req.body;
    const email = normalizeEmail(req.body.email);
    const { documents, missing } = collectSubmittedDocuments(req.files);

    if (
        typeof first_name !== "string" ||
        !first_name.trim() ||
        typeof last_name !== "string" ||
        !last_name.trim() ||
        !email ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== "string" ||
        password.length < 8
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter your name, a valid email, and a password of at least 8 characters."
        });
    }

    if (!ID_TYPES.includes(id_type)) {
        return res.status(400).json({
            success: false,
            message: "Select the type of government ID you are submitting."
        });
    }

    if (missing.length > 0) {
        return res.status(400).json({
            success: false,
            message: `Missing required documents: ${missing.join(", ")}.`
        });
    }

    if (!documents.every(({ file }) => hasValidFileSignature(file))) {
        return res.status(400).json({
            success: false,
            message: "One or more uploaded documents is not a valid supported file."
        });
    }

    const gmailConfigured = Boolean(
        process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
    );

    if (!gmailConfigured) {
        return res.status(503).json({
            success: false,
            message: "Owner email verification is not configured on the server."
        });
    }

    let connection;
    let transactionStarted = false;

    try {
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

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [existingRequests] = await connection.query(
            `SELECT id, user_id, status, code_sent_at
             FROM owner_verification_requests
             WHERE email = ?
             LIMIT 1
             FOR UPDATE`,
            [email]
        );

        const existingRequest = existingRequests[0];

        if (existingRequest?.user_id && existingRequest.status === "pending_review") {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: "This owner application is already awaiting admin review."
            });
        }

        if (
            existingRequest?.status === "awaiting_email" &&
            existingRequest.code_sent_at &&
            Date.now() - new Date(existingRequest.code_sent_at).getTime() < RESEND_DELAY_MS
        ) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(429).json({
                success: false,
                message: "A verification code was just sent. Wait one minute before requesting another."
            });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const code = String(crypto.randomInt(100000, 1000000));
        const codeHash = hashVerificationCode(email, code);

        await connection.query(
            `INSERT INTO owner_verification_requests
                (email, first_name, last_name, password_hash, id_type,
                 verification_code_hash, code_expires_at, code_sent_at,
                 failed_attempts, status)
             VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), NOW(), 0, 'awaiting_email')
             ON DUPLICATE KEY UPDATE
                user_id = NULL,
                first_name = VALUES(first_name),
                last_name = VALUES(last_name),
                password_hash = VALUES(password_hash),
                id_type = VALUES(id_type),
                verification_code_hash = VALUES(verification_code_hash),
                code_expires_at = VALUES(code_expires_at),
                code_sent_at = VALUES(code_sent_at),
                failed_attempts = 0,
                status = 'awaiting_email',
                proof_document_name = NULL,
                proof_document_type = NULL,
                proof_document_data = NULL,
                owner_photo_name = NULL,
                owner_photo_type = NULL,
                owner_photo_data = NULL,
                updated_at = CURRENT_TIMESTAMP`,
            [
                email,
                first_name.trim(),
                last_name.trim(),
                passwordHash,
                id_type,
                codeHash
            ]
        );

        const [savedRequests] = await connection.query(
            "SELECT id FROM owner_verification_requests WHERE email = ? LIMIT 1",
            [email]
        );
        const requestId = savedRequests[0].id;

        await connection.query(
            "DELETE FROM owner_verification_documents WHERE request_id = ?",
            [requestId]
        );

        for (const { key, file } of documents) {
            await connection.query(
                `INSERT INTO owner_verification_documents
                    (request_id, doc_key, file_name, file_type, file_data)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    requestId,
                    key,
                    safeFileName(file.originalname),
                    file.mimetype,
                    file.buffer
                ]
            );
        }

        await connection.commit();
        transactionStarted = false;
        connection.release();
        connection = null;

        try {
            await sendOwnerVerificationCode(email, code);
        } catch (mailError) {
            await pool.query(
                `UPDATE owner_verification_requests
                 SET verification_code_hash = NULL,
                     code_expires_at = NULL,
                     code_sent_at = NULL
                 WHERE email = ?
                   AND status = 'awaiting_email'`,
                [email]
            );

            console.error("Owner verification email error:", mailError.message);
            return res.status(503).json({
                success: false,
                message: "We could not send the verification email. Check the Gmail mailer configuration and try again."
            });
        }

        return res.status(200).json({
            success: true,
            message: "A verification code was sent to your email. It expires in 10 minutes."
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Owner verification rollback error:", rollbackError);
            }
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        console.error("Owner verification request error:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to start owner verification."
        });
    } finally {
        connection?.release();
    }
};

const verifyOwnerEmailCode = async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const code = typeof req.body.code === "string" ? req.body.code.trim() : "";

    if (!email || !/^\d{6}$/.test(code)) {
        return res.status(400).json({
            success: false,
            message: "Enter the email address and six-digit verification code."
        });
    }

    let connection;
    let transactionStarted = false;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [requests] = await connection.query(
            `SELECT *
             FROM owner_verification_requests
             WHERE email = ?
             LIMIT 1
             FOR UPDATE`,
            [email]
        );

        const request = requests[0];

        if (!request) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "No owner verification request was found for this email."
            });
        }

        if (request.status === "pending_review" && request.user_id) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: "Email is already verified and the owner application is awaiting review."
            });
        }

        if (request.failed_attempts >= MAX_VERIFICATION_ATTEMPTS) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(429).json({
                success: false,
                message: "Too many incorrect codes. Request a new verification code."
            });
        }

        const expiresAt = request.code_expires_at
            ? new Date(request.code_expires_at)
            : null;

        if (
            !request.verification_code_hash ||
            !expiresAt ||
            expiresAt <= new Date()
        ) {
            await connection.query(
                `UPDATE owner_verification_requests
                 SET verification_code_hash = NULL,
                     code_expires_at = NULL
                 WHERE id = ?`,
                [request.id]
            );
            await connection.commit();
            transactionStarted = false;
            return res.status(410).json({
                success: false,
                message: "Verification code expired. Request a new code."
            });
        }

        const submittedHash = Buffer.from(
            hashVerificationCode(email, code),
            "hex"
        );
        const storedHash = Buffer.from(
            request.verification_code_hash,
            "hex"
        );
        const codeMatches = submittedHash.length === storedHash.length &&
            crypto.timingSafeEqual(submittedHash, storedHash);

        if (!codeMatches) {
            await connection.query(
                `UPDATE owner_verification_requests
                 SET failed_attempts = failed_attempts + 1
                 WHERE id = ?`,
                [request.id]
            );
            await connection.commit();
            transactionStarted = false;
            return res.status(400).json({
                success: false,
                message: "Verification code is incorrect."
            });
        }

        const [existingUsers] = await connection.query(
            "SELECT id FROM users WHERE email = ? LIMIT 1",
            [email]
        );

        if (existingUsers.length > 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        const [userResult] = await connection.query(
            `INSERT INTO users
                (first_name, last_name, email, password, phone, role, status)
             VALUES (?, ?, ?, ?, NULL, 'owner', 'pending')`,
            [
                request.first_name,
                request.last_name,
                email,
                request.password_hash
            ]
        );

        await connection.query(
            `UPDATE owner_verification_requests
             SET user_id = ?,
                 status = 'pending_review',
                 verification_code_hash = NULL,
                 code_expires_at = NULL,
                 failed_attempts = 0
             WHERE id = ?`,
            [userResult.insertId, request.id]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "Email verified. Your owner application and proof documents are awaiting admin review."
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Owner email verification rollback error:", rollbackError);
            }
        }

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        console.error("Owner email verification error:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to verify owner email."
        });
    } finally {
        connection?.release();
    }
};

module.exports = {
    requestOwnerVerificationCode,
    verifyOwnerEmailCode
};
