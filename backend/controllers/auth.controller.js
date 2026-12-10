
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
    findUserByEmail,
    findUserById
} = require("../models/user.model");

const JWT_SECRET = process.env.JWT_SECRET;

const login = async (req, res) => {
    const { email, password, loginType } = req.body;

    const normalizedEmail =
        typeof email === "string"
            ? email.trim().toLowerCase()
            : "";

    if (
        !normalizedEmail ||
        typeof password !== "string" ||
        !password
    ) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required."
        });
    }

    // Every login page must identify its portal.
    const allowedLoginTypes = [
        "player",
        "owner",
        "admin"
    ];

    if (
        typeof loginType !== "string" ||
        !allowedLoginTypes.includes(loginType)
    ) {
        return res.status(400).json({
            success: false,
            message: "A valid login portal is required."
        });
    }

    if (!JWT_SECRET) {
        console.error("JWT_SECRET is not configured.");

        return res.status(500).json({
            success: false,
            message: "Login is not configured."
        });
    }

    try {
        const user =
            await findUserByEmail(normalizedEmail);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const passwordMatches =
            await bcrypt.compare(
                password,
                user.password
            );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        // SECURITY: the actual database role must match
        // the login portal selected by the user.
        if (user.role !== loginType) {
            return res.status(403).json({
                success: false,
                message:
                    "This account cannot log in through this portal. Please use the correct login page."
            });
        }

        // Preserve existing account status restrictions.
        if (user.status !== "active") {
            return res.status(403).json({
                success: false,
                message:
                    user.role === "owner" &&
                    user.status === "pending"
                        ? "Your owner account is awaiting admin approval."
                        : "Your account is not active."
            });
        }

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role
            },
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
                avatar_url: user.avatar_url || null,
                role: user.role
            }
        });
    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Login failed."
        });
    }
};

const getMe = async (req, res) => {
    try {
        const user =
            await findUserById(req.user.id);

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
    login,
    getMe
};
