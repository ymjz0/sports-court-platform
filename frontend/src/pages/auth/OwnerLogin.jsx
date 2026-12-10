import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import "./OwnerLogin.css";

function OwnerLogin() {
    const navigate = useNavigate();
    const { login } = useAuth();

    const [form, setForm] = useState({
        email: "",
        password: ""
    });
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const handleChange = (event) => {
        setForm((current) => ({
            ...current,
            [event.target.name]: event.target.value
        }));
    };

    const handleLogin = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const response = await api.post("/auth/login", {
                email: form.email,
                password: form.password,
                loginType: "owner"
            });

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

            if (user.role !== "owner") {
                setError("This account is not registered as a facility owner.");
                return;
            }

            login(token, user);
            navigate("/owner");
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
        <main className="owner-login-page">
            <div className="owner-login-shell">
                <aside className="owner-login-aside">
                    <div className="owner-login-brand">
                        <div className="owner-login-brand-mark" aria-hidden="true">
                            SC
                        </div>
                        <div className="owner-login-brand-copy">
                            <strong>Sports Court</strong>
                            <span>Owner portal</span>
                        </div>
                    </div>

                    <div className="owner-login-aside-content">
                        <span>Facility management</span>
                        <h1>Your facilities, in one place.</h1>
                        <p>
                            Sign in to manage courts, reservation schedules, and
                            player check-ins.
                        </p>
                        <ul className="owner-login-aside-list">
                            <li>Facility operations</li>
                            <li>Reservation schedule</li>
                            <li>Player check-in</li>
                        </ul>
                    </div>

                    <div className="owner-login-aside-footer">
                        Secure sign-in for approved facility owners
                    </div>
                </aside>

                <section className="owner-login-form-section">
                    <form
                        className="owner-login-form"
                        onSubmit={handleLogin}
                        aria-label="Facility owner sign in"
                    >
                        <span className="owner-login-eyebrow">Owner access</span>
                        <h2 className="owner-login-title">Sign in</h2>
                        <p className="owner-login-subtitle">
                            Use the email address associated with your approved owner account.
                        </p>

                        {error && (
                            <div
                                className="owner-login-error"
                                role="alert"
                                aria-live="polite"
                            >
                                {error}
                            </div>
                        )}

                        <div className="owner-login-fields">
                            <label
                                className="owner-login-field"
                                htmlFor="owner-login-email"
                            >
                                Email address
                                <span className="owner-login-input">
                                    <input
                                        id="owner-login-email"
                                        type="email"
                                        name="email"
                                        placeholder="name@example.com"
                                        value={form.email}
                                        onChange={handleChange}
                                        autoComplete="username"
                                        autoCapitalize="none"
                                        spellCheck="false"
                                        required
                                    />
                                </span>
                            </label>

                            <label
                                className="owner-login-field"
                                htmlFor="owner-login-password"
                            >
                                Password
                                <span className="owner-login-input">
                                    <input
                                        id="owner-login-password"
                                        type={showPassword ? "text" : "password"}
                                        name="password"
                                        placeholder="Enter your password"
                                        value={form.password}
                                        onChange={handleChange}
                                        autoComplete="current-password"
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="owner-login-password-toggle"
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                        aria-pressed={showPassword}
                                        aria-controls="owner-login-password"
                                        onClick={() =>
                                            setShowPassword((visible) => !visible)
                                        }
                                    >
                                        {showPassword ? "Hide" : "Show"}
                                    </button>
                                </span>
                            </label>

                            <button
                                type="submit"
                                className="owner-login-btn"
                                disabled={loading}
                                aria-busy={loading}
                            >
                                {loading ? "Signing in..." : "Sign in"}
                            </button>
                        </div>

                        <p className="owner-login-register">
                            New facility owner?
                            <button
                                type="button"
                                className="owner-login-register-btn"
                                onClick={() => navigate("/owner/register")}
                            >
                                Request access
                            </button>
                        </p>
                    </form>
                </section>
            </div>
        </main>
    );
}

export default OwnerLogin;