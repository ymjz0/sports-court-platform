const pool = require("../config/database");
const {
    getFacilityBlockers,
    getCourtBlockers,
    hasBlockers
} = require("../utils/deletionGuards");

const ENTITY_TYPES = ["facility", "court"];
const MAX_TEXT_LENGTH = 500;
const MIN_REASON_LENGTH = 5;

const cleanText = (value) =>
    typeof value === "string" ? value.trim() : "";

const findEntity = async (db, type, id) => {
    if (type === "facility") {
        const [rows] = await db.query(
            `SELECT id, owner_id, name, status
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [id]
        );

        return rows[0];
    }

    const [rows] = await db.query(
        `SELECT courts.id, facilities.owner_id, courts.name, courts.status
         FROM courts
         INNER JOIN facilities ON facilities.id = courts.facility_id
         WHERE courts.id = ?
         LIMIT 1`,
        [id]
    );

    return rows[0];
};

const getBlockers = (db, type, id) =>
    type === "facility"
        ? getFacilityBlockers(db, id)
        : getCourtBlockers(db, id);

const REQUEST_SELECT = `
    SELECT
        dr.id,
        dr.entity_type,
        dr.entity_id,
        dr.reason,
        dr.status,
        dr.admin_note,
        dr.reviewed_at,
        dr.created_at,
        COALESCE(f.name, c.name) AS entity_name,
        COALESCE(f.name, cf.name) AS facility_name,
        COALESCE(f.status, c.status) AS entity_status,
        owner.id AS owner_id,
        CONCAT(owner.first_name, ' ', owner.last_name) AS owner_name,
        owner.email AS owner_email
    FROM deletion_requests dr
    LEFT JOIN facilities f
        ON dr.entity_type = 'facility' AND f.id = dr.entity_id
    LEFT JOIN courts c
        ON dr.entity_type = 'court' AND c.id = dr.entity_id
    LEFT JOIN facilities cf
        ON cf.id = c.facility_id
    INNER JOIN users owner
        ON owner.id = dr.requested_by
`;

/*
=====================================================
OWNER: REQUEST DELETION OF A FACILITY OR COURT
=====================================================
*/

const createDeletionRequest = async (req, res) => {
    try {
        const entityType = req.body.entity_type;
        const entityId = Number(req.body.entity_id);
        const reason = cleanText(req.body.reason);

        if (!ENTITY_TYPES.includes(entityType)) {
            return res.status(400).json({
                success: false,
                message: "entity_type must be facility or court."
            });
        }

        if (!Number.isInteger(entityId) || entityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid entity ID."
            });
        }

        if (reason.length < MIN_REASON_LENGTH || reason.length > MAX_TEXT_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Give a reason between ${MIN_REASON_LENGTH} and ${MAX_TEXT_LENGTH} characters.`
            });
        }

        const entity = await findEntity(pool, entityType, entityId);

        // Same 404 for missing and foreign entities so other owners' ids are not revealed.
        if (!entity || Number(entity.owner_id) !== Number(req.user.id)) {
            return res.status(404).json({
                success: false,
                message: `${entityType === "facility" ? "Facility" : "Court"} not found.`
            });
        }

        if (entity.status === "inactive") {
            return res.status(409).json({
                success: false,
                message: `This ${entityType} is already deleted.`
            });
        }

        const [result] = await pool.query(
            `INSERT INTO deletion_requests (entity_type, entity_id, requested_by, reason)
             SELECT ?, ?, ?, ?
             FROM DUAL
             WHERE NOT EXISTS (
                 SELECT 1
                 FROM deletion_requests
                 WHERE entity_type = ?
                   AND entity_id = ?
                   AND status = 'pending'
             )`,
            [entityType, entityId, req.user.id, reason, entityType, entityId]
        );

        if (result.affectedRows === 0) {
            return res.status(409).json({
                success: false,
                message: `A deletion request for this ${entityType} is already awaiting admin review.`
            });
        }

        return res.status(201).json({
            success: true,
            message: "Deletion request sent to the admin for review.",
            request_id: result.insertId
        });
    } catch (error) {
        console.error("Create deletion request error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to submit the deletion request."
        });
    }
};

/*
=====================================================
OWNER: LIST MY DELETION REQUESTS
=====================================================
*/

const getMyDeletionRequests = async (req, res) => {
    try {
        const [requests] = await pool.query(
            `${REQUEST_SELECT}
             WHERE dr.requested_by = ?
             ORDER BY dr.created_at DESC
             LIMIT 200`,
            [req.user.id]
        );

        return res.json({
            success: true,
            data: requests
        });
    } catch (error) {
        console.error("Get my deletion requests error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve deletion requests."
        });
    }
};

/*
=====================================================
ADMIN: LIST DELETION REQUESTS
=====================================================
*/

const getDeletionRequests = async (req, res) => {
    try {
        const status = req.query.status || "pending";

        if (!["pending", "approved", "rejected", "all"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status filter."
            });
        }

        const [requests] = await pool.query(
            `${REQUEST_SELECT}
             ${status === "all" ? "" : "WHERE dr.status = ?"}
             ORDER BY dr.created_at ASC
             LIMIT 500`,
            status === "all" ? [] : [status]
        );

        // Tell the admin up front when a pending request cannot be approved yet.
        for (const request of requests) {
            if (request.status !== "pending") {
                continue;
            }

            const blockers = await getBlockers(
                pool,
                request.entity_type,
                request.entity_id
            );

            request.blocked = hasBlockers(blockers);
            request.blocked_reason = request.blocked ? blockers.message : null;
        }

        return res.json({
            success: true,
            data: requests
        });
    } catch (error) {
        console.error("Get deletion requests error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve deletion requests."
        });
    }
};

/*
=====================================================
ADMIN: APPROVE (PERFORMS THE SOFT DELETE)
=====================================================
*/

const approveDeletionRequest = async (req, res) => {
    const requestId = Number(req.params.id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid request ID."
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [requests] = await connection.query(
            "SELECT * FROM deletion_requests WHERE id = ? LIMIT 1 FOR UPDATE",
            [requestId]
        );

        const request = requests[0];

        if (!request) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Deletion request not found."
            });
        }

        if (request.status !== "pending") {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: "This request has already been reviewed."
            });
        }

        const entity = await findEntity(
            connection,
            request.entity_type,
            request.entity_id
        );

        if (entity && entity.status !== "inactive") {
            const blockers = await getBlockers(
                connection,
                request.entity_type,
                request.entity_id
            );

            if (hasBlockers(blockers)) {
                await connection.rollback();

                return res.status(409).json({
                    success: false,
                    message: blockers.message
                });
            }

            await connection.query(
                `UPDATE ${request.entity_type === "facility" ? "facilities" : "courts"}
                 SET status = 'inactive'
                 WHERE id = ?`,
                [request.entity_id]
            );
        }

        await connection.query(
            `UPDATE deletion_requests
             SET status = 'approved',
                 reviewed_by = ?,
                 reviewed_at = NOW(),
                 admin_note = ?
             WHERE id = ?`,
            [
                req.user.id,
                cleanText(req.body?.admin_note).slice(0, MAX_TEXT_LENGTH) || null,
                requestId
            ]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: `The ${request.entity_type} was deleted and the owner's request approved.`
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Deletion approval rollback error:", rollbackError);
            }
        }

        console.error("Approve deletion request error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to approve the deletion request."
        });
    } finally {
        connection?.release();
    }
};

/*
=====================================================
ADMIN: REJECT
=====================================================
*/

const rejectDeletionRequest = async (req, res) => {
    try {
        const requestId = Number(req.params.id);

        if (!Number.isInteger(requestId) || requestId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid request ID."
            });
        }

        const [result] = await pool.query(
            `UPDATE deletion_requests
             SET status = 'rejected',
                 reviewed_by = ?,
                 reviewed_at = NOW(),
                 admin_note = ?
             WHERE id = ?
               AND status = 'pending'`,
            [
                req.user.id,
                cleanText(req.body?.admin_note).slice(0, MAX_TEXT_LENGTH) || null,
                requestId
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Pending deletion request not found."
            });
        }

        return res.json({
            success: true,
            message: "Deletion request rejected."
        });
    } catch (error) {
        console.error("Reject deletion request error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reject the deletion request."
        });
    }
};

module.exports = {
    createDeletionRequest,
    getMyDeletionRequests,
    getDeletionRequests,
    approveDeletionRequest,
    rejectDeletionRequest
};
