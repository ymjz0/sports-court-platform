import "./TimeInput12.css";

// Plain time field that keeps a 24-hour "HH:MM" value. Browsers set to
// US English show it in 12-hour format with AM/PM.
function TimeInput12({
    value = "",
    onChange,
    name,
    id,
    required = false,
    disabled = false,
    className = ""
}) {
    return (
        <input
            type="time"
            id={id}
            name={name}
            className={`time-input-12 ${className}`.trim()}
            value={value || ""}
            onChange={onChange}
            required={required}
            disabled={disabled}
        />
    );
}

export default TimeInput12;
