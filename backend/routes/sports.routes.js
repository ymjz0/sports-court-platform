const express = require("express");
const router = express.Router();

const pool = require("../config/database");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");


// GET ALL SPORTS
router.get("/", async (req, res) => {

    try {

        const [sports] = await pool.query(
            `SELECT id, name, description, status
             FROM sports
             WHERE status = 'active'
             ORDER BY name ASC`
        );

        res.json({
            success: true,
            data: sports
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to retrieve sports."
        });

    }

});

// GET ONE SPORT
router.get("/:id", async (req, res) => {
    try {
        const [sports] = await pool.query(
            `SELECT id, name, description, status
             FROM sports
             WHERE id = ? AND status = 'active'
             LIMIT 1`,
            [req.params.id]
        );

        if (sports.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Sport not found."
            });
        }

        return res.json({ success: true, data: sports[0] });
    } catch (error) {
        console.error("Get sport error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve sport."
        });
    }
});

// CREATE SPORT
router.post("/", authenticate, authorizeRoles("admin"), async (req, res) => {
    try {
        const { name, description, status } = req.body;
        const normalizedName = typeof name === "string" ? name.trim() : "";
        const sportStatus = status || "active";

        if (!normalizedName) {
            return res.status(400).json({
                success: false,
                message: "Sport name is required."
            });
        }

        if (!["active", "inactive"].includes(sportStatus)) {
            return res.status(400).json({
                success: false,
                message: "status must be active or inactive."
            });
        }

        const [existing] = await pool.query(
            "SELECT id FROM sports WHERE name = ? LIMIT 1",
            [normalizedName]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Sport already exists."
            });
        }

        const [result] = await pool.query(
            `INSERT INTO sports (name, description, status)
             VALUES (?, ?, ?)`,
            [normalizedName, description || null, sportStatus]
        );

        return res.status(201).json({
            success: true,
            message: "Sport created successfully.",
            data: {
                id: result.insertId,
                name: normalizedName,
                description: description || null,
                status: sportStatus
            }
        });
    } catch (error) {
        console.error("Create sport error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create sport."
        });
    }
});


module.exports = router;