const express = require("express");
const cors = require("cors");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const pool = require("./config/database");

const sportsRoutes = require("./routes/sports.routes");
const authRoutes = require("./routes/auth.routes");
const facilityRoutes = require("./routes/facility.routes");
const courtRoutes = require("./routes/court.routes");
const operatingHoursRoutes = require("./routes/operating-hours.routes");
const closureRoutes = require("./routes/closure.routes");
const reservationRoutes = require("./routes/reservation.routes");
const reservationApprovalRoutes = require("./routes/reservationApproval.routes");
const ownerRoutes = require("./routes/owner.routes");
const qrRoutes = require("./routes/qr.routes");
const openPlayRoutes = require("./routes/openPlay.routes");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/sports", sportsRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/facilities", facilityRoutes);
app.use("/api/courts", courtRoutes);
app.use("/api/operating-hours", operatingHoursRoutes);
app.use("/api", closureRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api", reservationApprovalRoutes);
app.use("/api/owner", ownerRoutes);
app.use("/api", qrRoutes);
app.use("/api/open-play", openPlayRoutes);

// ==========================================
// TEST SERVER
// ==========================================

app.get("/", (req, res) => {
    res.json({
        message: "Sports Court Platform API is running!"
    });
});


// ==========================================
// TEST DATABASE
// ==========================================

app.get("/api/test-db", async (req, res) => {

    try {

        const [rows] = await pool.query(
            "SELECT 1 AS database_connected"
        );

        res.json({
            success: true,
            message: "Database connected successfully!",
            result: rows
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Database connection failed."
        });

    }

});


// ==========================================
// START SERVER
// ==========================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
