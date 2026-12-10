const pool = require("../config/database");

const findUserByEmail = async (email) => {
    const [rows] = await pool.query(
        "SELECT * FROM users WHERE email = ? LIMIT 1",
        [email]
    );

    return rows[0];
};

const findUserById = async (id) => {
    const [rows] = await pool.query(
        `SELECT id, first_name, last_name, email, phone, avatar_url, role, status
         FROM users
         WHERE id = ?
         LIMIT 1`,
        [id]
    );

    return rows[0];
};

const createUser = async (
    firstName,
    lastName,
    email,
    password,
    phone,
    role = "player",
    status = "active"
) => {
    const [result] = await pool.query(
        `INSERT INTO users
        (first_name, last_name, email, password, phone, role, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            firstName,
            lastName,
            email,
            password,
            phone,
            role,
            status
        ]
    );

    return result.insertId;
};

module.exports = {
    findUserByEmail,
    findUserById,
    createUser
};
