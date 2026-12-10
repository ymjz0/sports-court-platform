const express = require("express");
const cors = require("cors");
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, ".env")
});

const pool = require("./config/database");

const sportsRoutes = require("./routes/sports.routes");
const authRoutes = require("./routes/auth.routes");
const facilityRoutes = require("./routes/facility.routes");
const courtRoutes = require("./routes/court.routes");
const operatingHoursRoutes = require("./routes/operating-hours.routes");
const closureRoutes = require("./routes/closure.routes");
const reservationRoutes = require("./routes/reservation.routes");
const ownerRoutes = require("./routes/owner.routes");
const qrRoutes = require("./routes/qr.routes");
const openPlayRoutes = require("./routes/openPlay.routes");
const adminRoutes = require("./routes/admin.routes");
const playerRoutes = require("./routes/player.routes");
const deletionRequestRoutes = require("./routes/deletionRequest.routes");

const {
    terminateExpiredOpenPlayMatchesForSession
} = require("./controllers/openPlay.controller");

const {
    cleanupAllExpiredReservations
} = require("./controllers/reservation.controller");

const { verifyMailer } = require("./utils/email.service");
const facilityReviewRoutes = require("./routes/facilityReview.routes");

const app = express();

const isProduction = process.env.NODE_ENV === "production";

// ==========================================
// TRUST PROXY
// ==========================================

if (isProduction || process.env.TRUST_PROXY) {
    const rawTrustProxy = process.env.TRUST_PROXY;

    const trustProxy = rawTrustProxy === "true"
        ? true
        : rawTrustProxy === "false"
            ? false
            : rawTrustProxy && !Number.isNaN(Number(rawTrustProxy))
                ? Number(rawTrustProxy)
                : 1;

    app.set("trust proxy", trustProxy);
}

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = (process.env.CORS_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const isLocalDevOrigin = (origin) =>
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin) {
                return callback(null, true);
            }

            if (allowedOrigins.length > 0) {
                return callback(
                    null,
                    allowedOrigins.includes(origin)
                );
            }

            if (!isProduction && isLocalDevOrigin(origin)) {
                return callback(null, true);
            }

            return callback(null, false);
        },
        credentials: true
    })
);

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/sports", sportsRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/facilities", facilityRoutes);
app.use("/api/courts", courtRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/operating-hours", operatingHoursRoutes);
app.use("/api", closureRoutes);
app.use("/api/reservations", reservationRoutes);

app.use("/api/facility-reviews", facilityReviewRoutes);
app.use("/api/owner", ownerRoutes);
app.use("/api/qr", qrRoutes);
app.use("/api/open-play", openPlayRoutes);
app.use("/api/player", playerRoutes);
app.use("/api/deletion-requests", deletionRequestRoutes);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (req, res) => {
    res.json({
        status: "healthy",
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
});

// ==========================================
// ROOT ENDPOINT
// ==========================================

app.get("/", (req, res) => {
    res.json({
        message: "Sports Court Platform API",
        version: "1.0.0"
    });
});

// ==========================================
// 404 HANDLER
// ==========================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found."
    });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
    console.error("Unhandled error:", err);

    if (!res.headersSent) {
        res.status(err.status || 500).json({
            success: false,
            message: err.message || "Internal server error."
        });
    }
});

// ==========================================
// OPEN PLAY TERMINATION
// ==========================================

let openPlayTerminationInProgress = false;

const terminateExpiredOpenPlaySessions = async () => {
    if (openPlayTerminationInProgress) {
        return;
    }

    openPlayTerminationInProgress = true;

    try {
        await cleanupAllExpiredReservations();

        const [sessions] = await pool.query(
            `SELECT id
             FROM open_play_sessions
             WHERE status IN ('scheduled', 'open', 'full')
               AND TIMESTAMP(session_date, end_time) <= NOW()`
        );

        for (const session of sessions) {
            await terminateExpiredOpenPlayMatchesForSession(session.id);
        }
    } catch (error) {
        console.error(
            "Open Play termination sweep failed:",
            error
        );
    } finally {
        openPlayTerminationInProgress = false;
    }
};

// ==========================================
// FACILITY PROOF COLUMNS
// ==========================================

const ensureFacilityProofColumns = async () => {
    try {
        const [cols] = await pool.query(
            "SHOW COLUMNS FROM facilities LIKE 'proof_document_%'"
        );

        if (cols.length === 0) {
            await pool.query(`
                ALTER TABLE facilities
                ADD COLUMN proof_document_name VARCHAR(255) NULL AFTER status,
                ADD COLUMN proof_document_type VARCHAR(100) NULL AFTER proof_document_name,
                ADD COLUMN proof_document_data MEDIUMBLOB NULL AFTER proof_document_type
            `);

            console.log(
                "Auto-migrated proof_document columns into facilities table."
            );
        }
    } catch (err) {
        console.error(
            "Facility proof columns check error:",
            err.message
        );
    }
};

// ==========================================
// OWNER VERIFICATION DOCUMENTS
// ==========================================

const ensureOwnerVerificationDocuments = async () => {
    try {
        const [tables] = await pool.query(
            "SHOW TABLES LIKE 'owner_verification_requests'"
        );

        if (tables.length === 0) {
            return;
        }

        const [idTypeColumn] = await pool.query(
            "SHOW COLUMNS FROM owner_verification_requests LIKE 'id_type'"
        );

        if (idTypeColumn.length === 0) {
            await pool.query(
                "ALTER TABLE owner_verification_requests ADD COLUMN id_type VARCHAR(50) NULL AFTER status"
            );
        }

        await pool.query(`
            ALTER TABLE owner_verification_requests
            MODIFY COLUMN proof_document_name VARCHAR(255) NULL,
            MODIFY COLUMN proof_document_type VARCHAR(100) NULL,
            MODIFY COLUMN proof_document_data MEDIUMBLOB NULL,
            MODIFY COLUMN owner_photo_name VARCHAR(255) NULL,
            MODIFY COLUMN owner_photo_type VARCHAR(100) NULL,
            MODIFY COLUMN owner_photo_data MEDIUMBLOB NULL
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS owner_verification_documents (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                request_id INT UNSIGNED NOT NULL,
                doc_key VARCHAR(30) NOT NULL,
                file_name VARCHAR(255) NOT NULL,
                file_type VARCHAR(100) NOT NULL,
                file_data MEDIUMBLOB NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_owner_verification_document (request_id, doc_key),
                CONSTRAINT fk_owner_verification_document_request
                    FOREIGN KEY (request_id)
                    REFERENCES owner_verification_requests(id)
                    ON DELETE CASCADE ON UPDATE CASCADE
            )
        `);

    } catch (err) {
        console.error(
            "Owner verification documents migration error:",
            err.message
        );
    }
};

// ==========================================
// PLAYER VERIFICATION TABLE
// ==========================================

const ensurePlayerVerificationTable = async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS player_verification_pending (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                email VARCHAR(255) NOT NULL UNIQUE,
                first_name VARCHAR(100) NOT NULL,
                last_name VARCHAR(100) NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                verification_code_hash VARCHAR(64) NOT NULL,
                code_expires_at DATETIME NOT NULL,
                code_sent_at DATETIME NOT NULL,
                failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_pvp_email (email)
            )
        `);
    } catch (err) {
        console.error(
            "player_verification_pending migration error:",
            err.message
        );
    }
};

// ==========================================
// DELETION REQUESTS TABLE
// ==========================================

const ensureDeletionRequests = async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS deletion_requests (
                id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                entity_type ENUM('facility', 'court') NOT NULL,
                entity_id INT UNSIGNED NOT NULL,
                requested_by INT UNSIGNED NOT NULL,
                reason VARCHAR(500) NOT NULL,
                status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
                admin_note VARCHAR(500) NULL,
                reviewed_by INT UNSIGNED NULL,
                reviewed_at DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_deletion_request_entity (entity_type, entity_id, status),
                INDEX idx_deletion_request_status (status, created_at),
                CONSTRAINT fk_deletion_request_requester
                    FOREIGN KEY (requested_by) REFERENCES users(id)
                    ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT fk_deletion_request_reviewer
                    FOREIGN KEY (reviewed_by) REFERENCES users(id)
                    ON DELETE SET NULL ON UPDATE CASCADE
            )
        `);
    } catch (err) {
        console.error(
            "Deletion requests migration error:",
            err.message
        );
    }
};

// ==========================================
// RESERVATION BATCH ID
// ==========================================

const ensureReservationBatchId = async () => {
    try {
        const [cols] = await pool.query(
            "SHOW COLUMNS FROM reservations LIKE 'batch_id'"
        );

        if (cols.length === 0) {
            await pool.query(
                "ALTER TABLE reservations ADD COLUMN batch_id VARCHAR(36) NULL AFTER notes"
            );

            await pool.query(
                "ALTER TABLE reservations ADD INDEX idx_reservation_batch (batch_id)"
            );

            console.log("reservations.batch_id column added.");
        }
    } catch (err) {
        console.error(
            "Reservation batch_id migration error:",
            err.message
        );
    }
};

// ==========================================
// AUTH ENVIRONMENT VALIDATION
// ==========================================

const validateAuthEnvironment = () => {
    const jwtSecret = (process.env.JWT_SECRET || "").trim();

    if (!jwtSecret) {
        console.error("[Auth] JWT_SECRET is missing.");

        if (isProduction) {
            process.exit(1);
        }
    } else if (
        jwtSecret.length < 32 ||
        jwtSecret === "your_super_secret_key_change_this"
    ) {
        console.warn(
            "[Auth] JWT_SECRET is weak or using a known placeholder. Replace it with a strong random secret before deploying."
        );
    }

    if (isProduction && allowedOrigins.length === 0) {
        console.warn(
            "[CORS] CORS_ORIGIN is not set in production. Browser cross-origin requests will be rejected."
        );
    }
};

validateAuthEnvironment();

// ==========================================
// START SERVER - RAILWAY
// ==========================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
   console.log('Server running on port ${PORT}');

    verifyMailer();

    ensureFacilityProofColumns();
    ensureOwnerVerificationDocuments();
    ensurePlayerVerificationTable();
    ensureDeletionRequests();
    ensureReservationBatchId();

    terminateExpiredOpenPlaySessions();

    const openPlayTerminationTimer = setInterval(
        terminateExpiredOpenPlaySessions,
        60000
    );

    openPlayTerminationTimer.unref();
});
