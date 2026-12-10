// "14:30" or "14:30:00" -> "2:30 PM"
export const formatTime12 = (value, fallback = "") => {
    if (!value) {
        return fallback;
    }

    const match = /^(\d{1,2}):(\d{2})/.exec(String(value));

    if (!match || Number(match[1]) > 23) {
        return String(value);
    }

    const hour = Number(match[1]);

    return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
};

export const formatDateTime12 = (value) => {
    if (!value) {
        return "";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return date.toLocaleString("en-US", {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
    });
};
