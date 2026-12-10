import React from "react";
import "./PrimaryButton.css";

function PrimaryButton({
    children,
    type = "button",
    variant = "primary", // "primary" | "secondary" | "danger" | "outline"
    size = "md",         // "sm" | "md" | "lg"
    fullWidth = false,
    disabled = false,
    loading = false,
    loadingText,
    onClick,
    className = "",
    style = {},
    ...rest
}) {
    const isDisabled = disabled || loading;

    const baseClass = "app-btn";
    const variantClass = variant ? `app-btn-${variant}` : "app-btn-primary";
    const sizeClass = size && size !== "md" ? `app-btn-${size}` : "";
    const widthClass = fullWidth ? "app-btn-full" : "";
    const loadingClass = loading ? "app-btn-loading" : "";

    const combinedClassName = [
        baseClass,
        variantClass,
        sizeClass,
        widthClass,
        loadingClass,
        className,
    ].filter(Boolean).join(" ");

    return (
        <button
            type={type}
            disabled={isDisabled}
            onClick={onClick}
            className={combinedClassName}
            style={style}
            {...rest}
        >
            {loading ? (loadingText || children) : children}
        </button>
    );
}

export default PrimaryButton;
export { PrimaryButton, PrimaryButton as Button };
