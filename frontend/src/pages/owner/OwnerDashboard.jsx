import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";

import { useAuth } from "../../context/AuthContext";

import TimeInput12 from "../../components/TimeInput12";

import {
    cancelOpenPlaySession,
    createOpenPlaySession,
    getCourtAvailabilityRange,
    getCourtsByFacility,
    getMyFacilities,
    getOwnerOpenPlaySessions,
    getOwnerStats,
    getOwnerReservations,
    getSports,
    verifyOpenPlayParticipantQR,
    verifyReservationQR
} from "../../services/api";

import "./OwnerDashboard.css";

const getDateKey = (value) => {
    if (value instanceof Date) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, "0");
        const day = String(value.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    if (typeof value !== "string") {
        return "";
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value;
    }

    const parsedDate = new Date(value);

    if (Number.isNaN(parsedDate.getTime())) {
        return "";
    }

    const year = parsedDate.getFullYear();
    const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
    const day = String(parsedDate.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
};

const formatDate = (value) => {
    const dateKey = getDateKey(value);

    if (!dateKey) {
        return "";
    }

    const [year, month, day] = dateKey.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
    });
};

const formatTime = (value) => {
    if (!value) {
        return "";
    }

    const [hourValue, minute] = String(value).split(":");
    const hour = Number(hourValue);

    if (Number.isNaN(hour)) {
        return value;
    }

    return `${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
};

const ARCHIVED_STATUSES = ["completed", "cancelled", "rejected"];

const isArchivedReservation = (reservation, now) => {
    if (ARCHIVED_STATUSES.includes(reservation.status)) {
        return true;
    }

    const dateKey = getDateKey(reservation.reservation_date);

    if (!dateKey || !reservation.end_time) {
        return false;
    }

    const end = new Date(
        `${dateKey}T${String(reservation.end_time).slice(0, 8)}`
    );

    return !Number.isNaN(end.getTime()) && end <= now;
};

const getReservationStart = (reservation) =>
    new Date(
        `${getDateKey(reservation.reservation_date)}T${String(
            reservation.start_time || "00:00:00"
        ).slice(0, 8)}`
    ).getTime() || 0;

const fetchOwnerDashboard = async () => {
    const [facilitiesResponse, reservationsResponse, statsResponse, sportsResponse, openPlayResponse] =
        await Promise.all([
            getMyFacilities(),
            getOwnerReservations(),
            getOwnerStats(),
            getSports(),
            getOwnerOpenPlaySessions().catch(() => ({ data: { data: [] } }))
        ]);

    return {
        facilities: facilitiesResponse.data?.data || [],
        reservations: reservationsResponse.data?.data || [],
        stats:
            statsResponse.data?.data ||
            statsResponse.data ||
            null,
        sports: sportsResponse.data?.data || [],
        openPlaySessions: openPlayResponse?.data?.data || []
    };
};

function OwnerDashboard({ initialSection = "overview" }) {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const [facilities, setFacilities] = useState([]);
    const [reservations, setReservations] = useState([]);
    const [openPlaySessions, setOpenPlaySessions] = useState([]);
    const [openPlayFilter, setOpenPlayFilter] = useState("active");
    const [reservationTab, setReservationTab] = useState("active");
    const [historyStatus, setHistoryStatus] = useState("all");
    const [historySearch, setHistorySearch] = useState("");
    const [nowTick, setNowTick] = useState(() => Date.now());

    useEffect(() => {
        const timer = window.setInterval(
            () => setNowTick(Date.now()),
            60_000
        );

        return () => window.clearInterval(timer);
    }, []);
    const [stats, setStats] = useState(null);
    const [sports, setSports] = useState([]);
    const [selectedDate, setSelectedDate] = useState("");
    const [showOpenPlayForm, setShowOpenPlayForm] = useState(false);
    const [openPlayCourts, setOpenPlayCourts] = useState([]);
    const [selectedOpenPlayCourtIds, setSelectedOpenPlayCourtIds] = useState([]);
    const [openPlaySubmitting, setOpenPlaySubmitting] = useState(false);

    // Calendar & availability overlay (copied from PlayerDashboard)
    const [calendarMonth, setCalendarMonth] = useState(() => {
        const today = new Date();
        return new Date(today.getFullYear(), today.getMonth(), 1);
    });
    const [calCourtFilter, setCalCourtFilter] = useState("");
    const [calAvailability, setCalAvailability] = useState({});
    const [calReservedSlots, setCalReservedSlots] = useState({});
    const [hoveredAvailDate, setHoveredAvailDate] = useState("");
    const [calAvailLoading, setCalAvailLoading] = useState(false);
    const [openPlayForm, setOpenPlayForm] = useState({
        facility_id: "",
        sport_id: "",
        title: "",
        description: "",
        session_date: "",
        start_time: "",
        end_time: "",
        max_players: 8
    });

    const activeSection = initialSection;

    const goToSection = (section) => {
        if (section === "overview") navigate("/owner");
        else if (section === "reservations") navigate("/owner/reservations");
        else if (section === "open-play") navigate("/owner/open-play");
    };

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [message, setMessage] =
        useState("");

    useEffect(() => {
        if (!message && !error) return undefined;
        const timer = setTimeout(() => {
            setMessage("");
            setError("");
        }, 5000);
        return () => clearTimeout(timer);
    }, [message, error]);

    const [scannerActive, setScannerActive] = useState(false);
    const [scannerError, setScannerError] = useState("");
    const [checkInResult, setCheckInResult] = useState(null);
    const scannerRef = useRef(null);
    const scanInProgressRef = useRef(false);

    const loadDashboard = useCallback(async () => {
        try {
            const dashboardData = await fetchOwnerDashboard();
            setFacilities(dashboardData.facilities);
            setReservations(dashboardData.reservations);
            setStats(dashboardData.stats);
            setSports(dashboardData.sports);
            setOpenPlaySessions(dashboardData.openPlaySessions);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Unable to load owner dashboard."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;

        const loadInitialDashboard = async () => {
            try {
                const dashboardData = await fetchOwnerDashboard();

                if (!isMounted) {
                    return;
                }

                setFacilities(dashboardData.facilities);
                setReservations(dashboardData.reservations);
                setStats(dashboardData.stats);
                setSports(dashboardData.sports);
                setOpenPlaySessions(dashboardData.openPlaySessions);
            } catch (requestError) {
                if (isMounted) {
                    setError(
                        requestError.response?.data?.message ||
                            "Unable to load owner dashboard."
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        loadInitialDashboard();

        return () => {
            isMounted = false;
        };
    }, [loadDashboard]);

    useEffect(() => {
        if (!scannerActive) {
            return undefined;
        }

        let isActive = true;
        let scanner;

        const startScanner = async () => {
            try {
                scanner = new Html5Qrcode("owner-dashboard-qr-reader");
                scannerRef.current = scanner;

                await scanner.start(
                    { facingMode: "environment" },
                    {
                        fps: 10,
                        qrbox: { width: 240, height: 240 },
                        aspectRatio: 1
                    },
                    async (decodedText) => {
                        if (!isActive || scanInProgressRef.current) {
                            return;
                        }

                        scanInProgressRef.current = true;

                        try {
                            if (scanner.isScanning) {
                                await scanner.stop();
                            }
                            await scanner.clear();
                            scannerRef.current = null;
                            setScannerActive(false);

                            let payload;
                            try {
                                payload = JSON.parse(decodedText);
                            } catch {
                                payload = null;
                            }

                            const qrToken = payload?.qr_token || decodedText;
                            if (typeof qrToken !== "string" || !qrToken.trim()) {
                                throw new Error("This QR code is not a valid reservation code.");
                            }

                            const isOpenPlay = payload?.type === "open_play";
                            const response = isOpenPlay
                                ? await verifyOpenPlayParticipantQR(qrToken.trim())
                                : await verifyReservationQR(qrToken.trim());
                            setCheckInResult({
                                ...response.data?.data,
                                check_in_type: isOpenPlay
                                    ? "Open Play"
                                    : "Reservation"
                            });
                            setMessage(
                                response.data?.message ||
                                    "Reservation check-in completed."
                            );
                            await loadDashboard();
                        } catch (requestError) {
                            setScannerError(
                                requestError.response?.data?.message ||
                                    requestError.message ||
                                    "Unable to verify this QR code."
                            );
                        } finally {
                            scanInProgressRef.current = false;
                        }
                    },
                    () => {}
                );
            } catch {
                scannerRef.current = null;

                if (isActive) {
                    setScannerError(
                        "Unable to access the camera. Check camera permission and try again."
                    );
                    setScannerActive(false);
                }
            }
        };

        const startTimer = window.setTimeout(startScanner, 100);

        return () => {
            isActive = false;
            window.clearTimeout(startTimer);

            const activeScanner = scannerRef.current;
            scannerRef.current = null;

            if (activeScanner) {
                const stopScanner = async () => {
                    try {
                        if (activeScanner.isScanning) {
                            await activeScanner.stop();
                        }
                        await activeScanner.clear();
                    } catch {
                        // The scanner may already be stopped after a successful decode.
                    }
                };

                stopScanner();
            }
        };
    }, [loadDashboard, scannerActive]);

    const activeReservations = useMemo(
        () =>
            reservations.filter(
                (reservation) =>
                    !["completed", "cancelled", "rejected"].includes(
                        reservation.status
                    )
            ),
        [reservations]
    );

    const upcomingReservations = useMemo(() => {
        const todayKey = getDateKey(new Date());
        const now = new Date();

        return activeReservations.filter(
            (reservation) => {
                const dateKey = getDateKey(
                    reservation.reservation_date
                );

                if (dateKey > todayKey) {
                    return true;
                }

                if (dateKey < todayKey || !reservation.start_time) {
                    return false;
                }

                return new Date(
                    `${dateKey}T${reservation.start_time}`
                ) >= now;
            }
        );
    }, [activeReservations]);

    const todayReservations = useMemo(() => {
        const todayKey = getDateKey(new Date());

        return activeReservations.filter(
            (reservation) =>
                getDateKey(reservation.reservation_date) === todayKey
        );
    }, [activeReservations]);

    const approvedReservations = useMemo(
        () =>
            reservations.filter(
                (reservation) => reservation.status === "approved"
            ),
        [reservations]
    );

    const activeOpenPlaySessions = useMemo(
        () =>
            openPlaySessions.filter((s) =>
                ["scheduled", "open", "full"].includes(s.status)
            ),
        [openPlaySessions]
    );

    const visibleOpenPlaySessions = useMemo(() => {
        if (openPlayFilter === "active") {
            return activeOpenPlaySessions;
        }
        if (openPlayFilter === "past") {
            return openPlaySessions.filter((s) =>
                ["completed", "cancelled"].includes(s.status)
            );
        }
        return openPlaySessions;
    }, [openPlaySessions, activeOpenPlaySessions, openPlayFilter]);

    const availableOpenPlayCourts = useMemo(
        () =>
            openPlayCourts.filter(
                (court) =>
                    court.status === "active" &&
                    (!openPlayForm.sport_id ||
                        String(court.sport_id) ===
                            String(openPlayForm.sport_id))
            ),
        [openPlayCourts, openPlayForm.sport_id]
    );

    const calendarDays = useMemo(() => {
        const year = calendarMonth.getFullYear();
        const month = calendarMonth.getMonth();
        const firstDayOfWeek = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = [];

        for (let i = 0; i < firstDayOfWeek; i += 1) {
            cells.push(null);
        }

        for (let day = 1; day <= daysInMonth; day += 1) {
            cells.push(new Date(year, month, day));
        }

        return cells;
    }, [calendarMonth]);

    const currentReservations = useMemo(
        () =>
            reservations.filter(
                (reservation) =>
                    !isArchivedReservation(reservation, new Date(nowTick))
            ),
        [reservations, nowTick]
    );

    const archivedReservations = useMemo(
        () =>
            reservations
                .filter((reservation) =>
                    isArchivedReservation(reservation, new Date(nowTick))
                )
                .sort(
                    (a, b) =>
                        getReservationStart(b) - getReservationStart(a)
                ),
        [reservations, nowTick]
    );

    const filteredArchivedReservations = useMemo(() => {
        const term = historySearch.trim().toLowerCase();

        return archivedReservations.filter((reservation) => {
            if (
                historyStatus !== "all" &&
                reservation.status !== historyStatus
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return [
                reservation.player_first_name,
                reservation.player_last_name,
                reservation.player_email,
                reservation.facility_name,
                reservation.court_name,
                reservation.sport_name
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(term);
        });
    }, [archivedReservations, historyStatus, historySearch]);

    const reservedDateCounts = useMemo(() => {
        const counts = new Map();
        const source =
            reservationTab === "history"
                ? archivedReservations.filter(
                      (r) => !["cancelled", "rejected"].includes(r.status)
                  )
                : currentReservations;
        for (const r of source) {
            const dk = getDateKey(r.reservation_date);
            if (dk) counts.set(dk, (counts.get(dk) || 0) + 1);
        }
        if (reservationTab !== "history") {
            for (const s of activeOpenPlaySessions) {
                const dk = getDateKey(s.session_date);
                if (dk) counts.set(dk, (counts.get(dk) || 0) + 1);
            }
        }
        return counts;
    }, [
        reservationTab,
        archivedReservations,
        currentReservations,
        activeOpenPlaySessions
    ]);

    const visibleReservations = useMemo(() => {
        const source =
            reservationTab === "history"
                ? filteredArchivedReservations
                : currentReservations;

        if (!selectedDate) {
            return source;
        }

        return source.filter(
            (reservation) =>
                getDateKey(reservation.reservation_date) === selectedDate
        );
    }, [
        reservationTab,
        filteredArchivedReservations,
        currentReservations,
        selectedDate
    ]);

    // Load court availability & reserved slots for the selected month
    useEffect(() => {
        const load = async () => {
            if (!calCourtFilter) {
                setCalAvailability({});
                setCalReservedSlots({});
                return;
            }
            setCalAvailLoading(true);
            try {
                const year = calendarMonth.getFullYear();
                const month = calendarMonth.getMonth();
                const start = `${year}-${String(month + 1).padStart(2, "0")}-01`;
                const lastDay = new Date(year, month + 1, 0).getDate();
                const end = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
                const res = await getCourtAvailabilityRange(calCourtFilter, start, end);
                if (res.data.success) {
                    setCalAvailability(res.data.data || {});
                    setCalReservedSlots(res.data.reserved_slots || {});
                }
            } catch {
                setCalAvailability({});
                setCalReservedSlots({});
            } finally {
                setCalAvailLoading(false);
            }
        };
        load();
    }, [calCourtFilter, calendarMonth]);

    const openCreateOpenPlay = () => {
        setError("");
        setMessage("");
        setOpenPlayCourts([]);
        setSelectedOpenPlayCourtIds([]);
        setOpenPlayForm({
            facility_id: "",
            sport_id: "",
            title: "",
            description: "",
            session_date: "",
            start_time: "",
            end_time: "",
            max_players: 8
        });
        setShowOpenPlayForm(true);
    };

    const closeOpenPlayForm = () => {
        setShowOpenPlayForm(false);
        setError("");
    };

    const handleOpenPlayFacilityChange = async (facilityId) => {
        setOpenPlayForm((current) => ({
            ...current,
            facility_id: facilityId,
            sport_id: ""
        }));
        setSelectedOpenPlayCourtIds([]);
        setOpenPlayCourts([]);

        if (!facilityId) {
            return;
        }

        try {
            const response = await getCourtsByFacility(facilityId);
            setOpenPlayCourts(response.data?.data || []);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Unable to load courts for this facility."
            );
        }
    };

    const submitOpenPlay = async (event) => {
        event.preventDefault();
        setError("");
        setMessage("");

        if (selectedOpenPlayCourtIds.length === 0) {
            setError("Select at least one court for the session.");
            return;
        }

        setOpenPlaySubmitting(true);

        try {
            const response = await createOpenPlaySession({
                ...openPlayForm,
                facility_id: Number(openPlayForm.facility_id),
                sport_id: Number(openPlayForm.sport_id),
                court_ids: selectedOpenPlayCourtIds.map(Number),
                max_players: Number(openPlayForm.max_players)
            });

            setMessage(
                response.data?.message ||
                    "Open Play session created successfully."
            );
            setShowOpenPlayForm(false);
            await loadDashboard();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Unable to create Open Play session."
            );
        } finally {
            setOpenPlaySubmitting(false);
        }
    };

    const handleCancelOpenPlay = async (sessionId, title) => {
        setError("");
        setMessage("");

        try {
            const response = await cancelOpenPlaySession(sessionId);
            setMessage(
                response.data?.message ||
                    `Open Play session "${title}" cancelled successfully.`
            );
            await loadDashboard();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Unable to cancel Open Play session."
            );
        }
    };

    const handleLogout = () => {
        logout();
        navigate("/owner/login");
    };

    const startDashboardScanner = () => {
        setScannerError("");
        setMessage("");
        setCheckInResult(null);
        scanInProgressRef.current = false;
        setScannerActive(true);
    };

    const renderStatus = (status) => {
        const label =
            status
                ? status.charAt(0).toUpperCase() +
                  status.slice(1)
                : "Unknown";

        return (
            <span
                className={`status-badge status-${status}`}
            >
                {label}
            </span>
        );
    };

    const reservationsPanel = () => {
        // Collect unique courts from both facilities and reservations for the filter dropdown
        const courtMap = new Map();
        for (const f of facilities) {
            for (const c of f.courts || []) {
                courtMap.set(String(c.id), {
                    id: c.id,
                    name: c.name,
                    facility: f.name
                });
            }
        }
        for (const r of reservations) {
            if (r.court_id && !courtMap.has(String(r.court_id))) {
                courtMap.set(String(r.court_id), {
                    id: r.court_id,
                    name: r.court_name,
                    facility: r.facility_name
                });
            }
        }
        const filterCourts = [...courtMap.values()];

        return (
        <section className="owner-panel owner-reservations-panel">
            <div className="owner-reservation-panel-heading">
                <div
                    className="owner-openplay-filter-tabs owner-reservation-tabs"
                    role="tablist"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={reservationTab === "active"}
                        className={`owner-openplay-filter-tab${reservationTab === "active" ? " active" : ""}`}
                        onClick={() => setReservationTab("active")}
                    >
                        Active <b>{currentReservations.length}</b>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={reservationTab === "history"}
                        className={`owner-openplay-filter-tab${reservationTab === "history" ? " active" : ""}`}
                        onClick={() => setReservationTab("history")}
                    >
                        History <b>{archivedReservations.length}</b>
                    </button>
                </div>

                {selectedDate && (
                    <button
                        type="button"
                        className="owner-clear-date"
                        onClick={() => setSelectedDate("")}
                    >
                        Clear date filter
                    </button>
                )}
            </div>

            <div className="owner-reservations-layout">
            {/* Left column: Booking Schedule + Calendar */}
            <div className="owner-calendar-column">
                <div className="owner-reservation-list-heading">
                    <div>
                        <span>BOOKING SCHEDULE</span>
                        <h3>Calendar</h3>
                    </div>
                </div>

                {/* Player-style Calendar Panel */}
                <div className="owner-calendar-panel" aria-label="Reservation calendar">
                    <div className="owner-calendar-heading">
                        <h2>Schedule</h2>

                    <div className="owner-calendar-month-controls">
                        <button
                            type="button"
                            aria-label="Previous month"
                            onClick={() =>
                                setCalendarMonth(
                                    (current) =>
                                        new Date(
                                            current.getFullYear(),
                                            current.getMonth() - 1,
                                            1
                                        )
                                )
                            }
                        >
                            ‹
                        </button>

                        <strong>
                            {calendarMonth.toLocaleDateString("en-US", {
                                month: "long",
                                year: "numeric"
                            })}
                        </strong>

                        <button
                            type="button"
                            aria-label="Next month"
                            onClick={() =>
                                setCalendarMonth(
                                    (current) =>
                                        new Date(
                                            current.getFullYear(),
                                            current.getMonth() + 1,
                                            1
                                        )
                                )
                            }
                        >
                            ›
                        </button>
                    </div>
                </div>

                <div className="owner-calendar-grid">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => (
                        <span className="owner-calendar-weekday" key={weekday}>
                            {weekday}
                        </span>
                    ))}

                    {calendarDays.map((day, index) => {
                        if (!day) {
                            return (
                                <span
                                    className="owner-calendar-blank"
                                    key={`blank-${index}`}
                                    aria-hidden="true"
                                />
                            );
                        }

                        const dateKey = getDateKey(day);
                        const reservationCount = reservedDateCounts.get(dateKey) || 0;
                        const todayKey = getDateKey(new Date());
                        const isToday = dateKey === todayKey;
                        const isSelected = dateKey === selectedDate;
                        const avail = calAvailability[dateKey];

                        const availBorderMap = {
                            available:    "#28a745",
                            partial:      "#ffc107",
                            fully_booked: "#dc3545",
                            closed:       "#adb5bd"
                        };
                        const availLabelMap = {
                            available:    "Available",
                            partial:      "Some slots left",
                            fully_booked: "Fully booked",
                            closed:       "Closed"
                        };
                        const availBorder = availBorderMap[avail];
                        const availTitle = avail
                            ? `${availLabelMap[avail]}${reservationCount ? ` · ${reservationCount} booking${reservationCount > 1 ? "s" : ""}` : ""}`
                            : reservationCount
                                ? `${reservationCount} booking${reservationCount === 1 ? "" : "s"}`
                                : undefined;

                        const hoveredSlots = calReservedSlots[dateKey] || [];
                        const showHoverCard = hoveredAvailDate === dateKey && hoveredSlots.length > 0;
                        const colIndex = index % 7;
                        const alignClass = colIndex <= 1 ? " align-left" : colIndex >= 5 ? " align-right" : "";

                        return (
                            <button
                                type="button"
                                className={`owner-calendar-day${reservationCount ? " has-reservation" : ""}${isSelected ? " selected" : ""}${isToday ? " today" : ""}`}
                                key={dateKey}
                                style={
                                    availBorder && !isSelected
                                        ? { outline: `2px solid ${availBorder}`, outlineOffset: "-2px" }
                                        : undefined
                                }
                                title={availTitle}
                                aria-pressed={isSelected}
                                aria-current={isToday ? "date" : undefined}
                                onClick={() => setSelectedDate((curr) => (curr === dateKey ? "" : dateKey))}
                                onMouseEnter={() => setHoveredAvailDate(dateKey)}
                                onMouseLeave={() => setHoveredAvailDate("")}
                                onFocus={() => setHoveredAvailDate(dateKey)}
                                onBlur={() => setHoveredAvailDate("")}
                            >
                                <span>{day.getDate()}</span>
                                {reservationCount > 0 && <i aria-hidden="true" />}
                                {avail && !reservationCount && (
                                    <span
                                        className="owner-cal-avail-dot"
                                        style={{ background: availBorderMap[avail] }}
                                        aria-hidden="true"
                                    />
                                )}
                                {showHoverCard && (
                                    <div className={`owner-cal-hover-card${alignClass}`} role="tooltip">
                                        <div className="owner-cal-hover-head">
                                            <strong>{formatDate(dateKey)}</strong>
                                            <span className={`owner-cal-hover-pill ${avail || "partial"}`}>
                                                {avail === "fully_booked" ? "Fully booked" : "Reserved times"}
                                            </span>
                                        </div>
                                        <ul className="owner-cal-hover-list">
                                            {hoveredSlots.map((slot, idx) => (
                                                <li key={`${dateKey}-slot-${idx}`}>
                                                    <span>🕒</span>
                                                    <span>{formatTime(slot.start_time)} – {formatTime(slot.end_time)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </button>
                        );
                    })}
                </div>

                <div className="owner-calendar-legend">
                    <span className="owner-calendar-legend-item">
                        <span className="owner-calendar-legend-dot" />
                        <span>Has bookings</span>
                    </span>
                    {Object.keys(calAvailability).length > 0 && (
                        <>
                            <span className="owner-calendar-legend-item">
                                <span className="owner-cal-legend-color" style={{ background: "#28a745" }} />
                                <span>Available</span>
                            </span>
                            <span className="owner-calendar-legend-item">
                                <span className="owner-cal-legend-color" style={{ background: "#ffc107" }} />
                                <span>Some slots left</span>
                            </span>
                            <span className="owner-calendar-legend-item">
                                <span className="owner-cal-legend-color" style={{ background: "#dc3545" }} />
                                <span>Fully booked</span>
                            </span>
                            <span className="owner-calendar-legend-item">
                                <span className="owner-cal-legend-color" style={{ background: "#adb5bd" }} />
                                <span>Closed</span>
                            </span>
                        </>
                    )}
                </div>

                {/* Court availability filter at the bottom of the calendar */}
                <div className="owner-cal-bottom-filter">
                    <div className="owner-cal-filter-group">
                        <label htmlFor="cal-court-filter">
                            Availability for:
                        </label>
                        <select
                            id="cal-court-filter"
                            value={calCourtFilter}
                            onChange={(e) => setCalCourtFilter(e.target.value)}
                        >
                            <option value="">— Select court —</option>
                            {filterCourts.map((c) => (
                                <option key={c.id} value={String(c.id)}>
                                    {c.facility} · {c.name}
                                </option>
                            ))}
                        </select>
                        {calAvailLoading && <span className="owner-cal-loading">Loading…</span>}
                        {calCourtFilter && (
                            <button
                                type="button"
                                className="owner-cal-clear-court"
                                onClick={() => {
                                    setCalCourtFilter("");
                                    setCalAvailability({});
                                    setCalReservedSlots({});
                                }}
                                aria-label="Clear court filter"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                </div>
            </div>
            </div>

            <div className="owner-reservation-list">
            <div className="owner-reservation-list-heading">
                <div>
                    <span>
                        {reservationTab === "history"
                            ? "ARCHIVE"
                            : "RESERVATION DETAILS"}
                    </span>
                    <h3>
                        {selectedDate
                            ? formatDate(selectedDate)
                            : reservationTab === "history"
                                ? "Reservation history"
                                : "Active reservations"}
                    </h3>
                </div>
                <span className="owner-reservation-count">
                    {visibleReservations.length}
                </span>
            </div>

            {reservationTab === "history" && (
                <div className="owner-history-filters">
                    <input
                        type="search"
                        placeholder="Search player, facility or court"
                        value={historySearch}
                        onChange={(event) =>
                            setHistorySearch(event.target.value)
                        }
                        aria-label="Search reservation history"
                    />
                    <select
                        value={historyStatus}
                        onChange={(event) =>
                            setHistoryStatus(event.target.value)
                        }
                        aria-label="Filter history by status"
                    >
                        <option value="all">All statuses</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                        <option value="rejected">Rejected</option>
                        <option value="approved">Ended (approved)</option>
                    </select>
                </div>
            )}

            {reservations.length === 0 ? (
                <div className="owner-reservation-empty">
                    <h4>No reservations yet</h4>
                    <p>Player bookings will appear here.</p>
                </div>
            ) : visibleReservations.length === 0 ? (
                <div className="owner-reservation-empty">
                    <h4>
                        {selectedDate
                            ? "No reservations on this date"
                            : reservationTab === "history"
                                ? "No archived reservations"
                                : "No active reservations"}
                    </h4>
                    <p>
                        {selectedDate
                            ? "Select another date or clear the date filter."
                            : reservationTab === "history"
                                ? "Completed and past reservations will be archived here."
                                : "Finished reservations are moved to History."}
                    </p>
                </div>
            ) : (
                <div className={`owner-reservation-rows${visibleReservations.length >= 5 ? " is-scrollable" : ""}`}>
                    {visibleReservations.map((reservation) => (
                        <article
                            className="owner-reservation-row"
                            key={reservation.id}
                        >
                            <div className="owner-booking-player">
                                <strong>
                                    {reservation.player_first_name} {reservation.player_last_name}
                                </strong>
                                <span>{reservation.player_email}</span>
                            </div>

                            <div className="owner-booking-court">
                                <strong>
                                    {reservation.facility_name || "Facility"}
                                </strong>
                                <span>
                                    {reservation.court_name || "Court"}
                                    {reservation.sport_name
                                        ? ` - ${reservation.sport_name}`
                                        : ""}
                                </span>
                            </div>

                            <div className="owner-booking-time">
                                <strong>
                                    {formatDate(reservation.reservation_date)}
                                </strong>
                                <span>
                                    {formatTime(reservation.start_time)} - {formatTime(reservation.end_time)}
                                </span>
                            </div>

                            <div className="owner-booking-status">
                                {renderStatus(reservation.status)}
                            </div>
                        </article>
                    ))}
                </div>
            )}
            </div>
            </div>
        </section>
        );
    };

    return (
        <div className="owner-layout">

            <aside className="owner-sidebar">

                <div className="owner-sidebar-profile">
                    <div className="avatar">
                        {user?.avatar_url ? (
                            <img
                                src={user.avatar_url}
                                alt={`${user?.first_name || "Owner"} avatar`}
                            />
                        ) : (
                            (user?.first_name || "O")
                                .charAt(0)
                                .toUpperCase()
                        )}
                    </div>

                    <div className="owner-sidebar-user-info">
                        <strong>
                            {user?.first_name || "Owner"}{" "}
                            {user?.last_name || ""}
                        </strong>

                        <span>
                            Facility Owner
                        </span>
                    </div>
                </div>

                <nav className="owner-nav">

                    <button
                        className={
                            activeSection ===
                            "overview"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            goToSection("overview")
                        }
                    >
                        <span>⌂</span>
                        Overview
                    </button>

                    <button
                        className={
                            activeSection ===
                            "facilities"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            navigate(
                                "/owner/facilities"
                            )
                        }
                    >
                        <span>▦</span>
                        My Facilities
                    </button>

                    <button
                        className={
                            activeSection ===
                            "reservations"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            goToSection("reservations")
                        }
                    >
                        <span>▤</span>
                        Reservations
                    </button>

                    <button
                        className={
                            activeSection === "open-play"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            goToSection("open-play")
                        }
                    >
                        <span>⚽</span>
                        Open Play

                        {activeOpenPlaySessions.length > 0 && (
                            <b className="nav-count">
                                {activeOpenPlaySessions.length}
                            </b>
                        )}
                    </button>

                </nav>

                <div className="owner-sidebar-bottom">

                    <button
                        className="logout-button"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>

                </div>

            </aside>

            <main className="owner-main">

                <header className="owner-topbar">

                    <div>
                        <span className="eyebrow">
                            OWNER PORTAL
                        </span>

                        <h1>
                            {activeSection === "overview"
                                ? "Overview"
                                : activeSection === "open-play"
                                ? "Open Play Sessions"
                                : "Reservations"}
                        </h1>
                    </div>

                    <div className="owner-topbar-actions">
                        <button
                            type="button"
                            className="topbar-action"
                            onClick={openCreateOpenPlay}
                        >
                            Create Open Play
                        </button>
                        <button
                            type="button"
                            className="topbar-action secondary"
                            onClick={() =>
                                navigate("/owner/facilities")
                            }
                        >
                            Manage Facilities
                        </button>
                    </div>

                </header>

                <div className="owner-content">

                    {message && (
                        <div className="owner-alert success">
                            {message}
                        </div>
                    )}

                    {error && (
                        <div className="owner-alert error">
                            {error}
                        </div>
                    )}

                    {loading ? (
                        <div className="owner-loading">
                            Loading owner dashboard...
                        </div>
                    ) : activeSection ===
                      "overview" ? (

                        <>
                            <section className="owner-welcome">

                                <div>
                                    <span>
                                        Welcome back,
                                    </span>

                                    <h2>
                                        {user?.first_name ||
                                            "Owner"}!
                                    </h2>

                                    <p>
                                        Review player bookings and keep track of your facility schedule.
                                    </p>
                                </div>

                                <button
                                    onClick={() =>
                                        goToSection("reservations")
                                    }
                                >
                                    View reservations
                                </button>

                            </section>

                            <section className="owner-stats">

                                <div className="owner-stat-card">
                                    <span>
                                        Today
                                    </span>

                                    <strong>
                                        {todayReservations.length}
                                    </strong>

                                    <small>
                                        Scheduled bookings
                                    </small>
                                </div>

                                <div className="owner-stat-card">
                                    <span>
                                        Upcoming
                                    </span>

                                    <strong>
                                        {upcomingReservations.length}
                                    </strong>

                                    <small>
                                        Not cancelled or rejected
                                    </small>
                                </div>

                                <div className="owner-stat-card">
                                    <span>
                                        Approved
                                    </span>

                                    <strong>
                                        {approvedReservations.length}
                                    </strong>

                                    <small>
                                        Confirmed reservations
                                    </small>
                                </div>

                                <div className="owner-stat-card">
                                    <span>
                                        Monthly
                                        Reservations
                                    </span>

                                    <strong>
                                        {stats?.summary?.total_bookings ??
                                            0}
                                    </strong>

                                    <small>
                                        Current month
                                    </small>
                                </div>

                            </section>

                            <section className="owner-section-grid owner-legacy-panels">

                                <div className="owner-panel">

                                    <div className="panel-heading">

                                        <div>
                                            <span>
                                                YOUR FACILITIES
                                            </span>

                                            <h3>
                                                My Facilities
                                            </h3>
                                        </div>

                                        <button
                                            onClick={() =>
                                                navigate(
                                                    "/owner/facilities"
                                                )
                                            }
                                        >
                                            View all
                                        </button>

                                    </div>

                                    {facilities.length ===
                                    0 ? (
                                        <div className="empty-state">

                                            <h4>
                                                No facilities yet
                                            </h4>

                                            <p>
                                                Create your
                                                first sports
                                                facility to
                                                get started.
                                            </p>

                                            <button
                                                onClick={() =>
                                                    navigate(
                                                        "/owner/facilities"
                                                    )
                                                }
                                            >
                                                Manage
                                                Facilities
                                            </button>

                                        </div>
                                    ) : (
                                        <div className="facility-mini-list">

                                            {facilities
                                                .slice(0, 5)
                                                .map(
                                                    (
                                                        facility
                                                    ) => (
                                                        <div
                                                            className="facility-mini-card"
                                                            key={
                                                                facility.id
                                                            }
                                                        >

                                                            <div className="facility-mini-icon">
                                                                {facility.name
                                                                    ?.charAt(
                                                                        0
                                                                    )
                                                                    .toUpperCase()}
                                                            </div>

                                                            <div className="facility-mini-info">

                                                                <strong>
                                                                    {
                                                                        facility.name
                                                                    }
                                                                </strong>

                                                                <span>
                                                                    {
                                                                        facility.city
                                                                    }{" "}
                                                                    ·{" "}
                                                                    {
                                                                        facility.court_count
                                                                    }{" "}
                                                                    courts
                                                                </span>

                                                            </div>

                                                            {renderStatus(
                                                                facility.status
                                                            )}

                                                            <button
                                                                onClick={() =>
                                                                    navigate(
                                                                        `/owner/facilities/${facility.id}`
                                                                    )
                                                                }
                                                            >
                                                                Manage
                                                            </button>

                                                        </div>
                                                    )
                                                )}

                                        </div>
                                    )}

                                </div>

                                <div className="owner-panel">

                                    <div className="panel-heading">

                                        <div>
                                            <span>
                                                UPCOMING BOOKINGS
                                            </span>

                                            <h3>
                                                Reservations
                                            </h3>
                                        </div>

                                        <button
                                            onClick={() =>
                                                goToSection("reservations")
                                            }
                                        >
                                            View all
                                        </button>

                                    </div>

                                    {currentReservations.length ===
                                    0 ? (
                                        <div className="empty-state compact">

                                            <h4>
                                                No active reservations
                                            </h4>

                                            <p>
                                                Upcoming player bookings
                                                will appear here.
                                            </p>

                                        </div>
                                    ) : (
                                        <div className="pending-preview">

                                            {currentReservations
                                                .slice(0, 4)
                                                .map(
                                                    (
                                                        reservation
                                                    ) => (
                                                        <div
                                                            className="pending-row"
                                                            key={
                                                                reservation.id
                                                            }
                                                        >

                                                            <div>
                                                                <strong>
                                                                    {reservation.player_first_name ||
                                                                        "Player"}{" "}
                                                                    {reservation.player_last_name ||
                                                                        ""}
                                                                </strong>

                                                                <span>
                                                                    {
                                                                        reservation.court_name
                                                                    }
                                                                </span>
                                                            </div>

                                                            <div>
                                                                <span>
                                                                    {formatDate(
                                                                        reservation.reservation_date
                                                                    )}
                                                                </span>

                                                                <small>
                                                                    {formatTime(
                                                                        reservation.start_time
                                                                    )}{" "}
                                                                    -{" "}
                                                                    {formatTime(
                                                                        reservation.end_time
                                                                    )}
                                                                </small>
                                                            </div>

                                                            <div className="row-actions">
                                                                {renderStatus(reservation.status)}
                                                            </div>

                                                        </div>
                                                    )
                                                )}

                                        </div>
                                    )}

                                </div>

                            </section>

                            <section className="owner-panel owner-checkin-panel">
                                <div className="owner-reservation-panel-heading">
                                    <div>
                                        <span>PLAYER CHECK-IN</span>
                                        <h3>Scan reservation QR</h3>
                                    </div>

                                    {!scannerActive && (
                                        <button
                                            type="button"
                                            className="owner-clear-date"
                                            onClick={startDashboardScanner}
                                        >
                                            {checkInResult
                                                ? "Scan next player"
                                                : "Start scanner"}
                                        </button>
                                    )}
                                </div>

                                <p className="owner-checkin-description">
                                    Scan an approved reservation QR to verify and record the player’s check-in.
                                </p>

                                {scannerActive && (
                                    <div className="owner-checkin-camera-wrap">
                                        <div
                                            id="owner-dashboard-qr-reader"
                                            className="owner-checkin-camera"
                                        />
                                        <button
                                            type="button"
                                            className="owner-clear-date"
                                            onClick={() => setScannerActive(false)}
                                        >
                                            Stop camera
                                        </button>
                                    </div>
                                )}

                                {scannerError && (
                                    <div
                                        className="owner-alert error owner-checkin-feedback"
                                        role="alert"
                                    >
                                        {scannerError}
                                    </div>
                                )}

                                {checkInResult && (
                                    <div className="owner-checkin-result" role="status">
                                        <span>CHECK-IN VERIFIED</span>
                                        <strong>
                                                {checkInResult.check_in_type} - {checkInResult.facility_name} - {checkInResult.court_name}
                                        </strong>
                                        <p>
                                                {checkInResult.player_name && `${checkInResult.player_name} - `}
                                                {formatDate(
                                                    checkInResult.reservation_date ||
                                                        checkInResult.session_date
                                                )}
                                            {" · "}
                                            {formatTime(checkInResult.start_time)} - {formatTime(checkInResult.end_time)}
                                        </p>
                                    </div>
                                )}
                            </section>

                            {/* ── Open Play Sessions overview strip ── */}
                            <section className="owner-panel owner-openplay-overview-panel">
                                <div className="owner-reservation-panel-heading">
                                    <div>
                                        <span>LIVE SESSIONS</span>
                                        <h3>Open Play</h3>
                                    </div>
                                    <div className="owner-openplay-overview-actions">
                                        <button
                                            type="button"
                                            className="owner-clear-date"
                                            onClick={() => goToSection("open-play")}
                                        >
                                            View all
                                        </button>
                                        <button
                                            type="button"
                                            className="topbar-action"
                                            onClick={openCreateOpenPlay}
                                        >
                                            + New session
                                        </button>
                                    </div>
                                </div>

                                {activeOpenPlaySessions.length === 0 ? (
                                    <div className="empty-state compact">
                                        <h4>No active Open Play sessions</h4>
                                        <p>Create a session so players can join and compete.</p>
                                    </div>
                                ) : (
                                    <div className="owner-openplay-cards">
                                        {activeOpenPlaySessions.slice(0, 4).map((session) => (
                                            <div
                                                key={session.id}
                                                className="owner-openplay-card"
                                            >
                                                <div className="owner-openplay-card-top">
                                                    <div>
                                                        <strong className="owner-openplay-card-title">
                                                            {session.title}
                                                        </strong>
                                                        <span className="owner-openplay-card-sport">
                                                            {session.sport_name || "Sport"}
                                                            {session.court_names
                                                                ? ` · ${session.court_names}`
                                                                : ""}
                                                        </span>
                                                    </div>
                                                    {renderStatus(session.status)}
                                                </div>

                                                <div className="owner-openplay-card-meta">
                                                    <span>
                                                        📅 {formatDate(session.session_date)}
                                                    </span>
                                                    <span>
                                                        🕐 {formatTime(session.start_time)} – {formatTime(session.end_time)}
                                                    </span>
                                                    <span>
                                                        👥 {session.current_players}/{session.max_players} players
                                                    </span>
                                                </div>

                                                {["scheduled", "open"].includes(session.status) && (
                                                    <button
                                                        type="button"
                                                        className="owner-openplay-cancel-btn"
                                                        onClick={() =>
                                                            handleCancelOpenPlay(
                                                                session.id,
                                                                session.title
                                                            )
                                                        }
                                                    >
                                                        Cancel session
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>

                    ) : activeSection === "reservations" ? (
                        reservationsPanel()
                    ) : activeSection === "open-play" ? (
                        <section className="owner-panel full-panel owner-openplay-manage-panel">
                            <div className="owner-reservation-panel-heading">
                                <div>
                                    <span>OPEN PLAY MANAGEMENT</span>
                                    <h3>All Sessions</h3>
                                </div>
                                <div className="owner-openplay-manage-actions">
                                    <div className="owner-openplay-filter-tabs">
                                        {["active", "past", "all"].map((f) => (
                                            <button
                                                key={f}
                                                type="button"
                                                className={`owner-openplay-filter-tab${openPlayFilter === f ? " active" : ""}`}
                                                onClick={() => setOpenPlayFilter(f)}
                                            >
                                                {f === "active"
                                                    ? "Active"
                                                    : f === "past"
                                                    ? "Past"
                                                    : "All"}
                                                {f === "active" && activeOpenPlaySessions.length > 0 && (
                                                    <b>{activeOpenPlaySessions.length}</b>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        className="topbar-action"
                                        onClick={openCreateOpenPlay}
                                    >
                                        + New session
                                    </button>
                                </div>
                            </div>

                            {visibleOpenPlaySessions.length === 0 ? (
                                <div className="owner-reservation-empty">
                                    <h4>
                                        {openPlayFilter === "active"
                                            ? "No active sessions"
                                            : openPlayFilter === "past"
                                            ? "No past sessions"
                                            : "No sessions yet"}
                                    </h4>
                                    <p>
                                        {openPlayFilter === "active"
                                            ? "Create a new Open Play session to get started."
                                            : "Sessions will appear here once they are created."}
                                    </p>
                                </div>
                            ) : (
                                <div className="owner-openplay-manage-list">
                                    {visibleOpenPlaySessions.map((session) => {
                                        const isActive = ["scheduled", "open", "full"].includes(session.status);
                                        const participants = session.participants || [];
                                        const matches = session.matches || [];
                                        return (
                                            <article
                                                key={session.id}
                                                className={`owner-openplay-manage-card${isActive ? "" : " past"}`}
                                            >
                                                <div className="owner-openplay-manage-card-header">
                                                    <div className="owner-openplay-manage-card-info">
                                                        <strong className="owner-openplay-manage-title">
                                                            {session.title}
                                                        </strong>
                                                        <span className="owner-openplay-manage-sub">
                                                            {session.sport_name || "Sport"}
                                                            {session.facility_name
                                                                ? ` · ${session.facility_name}`
                                                                : ""}
                                                            {session.court_names
                                                                ? ` · ${session.court_names}`
                                                                : ""}
                                                        </span>
                                                        <span className="owner-openplay-manage-time">
                                                            {formatDate(session.session_date)}
                                                            {" · "}
                                                            {formatTime(session.start_time)} – {formatTime(session.end_time)}
                                                        </span>
                                                    </div>
                                                    <div className="owner-openplay-manage-card-right">
                                                        {renderStatus(session.status)}
                                                        <span className="owner-openplay-manage-players">
                                                            👥 {session.current_players}/{session.max_players}
                                                        </span>
                                                        {isActive && (
                                                            <button
                                                                type="button"
                                                                className="owner-openplay-cancel-btn"
                                                                onClick={() =>
                                                                    handleCancelOpenPlay(
                                                                        session.id,
                                                                        session.title
                                                                    )
                                                                }
                                                            >
                                                                Cancel
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {participants.length > 0 && (
                                                    <div className="owner-openplay-participants">
                                                        <span className="owner-openplay-participants-label">
                                                            Participants
                                                        </span>
                                                        <div className="owner-openplay-participant-list">
                                                            {participants.map((p) => (
                                                                <div
                                                                    key={p.user_id}
                                                                    className="owner-openplay-participant-row"
                                                                >
                                                                    <div className="owner-openplay-participant-avatar">
                                                                        {p.avatar_url ? (
                                                                            <img
                                                                                src={p.avatar_url}
                                                                                alt={p.first_name}
                                                                            />
                                                                        ) : (
                                                                            (p.first_name || "P")
                                                                                .charAt(0)
                                                                                .toUpperCase()
                                                                        )}
                                                                    </div>
                                                                    <div className="owner-openplay-participant-info">
                                                                        <strong>
                                                                            {p.first_name} {p.last_name}
                                                                        </strong>
                                                                        <span>{p.email}</span>
                                                                    </div>
                                                                    <div className="owner-openplay-participant-badges">
                                                                        {p.checked_in && (
                                                                            <span className="status-badge status-approved">
                                                                                Checked in
                                                                            </span>
                                                                        )}
                                                                        <span
                                                                            className={`status-badge status-${p.status || "joined"}`}
                                                                        >
                                                                            {p.status || "joined"}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {matches.length > 0 && (
                                                    <div className="owner-openplay-matches">
                                                        <span className="owner-openplay-participants-label">
                                                            Matches ({matches.length})
                                                        </span>
                                                        <div className="owner-openplay-match-list">
                                                            {matches.map((match) => (
                                                                <div
                                                                    key={match.id}
                                                                    className="owner-openplay-match-row"
                                                                >
                                                                    <span className="owner-openplay-match-players">
                                                                        {match.player1_name || "Player 1"}
                                                                        {" vs "}
                                                                        {match.player2_name || "Player 2"}
                                                                    </span>
                                                                    {match.score_player1 != null && (
                                                                        <span className="owner-openplay-match-score">
                                                                            {match.score_player1} – {match.score_player2}
                                                                        </span>
                                                                    )}
                                                                    {renderStatus(match.status)}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    ) : null}

                </div>

                {showOpenPlayForm && (
                    <div
                        className="owner-openplay-overlay"
                        onClick={closeOpenPlayForm}
                    >
                        <section
                            className="owner-openplay-modal"
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="owner-openplay-title"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <header className="owner-openplay-modal-heading">
                                <div>
                                    <span>OWNER SCHEDULE</span>
                                    <h2 id="owner-openplay-title">Create Open Play</h2>
                                </div>
                                <button
                                    type="button"
                                    className="owner-modal-close"
                                    aria-label="Close dialog"
                                    onClick={closeOpenPlayForm}
                                >
                                    ×
                                </button>
                            </header>

                            <form
                                className="owner-openplay-form"
                                onSubmit={submitOpenPlay}
                            >
                                {error && (
                                    <div
                                        className="owner-alert error owner-openplay-full"
                                        role="alert"
                                    >
                                        {error}
                                    </div>
                                )}

                                <label>
                                    Facility
                                    <select
                                        required
                                        value={openPlayForm.facility_id}
                                        onChange={(event) =>
                                            handleOpenPlayFacilityChange(
                                                event.target.value
                                            )
                                        }
                                    >
                                        <option value="">Choose facility</option>
                                        {facilities
                                            .filter((facility) => facility.status === "active")
                                            .map((facility) => (
                                                <option
                                                    key={facility.id}
                                                    value={facility.id}
                                                >
                                                    {facility.name}
                                                </option>
                                            ))}
                                    </select>
                                </label>

                                <label>
                                    Sport
                                    <select
                                        required
                                        value={openPlayForm.sport_id}
                                        onChange={(event) => {
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                sport_id: event.target.value
                                            }));
                                            setSelectedOpenPlayCourtIds([]);
                                        }}
                                    >
                                        <option value="">Choose sport</option>
                                        {sports
                                            .filter((sport) => sport.status === "active")
                                            .map((sport) => (
                                                <option key={sport.id} value={sport.id}>
                                                    {sport.name}
                                                </option>
                                            ))}
                                    </select>
                                </label>

                                <label className="owner-openplay-full">
                                    Session title
                                    <input
                                        required
                                        maxLength={150}
                                        value={openPlayForm.title}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                title: event.target.value
                                            }))
                                        }
                                        placeholder="Example: Saturday morning basketball"
                                    />
                                </label>

                                <label>
                                    Date
                                    <input
                                        type="date"
                                        required
                                        min={getDateKey(new Date())}
                                        value={openPlayForm.session_date}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                session_date: event.target.value
                                            }))
                                        }
                                    />
                                </label>

                                <label>
                                    Start time
                                    <TimeInput12
                                        required
                                        value={openPlayForm.start_time}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                start_time: event.target.value
                                            }))
                                        }
                                    />
                                </label>

                                <label>
                                    End time
                                    <TimeInput12
                                        required
                                        value={openPlayForm.end_time}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                end_time: event.target.value
                                            }))
                                        }
                                    />
                                </label>

                                <label>
                                    Player limit
                                    <input
                                        type="number"
                                        required
                                        min="2"
                                        max="8"
                                        step="1"
                                        value={openPlayForm.max_players}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                max_players: event.target.value
                                            }))
                                        }
                                    />
                                </label>

                                <fieldset className="owner-openplay-full owner-court-options">
                                    <legend>Courts</legend>
                                    {!openPlayForm.facility_id ? (
                                        <p>Select a facility first.</p>
                                    ) : !openPlayForm.sport_id ? (
                                        <p>Select a sport to see matching courts.</p>
                                    ) : availableOpenPlayCourts.length === 0 ? (
                                        <p>No active courts are available for this sport.</p>
                                    ) : (
                                        availableOpenPlayCourts.map((court) => (
                                            <label key={court.id}>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedOpenPlayCourtIds.includes(
                                                        String(court.id)
                                                    )}
                                                    onChange={(event) =>
                                                        setSelectedOpenPlayCourtIds((current) =>
                                                            event.target.checked
                                                                ? [...current, String(court.id)]
                                                                : current.filter(
                                                                      (id) =>
                                                                          id !== String(court.id)
                                                                  )
                                                        )
                                                    }
                                                />
                                                <span>{court.name}</span>
                                            </label>
                                        ))
                                    )}
                                </fieldset>

                                <label className="owner-openplay-full">
                                    Description
                                    <textarea
                                        rows="3"
                                        value={openPlayForm.description}
                                        onChange={(event) =>
                                            setOpenPlayForm((current) => ({
                                                ...current,
                                                description: event.target.value
                                            }))
                                        }
                                    />
                                </label>

                                <div className="owner-openplay-actions owner-openplay-full">
                                    <button
                                        type="button"
                                        className="owner-modal-cancel"
                                        onClick={closeOpenPlayForm}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="topbar-action"
                                        disabled={
                                            openPlaySubmitting ||
                                            selectedOpenPlayCourtIds.length === 0
                                        }
                                    >
                                        {openPlaySubmitting
                                            ? "Creating..."
                                            : "Create session"}
                                    </button>
                                </div>
                            </form>
                        </section>
                    </div>
                )}

            </main>
        </div>
    );
}

export default OwnerDashboard;