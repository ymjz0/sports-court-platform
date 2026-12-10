import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function ProtectedRoute({ children, allowedRoles }) {
	const { user, isAuthenticated, isReady } = useAuth();

	// Wait until AuthContext has finished hydrating from localStorage
	// before making any redirect decision — prevents a flash-redirect
	// to /login right after OTP auto-login sets the token.
	if (!isReady) {
		return null;
	}

	if (!isAuthenticated) {
		const redirectPath = allowedRoles?.includes("admin")
			? "/admin/login"
			: allowedRoles?.includes("owner")
				? "/owner/login"
				: "/login";

		return <Navigate to={redirectPath} replace />;
	}

	if (
		allowedRoles &&
		!allowedRoles.includes(user?.role)
	) {
		return <Navigate to="/unauthorized" replace />;
	}

	return children;
}

export default ProtectedRoute;
