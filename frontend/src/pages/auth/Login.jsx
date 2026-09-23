import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";

function Login() {
    const navigate = useNavigate();
    const { login } = useAuth();

    const [form, setForm] = useState({
        email: "",
        password: ""
    });

    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleChange = (event) => {
        setForm({
            ...form,
            [event.target.name]: event.target.value
        });
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        setError("");
        setLoading(true);

        try {
            const response = await api.post("/auth/login", form);

            const data = response.data;

            if (!data.success) {
                setError(data.message || "Login failed.");
                return;
            }

            const token = data.token || data.data?.token;
            const user = data.user || data.data?.user;

            if (!token) {
                setError("Login succeeded but no token was returned.");
                return;
            }

            login(token, user);

            const role = user?.role;

            if (role === "owner") {
                navigate("/owner");
            } else if (role === "admin") {
                navigate("/admin");
            } else {
                navigate("/player");
            }
        } catch (error) {
            setError(
                error.response?.data?.message ||
                "Unable to connect to the server."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-card">
                <h1>Sports Court Platform</h1>
                <h2>Login</h2>

                {error && (
                    <div className="error-message">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <label htmlFor="email">Email</label>

                    <input
                        type="email"
                        id="email"
                        name="email"
                        value={form.email}
                        onChange={handleChange}
                        required
                    />

                    <label htmlFor="password">Password</label>

                    <input
                        type="password"
                        id="password"
                        name="password"
                        value={form.password}
                        onChange={handleChange}
                        required
                    />

                    <button type="submit" disabled={loading}>
                        {loading ? "Logging in..." : "Login"}
                    </button>
                </form>

                <p>Don't have an account?</p>

                <button
                    type="button"
                    className="secondary-button"
                    onClick={() => navigate("/register")}
                >
                    Register as Player
                </button>
            </div>
        </div>
    );
}

export default Login;