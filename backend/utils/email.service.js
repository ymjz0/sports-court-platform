"use strict";

const nodemailer = require("nodemailer");

// ---------------------------------------------------------------------------
// Build a fresh transporter each call so env changes are always picked up.
// We do NOT cache the singleton – the previous cached version would silently
// use whatever credentials were present at first require() time, which could
// be empty if dotenv hadn't loaded yet.
// ---------------------------------------------------------------------------
const createTransporter = () => {
    const user = (process.env.GMAIL_USER || "").trim();
    const pass = (process.env.GMAIL_APP_PASSWORD || "").trim();

    if (!user || !pass) {
        const err = new Error(
            "Gmail credentials are missing. Set GMAIL_USER and GMAIL_APP_PASSWORD in your .env file."
        );
        err.code = "EMAIL_PROVIDER_NOT_CONFIGURED";
        throw err;
    }

    return nodemailer.createTransport({
        host: "smtp.gmail.com",   // explicit host instead of 'service: gmail'
        port: 465,                 // SSL port – most reliable on Windows
        secure: true,              // true for port 465
        auth: { user, pass },
        tls: {
            // reject self-signed certs (keep true in production)
            rejectUnauthorized: true
        }
    });
};

// ---------------------------------------------------------------------------
// Verify the transporter at startup and log a clear warning if it fails.
// Called once from server.js – does NOT throw so the server still boots.
// ---------------------------------------------------------------------------
const verifyMailer = async () => {
    try {
        const transporter = createTransporter();
        await transporter.verify();
        console.log(
            "[Mailer] ✅ Gmail SMTP connection verified – emails will send."
        );
    } catch (err) {
        console.error(
            "[Mailer] ❌ Gmail SMTP verification failed:",
            err.message
        );
        if (err.code === "EMAIL_PROVIDER_NOT_CONFIGURED") {
            console.error(
                "[Mailer]    → Make sure GMAIL_USER and GMAIL_APP_PASSWORD are set in backend/.env"
            );
        } else {
            console.error(
                "[Mailer]    → Check that 2-Step Verification is ON for the Gmail account"
            );
            console.error(
                "[Mailer]    → Confirm the App Password has no spaces (remove them from .env)"
            );
        }
    }
};

// ---------------------------------------------------------------------------
// Send owner verification code
// ---------------------------------------------------------------------------
const sendOwnerVerificationCode = async (email, code) => {
    const sender = (process.env.GMAIL_USER || "").trim();
    const transporter = createTransporter(); // fresh transporter every time

    await transporter.sendMail({
        from: `"Sports Court Platform" <${sender}>`,
        to: email,
        subject: "Verify your facility owner email",
        text:
            `Your owner registration verification code is: ${code}\n\n` +
            `It expires in 10 minutes. If you did not request this, ignore this email.`,
        html:
            `<div style="font-family:sans-serif;max-width:480px;margin:auto">` +
            `<h2 style="color:#1a56db">Sports Court Platform</h2>` +
            `<p>Your owner registration verification code is:</p>` +
            `<p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#1a56db">${code}</p>` +
            `<p>This code expires in <strong>10 minutes</strong>.</p>` +
            `<p style="color:#6b7280;font-size:12px">If you did not request this, you can safely ignore this email.</p>` +
            `</div>`
    });
};

// ---------------------------------------------------------------------------
// Send player registration verification code
// ---------------------------------------------------------------------------
const sendPlayerVerificationCode = async (email, code) => {
    const sender = (process.env.GMAIL_USER || "").trim();
    const transporter = createTransporter();

    await transporter.sendMail({
        from: `"Sports Court Platform" <${sender}>`,
        to: email,
        subject: "Verify your email – Sports Court Platform",
        text:
            `Your player registration verification code is: ${code}\n\n` +
            `It expires in 10 minutes. If you did not request this, ignore this email.`,
        html:
            `<div style="font-family:sans-serif;max-width:480px;margin:auto">` +
            `<h2 style="color:#667eea">Sports Court Platform</h2>` +
            `<p>Thanks for signing up! Enter this code to verify your email:</p>` +
            `<p style="font-size:36px;font-weight:700;letter-spacing:10px;color:#667eea;margin:24px 0">${code}</p>` +
            `<p>This code expires in <strong>10 minutes</strong>.</p>` +
            `<p style="color:#6b7280;font-size:12px">If you did not create an account, you can safely ignore this email.</p>` +
            `</div>`
    });
};

module.exports = {
    verifyMailer,
    sendOwnerVerificationCode,
    sendPlayerVerificationCode
};
