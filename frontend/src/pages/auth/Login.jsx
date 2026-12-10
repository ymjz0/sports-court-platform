import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import "./AuthPortal.css";

function Login() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { login } = useAuth();

    const [isSignUp, setIsSignUp] = useState(false);
    const [registerStep, setRegisterStep] = useState("form"); // "form" | "otp"

    /* ==============================
       LOGIN FORM
    ============================== */

    const [loginForm, setLoginForm] = useState({
        email: "",
        password: ""
    });

    /* ==============================
       REGISTER FORM
    ============================== */

    const [registerForm, setRegisterForm] = useState({
        first_name:       "",
        last_name:        "",
        email:            "",
        password:         "",
        confirm_password: ""
    });

    const [registerCode,  setRegisterCode]  = useState("");
    const [resendTimer,   setResendTimer]   = useState(0);

    const [loginError, setLoginError] = useState("");
    const [registerError, setRegisterError] = useState("");
    const [registerSuccess, setRegisterSuccess] = useState("");

    const [loginLoading, setLoginLoading] = useState(false);
    const [registerLoading, setRegisterLoading] = useState(false);

    /* ==============================
       LOGIN CHANGE
    ============================== */

    const handleLoginChange = (event) => {
        setLoginForm({
            ...loginForm,
            [event.target.name]: event.target.value
        });
    };

    /* ==============================
       REGISTER CHANGE
    ============================== */

    const handleRegisterChange = (event) => {
        setRegisterForm({
            ...registerForm,
            [event.target.name]: event.target.value
        });
    };

    /* ==============================
       OPEN REGISTER
    ============================== */

    const startResendCountdown = () => {
        setResendTimer(60);
        const id = setInterval(() => {
            setResendTimer((t) => {
                if (t <= 1) { clearInterval(id); return 0; }
                return t - 1;
            });
        }, 1000);
    };

    const openRegister = () => {
        setLoginError("");
        setRegisterError("");
        setRegisterSuccess("");
        setRegisterStep("form");
        setRegisterCode("");
        setIsSignUp(true);
    };

    /* ==============================
       OPEN LOGIN
    ============================== */

    const openLogin = () => {
        setLoginError("");
        setRegisterError("");
        setRegisterSuccess("");
        setRegisterStep("form");
        setRegisterCode("");
        setIsSignUp(false);
    };

    /* ==============================
       LOGIN
    ============================== */

    const handleLogin = async (event) => {
        event.preventDefault();

        setLoginError("");
        setLoginLoading(true);

        try {
            const response = await api.post(
                "/auth/login",
                {
                    ...loginForm,
                    loginType: "player"
                }
            );

            const data = response.data;

            if (!data.success) {
                setLoginError(
                    data.message || "Login failed."
                );
                return;
            }

            const token =
                data.token ||
                data.data?.token;

            const user =
                data.user ||
                data.data?.user;

            if (!token) {
                setLoginError(
                    "Login succeeded but no token was returned."
                );
                return;
            }

            login(token, user);

            const role = user?.role;

            /* ==============================
               RESERVATION REDIRECT
            ============================== */

            const redirect =
                searchParams.get("redirect");

            const courtId =
                searchParams.get("court_id");

            const date =
                searchParams.get("date");

            if (
                role === "player" &&
                redirect &&
                courtId &&
                date
            ) {
                navigate(
                    `/player/reservations/create?court_id=${courtId}&date=${date}`
                );

                return;
            }

            /* ==============================
               ROLE REDIRECT
            ============================== */

            if (role === "owner") {
                navigate("/owner");
            } else if (role === "admin") {
                navigate("/admin");
            } else {
                navigate("/player");
            }

        } catch (error) {
            setLoginError(
                error.response?.data?.message ||
                "Unable to connect to the server."
            );
        } finally {
            setLoginLoading(false);
        }
    };

    /* ==============================
       REGISTER – Step 1: request OTP
    ============================== */

    const handleRegister = async (event) => {
        event.preventDefault();
        setRegisterError("");
        setRegisterSuccess("");

        if (registerForm.password !== registerForm.confirm_password) {
            setRegisterError("Passwords do not match.");
            return;
        }
        if (registerForm.password.length < 6) {
            setRegisterError("Password must be at least 6 characters.");
            return;
        }

        setRegisterLoading(true);
        try {
            const { data } = await api.post("/auth/player/request-code", {
                first_name: registerForm.first_name,
                last_name:  registerForm.last_name,
                email:      registerForm.email,
                password:   registerForm.password
            });

            if (!data.success) {
                setRegisterError(data.message || "Something went wrong.");
                return;
            }

            setRegisterSuccess(data.message);
            setRegisterStep("otp");
            startResendCountdown();
        } catch (error) {
            setRegisterError(
                error.response?.data?.message || "Unable to connect to the server."
            );
        } finally {
            setRegisterLoading(false);
        }
    };

    /* ==============================
       REGISTER – Step 2: verify OTP
    ============================== */

    const handleVerifyOtp = async (event) => {
        event.preventDefault();
        setRegisterError("");
        setRegisterSuccess("");

        if (!/^\d{6}$/.test(registerCode.trim())) {
            setRegisterError("Enter the 6-digit code sent to your email.");
            return;
        }

        setRegisterLoading(true);
        try {
            const { data } = await api.post("/auth/player/verify-code", {
                email: registerForm.email,
                code:  registerCode.trim()
            });

            if (!data.success) {
                setRegisterError(data.message || "Verification failed.");
                return;
            }

            // Account created — show success, slide back to Sign In
            setRegisterSuccess("Account created! Please sign in with your new account.");
            setRegisterCode("");
            setTimeout(() => {
                setRegisterSuccess("");
                setRegisterStep("form");
                setRegisterForm({ first_name: "", last_name: "", email: "", password: "", confirm_password: "" });
                setIsSignUp(false);
            }, 2000);
        } catch (error) {
            setRegisterError(
                error.response?.data?.message || "Unable to connect to the server."
            );
        } finally {
            setRegisterLoading(false);
        }
    };

    /* ==============================
       REGISTER – Resend code
    ============================== */

    const handleResend = async () => {
        if (resendTimer > 0) return;
        setRegisterError("");
        setRegisterSuccess("");
        setRegisterLoading(true);
        try {
            const { data } = await api.post("/auth/player/request-code", {
                first_name: registerForm.first_name,
                last_name:  registerForm.last_name,
                email:      registerForm.email,
                password:   registerForm.password
            });
            if (!data.success) { setRegisterError(data.message); return; }
            setRegisterSuccess("A new code was sent to your email.");
            startResendCountdown();
        } catch (error) {
            setRegisterError(error.response?.data?.message || "Unable to resend code.");
        } finally {
            setRegisterLoading(false);
        }
    };

    return (
        <div className="auth-page auth-portal">

            <style>{`

                /* ========================================
                   GLOBAL
                ======================================== */

                .auth-page,
                .auth-page * {
                    box-sizing: border-box;
                }

                .auth-page {
                    font-family:
                        Inter,
                        -apple-system,
                        BlinkMacSystemFont,
                        "Segoe UI",
                        sans-serif;

                    background: linear-gradient(
                        135deg,
                        #667eea 0%,
                        #764ba2 100%
                    );

                    min-height: 100vh;
                    width: 100%;

                    display: flex;
                    align-items: center;
                    justify-content: center;

                    padding: 20px;
                }

                /* ========================================
                   MAIN CONTAINER
                ======================================== */

                .auth-container {
                    position: relative;

                    width: 100%;
                    max-width: 950px;
                    height: 600px;

                    background: #ffffff;

                    border-radius: 20px;

                    box-shadow:
                        0 25px 50px rgba(
                            0,
                            0,
                            0,
                            0.2
                        );

                    overflow: hidden;
                }

                /* ========================================
                   FORMS CONTAINER
                ======================================== */

                .forms-container {
                    position: absolute;

                    width: 100%;
                    height: 100%;

                    top: 0;
                    left: 0;
                }

                .signin-signup {
                    position: absolute;

                    top: 50%;

                    transform:
                        translate(-50%, -50%);

                    left: 75%;

                    width: 50%;

                    transition:
                        1s 0.7s ease-in-out;

                    display: grid;

                    grid-template-columns: 1fr;

                    z-index: 5;
                }

                /* ========================================
                   FORM
                ======================================== */

                .auth-form {
                    display: flex;

                    align-items: center;

                    justify-content: center;

                    flex-direction: column;

                    padding: 0 45px;

                    transition:
                        all 0.2s 0.7s;

                    overflow: hidden;

                    grid-column: 1 / 2;
                    grid-row: 1 / 2;
                }

                /* ========================================
                   SIGN IN
                ======================================== */

                .signin-form {
                    z-index: 2;
                }

                /* ========================================
                   REGISTER
                ======================================== */

                .signup-form {
                    opacity: 0;

                    z-index: 1;

                    pointer-events: none;
                }

                /* ========================================
                   TITLES
                ======================================== */

                .auth-title {
                    font-size: 2.2rem;

                    color: #444;

                    margin: 0 0 8px;

                    font-weight: 700;

                    text-align: center;
                }

                .auth-subtitle {
                    color: #777;

                    font-size: 0.95rem;

                    margin: 0 0 18px;

                    text-align: center;
                }

                /* ========================================
                   INPUT ROW
                ======================================== */

                .input-row {
                    width: 100%;

                    display: flex;

                    gap: 10px;
                }

                /* ========================================
                   INPUT
                ======================================== */

                .input-field {
                    width: 100%;

                    background-color: #f0f0f0;

                    margin: 7px 0;

                    height: 52px;

                    border-radius: 52px;

                    display: grid;

                    grid-template-columns:
                        45px 1fr;

                    align-items: center;

                    padding: 0 10px;

                    transition: 0.3s;
                }

                .input-field:focus-within {
                    background-color: #e8e8e8;

                    box-shadow:
                        0 0 0 2px #667eea;
                }

                .input-icon {
                    text-align: center;

                    font-size: 1rem;

                    color: #666;
                }

                .input-field input {
                    background: none;

                    outline: none;

                    border: none;

                    width: 100%;

                    height: 100%;

                    font-size: 0.92rem;

                    color: #333;
                }

                .input-field input::placeholder {
                    color: #aaa;
                }

                /* ========================================
                   BUTTON
                ======================================== */

                .auth-btn {
                    width: 160px;

                    height: 48px;

                    background-color: #667eea;

                    border: none;

                    outline: none;

                    border-radius: 48px;

                    color: #fff;

                    text-transform: uppercase;

                    font-weight: 600;

                    margin: 12px 0;

                    cursor: pointer;

                    transition: 0.3s;

                    font-size: 0.85rem;
                }

                .auth-btn:hover:not(:disabled) {
                    background-color: #5568d3;

                    transform:
                        translateY(-2px);

                    box-shadow:
                        0 5px 15px rgba(
                            102,
                            126,
                            234,
                            0.4
                        );
                }

                .auth-btn:disabled {
                    opacity: 0.7;

                    cursor: not-allowed;
                }

                /* ========================================
                   ERROR
                ======================================== */

                .error-message {
                    width: 100%;

                    padding: 9px 12px;

                    margin-bottom: 5px;

                    border-radius: 9px;

                    background: #fee2e2;

                    color: #b91c1c;

                    font-size: 0.85rem;

                    text-align: center;
                }

                /* ========================================
                   SUCCESS
                ======================================== */

                .success-message {
                    width: 100%;

                    padding: 9px 12px;

                    margin-bottom: 5px;

                    border-radius: 9px;

                    background: #dcfce7;

                    color: #15803d;

                    font-size: 0.85rem;

                    text-align: center;
                }

                /* ========================================
                   PANELS
                ======================================== */

                .panels-container {
                    position: absolute;

                    height: 100%;
                    width: 100%;

                    top: 0;
                    left: 0;

                    display: grid;

                    grid-template-columns:
                        repeat(2, 1fr);
                }

                .panel {
                    display: flex;

                    flex-direction: column;

                    align-items: flex-end;

                    justify-content: space-around;

                    text-align: center;

                    z-index: 6;
                }

                /* ========================================
                   LEFT PANEL
                ======================================== */

                                    .left-panel {
                        pointer-events: all;

                        padding:
                            3rem
                            17%
                            2rem
                            12%;
                    }

                /* ========================================
                   RIGHT PANEL
                ======================================== */

                                    .right-panel {
                        pointer-events: none;

                        padding:
                            3rem
                            12%
                            2rem
                            17%;
                    }

                    /* Hide the right panel content initially */
                    .right-panel .panel-content {
                        transform: translateX(800px);
                    }

                /* ========================================
                   PANEL CONTENT
                ======================================== */

                .panel-content {
                    color: #ffffff;

                    transition:
                        transform
                        0.9s
                        ease-in-out;

                    transition-delay: 0.6s;
                }

                .panel h3 {
                    font-weight: 600;

                    line-height: 1;

                    font-size: 1.5rem;

                    margin: 0 0 12px;
                }

                .panel p {
                    font-size: 0.9rem;

                    line-height: 1.5;

                    padding: 0.7rem 0;

                    margin: 0;
                }

                /* ========================================
                   TRANSPARENT BUTTON
                ======================================== */

                .transparent-btn {
                    margin: 0;

                    background: transparent;

                    border:
                        2px solid #ffffff;

                    width: 130px;

                    height: 41px;

                    font-weight: 600;

                    font-size: 0.8rem;
                }

                .transparent-btn:hover {
                    background:
                        rgba(
                            255,
                            255,
                            255,
                            0.12
                        );
                }

                /* ========================================
                   PURPLE SLIDING SHAPE
                ======================================== */

                .auth-container::before {
                    content: "";

                    position: absolute;

                    height: 2000px;

                    width: 2000px;

                    top: -10%;

                    right: 48%;

                    transform:
                        translateY(-50%);

                    background: linear-gradient(
                        -45deg,
                        #667eea 0%,
                        #764ba2 100%
                    );

                    transition:
                        1.8s ease-in-out;

                    border-radius: 50%;

                    z-index: 6;
                }

                /* ========================================
                   REGISTER MODE
                ======================================== */

                .auth-container.sign-up-mode
                    .signin-signup {
                    left: 25%;
                }

                .auth-container.sign-up-mode
                    .signup-form {
                    opacity: 1;

                    z-index: 2;

                    pointer-events: all;
                }

                .auth-container.sign-up-mode
                    .signin-form {
                    opacity: 0;

                    z-index: 1;

                    pointer-events: none;
                }

                .auth-container.sign-up-mode
                    .left-panel
                    .panel-content {
                    transform:
                        translateX(-800px);
                }

                .auth-container.sign-up-mode
                    .right-panel
                    .panel-content {
                    transform:
                        translateX(0);
                }

                .auth-container.sign-up-mode
                    .left-panel {
                    pointer-events: none;
                }

                .auth-container.sign-up-mode
                    .right-panel {
                    pointer-events: all;
                }

                .auth-container.sign-up-mode::before {
                    transform:
                        translate(100%, -50%);

                    right: 52%;
                }

                /* OTP input */
                .otp-field {
                    width: 100%;
                    background-color: #f0f0f0;
                    margin: 10px 0;
                    height: 64px;
                    border-radius: 64px;
                    display: grid;
                    grid-template-columns: 45px 1fr;
                    align-items: center;
                    padding: 0 10px;
                    transition: 0.3s;
                }

                .otp-field:focus-within {
                    background-color: #e8e8e8;
                    box-shadow: 0 0 0 2px #667eea;
                }

                .otp-field input {
                    background: none;
                    outline: none;
                    border: none;
                    width: 100%;
                    height: 100%;
                    font-size: 2rem;
                    font-weight: 700;
                    letter-spacing: 10px;
                    color: #667eea;
                    text-align: center;
                }

                .otp-field input::placeholder {
                    color: #ccc;
                    letter-spacing: 6px;
                    font-size: 1.4rem;
                }

                .resend-btn {
                    background: none;
                    border: none;
                    color: #667eea;
                    font-size: 0.82rem;
                    text-decoration: underline;
                    cursor: pointer;
                    margin-top: 6px;
                    padding: 0;
                }

                .resend-btn:disabled { color: #aaa; cursor: default; text-decoration: none; }

                .back-btn {
                    background: none;
                    border: none;
                    color: #999;
                    font-size: 0.78rem;
                    text-decoration: underline;
                    cursor: pointer;
                    margin-top: 4px;
                    padding: 0;
                }

                /* ========================================
                   MOBILE
                ======================================== */

                @media (max-width: 870px) {

                    .auth-container {
                        min-height: 800px;

                        height: 100vh;
                    }

                    .signin-signup {
                        width: 100%;

                        top: 95%;

                        transform:
                            translate(
                                -50%,
                                -100%
                            );

                        transition:
                            1s 0.8s
                            ease-in-out;
                    }

                    .signin-signup,
                    .auth-container.sign-up-mode
                    .signin-signup {
                        left: 50%;
                    }

                    .panels-container {
                        grid-template-columns: 1fr;

                        grid-template-rows:
                            1fr
                            2fr
                            1fr;
                    }

                    .panel {
                        flex-direction: row;

                        justify-content:
                            space-around;

                        align-items: center;

                        padding:
                            2.5rem 8%;

                        grid-column:
                            1 / 2;
                    }

                    .left-panel {
                        grid-row: 1 / 2;
                    }

                    .right-panel {
                        grid-row: 3 / 4;
                    }

                    .panel-content {
                        padding-right: 15%;

                        transition:
                            transform
                            0.9s
                            ease-in-out;

                        transition-delay: 0.8s;
                    }

                    .panel h3 {
                        font-size: 1.2rem;
                    }

                    .panel p {
                        font-size: 0.75rem;
                    }

                    .transparent-btn {
                        width: 110px;

                        height: 35px;

                        font-size: 0.7rem;
                    }

                    .auth-container::before {
                        width: 1500px;

                        height: 1500px;

                        transform:
                            translateX(-50%);

                        left: 30%;

                        bottom: 68%;

                        right: initial;

                        top: initial;

                        transition:
                            2s ease-in-out;
                    }

                    .auth-container.sign-up-mode::before {
                        transform:
                            translate(
                                -50%,
                                100%
                            );

                        bottom: 32%;

                        right: initial;
                    }

                    .auth-container.sign-up-mode
                        .left-panel
                        .panel-content {
                        transform:
                            translateY(-300px);
                    }

                    .auth-container.sign-up-mode
                        .right-panel
                        .panel-content {
                        transform:
                            translateY(0);
                    }

                    .right-panel
                        .panel-content {
                        transform:
                            translateY(300px);
                    }

                    .auth-container.sign-up-mode
                        .signin-signup {
                        top: 5%;

                        transform:
                            translate(
                                -50%,
                                0
                            );
                    }

                    .auth-form {
                        padding:
                            0 25px;
                    }
                }

                /* ========================================
                   SMALL MOBILE
                ======================================== */

                @media (max-width: 570px) {

                    .auth-form {
                        padding:
                            0 18px;
                    }

                    .input-row {
                        flex-direction: column;

                        gap: 0;
                    }

                    .auth-title {
                        font-size: 1.8rem;
                    }

                    .auth-subtitle {
                        font-size: 0.85rem;
                    }

                    .input-field {
                        height: 50px;
                    }
                }

            `}</style>

            {/* ==========================================
                MAIN CONTAINER
            ========================================== */}

            <div
                className={
                    isSignUp
                        ? "auth-container sign-up-mode"
                        : "auth-container"
                }
            >

                {/* ======================================
                    FORMS
                ====================================== */}

                <div className="forms-container">

                    <div className="signin-signup">

                        {/* ==================================
                            SIGN IN FORM
                        ================================== */}

                        <form
                            className="auth-form signin-form"
                            onSubmit={handleLogin}
                        >

                            <h2 className="auth-title">
                                Sign in
                            </h2>

                            <p className="auth-subtitle">
                                Welcome back! Sign in to continue.
                            </p>

                            {loginError && (
                                <div className="error-message">
                                    {loginError}
                                </div>
                            )}

                            {/* EMAIL */}

                            <div className="input-field">

                                <span className="input-icon">
                                    📧
                                </span>

                                <input
                                    type="email"
                                    name="email"
                                    placeholder="Email"
                                    value={loginForm.email}
                                    onChange={handleLoginChange}
                                    required
                                />

                            </div>

                            {/* PASSWORD */}

                            <div className="input-field">

                                <span className="input-icon">
                                    🔒
                                </span>

                                <input
                                    type="password"
                                    name="password"
                                    placeholder="Password"
                                    value={loginForm.password}
                                    onChange={handleLoginChange}
                                    required
                                />

                            </div>

                            <button
                                type="submit"
                                className="auth-btn"
                                disabled={loginLoading}
                            >
                                {loginLoading
                                    ? "Logging in..."
                                    : "Login"}
                            </button>

                        </form>

                        {/* ==================================
                            REGISTER FORM
                        ================================== */}

                        <form
                            className="auth-form signup-form"
                            onSubmit={registerStep === "form" ? handleRegister : handleVerifyOtp}
                        >

                            {/* ── STEP 1: fill details ── */}
                            {registerStep === "form" && (<>

                                <h2 className="auth-title">
                                    Create Account
                                </h2>

                                <p className="auth-subtitle">
                                    Register as a player
                                </p>

                                {registerError && (
                                    <div className="error-message">
                                        {registerError}
                                    </div>
                                )}

                                {registerSuccess && (
                                    <div className="success-message">
                                        {registerSuccess}
                                    </div>
                                )}

                                {/* FIRST + LAST NAME */}
                                <div className="input-row">
                                    <div className="input-field">
                                        <span className="input-icon">👤</span>
                                        <input
                                            type="text"
                                            name="first_name"
                                            placeholder="First name"
                                            value={registerForm.first_name}
                                            onChange={handleRegisterChange}
                                            required
                                        />
                                    </div>
                                    <div className="input-field">
                                        <span className="input-icon">👤</span>
                                        <input
                                            type="text"
                                            name="last_name"
                                            placeholder="Last name"
                                            value={registerForm.last_name}
                                            onChange={handleRegisterChange}
                                            required
                                        />
                                    </div>
                                </div>

                                {/* EMAIL */}
                                <div className="input-field">
                                    <span className="input-icon">📧</span>
                                    <input
                                        type="email"
                                        name="email"
                                        placeholder="Email address"
                                        value={registerForm.email}
                                        onChange={handleRegisterChange}
                                        required
                                    />
                                </div>

                                {/* PASSWORD */}
                                <div className="input-field">
                                    <span className="input-icon">🔒</span>
                                    <input
                                        type="password"
                                        name="password"
                                        placeholder="Password"
                                        value={registerForm.password}
                                        onChange={handleRegisterChange}
                                        minLength={6}
                                        required
                                    />
                                </div>

                                {/* CONFIRM PASSWORD */}
                                <div className="input-field">
                                    <span className="input-icon">🔒</span>
                                    <input
                                        type="password"
                                        name="confirm_password"
                                        placeholder="Confirm password"
                                        value={registerForm.confirm_password}
                                        onChange={handleRegisterChange}
                                        minLength={6}
                                        required
                                    />
                                </div>

                                <button
                                    type="submit"
                                    className="auth-btn"
                                    disabled={registerLoading}
                                >
                                    {registerLoading ? "Sending code…" : "Register"}
                                </button>

                            </>)}

                            {/* ── STEP 2: enter OTP ── */}
                            {registerStep === "otp" && (<>

                                <h2 className="auth-title">Check email</h2>

                                <p className="auth-subtitle">
                                    6-digit code sent to<br />
                                    <strong>{registerForm.email}</strong>
                                </p>

                                {registerError && (
                                    <div className="error-message">{registerError}</div>
                                )}
                                {registerSuccess && (
                                    <div className="success-message">{registerSuccess}</div>
                                )}

                                <div className="otp-field">
                                    <span className="input-icon">🔑</span>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        placeholder="000000"
                                        value={registerCode}
                                        onChange={(e) =>
                                            setRegisterCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                                        }
                                        autoFocus
                                        required
                                    />
                                </div>

                                <button
                                    type="submit"
                                    className="auth-btn"
                                    disabled={registerLoading}
                                >
                                    {registerLoading ? "Verifying…" : "Verify & Sign in"}
                                </button>

                                <button
                                    type="button"
                                    className="resend-btn"
                                    onClick={handleResend}
                                    disabled={registerLoading || resendTimer > 0}
                                >
                                    {resendTimer > 0 ? `Resend in ${resendTimer}s` : "Resend code"}
                                </button>

                                <button
                                    type="button"
                                    className="back-btn"
                                    onClick={() => { setRegisterStep("form"); setRegisterError(""); setRegisterSuccess(""); setRegisterCode(""); }}
                                >
                                    ← Back
                                </button>

                            </>)}

                        </form>

                    </div>
                </div>

                {/* ======================================
                    PANELS
                ====================================== */}

                <div className="panels-container">

                    {/* ==================================
                        LEFT PANEL
                    ================================== */}

                    <div className="panel left-panel">

                        <div className="panel-content">

                            <h3>
                                New here?
                            </h3>

                            <p>
                                Create your player account
                                and start booking sports
                                facilities.
                            </p>

                            <button
                                type="button"
                                className="auth-btn transparent-btn"
                                onClick={openRegister}
                            >
                                Register
                            </button>

                        </div>

                    </div>

                    {/* ==================================
                        RIGHT PANEL
                    ================================== */}

                    <div className="panel right-panel">

                        <div className="panel-content">

                            <h3>
                                Already have an account?
                            </h3>

                            <p>
                                Welcome back! Sign in to
                                continue booking sports
                                facilities.
                            </p>

                            <button
                                type="button"
                                className="auth-btn transparent-btn"
                                onClick={openLogin}
                            >
                                Sign in
                            </button>

                        </div>

                    </div>

                </div>

            </div>
        </div>
    );
}

export default Login;