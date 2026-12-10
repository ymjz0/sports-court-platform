
const mysql = require("mysql2/promise");
console.log("[DB CONFIG CHECK]", {
    host: process.env.DB_HOST || "MISSING",
    port: process.env.DB_PORT || "MISSING",
    database: process.env.DB_NAME || "MISSING",
    userSet: Boolean(process.env.DB_USER),
    passwordSet: Boolean(process.env.DB_PASSWORD)
});
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

module.exports = pool;
