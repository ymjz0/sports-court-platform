import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import "./AuthPortal.css";

function AdminLogin() {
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

    const handleLogin = async (event) => {
        event.preventDefault();

        setError("");
        setLoading(true);

        try {
            const response = await api.post(
                "/auth/login",
                {
                    email: form.email,
                    password: form.password,
                    loginType: "admin"
                }
            );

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

            if (!user) {
                setError("Login succeeded but user information was not returned.");
                return;
            }

            if (user.role !== "admin") {
                setError("This account is not registered as an administrator.");
                return;
            }

            login(token, user);
            navigate("/admin");
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Unable to connect to the server."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="admin-login-page auth-portal">
            <style>{`
                * { box-sizing: border-box; }

                .admin-login-page {
                    min-height: 100vh;
                    width: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
                }

                .admin-login-container {
                    width: 100%;
                    max-width: 900px;
                    min-height: 560px;
                    display: flex;
                    background: #ffffff;
                    border-radius: 20px;
                    overflow: hidden;
                    box-shadow: 0 25px 50px rgba(15, 23, 42, 0.25);
                }

                .admin-login-form-section {
                    width: 60%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 40px 55px;
                }

                .admin-login-form {
                    width: 100%;
                    max-width: 420px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }

                .admin-login-title {
                    margin: 0 0 8px;
                    color: #1f2937;
                    font-size: 2.2rem;
                    font-weight: 700;
                    text-align: center;
                }

                .admin-login-subtitle {
                    margin: 0 0 20px;
                    color: #667085;
                    font-size: 0.95rem;
                    text-align: center;
                }

                .admin-login-error {
                    width: 100%;
                    padding: 10px 12px;
                    margin-bottom: 8px;
                    border-radius: 9px;
                    background: #fee2e2;
                    color: #b91c1c;
                    font-size: 0.85rem;
                    text-align: center;
                }

                .admin-login-input {
                    width: 100%;
                    height: 52px;
                    margin: 7px 0;
                    padding: 0 10px;
                    display: grid;
                    grid-template-columns: 45px 1fr;
                    align-items: center;
                    background: #f3f4f6;
                    border-radius: 52px;
                    transition: 0.3s;
                }

                .admin-login-input:focus-within {
                    background: #eef2ff;
                    box-shadow: 0 0 0 2px #3b82f6;
                }

                .admin-login-input-icon {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1rem;
                }

                .admin-login-input input {
                    width: 100%;
                    height: 100%;
                    border: none;
                    outline: none;
                    background: transparent;
                    color: #111827;
                    font-size: 0.92rem;
                }

                .admin-login-input input::placeholder {
                    color: #9ca3af;
                }

                .admin-login-btn {
                    width: 170px;
                    height: 48px;
                    margin: 18px 0 0;
                    border: none;
                    border-radius: 48px;
                    background: linear-gradient(135deg, #2563eb 0%, #0f172a 100%);
                    color: #fff;
                    font-size: 0.85rem;
                    font-weight: 600;
                    text-transform: uppercase;
                    cursor: pointer;
                    transition: 0.3s;
                }

                .admin-login-btn:hover:not(:disabled) {
                    transform: translateY(-2px);
                    box-shadow: 0 10px 20px rgba(37, 99, 235, 0.25);
                }

                .admin-login-btn:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }

                .admin-login-panel {
                    width: 40%;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 40px;
                    color: #ffffff;
                    text-align: center;
                    background: linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%);
                }

                .admin-login-panel h3 {
                    margin: 0 0 12px;
                    font-size: 1.5rem;
                    font-weight: 600;
                }

                .admin-login-panel p {
                    margin: 0 0 22px;
                    font-size: 0.9rem;
                    line-height: 1.5;
                }

                @media (max-width: 870px) {
                    .admin-login-container {
                        flex-direction: column;
                        min-height: auto;
                    }

                    .admin-login-form-section {
                        width: 100%;
                        padding: 45px 25px;
                    }

                    .admin-login-panel {
                        width: 100%;
                        min-height: 220px;
                    }
                }

                @media (max-width: 570px) {
                    .admin-login-page {
                        padding: 15px;
                    }

                    .admin-login-form-section {
                        padding: 35px 18px;
                    }

                    .admin-login-title {
                        font-size: 1.8rem;
                    }

                    .admin-login-subtitle {
                        font-size: 0.85rem;
                    }

                    .admin-login-input {
                        height: 50px;
                    }

                    .admin-login-panel {
                        padding: 30px 20px;
                    }
                }
            `}</style>

            <div className="admin-login-container">
                <div className="admin-login-form-section">
                    <form className="admin-login-form" onSubmit={handleLogin}>
                        <h2 className="admin-login-title">Admin Sign in</h2>
                        <p className="admin-login-subtitle">
                            Access the platform management dashboard.
                        </p>

                        {error && <div className="admin-login-error">{error}</div>}

                        <div className="admin-login-input">
                            <span className="admin-login-input-icon">📧</span>
                            <input
                                type="email"
                                name="email"
                                placeholder="Admin email"
                                value={form.email}
                                onChange={handleChange}
                                autoComplete="email"
                                required
                            />
                        </div>

                        <div className="admin-login-input">
                            <span className="admin-login-input-icon">🔒</span>
                            <input
                                type="password"
                                name="password"
                                placeholder="Password"
                                value={form.password}
                                onChange={handleChange}
                                autoComplete="current-password"
                                required
                            />
                        </div>

                        <button type="submit" className="admin-login-btn" disabled={loading}>
                            {loading ? "Logging in..." : "Login"}
                        </button>
                    </form>
                </div>

                <div className="admin-login-panel">
                    <h3>Platform Administrator</h3>
                    <p>
                        Review facility approvals, manage owners, and oversee system activity.
                    </p>
                </div>
            </div>
        </div>
    );
}

export default AdminLogin;
