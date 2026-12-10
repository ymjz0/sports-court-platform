const pool = require("../config/database");
const {
    REQUIRED_DOCUMENT_KEYS,
    SUPPORTING_KEYS,
    getDocumentLabel,
    hasVerificationDocumentsSql
} = require("../utils/ownerVerificationDocuments");

const hasDocumentsSql = hasVerificationDocumentsSql("verification");


/*
=====================================================
GET PENDING OWNERS
=====================================================
*/

const getPendingOwners = async (req, res) => {
    try {

        const [owners] = await pool.query(
            `
            SELECT
                users.id,
                users.first_name,
                users.last_name,
                users.email,
                users.role,
                users.status,
                users.created_at,
                verification.status AS verification_status,
                verification.id_type,
                ${hasDocumentsSql} AS has_verification_documents,
                (
                    COALESCE((SELECT COUNT(*) FROM owner_verification_documents WHERE request_id = verification.id), 0)
                    + (CASE WHEN verification.proof_document_name IS NOT NULL THEN 1 ELSE 0 END)
                    + (CASE WHEN verification.owner_photo_name IS NOT NULL THEN 1 ELSE 0 END)
                    + (SELECT COUNT(*) FROM facilities WHERE owner_id = users.id AND proof_document_name IS NOT NULL)
                ) AS submitted_documents_count
            FROM users
            LEFT JOIN owner_verification_requests verification
                ON verification.id = (
                    SELECT id FROM owner_verification_requests
                    WHERE user_id = users.id OR email = users.email
                    ORDER BY id DESC LIMIT 1
                )
            WHERE users.role = 'owner'
                AND users.status = 'pending'
            ORDER BY users.created_at ASC
            `
        );

        return res.json({
            success: true,
            data: owners
        });

    } catch (error) {

        console.error(
            "Get pending owners error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve pending owners."
        });
    }
};


/*
=====================================================
GET ALL REGISTERED OWNERS
=====================================================
*/

const getAllOwners = async (req, res) => {
    try {

        const [owners] = await pool.query(
            `
            SELECT
                users.id,
                users.first_name,
                users.last_name,
                users.email,
                users.phone,
                users.role,
                users.status,
                users.created_at,
                verification.status AS verification_status,
                verification.id_type,
                ${hasDocumentsSql} AS has_verification_documents,
                (
                    COALESCE((SELECT COUNT(*) FROM owner_verification_documents WHERE request_id = verification.id), 0)
                    + (CASE WHEN verification.proof_document_name IS NOT NULL THEN 1 ELSE 0 END)
                    + (CASE WHEN verification.owner_photo_name IS NOT NULL THEN 1 ELSE 0 END)
                    + (SELECT COUNT(*) FROM facilities WHERE owner_id = users.id AND proof_document_name IS NOT NULL)
                ) AS submitted_documents_count
            FROM users
            LEFT JOIN owner_verification_requests verification
                ON verification.id = (
                    SELECT id FROM owner_verification_requests
                    WHERE user_id = users.id OR email = users.email
                    ORDER BY id DESC LIMIT 1
                )
            WHERE users.role = 'owner'
            ORDER BY users.created_at DESC
            `
        );

        return res.json({
            success: true,
            data: owners
        });

    } catch (error) {

        console.error(
            "Get all owners error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to retrieve owners."
        });
    }
};


/*
=====================================================
APPROVE OWNER
=====================================================
*/

const approveOwner = async (req, res) => {
    try {

        const { id } = req.params;

        const [verification] = await pool.query(
            `SELECT verification.id
             FROM owner_verification_requests verification
             WHERE verification.user_id = ?
               AND verification.status = 'pending_review'
               AND ${hasDocumentsSql}
             LIMIT 1`,
            [id]
        );

        if (verification.length === 0) {
            return res.status(409).json({
                success: false,
                message: "Owner email verification and all required identity and business documents are needed before approval."
            });
        }

        const [result] = await pool.query(
            `
            UPDATE users
            SET status = 'active'
            WHERE id = ?
              AND role = 'owner'
              AND status = 'pending'
            `,
            [id]
        );

        if (result.affectedRows === 0) {

            return res.status(404).json({
                success: false,
                message:
                    "Pending owner not found."
            });
        }

        return res.json({
            success: true,
            message:
                "Owner approved successfully."
        });

    } catch (error) {

        console.error(
            "Approve owner error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to approve owner."
        });
    }
};

const LEGACY_DOCUMENT_TYPES = ["proof", "photo", "legacy_proof", "legacy_photo"];
const ALL_DOCUMENT_KEYS = [
    ...REQUIRED_DOCUMENT_KEYS,
    ...SUPPORTING_KEYS
];

const getOwnerVerificationDocuments = async (req, res) => {
    const ownerId = Number(req.params.id);

    if (!Number.isInteger(ownerId) || ownerId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid owner ID."
        });
    }

    try {
        const [requests] = await pool.query(
            `SELECT
                id,
                id_type,
                proof_document_name,
                proof_document_type,
                owner_photo_name,
                owner_photo_type
             FROM owner_verification_requests
             WHERE user_id = ? OR email = (SELECT email FROM users WHERE id = ?)
             ORDER BY id DESC
             LIMIT 1`,
            [ownerId, ownerId]
        );

        let request = requests[0] || null;
        const documents = [];

        if (request) {
            const [rows] = await pool.query(
                `SELECT id, doc_key, file_name, file_type
                 FROM owner_verification_documents
                 WHERE request_id = ?
                 ORDER BY id ASC`,
                [request.id]
            );

            // Return EVERY verification document submitted
            for (const row of rows) {
                documents.push({
                    id: String(row.id),
                    key: row.doc_key,
                    label: getDocumentLabel(row.doc_key),
                    file_name: row.file_name,
                    file_type: row.file_type,
                    source: "verification"
                });
            }

            // Legacy proof document if present
            if (request.proof_document_name) {
                documents.push({
                    id: "legacy_proof",
                    key: "proof",
                    label: "Ownership proof",
                    file_name: request.proof_document_name,
                    file_type: request.proof_document_type,
                    source: "legacy"
                });
            }

            // Legacy owner photo if present
            if (request.owner_photo_name) {
                documents.push({
                    id: "legacy_photo",
                    key: "photo",
                    label: "Owner photo",
                    file_name: request.owner_photo_name,
                    file_type: request.owner_photo_type,
                    source: "legacy"
                });
            }
        }

        // Also include all facility proof documents submitted by this owner
        const [facilityRows] = await pool.query(
            `SELECT id, name, proof_document_name, proof_document_type
             FROM facilities
             WHERE owner_id = ?
               AND proof_document_name IS NOT NULL
             ORDER BY id ASC`,
            [ownerId]
        );

        for (const fac of facilityRows) {
            documents.push({
                id: `facility_${fac.id}`,
                key: `facility_${fac.id}`,
                label: `Facility Proof: ${fac.name}`,
                file_name: fac.proof_document_name,
                file_type: fac.proof_document_type,
                source: "facility",
                facility_name: fac.name
            });
        }

        if (documents.length === 0) {
            return res.status(404).json({
                success: false,
                message: "No verification or proof documents were found for this owner."
            });
        }

        return res.json({
            success: true,
            data: {
                id_type: request?.id_type || null,
                documents
            }
        });
    } catch (error) {
        console.error("Get owner verification documents error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve owner verification documents."
        });
    }
};

const getOwnerVerificationDocument = async (req, res) => {
    const ownerId = Number(req.params.id);
    const documentType = String(req.params.documentType);

    if (!Number.isInteger(ownerId) || ownerId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid owner ID."
        });
    }

    try {
        let data = null;
        let mimeType = null;
        let filename = null;

        // 1. Facility proof document: facility_<facilityId>
        if (documentType.startsWith("facility_")) {
            const facilityId = Number(documentType.replace("facility_", ""));
            const [facRows] = await pool.query(
                `SELECT proof_document_name, proof_document_type, proof_document_data
                 FROM facilities
                 WHERE id = ? AND owner_id = ?
                 LIMIT 1`,
                [facilityId, ownerId]
            );

            if (facRows.length > 0) {
                data = facRows[0].proof_document_data;
                mimeType = facRows[0].proof_document_type;
                filename = facRows[0].proof_document_name;
            }
        }

        // 2. Legacy documents: proof, photo, legacy_proof, legacy_photo
        if (!data && (documentType === "proof" || documentType === "photo" || documentType === "legacy_proof" || documentType === "legacy_photo")) {
            const [rows] = await pool.query(
                `SELECT
                    proof_document_name,
                    proof_document_type,
                    proof_document_data,
                    owner_photo_name,
                    owner_photo_type,
                    owner_photo_data
                 FROM owner_verification_requests
                 WHERE user_id = ? OR email = (SELECT email FROM users WHERE id = ?)
                 ORDER BY id DESC
                 LIMIT 1`,
                [ownerId, ownerId]
            );

            if (rows.length > 0) {
                const row = rows[0];
                const isProof = documentType === "proof" || documentType === "legacy_proof";
                data = isProof ? row.proof_document_data : row.owner_photo_data;
                mimeType = isProof ? row.proof_document_type : row.owner_photo_type;
                filename = isProof ? row.proof_document_name : row.owner_photo_name;
            }
        }

        // 3. Document by numeric ID from owner_verification_documents
        if (!data && /^\d+$/.test(documentType)) {
            const [rows] = await pool.query(
                `SELECT
                    documents.file_name,
                    documents.file_type,
                    documents.file_data
                 FROM owner_verification_documents documents
                 INNER JOIN owner_verification_requests requests
                    ON requests.id = documents.request_id
                 WHERE (requests.user_id = ? OR requests.email = (SELECT email FROM users WHERE id = ?))
                   AND documents.id = ?
                 LIMIT 1`,
                [ownerId, ownerId, Number(documentType)]
            );

            if (rows.length > 0) {
                data = rows[0].file_data;
                mimeType = rows[0].file_type;
                filename = rows[0].file_name;
            }
        }

        // 4. Document by doc_key from owner_verification_documents
        if (!data) {
            const [rows] = await pool.query(
                `SELECT
                    documents.file_name,
                    documents.file_type,
                    documents.file_data
                 FROM owner_verification_documents documents
                 INNER JOIN owner_verification_requests requests
                    ON requests.id = documents.request_id
                 WHERE (requests.user_id = ? OR requests.email = (SELECT email FROM users WHERE id = ?))
                   AND documents.doc_key = ?
                 ORDER BY documents.id DESC
                 LIMIT 1`,
                [ownerId, ownerId, documentType]
            );

            if (rows.length > 0) {
                data = rows[0].file_data;
                mimeType = rows[0].file_type;
                filename = rows[0].file_name;
            }
        }

        if (!data || !mimeType) {
            return res.status(404).json({
                success: false,
                message: "Requested verification file was not found."
            });
        }

        const safeFilename = String(filename || "owner-verification")
            .replace(/[\r\n"\\/]/g, "_");

        res.set("Content-Type", mimeType);
        res.set("Content-Disposition", `inline; filename="${safeFilename}"`);
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Cache-Control", "private, no-store");
        return res.send(data);
    } catch (error) {
        console.error("Get owner verification document error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve owner verification document."
        });
    }
};


/*
=====================================================
REJECT OWNER
=====================================================
*/

const rejectOwner = async (req, res) => {
    try {

        const { id } = req.params;

        const [result] = await pool.query(
            `
            UPDATE users
            SET status = 'rejected'
            WHERE id = ?
              AND role = 'owner'
              AND status = 'pending'
            `,
            [id]
        );

        if (result.affectedRows === 0) {

            return res.status(404).json({
                success: false,
                message:
                    "Pending owner not found."
            });
        }

        return res.json({
            success: true,
            message:
                "Owner registration rejected."
        });

    } catch (error) {

        console.error(
            "Reject owner error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to reject owner."
        });
    }
};


/*
=====================================================
DEACTIVATE OWNER
=====================================================
*/

const deactivateOwner = async (req, res) => {
    try {

        const { id } = req.params;

        /*
        Prevent changing admin/player accounts.
        Only an active owner can be deactivated.
        */

        const [result] = await pool.query(
            `
            UPDATE users
            SET status = 'inactive'
            WHERE id = ?
              AND role = 'owner'
              AND status = 'active'
            `,
            [id]
        );

        if (result.affectedRows === 0) {

            return res.status(404).json({
                success: false,
                message:
                    "Active owner not found."
            });
        }

        return res.json({
            success: true,
            message:
                "Owner deactivated successfully."
        });

    } catch (error) {

        console.error(
            "Deactivate owner error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to deactivate owner."
        });
    }
};


/*
=====================================================
ACTIVATE OWNER
=====================================================
*/

const activateOwner = async (req, res) => {
    try {

        const { id } = req.params;

        const [result] = await pool.query(
            `
            UPDATE users
            SET status = 'active'
            WHERE id = ?
              AND role = 'owner'
              AND status = 'inactive'
            `,
            [id]
        );

        if (result.affectedRows === 0) {

            return res.status(404).json({
                success: false,
                message:
                    "Inactive owner not found."
            });
        }

        return res.json({
            success: true,
            message:
                "Owner activated successfully."
        });

    } catch (error) {

        console.error(
            "Activate owner error:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Failed to activate owner."
        });
    }
};


/*
=====================================================
DELETE OWNER
=====================================================
*/

const IDENTIFIER_PATTERN = /^[A-Za-z0-9_]+$/;

const deleteOwner = async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const ownerId = Number(req.params.id);

        if (!Number.isInteger(ownerId) || ownerId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid owner ID."
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [owners] = await connection.query(
            `SELECT id, email
             FROM users
             WHERE id = ?
               AND role = 'owner'
             LIMIT 1
             FOR UPDATE`,
            [ownerId]
        );

        if (owners.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Owner not found."
            });
        }

        const owner = owners[0];

        const deleted = {
            facilities: 0,
            courts: 0,
            reservations: 0,
            open_play_sessions: 0
        };

        // Reservations reference courts with ON DELETE RESTRICT, so everything
        // booked at this owner's courts has to go before the facilities do.
        const [facilityRows] = await connection.query(
            "SELECT id FROM facilities WHERE owner_id = ?",
            [ownerId]
        );
        const facilityIds = facilityRows.map((row) => row.id);

        if (facilityIds.length > 0) {
            const [courtRows] = await connection.query(
                "SELECT id FROM courts WHERE facility_id IN (?)",
                [facilityIds]
            );
            const courtIds = courtRows.map((row) => row.id);

            deleted.facilities = facilityIds.length;
            deleted.courts = courtIds.length;

            if (courtIds.length > 0) {
                const [reservationResult] = await connection.query(
                    "DELETE FROM reservations WHERE court_id IN (?)",
                    [courtIds]
                );
                deleted.reservations = reservationResult.affectedRows;
            }

            const [[sessionCount]] = await connection.query(
                "SELECT COUNT(*) AS total FROM open_play_sessions WHERE facility_id IN (?)",
                [facilityIds]
            );
            deleted.open_play_sessions = Number(sessionCount.total || 0);

            // Courts, operating hours, closures, reviews and open play
            // sessions (with their participants and matches) cascade.
            await connection.query(
                "DELETE FROM facilities WHERE id IN (?)",
                [facilityIds]
            );
        }

        // Identity and business documents the owner submitted.
        await connection.query(
            "DELETE FROM owner_verification_requests WHERE user_id = ? OR email = ?",
            [ownerId, owner.email]
        );

        // Clear any remaining rows that still block the account from being
        // removed (references to users declared RESTRICT / NO ACTION).
        const [blockingKeys] = await connection.query(
            `SELECT k.TABLE_NAME, k.COLUMN_NAME
             FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
             INNER JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
                ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
               AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
               AND r.TABLE_NAME = k.TABLE_NAME
             WHERE k.CONSTRAINT_SCHEMA = DATABASE()
               AND k.REFERENCED_TABLE_NAME = 'users'
               AND k.REFERENCED_COLUMN_NAME = 'id'
               AND r.DELETE_RULE IN ('RESTRICT', 'NO ACTION')`
        );

        for (const key of blockingKeys) {
            if (
                !IDENTIFIER_PATTERN.test(key.TABLE_NAME) ||
                !IDENTIFIER_PATTERN.test(key.COLUMN_NAME)
            ) {
                continue;
            }

            const [result] = await connection.query(
                `DELETE FROM \`${key.TABLE_NAME}\` WHERE \`${key.COLUMN_NAME}\` = ?`,
                [ownerId]
            );

            if (key.TABLE_NAME === "reservations") {
                deleted.reservations += result.affectedRows;
            }
        }

        const [result] = await connection.query(
            "DELETE FROM users WHERE id = ? AND role = 'owner'",
            [ownerId]
        );

        if (result.affectedRows === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Owner could not be deleted."
            });
        }

        await connection.commit();
        transactionStarted = false;

        console.log(
            `Admin ${req.user.id} deleted owner ${ownerId} (${owner.email}) with`,
            deleted
        );

        const parts = [];

        if (deleted.facilities > 0) {
            parts.push(
                `${deleted.facilities} ${deleted.facilities === 1 ? "facility" : "facilities"}`
            );
        }

        if (deleted.courts > 0) {
            parts.push(
                `${deleted.courts} ${deleted.courts === 1 ? "court" : "courts"}`
            );
        }

        if (deleted.reservations > 0) {
            parts.push(
                `${deleted.reservations} ${deleted.reservations === 1 ? "reservation" : "reservations"}`
            );
        }

        return res.json({
            success: true,
            message:
                parts.length > 0
                    ? `Owner deleted along with ${parts.join(", ")}.`
                    : "Owner deleted successfully.",
            deleted
        });
    } catch (error) {
        console.error(
            "Delete owner error:",
            error
        );

        return res.status(500).json({
            success: false,
            message: "Failed to delete owner. Nothing was changed."
        });
    } finally {
        if (connection) {
            if (transactionStarted) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    console.error("Delete owner rollback error:", rollbackError);
                }
            }

            connection.release();
        }
    }
};


module.exports = {

    getPendingOwners,
    getOwnerVerificationDocument,
    getOwnerVerificationDocuments,

    getAllOwners,

    approveOwner,

    rejectOwner,

    deactivateOwner,

    activateOwner,

    deleteOwner

};