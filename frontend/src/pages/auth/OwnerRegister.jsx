import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../services/api";
import "./AuthPortal.css";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ID_TYPES = [
    "Passport",
    "Driver's License",
    "National ID",
    "Voter's ID",
    "Other government-issued ID"
];

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
const DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png";

const REQUIRED_UPLOADS = [
    {
        key: "id_front",
        label: "Government ID (front)",
        hint: "Clear photo of the front of your valid ID. JPG, PNG, or WebP, up to 5 MB.",
        accept: IMAGE_ACCEPT
    },
    {
        key: "id_back",
        label: "Government ID (back)",
        hint: "Clear photo of the back of your ID. JPG, PNG, or WebP, up to 5 MB.",
        accept: IMAGE_ACCEPT
    },
    {
        key: "id_selfie",
        label: "Selfie holding your ID",
        hint: "Your face and the ID must both be clearly visible. JPG, PNG, or WebP, up to 5 MB.",
        accept: IMAGE_ACCEPT
    },
    {
        key: "business_permit",
        label: "Business permit",
        hint: "Valid business permit for your facility. PDF, JPG, or PNG, up to 5 MB.",
        accept: DOCUMENT_ACCEPT
    }
];

const MAX_SUPPORTING_UPLOADS = 2;

function OwnerRegister() {
    const navigate = useNavigate();

    const [form, setForm] = useState({
        first_name: "",
        last_name: "",
        email: "",
        password: "",
        confirm_password: ""
    });

    const [idType, setIdType] = useState("");
    const [documents, setDocuments] = useState({});
    const [supportingDocuments, setSupportingDocuments] = useState([]);
    const [verificationCode, setVerificationCode] = useState("");
    const [step, setStep] = useState("details");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);

    const handleChange = (event) => {
        setForm({
            ...form,
            [event.target.name]: event.target.value
        });
    };

    const handleDocumentChange = (key, event) => {
        const file = event.target.files?.[0] || null;
        setError("");

        if (file && file.size > MAX_FILE_SIZE) {
            event.target.value = "";
            setDocuments((current) => ({ ...current, [key]: null }));
            setError("Each file must be 5 MB or smaller.");
            return;
        }

        setDocuments((current) => ({ ...current, [key]: file }));
    };

    const handleSupportingChange = (event) => {
        const files = Array.from(event.target.files || []);
        setError("");

        if (files.length > MAX_SUPPORTING_UPLOADS) {
            event.target.value = "";
            setSupportingDocuments([]);
            setError(`You can attach at most ${MAX_SUPPORTING_UPLOADS} supporting documents.`);
            return;
        }

        if (files.some((file) => file.size > MAX_FILE_SIZE)) {
            event.target.value = "";
            setSupportingDocuments([]);
            setError("Each file must be 5 MB or smaller.");
            return;
        }

        setSupportingDocuments(files);
    };

    const requestVerificationCode = async (event) => {
        event?.preventDefault();

        setError("");
        setSuccess("");

        if (
            form.password !==
            form.confirm_password
        ) {
            setError(
                "Passwords do not match."
            );
            return;
        }

        if (form.password.length < 8) {
            setError(
                "Password must be at least 8 characters."
            );
            return;
        }

        if (!idType) {
            setError("Select the type of government ID you are submitting.");
            return;
        }

        const missingUpload = REQUIRED_UPLOADS.find(
            ({ key }) => !documents[key]
        );

        if (missingUpload) {
            setError(`Upload your ${missingUpload.label.toLowerCase()}.`);
            return;
        }

        setLoading(true);

        try {
            const formData = new FormData();
            formData.append("first_name", form.first_name);
            formData.append("last_name", form.last_name);
            formData.append("email", form.email);
            formData.append("password", form.password);
            formData.append("id_type", idType);
            REQUIRED_UPLOADS.forEach(({ key }) => {
                formData.append(key, documents[key]);
            });
            supportingDocuments.forEach((file) => {
                formData.append("supporting_documents", file);
            });

            const response = await api.post("/auth/owner/request-code", formData, {
                headers: { "Content-Type": "multipart/form-data" }
            });

            const data = response.data;

            if (!data.success) {
                setError(
                    data.message ||
                    "Registration failed."
                );
                return;
            }

            setStep("verify");
            setVerificationCode("");
            setSuccess(
                data.message ||
                    "Check your email for a verification code."
            );

        } catch (error) {
            setError(
                error.response?.data?.message ||
                "Unable to connect to the server."
            );
        } finally {
            setLoading(false);
        }
    };

    const verifyEmailCode = async (event) => {
        event.preventDefault();
        setError("");
        setSuccess("");
        setLoading(true);

        try {
            const response = await api.post("/auth/owner/verify-code", {
                email: form.email,
                code: verificationCode
            });

            setSuccess(
                response.data?.message ||
                    "Email verified. Your application is awaiting admin review."
            );

            setTimeout(() => navigate("/owner/login"), 2200);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Unable to verify the code. Request a new code and try again."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="owner-auth-page auth-portal">

            <style>{`

                .owner-auth-page,
                .owner-auth-page * {
                    box-sizing: border-box;
                }

                .owner-auth-page {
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

                    display: flex;

                    align-items: center;

                    justify-content: center;

                    padding: 20px;
                }

                .owner-register-container {
                    width: 100%;

                    max-width: 950px;

                    min-height: 600px;

                    background: #ffffff;

                    border-radius: 20px;

                    box-shadow:
                        0 25px 50px rgba(
                            0,
                            0,
                            0,
                            0.2
                        );

                    display: flex;

                    overflow: hidden;

                    position: relative;
                }

                .owner-register-form-section {
                    width: 60%;

                    display: flex;

                    align-items: center;

                    justify-content: center;

                    padding: 35px 55px;
                }

                .owner-register-form {
                    width: 100%;

                    max-width: 500px;
                }

                .owner-register-title {
                    font-size: 2.2rem;

                    color: #444;

                    margin: 0 0 8px;

                    font-weight: 700;

                    text-align: center;
                }

                .owner-register-subtitle {
                    color: #777;

                    font-size: 0.95rem;

                    margin:
                        0 0 18px;

                    text-align: center;
                }

                .owner-register-row {
                    display: flex;

                    gap: 10px;

                    width: 100%;
                }

                .owner-register-input {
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

                .owner-register-input:focus-within {
                    background-color: #e8e8e8;

                    box-shadow:
                        0 0 0 2px #667eea;
                }

                .owner-register-input span {
                    text-align: center;

                    font-size: 1rem;
                }

                .owner-register-input input {
                    background: none;

                    outline: none;

                    border: none;

                    width: 100%;

                    height: 100%;

                    font-size: 0.92rem;
                }

                .owner-register-input input::placeholder {
                    color: #aaa;
                }

                .owner-register-file-field {
                    display: grid;
                    gap: 7px;
                    width: 100%;
                    margin: 8px 0;
                    padding: 12px;
                    border: 1px solid #e1e9e6;
                    border-radius: 12px;
                    background: #fbfdfc;
                    color: #43504c;
                    font-size: 0.8rem;
                    font-weight: 700;
                }

                .owner-register-file-field input[type="file"] {
                    width: 100%;
                    min-width: 0;
                    height: auto;
                    padding: 9px;
                    border: 1px solid #dce8e3;
                    border-radius: 8px;
                    background: #ffffff;
                    color: #596763;
                    font: inherit;
                    font-size: 0.75rem;
                }

                .owner-register-file-field select {
                    width: 100%;
                    padding: 10px;
                    border: 1px solid #dce8e3;
                    border-radius: 8px;
                    background: #ffffff;
                    color: #43504c;
                    font: inherit;
                    font-size: 0.8rem;
                }

                .owner-register-file-field small {
                    color: #71807c;
                    font-size: 0.72rem;
                    font-weight: 400;
                    line-height: 1.4;
                }

                .owner-register-code-input {
                    margin: 0;
                    background: #ffffff;
                }

                .owner-register-verification-card {
                    display: grid;
                    gap: 12px;
                    width: 100%;
                    margin: 8px 0 12px;
                    padding: 18px;
                    border: 1px solid #dce8e3;
                    border-radius: 12px;
                    background: #f7faf9;
                }

                .owner-register-verification-card h3 {
                    margin: 0;
                    color: #15201e;
                    font-size: 1rem;
                    text-align: left;
                }

                .owner-register-verification-card p {
                    margin: 0;
                    color: #71807c;
                    font-size: 0.8rem;
                    line-height: 1.5;
                }

                .owner-register-verification-email {
                    color: #075c4d !important;
                    font-weight: 700;
                    overflow-wrap: anywhere;
                }

                .owner-register-dev-code {
                    display: grid;
                    justify-items: center;
                    gap: 5px;
                    padding: 12px;
                    border: 1px solid #c9eadd;
                    border-radius: 8px;
                    background: #e7f6f1;
                    text-align: center;
                }

                .owner-register-dev-code span {
                    color: #075c4d;
                    font-size: 0.72rem;
                    font-weight: 800;
                    text-transform: uppercase;
                }

                .owner-register-dev-code strong {
                    color: #075c4d;
                    font-size: 1.4rem;
                    letter-spacing: .15em;
                }

                .owner-register-dev-code small {
                    color: #527268;
                    font-size: 0.68rem;
                }

                .owner-register-code-label {
                    display: grid;
                    gap: 7px;
                    color: #43504c;
                    font-size: 0.78rem;
                    font-weight: 700;
                }

                .owner-register-resend {
                    display: block;
                    margin: 0 auto;
                    padding: 8px 10px;
                    border: 0;
                    background: transparent;
                    color: #0e7c66;
                    font: inherit;
                    font-size: 0.8rem;
                    font-weight: 700;
                    cursor: pointer;
                }

                .owner-register-resend:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .owner-register-btn {
                    width: 160px;

                    height: 48px;

                    background-color: #667eea;

                    border: none;

                    border-radius: 48px;

                    color: #fff;

                    text-transform: uppercase;

                    font-weight: 600;

                    margin:
                        12px auto;

                    display: block;

                    cursor: pointer;

                    transition: 0.3s;
                }

                .owner-register-btn:hover:not(:disabled) {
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

                .owner-register-btn:disabled {
                    opacity: 0.7;

                    cursor: not-allowed;
                }

                .owner-register-error,
                .owner-register-success {
                    width: 100%;

                    padding:
                        9px 12px;

                    border-radius: 9px;

                    font-size: 0.85rem;

                    text-align: center;
                }

                .owner-register-error {
                    background: #fee2e2;

                    color: #b91c1c;
                }

                .owner-register-success {
                    background: #dcfce7;

                    color: #15803d;
                }

                /* =====================================
                   PURPLE SIDE
                ===================================== */

                .owner-register-panel {
                    width: 40%;

                    background: linear-gradient(
                        135deg,
                        #667eea 0%,
                        #764ba2 100%
                    );

                    color: white;

                    display: flex;

                    flex-direction: column;

                    align-items: center;

                    justify-content: center;

                    text-align: center;

                    padding: 40px;
                }

                .owner-register-panel h3 {
                    font-size: 1.5rem;

                    margin-bottom: 12px;
                }

                .owner-register-panel p {
                    font-size: 0.9rem;

                    line-height: 1.5;

                    margin-bottom: 20px;
                }

                .owner-panel-login-btn {
                    background: transparent;

                    border:
                        2px solid white;

                    color: white;

                    border-radius: 48px;

                    width: 130px;

                    height: 41px;

                    font-weight: 600;

                    cursor: pointer;

                    transition: 0.3s;
                }

                .owner-panel-login-btn:hover {
                    background:
                        rgba(
                            255,
                            255,
                            255,
                            0.12
                        );
                }

                @media (max-width: 870px) {

                    .owner-register-container {
                        flex-direction: column;

                        min-height: auto;
                    }

                    .owner-register-form-section {
                        width: 100%;

                        padding:
                            40px 25px;
                    }

                    .owner-register-panel {
                        width: 100%;

                        min-height: 220px;
                    }
                }

                @media (max-width: 570px) {

                    .owner-register-form-section {
                        padding:
                            30px 18px;
                    }

                    .owner-register-row {
                        flex-direction: column;

                        gap: 0;
                    }

                    .owner-register-title {
                        font-size: 1.8rem;
                    }

                    .owner-register-subtitle {
                        font-size: 0.85rem;
                    }

                    .owner-register-input {
                        height: 50px;
                    }
                }

            `}</style>

            <div className="owner-register-container">

                {/* ==================================
                    FORM
                ================================== */}

                <div className="owner-register-form-section">

                    <form
                        className="owner-register-form"
                        onSubmit={
                            step === "details"
                                ? requestVerificationCode
                                : verifyEmailCode
                        }
                    >

                        <h2 className="owner-register-title">
                            {step === "details"
                                ? "Verify Owner Account"
                                : "Verify Your Email"}
                        </h2>

                        <p className="owner-register-subtitle">
                            {step === "details"
                                ? "Submit your valid government ID and business permit for admin approval."
                                : `Enter the six-digit code sent to ${form.email}.`}
                        </p>

                        {error && (
                            <div className="owner-register-error">
                                {error}
                            </div>
                        )}

                        {success && (
                            <div className="owner-register-success">
                                {success}
                            </div>
                        )}

                        {step === "details" ? (
                            <>
                                <div className="owner-register-row">

                                    <div className="owner-register-input">

                                        <span>👤</span>

                                        <input
                                            type="text"
                                            name="first_name"
                                            placeholder="First name"
                                            value={form.first_name}
                                            onChange={handleChange}
                                            autoComplete="given-name"
                                            required
                                        />

                                    </div>

                                    <div className="owner-register-input">

                                        <span>👤</span>

                                        <input
                                            type="text"
                                            name="last_name"
                                            placeholder="Last name"
                                            value={form.last_name}
                                            onChange={handleChange}
                                            autoComplete="family-name"
                                            required
                                        />

                                    </div>

                                </div>

                                <div className="owner-register-input">

                                    <span>📧</span>

                                    <input
                                        type="email"
                                        name="email"
                                        placeholder="Gmail address"
                                        value={form.email}
                                        onChange={handleChange}
                                        autoComplete="email"
                                        required
                                    />

                                </div>

                                <div className="owner-register-input">

                                    <span>🔒</span>

                                    <input
                                        type="password"
                                        name="password"
                                        placeholder="Password (8+ characters)"
                                        value={form.password}
                                        onChange={handleChange}
                                        autoComplete="new-password"
                                        minLength={8}
                                        required
                                    />

                                </div>

                                <div className="owner-register-input">

                                    <span>🔒</span>

                                    <input
                                        type="password"
                                        name="confirm_password"
                                        placeholder="Confirm password"
                                        value={form.confirm_password}
                                        onChange={handleChange}
                                        autoComplete="new-password"
                                        minLength={8}
                                        required
                                    />

                                </div>

                                <label className="owner-register-file-field">
                                    Type of government ID
                                    <select
                                        name="id_type"
                                        value={idType}
                                        onChange={(event) => setIdType(event.target.value)}
                                        required
                                    >
                                        <option value="" disabled>
                                            Select ID type
                                        </option>
                                        {ID_TYPES.map((type) => (
                                            <option key={type} value={type}>
                                                {type}
                                            </option>
                                        ))}
                                    </select>
                                    <small>
                                        Your documents are reviewed by an administrator before your account is activated.
                                    </small>
                                </label>

                                {REQUIRED_UPLOADS.map(({ key, label, hint, accept }) => (
                                    <label className="owner-register-file-field" key={key}>
                                        {label}
                                        <input
                                            type="file"
                                            name={key}
                                            accept={accept}
                                            required
                                            onChange={(event) => handleDocumentChange(key, event)}
                                        />
                                        <small>
                                            {hint}
                                            {documents[key] ? ` Selected: ${documents[key].name}` : ""}
                                        </small>
                                    </label>
                                ))}

                                <label className="owner-register-file-field">
                                    Other supporting documents (optional)
                                    <input
                                        type="file"
                                        name="supporting_documents"
                                        accept={DOCUMENT_ACCEPT}
                                        multiple
                                        onChange={handleSupportingChange}
                                    />
                                    <small>
                                        Up to {MAX_SUPPORTING_UPLOADS} files, such as a tax registration or other clearance.
                                        PDF, JPG, or PNG, up to 5 MB each.
                                        {supportingDocuments.length > 0
                                            ? ` Selected: ${supportingDocuments.map((file) => file.name).join(", ")}`
                                            : ""}
                                    </small>
                                </label>
                            </>
                        ) : (
                            <section
                                className="owner-register-verification-card"
                                aria-labelledby="owner-register-verification-title"
                            >
                                <h3 id="owner-register-verification-title">
                                    Check your inbox
                                </h3>
                                <p>
                                    Enter the six-digit code we sent to:
                                </p>
                                <p className="owner-register-verification-email">
                                    {form.email}
                                </p>
                                <label
                                    className="owner-register-code-label"
                                    htmlFor="owner-verification-code"
                                >
                                    Email verification code
                                    <span className="owner-register-input owner-register-code-input">
                                        <input
                                            id="owner-verification-code"
                                            type="text"
                                            name="verification_code"
                                            placeholder="000000"
                                            inputMode="numeric"
                                            pattern="[0-9]{6}"
                                            maxLength={6}
                                            autoComplete="one-time-code"
                                            value={verificationCode}
                                            onChange={(event) =>
                                                setVerificationCode(
                                                    event.target.value
                                                        .replace(/\D/g, "")
                                                        .slice(0, 6)
                                                )
                                            }
                                            required
                                        />
                                    </span>
                                </label>
                                <button
                                    type="button"
                                    className="owner-register-resend"
                                    disabled={loading}
                                    onClick={() => requestVerificationCode()}
                                >
                                    Resend code
                                </button>
                            </section>
                        )}

                        <button
                            type="submit"
                            className="owner-register-btn"
                            disabled={loading}
                        >
                            {loading
                                ? step === "details"
                                    ? "Sending code..."
                                    : "Verifying..."
                                : step === "details"
                                    ? "Send verification code"
                                    : "Verify email"}
                        </button>

                    </form>

                </div>

                {/* ==================================
                    SIDE PANEL
                ================================== */}

                <div className="owner-register-panel">

                    <h3>
                        Already an owner?
                    </h3>

                    <p>
                        Sign in to manage your facilities,
                        courts, reservations, and operating
                        hours.
                    </p>

                    <button
                        type="button"
                        className="owner-panel-login-btn"
                        onClick={() =>
                            navigate("/owner/login")
                        }
                    >
                        Sign In
                    </button>

                </div>

            </div>

        </div>
    );
}

export default OwnerRegister;