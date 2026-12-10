const jwt = require("jsonwebtoken");
const pool = require("../config/database");

const getBearerToken = (req) => {
    const authorizationHeader = req.headers.authorization;

    return authorizationHeader && authorizationHeader.startsWith("Bearer ")
        ? authorizationHeader.slice(7)
        : null;
};

// Returns { user } for a valid active user, { inactive: true } if disabled/pending,
// or { notFound: true } if the account no longer exists.
const resolveActiveUser = async (token) => {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const [users] = await pool.query(
        "SELECT id, email, role, status FROM users WHERE id = ? LIMIT 1",
        [payload.id]
    );

    if (users.length === 0) {
        return { notFound: true };
    }

    if (users[0].status !== "active") {
        return { inactive: true };
    }

    return {
        user: {
            ...payload,
            id: users[0].id,
            email: users[0].email,
            role: users[0].role
        }
    };
};

// Attaches req.user when a valid token for an active user is supplied;
// otherwise continues anonymously.
const optionalAuthenticate = async (req, res, next) => {
    const token = getBearerToken(req);

    if (token && process.env.JWT_SECRET) {
        try {
            const result = await resolveActiveUser(token);

            if (result.user) {
                req.user = result.user;
            }
        } catch (error) {
            // Invalid tokens are treated as anonymous.
        }
    }

    return next();
};

const authenticate = async (req, res, next) => {
    const token = getBearerToken(req);

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication required."
        });
    }

    if (!process.env.JWT_SECRET) {
        console.error("JWT_SECRET is not configured.");

        return res.status(500).json({
            success: false,
            message: "Authentication is not configured."
        });
    }

    let result;

    try {
        result = await resolveActiveUser(token);
    } catch (error) {
        if (error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError") {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired token."
            });
        }

        console.error("Authentication lookup error:", error);

        return res.status(500).json({
            success: false,
            message: "Authentication failed."
        });
    }

    if (result.notFound) {
        return res.status(401).json({
            success: false,
            message: "User account no longer exists."
        });
    }

    if (result.inactive || !result.user) {
        return res.status(403).json({
            success: false,
            message: "Your account is not active."
        });
    }

    req.user = result.user;
    return next();
};

const authorizeRoles = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: "You are not authorized to access this resource."
        });
    }

    return next();
};

const authenticateToken = authenticate;

module.exports = {
    authenticateToken,
    authenticate,
    optionalAuthenticate,
    authorizeRoles
};
