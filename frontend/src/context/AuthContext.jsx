import {
	createContext,
	useContext,
	useEffect,
	useState
} from "react";

import api from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
	const [token, setToken] = useState(() => {
		return localStorage.getItem("token");
	});

	const [user, setUser] = useState(() => {
		const savedUser = localStorage.getItem("user");

		try {
			return savedUser ? JSON.parse(savedUser) : null;
		} catch {
			return null;
		}
	});

	const [isReady, setIsReady] = useState(false);

	const clearSession = () => {
		localStorage.removeItem("token");
		localStorage.removeItem("user");
		setToken(null);
		setUser(null);
	};

	const refreshSession = async () => {
		const savedToken = localStorage.getItem("token");

		if (!savedToken) {
			clearSession();
			setIsReady(true);
			return false;
		}

		try {
			const response = await api.get("/auth/me");
			const loggedInUser = response?.data?.user;

			if (!loggedInUser) {
				clearSession();
				setIsReady(true);
				return false;
			}

			localStorage.setItem("user", JSON.stringify(loggedInUser));
			setUser(loggedInUser);
			setToken(savedToken);
			setIsReady(true);
			return true;
		} catch {
			clearSession();
			setIsReady(true);
			return false;
		}
	};

	useEffect(() => {
		let isMounted = true;

		const hydrateSession = async () => {
			const savedToken = localStorage.getItem("token");

			if (!savedToken) {
				if (isMounted) {
					setIsReady(true);
				}
				return;
			}

			try {
				const response = await api.get("/auth/me");
				const loggedInUser = response?.data?.user;

				if (!loggedInUser && isMounted) {
					clearSession();
					setIsReady(true);
					return;
				}

				if (isMounted) {
					setUser(loggedInUser);
					setToken(savedToken);
					localStorage.setItem("user", JSON.stringify(loggedInUser));
					setIsReady(true);
				}
			} catch {
				if (isMounted) {
					clearSession();
					setIsReady(true);
				}
			}
		};

		hydrateSession();

		return () => {
			isMounted = false;
		};
	}, []);

	const login = (loginToken, loginUser) => {
		localStorage.setItem("token", loginToken);

		if (loginUser) {
			localStorage.setItem("user", JSON.stringify(loginUser));
		}

		setToken(loginToken);
		setUser(loginUser || null);
		setIsReady(true);
	};

	const logout = () => {
		clearSession();
		setIsReady(true);
	};

	// Patch user data in context + localStorage (e.g. after avatar / profile update)
	const updateUser = (userData) => {
		const merged = { ...user, ...userData };
		localStorage.setItem("user", JSON.stringify(merged));
		setUser(merged);
	};

	return (
		<AuthContext.Provider
			value={{
				token,
				user,
				login,
				logout,
				updateUser,
				refreshSession,
				isAuthenticated: Boolean(token),
				isReady
			}}
		>
			{children}
		</AuthContext.Provider>
	);
}

export function useAuth() {
	return useContext(AuthContext);
}
