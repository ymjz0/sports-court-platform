import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import "./AuthPortal.css";

// Two-step player registration:
//  Step 1 – fill form  → POST /api/auth/player/request-code  → email sent
//  Step 2 – enter code → POST /api/auth/player/verify-code   → account created

function Register() {
    const navigate = useNavigate();

    const [step, setStep] = useState("form"); // "form" | "otp"

    const [form, setForm] = useState({
        first_name:       "",
        last_name:        "",
        email:            "",
        password:         "",
        confirm_password: ""
    });

    const [code,        setCode]        = useState("");
    const [error,       setError]       = useState("");
    const [success,     setSuccess]     = useState("");
    const [loading,     setLoading]     = useState(false);
    const [resendTimer, setResendTimer] = useState(0);

    const handleChange = (e) =>
        setForm({ ...form, [e.target.name]: e.target.value });

    const startResendCountdown = () => {
        setResendTimer(60);
        const id = setInterval(() => {
            setResendTimer((t) => {
                if (t <= 1) { clearInterval(id); return 0; }
                return t - 1;
            });
        }, 1000);
    };

    // ── Step 1: submit form → request OTP ──────────────────────────────────

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        if (form.password !== form.confirm_password) {
            setError("Passwords do not match.");
            return;
        }
        if (form.password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }

        setLoading(true);
        try {
            const { data } = await api.post("/auth/player/request-code", {
                first_name: form.first_name,
                last_name:  form.last_name,
                email:      form.email,
                password:   form.password
            });

            if (!data.success) {
                setError(data.message || "Something went wrong.");
                return;
            }

            setSuccess(data.message);
            setStep("otp");
            startResendCountdown();
        } catch (err) {
            setError(err.response?.data?.message || "Unable to connect to the server.");
        } finally {
            setLoading(false);
        }
    };

    // ── Step 2: submit OTP → verify & create account ───────────────────────

    const handleOtpSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        if (!/^\d{6}$/.test(code.trim())) {
            setError("Enter the 6-digit code sent to your email.");
            return;
        }

        setLoading(true);
        try {
            const { data } = await api.post("/auth/player/verify-code", {
                email: form.email,
                code:  code.trim()
            });

            if (!data.success) {
                setError(data.message || "Verification failed.");
                return;
            }

            // Account created — redirect to login to sign in manually
            setSuccess("Account created! Please sign in with your new account.");
            setTimeout(() => navigate("/login"), 2000);
        } catch (err) {
            setError(err.response?.data?.message || "Unable to connect to the server.");
        } finally {
            setLoading(false);
        }
    };

    // ── Resend ──────────────────────────────────────────────────────────────

    const handleResend = async () => {
        if (resendTimer > 0) return;
        setError("");
        setSuccess("");
        setLoading(true);
        try {
            const { data } = await api.post("/auth/player/request-code", {
                first_name: form.first_name,
                last_name:  form.last_name,
                email:      form.email,
                password:   form.password
            });
            if (!data.success) { setError(data.message); return; }
            setSuccess("A new code was sent to your email.");
            startResendCountdown();
        } catch (err) {
            setError(err.response?.data?.message || "Unable to resend code.");
        } finally {
            setLoading(false);
        }
    };

    // ── Render ──────────────────────────────────────────────────────────────

    return (
        <div className="register-page auth-portal">
            <style>{`
                .register-page,
                .register-page * { box-sizing: border-box; }

                .register-page {
                    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    min-height: 100vh;
                    width: 100%;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    padding: 20px;
                }

                .register-container {
                    position: relative;
                    width: 100%;
                    max-width: 950px;
                    min-height: 600px;
                    background: #ffffff;
                    border-radius: 20px;
                    box-shadow: 0 25px 50px rgba(0,0,0,0.2);
                    overflow: hidden;
                    display: flex;
                }

                .register-form-section {
                    width: 55%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 40px;
                    background: #ffffff;
                    position: relative;
                    z-index: 2;
                }

                .register-form {
                    width: 100%;
                    max-width: 450px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }

                .register-title {
                    font-size: 2.2rem;
                    color: #444;
                    margin: 0 0 8px;
                    font-weight: 700;
                    text-align: center;
                }

                .register-subtitle {
                    color: #777;
                    font-size: 0.95rem;
                    margin: 0 0 20px;
                    text-align: center;
                    line-height: 1.5;
                }

                .register-input-row {
                    width: 100%;
                    display: flex;
                    gap: 12px;
                }

                .register-input-field {
                    width: 100%;
                    background-color: #f0f0f0;
                    margin: 7px 0;
                    height: 52px;
                    border-radius: 52px;
                    display: grid;
                    grid-template-columns: 48px 1fr;
                    align-items: center;
                    padding: 0 10px;
                    transition: 0.3s;
                }

                .register-input-field:focus-within {
                    background-color: #e8e8e8;
                    box-shadow: 0 0 0 2px #667eea;
                }

                .register-input-field span {
                    text-align: center;
                    font-size: 1rem;
                    color: #666;
                }

                .register-input-field input {
                    background: none;
                    outline: none;
                    border: none;
                    width: 100%;
                    height: 100%;
                    font-size: 0.95rem;
                    color: #333;
                }

                .register-input-field input::placeholder { color: #aaa; }

                /* OTP input */
                .otp-input-field {
                    width: 100%;
                    background-color: #f0f0f0;
                    margin: 12px 0;
                    height: 70px;
                    border-radius: 70px;
                    display: grid;
                    grid-template-columns: 56px 1fr;
                    align-items: center;
                    padding: 0 16px;
                    transition: 0.3s;
                }

                .otp-input-field:focus-within {
                    background-color: #e8e8e8;
                    box-shadow: 0 0 0 2px #667eea;
                }

                .otp-input-field span {
                    text-align: center;
                    font-size: 1.3rem;
                    color: #666;
                }

                .otp-input-field input {
                    background: none;
                    outline: none;
                    border: none;
                    width: 100%;
                    height: 100%;
                    font-size: 2.2rem;
                    font-weight: 700;
                    letter-spacing: 12px;
                    color: #667eea;
                    text-align: center;
                }

                .otp-input-field input::placeholder {
                    color: #ccc;
                    letter-spacing: 8px;
                    font-size: 1.6rem;
                }

                .register-message {
                    width: 100%;
                    padding: 11px 14px;
                    margin-bottom: 8px;
                    border-radius: 10px;
                    font-size: 0.9rem;
                    text-align: center;
                }

                .register-error   { background: #fee2e2; color: #b91c1c; }
                .register-success { background: #dcfce7; color: #15803d; }

                .register-button {
                    width: 190px;
                    height: 48px;
                    margin-top: 14px;
                    border: none;
                    border-radius: 48px;
                    background: #667eea;
                    color: #ffffff;
                    font-size: 0.9rem;
                    font-weight: 600;
                    text-transform: uppercase;
                    cursor: pointer;
                    transition: 0.3s;
                }

                .register-button:hover:not(:disabled) {
                    background: #5568d3;
                    transform: translateY(-2px);
                    box-shadow: 0 5px 15px rgba(102,126,234,0.4);
                }

                .register-button:disabled { opacity: 0.7; cursor: not-allowed; }

                .resend-link {
                    margin-top: 12px;
                    font-size: 0.85rem;
                    color: #667eea;
                    cursor: pointer;
                    background: none;
                    border: none;
                    text-decoration: underline;
                    padding: 0;
                }

                .resend-link:disabled { color: #aaa; cursor: default; text-decoration: none; }

                .back-link {
                    margin-top: 8px;
                    font-size: 0.8rem;
                    color: #999;
                    cursor: pointer;
                    background: none;
                    border: none;
                    text-decoration: underline;
                    padding: 0;
                }

                .register-panel {
                    width: 45%;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    text-align: center;
                    padding: 50px 40px;
                    position: relative;
                    overflow: hidden;
                }

                .register-panel::before {
                    content: "";
                    position: absolute;
                    width: 450px; height: 450px;
                    border-radius: 50%;
                    background: rgba(255,255,255,0.08);
                    top: -200px; right: -200px;
                }

                .register-panel::after {
                    content: "";
                    position: absolute;
                    width: 350px; height: 350px;
                    border-radius: 50%;
                    background: rgba(255,255,255,0.06);
                    bottom: -170px; left: -170px;
                }

                .register-panel-content {
                    position: relative;
                    z-index: 2;
                    max-width: 320px;
                }

                .register-panel-title {
                    font-size: 2rem;
                    font-weight: 700;
                    margin: 0 0 15px;
                }

                .register-panel-text {
                    font-size: 0.95rem;
                    line-height: 1.6;
                    margin: 0 0 25px;
                    opacity: 0.95;
                }

                .signin-button {
                    width: 140px;
                    height: 42px;
                    border: 2px solid #ffffff;
                    border-radius: 42px;
                    background: transparent;
                    color: #ffffff;
                    font-size: 0.85rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: 0.3s;
                }

                .signin-button:hover { background: #ffffff; color: #667eea; }

                @media (max-width: 800px) {
                    .register-container { flex-direction: column; min-height: auto; max-width: 600px; }
                    .register-form-section { width: 100%; padding: 35px 25px; }
                    .register-panel { width: 100%; min-height: 260px; padding: 35px 25px; order: 2; }
                    .register-form { max-width: 500px; }
                }

                @media (max-width: 520px) {
                    .register-page { padding: 10px; }
                    .register-container { border-radius: 15px; }
                    .register-form-section { padding: 30px 18px; }
                    .register-input-row { flex-direction: column; gap: 0; }
                    .register-title { font-size: 1.8rem; }
                    .register-panel-title { font-size: 1.6rem; }
                }
            `}</style>

            <div className="register-container">

                {/* ── LEFT: form area ── */}
                <div className="register-form-section">

                    {/* STEP 1 — Registration form */}
                    {step === "form" && (
                        <form className="register-form" onSubmit={handleFormSubmit}>

                            <h1 className="register-title">Create Account</h1>
                            <p className="register-subtitle">Register as a player</p>

                            {error   && <div className="register-message register-error">{error}</div>}
                            {success && <div className="register-message register-success">{success}</div>}

                            <div className="register-input-row">
                                <div className="register-input-field">
                                    <span>👤</span>
                                    <input
                                        type="text"
                                        name="first_name"
                                        placeholder="First name"
                                        value={form.first_name}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                                <div className="register-input-field">
                                    <span>👤</span>
                                    <input
                                        type="text"
                                        name="last_name"
                                        placeholder="Last name"
                                        value={form.last_name}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="register-input-field">
                                <span>📧</span>
                                <input
                                    type="email"
                                    name="email"
                                    placeholder="Email address"
                                    value={form.email}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="register-input-field">
                                <span>🔒</span>
                                <input
                                    type="password"
                                    name="password"
                                    placeholder="Password"
                                    value={form.password}
                                    onChange={handleChange}
                                    required
                                    minLength={6}
                                />
                            </div>

                            <div className="register-input-field">
                                <span>🔒</span>
                                <input
                                    type="password"
                                    name="confirm_password"
                                    placeholder="Confirm password"
                                    value={form.confirm_password}
                                    onChange={handleChange}
                                    required
                                    minLength={6}
                                />
                            </div>

                            <button
                                type="submit"
                                className="register-button"
                                disabled={loading}
                            >
                                {loading ? "Sending code…" : "Register"}
                            </button>

                        </form>
                    )}

                    {/* STEP 2 — OTP verification */}
                    {step === "otp" && (
                        <form className="register-form" onSubmit={handleOtpSubmit}>

                            <h1 className="register-title">Check your email</h1>
                            <p className="register-subtitle">
                                We sent a 6-digit code to<br />
                                <strong>{form.email}</strong>
                            </p>

                            {error   && <div className="register-message register-error">{error}</div>}
                            {success && <div className="register-message register-success">{success}</div>}

                            <div className="otp-input-field">
                                <span>🔑</span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="\d{6}"
                                    maxLength={6}
                                    placeholder="000000"
                                    value={code}
                                    onChange={(e) =>
                                        setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                                    }
                                    autoFocus
                                    required
                                />
                            </div>

                            <button
                                type="submit"
                                className="register-button"
                                disabled={loading}
                            >
                                {loading ? "Verifying…" : "Verify & Sign in"}
                            </button>

                            <button
                                type="button"
                                className="resend-link"
                                onClick={handleResend}
                                disabled={loading || resendTimer > 0}
                            >
                                {resendTimer > 0
                                    ? `Resend code in ${resendTimer}s`
                                    : "Resend code"}
                            </button>

                            <button
                                type="button"
                                className="back-link"
                                onClick={() => {
                                    setStep("form");
                                    setError("");
                                    setSuccess("");
                                    setCode("");
                                }}
                            >
                                ← Back to form
                            </button>

                        </form>
                    )}

                </div>

                {/* ── RIGHT: purple panel ── */}
                <div className="register-panel">
                    <div className="register-panel-content">
                        <h2 className="register-panel-title">Already have an account?</h2>
                        <p className="register-panel-text">
                            Welcome back! Sign in to your account and continue
                            booking sports facilities.
                        </p>
                        <button
                            type="button"
                            className="signin-button"
                            onClick={() => navigate("/login")}
                        >
                            Sign in
                        </button>
                    </div>
                </div>

            </div>
        </div>
    );
}

export default Register;
