const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
    findUserByEmail,
    findUserById,
    createUser
} = require("../models/user.model");

const JWT_SECRET = process.env.JWT_SECRET;

const register = async (req, res) => {
    const { first_name, last_name, email, password, phone, role = "player" } = req.body;
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
        typeof first_name !== "string" ||
        !first_name.trim() ||
        typeof last_name !== "string" ||
        !last_name.trim() ||
        !normalizedEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        typeof password !== "string" ||
        password.length < 6
    ) {
        return res.status(400).json({
            success: false,
            message: "First name, last name, valid email, and a password of at least 6 characters are required."
        });
    }

    if (!["player", "owner"].includes(role)) {
        return res.status(403).json({
            success: false,
            message: "Only player or owner accounts can be registered publicly."
        });
    }

    try {
        const existingUser = await findUserByEmail(normalizedEmail);

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const userId = await createUser(
            first_name.trim(),
            last_name.trim(),
            normalizedEmail,
            hashedPassword,
            phone || null,
            role
        );

        return res.status(201).json({
            success: true,
            message: "Registration successful.",
            user: {
                id: userId,
                first_name: first_name.trim(),
                last_name: last_name.trim(),
                email: normalizedEmail,
                role
            }
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        console.error(error);

        return res.status(500).json({
            success: false,
            message: "Registration failed."
        });
    }
};

const login = async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || typeof password !== "string" || !password) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required."
        });
    }

    try {
        const user = await findUserByEmail(normalizedEmail);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        if (user.status !== "active") {
            return res.status(403).json({
                success: false,
                message: "Your account is not active."
            });
        }

        const passwordMatches = await bcrypt.compare(password, user.password);

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        if (!JWT_SECRET) {
            console.error("JWT_SECRET is not configured.");

            return res.status(500).json({
                success: false,
                message: "Login is not configured."
            });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.json({
            success: true,
            message: "Login successful.",
            token,
            user: {
                id: user.id,
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    } catch (error) {
        console.error(error);

        return res.status(500).json({
            success: false,
            message: "Login failed."
        });
    }
};

const getMe = async (req, res) => {
    try {
        const user = await findUserById(req.user.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        return res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error("Get user error:", error);

        return res.status(500).json({
            success: false,
            message: "Server error."
        });
    }
};

module.exports = {
    register,
    login,
    getMe
};
