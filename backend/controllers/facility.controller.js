const pool = require("../config/database");
const {
    getFacilityBlockers,
    hasBlockers
} = require("../utils/deletionGuards");
const {
    isWithinPanay,
    PANAY_ONLY_MESSAGE
} = require("../utils/panay");

const hasValidFileSignature = (file) => {
    const buffer = file?.buffer;
    if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
        return false;
    }

    if (file.mimetype === "application/pdf") {
        return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    }

    if (file.mimetype === "image/jpeg") {
        return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    if (file.mimetype === "image/png") {
        return buffer.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        );
    }

    if (file.mimetype === "image/webp") {
        return (
            buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
            buffer.subarray(8, 12).toString("ascii") === "WEBP"
        );
    }

    return false;
};

const createFacility = async (req, res) => {
    try {
        const {
            name,
            address,
            city,
            description,
            latitude,
            longitude
        } = req.body;

        if (!name || !address || !city) {
            return res.status(400).json({
                success: false,
                message: "Name, address, and city are required."
            });
        }

        /*
        =====================================================
        FACILITY LOCATION IS REQUIRED
        =====================================================
        */

        if (
            latitude === undefined ||
            latitude === null ||
            longitude === undefined ||
            longitude === null
        ) {
            return res.status(400).json({
                success: false,
                message: "Please pin the facility location on the map."
            });
        }

        const numericLatitude = Number(latitude);
        const numericLongitude = Number(longitude);

        if (
            Number.isNaN(numericLatitude) ||
            numericLatitude < -90 ||
            numericLatitude > 90
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid latitude."
            });
        }

        if (
            Number.isNaN(numericLongitude) ||
            numericLongitude < -180 ||
            numericLongitude > 180
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid longitude."
            });
        }

        if (!isWithinPanay(numericLatitude, numericLongitude)) {
            return res.status(400).json({
                success: false,
                message: PANAY_ONLY_MESSAGE
            });
        }

        const proofFile = req.file;
        if (!proofFile) {
            return res.status(400).json({
                success: false,
                message: "Proof of facility document (business permit, ownership title, or lease contract) is required."
            });
        }

        if (!hasValidFileSignature(proofFile)) {
            return res.status(400).json({
                success: false,
                message: "Invalid proof file format. Please upload a genuine PDF, PNG, JPG, or WEBP document."
            });
        }

        const [result] = await pool.query(
            `
            INSERT INTO facilities
            (
                owner_id,
                name,
                address,
                city,
                description,
                latitude,
                longitude,
                status,
                proof_document_name,
                proof_document_type,
                proof_document_data
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
            `,
            [
                req.user.id,
                name.trim(),
                address.trim(),
                city.trim(),
                description ? description.trim() : null,
                numericLatitude,
                numericLongitude,
                proofFile.originalname,
                proofFile.mimetype,
                proofFile.buffer
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Facility created successfully and submitted for admin approval.",
            facility_id: result.insertId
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
            SELECT
                f.id,
                f.name,
                f.address,
                f.city,
                f.description,
                f.latitude,
                f.longitude,
                f.status,
                f.created_at,
                COUNT(DISTINCT CASE WHEN c.status = 'active' THEN c.id END) AS court_count,
                MIN(CASE WHEN c.status = 'active' THEN c.hourly_rate END) AS min_hourly_rate,
                GROUP_CONCAT(
                    DISTINCT CASE WHEN c.status = 'active' THEN s.name END
                    ORDER BY s.name SEPARATOR ', '
                ) AS sport_names,
                (
                    SELECT ROUND(AVG(fr.rating), 1)
                    FROM facility_reviews fr
                    WHERE fr.facility_id = f.id
                ) AS average_rating,
                (
                    SELECT COUNT(*)
                    FROM facility_reviews fr2
                    WHERE fr2.facility_id = f.id
                ) AS review_count
            FROM facilities f
            LEFT JOIN courts c
                ON c.facility_id = f.id
            LEFT JOIN sports s
                ON s.id = c.sport_id
            WHERE f.status = 'active'
        `;

        const params = [];

        if (sport_id) {
            query += `
                AND c.sport_id = ?
                AND c.status = 'active'
            `;

            params.push(sport_id);
        }

        query += `
            GROUP BY
                f.id,
                f.name,
                f.address,
                f.city,
                f.description,
                f.latitude,
                f.longitude,
                f.status,
                f.created_at
            ORDER BY f.name ASC
        `;

        const [facilities] = await pool.query(
            query,
            params
        );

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

const getMyFacilities = async (req, res) => {
    try {
        const [facilities] = await pool.query(
            `
            SELECT
                f.id,
                f.name,
                f.address,
                f.city,
                f.description,
                f.latitude,
                f.longitude,
                f.status,
                f.proof_document_name,
                f.proof_document_type,
                (f.proof_document_data IS NOT NULL) AS has_proof_document,
                f.created_at,

                COUNT(
                    CASE
                        WHEN c.status = 'active'
                        THEN c.id
                    END
                ) AS court_count

            FROM facilities f

            LEFT JOIN courts c
                ON c.facility_id = f.id

            WHERE f.owner_id = ?

            GROUP BY
                f.id,
                f.name,
                f.address,
                f.city,
                f.description,
                f.latitude,
                f.longitude,
                f.status,
                f.proof_document_name,
                f.proof_document_type,
                (f.proof_document_data IS NOT NULL),
                f.created_at

            ORDER BY f.created_at DESC
            `,
            [req.user.id]
        );

        return res.json({
            success: true,
            data: facilities
        });

    } catch (error) {
        console.error("Get my facilities error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your facilities."
        });
    }
};

const getFacilitiesMap = async (req, res) => {
    try {
        const [facilities] = await pool.query(
            `
            SELECT
                f.id,
                f.name,
                f.address,
                f.city,
                f.latitude,
                f.longitude,
                f.status,
                f.owner_id,
                f.proof_document_name,
                f.proof_document_type,
                (f.proof_document_data IS NOT NULL) AS has_proof_document,
                CONCAT(
                    COALESCE(u.first_name, ''),
                    ' ',
                    COALESCE(u.last_name, '')
                ) AS owner_name
            FROM facilities f
            LEFT JOIN users u
                ON u.id = f.owner_id
            ORDER BY f.name ASC
            `
        );

        return res.json({
            success: true,
            data: facilities
        });

    } catch (error) {
        console.error("Get facilities map error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve facility map."
        });
    }
};

const getFacilityById = async (req, res) => {
    try {
        const { id } = req.params;
        const { sport_id } = req.query;

        let query = `
            SELECT
                f.id,
                f.name,
                f.address,
                f.city,
                f.description,
                f.latitude,
                f.longitude,
                f.status,
                f.created_at
            FROM facilities f
            WHERE f.id = ?
              AND (
                  f.status = 'active'
                  OR ? = 'admin'
                  OR (? = 'owner' AND f.owner_id = ?)
              )
        `;

        const params = [
            id,
            req.user?.role || "",
            req.user?.role || "",
            req.user?.id || 0
        ];

        if (sport_id) {
            query += `
                AND EXISTS (
                    SELECT 1
                    FROM courts c
                    WHERE c.facility_id = f.id
                    AND c.sport_id = ?
                    AND c.status = 'active'
                )
            `;

            params.push(sport_id);
        }

        query += ` LIMIT 1`;

        const [facilities] = await pool.query(
            query,
            params
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        return res.json({
            success: true,
            data: facilities[0]
        });

    } catch (error) {
        console.error("Get facility by ID error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve facility."
        });
    }
};

const updateFacility = async (req, res) => {
    try {
        const { id } = req.params;

        const {
            name,
            address,
            city,
            description,
            latitude,
            longitude
        } = req.body;

        const [facilities] = await pool.query(
            `
            SELECT id, owner_id
            FROM facilities
            WHERE id = ?
            LIMIT 1
            `,
            [id]
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        if (
            req.user.role !== "admin" &&
            facilities[0].owner_id !== req.user.id
        ) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to update this facility."
            });
        }

        if (!name || !address || !city) {
            return res.status(400).json({
                success: false,
                message: "Name, address, and city are required."
            });
        }

        /*
        =====================================================
        FACILITY LOCATION IS REQUIRED
        =====================================================
        */

        if (
            latitude === undefined ||
            latitude === null ||
            longitude === undefined ||
            longitude === null
        ) {
            return res.status(400).json({
                success: false,
                message: "Please pin the facility location on the map."
            });
        }

        const numericLatitude = Number(latitude);
        const numericLongitude = Number(longitude);

        if (
            Number.isNaN(numericLatitude) ||
            numericLatitude < -90 ||
            numericLatitude > 90
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid latitude."
            });
        }

        if (
            Number.isNaN(numericLongitude) ||
            numericLongitude < -180 ||
            numericLongitude > 180
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid longitude."
            });
        }

        if (!isWithinPanay(numericLatitude, numericLongitude)) {
            return res.status(400).json({
                success: false,
                message: PANAY_ONLY_MESSAGE
            });
        }

        /*
        =====================================================
        UPDATE FACILITY
        =====================================================
        */

        await pool.query(
            `
            UPDATE facilities
            SET
                name = ?,
                address = ?,
                city = ?,
                description = ?,
                latitude = ?,
                longitude = ?
            WHERE id = ?
            `,
            [
                name,
                address,
                city,
                description || null,
                numericLatitude,
                numericLongitude,
                id
            ]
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

const getFacilityProofDocument = async (req, res) => {
    try {
        const facilityId = Number(req.params.id);

        if (!Number.isInteger(facilityId) || facilityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid facility ID."
            });
        }

        const [facilities] = await pool.query(
            `
            SELECT
                id,
                owner_id,
                name,
                proof_document_name,
                proof_document_type,
                proof_document_data
            FROM facilities
            WHERE id = ?
            LIMIT 1
            `,
            [facilityId]
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        const facility = facilities[0];

        if (req.user.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to view this document."
            });
        }

        if (!facility.proof_document_data || !facility.proof_document_type) {
            return res.status(404).json({
                success: false,
                message: "No proof document was uploaded for this facility."
            });
        }

        const safeFilename = String(facility.proof_document_name || `facility-${facilityId}-proof`)
            .replace(/[\r\n"\\/]/g, "_");

        res.set("Content-Type", facility.proof_document_type);
        res.set("Content-Disposition", `inline; filename="${safeFilename}"`);
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Cache-Control", "private, no-store");
        return res.send(facility.proof_document_data);
    } catch (error) {
        console.error("Get facility proof document error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve facility proof document."
        });
    }
};

const approveFacility = async (req, res) => {
    try {
        const { id } = req.params;

        const [facilityRows] = await pool.query(
            `SELECT id, name, status, proof_document_name, proof_document_data
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [id]
        );

        if (facilityRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        const facility = facilityRows[0];

        if (!facility.proof_document_data) {
            return res.status(400).json({
                success: false,
                message: "Facility cannot be approved without a proof document."
            });
        }

        const [result] = await pool.query(
            `
            UPDATE facilities
            SET status = 'active'
            WHERE id = ?
            `,
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        return res.json({
            success: true,
            message: "Facility approved successfully."
        });

    } catch (error) {
        console.error("Approve facility error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to approve facility."
        });
    }
};

const rejectFacility = async (req, res) => {
    try {
        const { id } = req.params;

        const [facilityRows] = await pool.query(
            `SELECT id, name, status
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [id]
        );

        if (facilityRows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        await pool.query(
            `UPDATE facilities
             SET status = 'rejected'
             WHERE id = ?`,
            [id]
        );

        return res.json({
            success: true,
            message: "Facility has been rejected."
        });
    } catch (error) {
        console.error("Reject facility error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to reject facility."
        });
    }
};


const deleteFacility = async (req, res) => {
    try {
        const facilityId = Number(req.params.id);

        if (!Number.isInteger(facilityId) || facilityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid facility ID."
            });
        }

        const [facilities] = await pool.query(
            "SELECT id, owner_id, status FROM facilities WHERE id = ? LIMIT 1",
            [facilityId]
        );

        const facility = facilities[0];

        // Owners get the same 404 as a missing facility so ids of other owners are not revealed.
        if (
            !facility ||
            (
                req.user.role !== "admin" &&
                Number(facility.owner_id) !== Number(req.user.id)
            )
        ) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        if (facility.status === "inactive") {
            return res.status(409).json({
                success: false,
                message: "This facility is already deleted."
            });
        }

        const blockers = await getFacilityBlockers(pool, facilityId);

        if (hasBlockers(blockers)) {
            return res.status(409).json({
                success: false,
                message: blockers.message
            });
        }

        await pool.query(
            `UPDATE facilities
             SET status = 'inactive'
             WHERE id = ?`,
            [facilityId]
        );

        return res.json({
            success: true,
            message: "Facility deleted successfully. It is no longer visible to players."
        });
    } catch (error) {
        console.error("Delete facility error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete facility."
        });
    }
};

const deactivateFacility = async (req, res) => {
    try {
        const facilityId = Number(req.params.id);

        if (!Number.isInteger(facilityId) || facilityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid facility ID."
            });
        }

        const [facilities] = await pool.query(
            `SELECT id, name, status
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [facilityId]
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        if (facilities[0].status === "inactive") {
            return res.status(409).json({
                success: false,
                message: "This facility is already deactivated."
            });
        }

        const [result] = await pool.query(
            `UPDATE facilities
             SET status = 'inactive'
             WHERE id = ?`,
            [facilityId]
        );

        if (result.affectedRows === 0) {
            return res.status(409).json({
                success: false,
                message: "Facility status was not changed."
            });
        }

        return res.json({
            success: true,
            message: "Facility deactivated successfully.",
            data: {
                facility_id: facilityId,
                status: "inactive"
            }
        });

    } catch (error) {
        console.error("Deactivate facility error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to deactivate facility.",
            error: error.code || "INTERNAL_SERVER_ERROR"
        });
    }
};

const reactivateFacility = async (req, res) => {
    try {
        const facilityId = Number(req.params.id);

        if (!Number.isInteger(facilityId) || facilityId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid facility ID."
            });
        }

        const [facilities] = await pool.query(
            `SELECT id, name, status
             FROM facilities
             WHERE id = ?
             LIMIT 1`,
            [facilityId]
        );

        if (facilities.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Facility not found."
            });
        }

        if (facilities[0].status === "active") {
            return res.status(409).json({
                success: false,
                message: "This facility is already active."
            });
        }

        // Only previously approved facilities can be reactivated.
        if (facilities[0].status !== "inactive") {
            return res.status(409).json({
                success: false,
                message: "Only inactive facilities can be reactivated."
            });
        }

        const [result] = await pool.query(
            `UPDATE facilities
             SET status = 'active'
             WHERE id = ? AND status = 'inactive'`,
            [facilityId]
        );

        if (result.affectedRows === 0) {
            return res.status(409).json({
                success: false,
                message: "Facility status changed. Refresh and try again."
            });
        }

        return res.json({
            success: true,
            message: "Facility reactivated successfully.",
            data: {
                facility_id: facilityId,
                status: "active"
            }
        });

    } catch (error) {
        console.error("Reactivate facility error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reactivate facility.",
            error: error.code || "INTERNAL_SERVER_ERROR"
        });
    }
};


module.exports = {
    createFacility,
    getFacilities,
    getMyFacilities,
    getFacilitiesMap,
    getFacilityById,
    updateFacility,
    getFacilityProofDocument,
    approveFacility,
    rejectFacility,
    deleteFacility,
    deactivateFacility,
    reactivateFacility
};