import { createContext, useContext, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
	const [token, setToken] = useState(
		() => localStorage.getItem("token")
	);

	const [user, setUser] = useState(() => {
		const savedUser = localStorage.getItem("user");

		try {
			return savedUser ? JSON.parse(savedUser) : null;
		} catch {
			return null;
		}
	});

	const login = (loginToken, loginUser) => {
		localStorage.setItem("token", loginToken);

		if (loginUser) {
			localStorage.setItem("user", JSON.stringify(loginUser));
		}

		setToken(loginToken);
		setUser(loginUser || null);
	};

	const logout = () => {
		localStorage.removeItem("token");
		localStorage.removeItem("user");

		setToken(null);
		setUser(null);
	};

	return (
		<AuthContext.Provider
			value={{
				token,
				user,
				login,
				logout,
				isAuthenticated: Boolean(token)
			}}
		>
			{children}
		</AuthContext.Provider>
	);
}

export function useAuth() {
	return useContext(AuthContext);
}
