import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { checkReservationAvailability, getCourtById, getCourtAvailabilityRange, createReservation, getCourtReservationsByDate } from "../../services/api";
import PrimaryButton from "../../components/PrimaryButton";
import TimeInput12 from "../../components/TimeInput12";
import { formatTime12 } from "../../utils/time";
import "./CreateReservation.css";

/* ─────────────────────────── helpers ─────────────────────────── */

const toDateKey = (d) => {
    if (!d) return "";
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    const dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt)) return "";
    const y  = dt.getFullYear();
    const m  = String(dt.getMonth() + 1).padStart(2, "0");
    const dy = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${dy}`;
};

const todayKey = toDateKey(new Date());

const addDays = (dateKey, n) => {
    const d = new Date(dateKey + "T00:00:00");
    d.setDate(d.getDate() + n);
    return toDateKey(d);
};

const datesBetween = (startKey, endKey) => {
    const result = [];
    let cur = startKey;
    while (cur <= endKey) { result.push(cur); cur = addDays(cur, 1); }
    return result;
};

const fmtDate = (dk) =>
    new Date(dk + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/* ─────────────────────────── component ─────────────────────────── */

function CreateReservation() {
    const navigate       = useNavigate();
    const [searchParams] = useSearchParams();
    const courtId        = searchParams.get("court_id");
    const dateFromUrl    = searchParams.get("date");

    const [court,        setCourt]        = useState(null);
    const [loadingCourt, setLoadingCourt] = useState(true);

    // Calendar month
    const [calMonth, setCalMonth] = useState(() => {
        if (dateFromUrl && /^\d{4}-\d{2}-\d{2}$/.test(dateFromUrl)) {
            const [y, m] = dateFromUrl.split("-").map(Number);
            return new Date(y, m - 1, 1);
        }
        const t = new Date();
        return new Date(t.getFullYear(), t.getMonth(), 1);
    });

    // availability: { "YYYY-MM-DD": status }
    const [availability,   setAvailability]   = useState({});
    const [loadingAvail,   setLoadingAvail]   = useState(false);

    // Smart selection: first tap = rangeStart, second tap = rangeEnd (or deselect if same)
    const [rangeStart, setRangeStart] = useState(() =>
        dateFromUrl && /^\d{4}-\d{2}-\d{2}$/.test(dateFromUrl) ? dateFromUrl : ""
    );
    const [rangeEnd,   setRangeEnd]   = useState("");
    const [hoverDate,  setHoverDate]  = useState("");

    const [form, setForm] = useState({
        start_time: "", end_time: "", purpose: "", number_of_players: 1, notes: "",
    });

    const [submitting, setSubmitting] = useState(false);
    const [error,      setError]      = useState("");
    const [success,    setSuccess]    = useState("");
    const [conflictResolution, setConflictResolution] = useState(null);

    // Day preview: shows details below calendar when a day is clicked
    const [previewedDay, setPreviewedDay] = useState(null);
    const [hoveredDay, setHoveredDay] = useState(null);
    const [dayReservations, setDayReservations] = useState([]);

    /* ── Load court ── */
    useEffect(() => {
        const load = async () => {
            if (!courtId) { setError("No court was selected."); setLoadingCourt(false); return; }
            try {
                const res = await getCourtById(courtId);
                if (!res.data.success) { setError(res.data.message || "Unable to load court."); return; }
                setCourt(res.data.data);
            } catch (e) {
                setError(e.response?.data?.message || "Unable to load court information.");
            } finally { setLoadingCourt(false); }
        };
        load();
    }, [courtId]);

    /* ── Load availability for displayed month ── */
    const loadAvailability = useCallback(async (monthDate) => {
        if (!courtId) return;
        setLoadingAvail(true);
        try {
            const year = monthDate.getFullYear();
            const month = monthDate.getMonth();
            const start = `${year}-${String(month + 1).padStart(2, "0")}-01`;
            const lastDay = new Date(year, month + 1, 0).getDate();
            const end = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
            const res = await getCourtAvailabilityRange(courtId, start, end);
            if (res.data.success) setAvailability((prev) => ({ ...prev, ...res.data.data }));
        } catch { /* silent */ } finally { setLoadingAvail(false); }
    }, [courtId]);

    useEffect(() => { loadAvailability(calMonth); }, [calMonth, loadAvailability]);

    /* ── Calendar days grid ── */
    const calDays = useMemo(() => {
        const year = calMonth.getFullYear();
        const month = calMonth.getMonth();
        const leading = new Date(year, month, 1).getDay();
        const total   = new Date(year, month + 1, 0).getDate();
        return [
            ...Array(leading).fill(null),
            ...Array.from({ length: total }, (_, i) => new Date(year, month, i + 1)),
        ];
    }, [calMonth]);

    const prevMonth = () => setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1));
    const nextMonth = () => setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1));

    /* ── Derived mode: single if only start selected, range if both selected ── */
    const isRange = !!(rangeStart && rangeEnd);
    const isSingle = !!(rangeStart && !rangeEnd);

    /* ── Final booking dates (exclude closed/non-operating days; keep available/partial/booked dates for conflict detection) ── */
    const finalDates = useMemo(() => {
        if (!rangeStart) return [];
        if (!rangeEnd) return availability[rangeStart] === "closed" ? [] : [rangeStart]; // single date
        const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
        const end   = rangeStart <= rangeEnd ? rangeEnd   : rangeStart;
        return datesBetween(start, end).filter(
            (dk) => dk >= todayKey && availability[dk] !== "closed"
        );
    }, [rangeStart, rangeEnd, availability]);

    /* ── Hover preview range ── */
    const previewRange = useMemo(() => {
        if (!rangeStart || rangeEnd) return new Set();
        const anchor = rangeStart;
        const target = hoverDate;
        if (!target) return new Set([anchor]);
        const start = anchor <= target ? anchor : target;
        const end   = anchor <= target ? target : anchor;
        return new Set(datesBetween(start, end));
    }, [rangeStart, rangeEnd, hoverDate]);

    /* ── Handle cell click ── */
    const handleDayClick = (dk) => {
        setError("");
        setPreviewedDay(dk); // Show day details below calendar

        // Fetch reservations for the clicked day (for mobile display)
        if (courtId) {
            getCourtReservationsByDate(courtId, dk).then(res => {
                if (res.data.success) {
                    setDayReservations(res.data.data.reservations || []);
                }
            }).catch(() => {
                setDayReservations([]);
            });
        }

        const avail     = availability[dk];
        const isBlocked = dk < todayKey || avail === "closed" || avail === "fully_booked";
        if (isBlocked) return;

        if (!rangeStart) {
            // No selection yet — set start
            setRangeStart(dk);
            setRangeEnd("");
            setHoverDate("");
        } else if (!rangeEnd) {
            // Start is set, no end yet
            if (dk === rangeStart) {
                // Tap same date = deselect
                setRangeStart("");
                setRangeEnd("");
                setHoverDate("");
            } else if (dk < rangeStart) {
                // Tapped BEFORE start — make it the new start, reset end
                setRangeStart(dk);
                setRangeEnd("");
                setHoverDate("");
            } else {
                // Tapped AFTER start — set as end date
                setRangeEnd(dk);
                setHoverDate("");
            }
        } else {
            // Both set — reset and start fresh
            setRangeStart(dk);
            setRangeEnd("");
            setHoverDate("");
        }
    };

    /* ── Clear selection ── */
    const clearSelection = () => {
        setRangeStart(""); setRangeEnd(""); setHoverDate(""); setError("");
    };

    /* ── Handle day hover to show reservations ── */
    const handleDayHover = useCallback(async (dk) => {
        if (!courtId || dk === hoveredDay) return;
        setHoveredDay(dk);
        setPreviewedDay(dk);
        try {
            const res = await getCourtReservationsByDate(courtId, dk);
            if (res.data.success) {
                setDayReservations(res.data.data.reservations || []);
            }
        } catch {
            setDayReservations([]);
        }
    }, [courtId, hoveredDay]);

    const handleDayHoverLeave = () => {
        setHoveredDay(null);
    };

    /* ── Form helpers ── */
    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm((p) => ({ ...p, [name]: name === "number_of_players" ? Number(value) : value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(""); setSuccess("");

        if (finalDates.length === 0) {
            setError("Please select a date on the calendar.");
            return;
        }
        if (!form.start_time || !form.end_time) { setError("Start and end time are required."); return; }
        if (form.start_time >= form.end_time) { setError("End time must be after start time."); return; }
        if (!form.number_of_players || form.number_of_players < 1) { setError("Number of players must be at least 1."); return; }

        setSubmitting(true);
        const payload = {
            court_id: Number(courtId),
            reservation_dates: finalDates,
            start_time: form.start_time,
            end_time:   form.end_time,
            purpose:    form.purpose.trim() || null,
            number_of_players: Number(form.number_of_players),
            notes: form.notes.trim() || null,
        };

        try {
            if (finalDates.length > 1) {
                const availRes = await checkReservationAvailability(payload);
                if (availRes.data?.has_conflicts) {
                    const initialSlots = {};
                    for (const dk of availRes.data.conflicting_dates || []) {
                        initialSlots[dk] = {
                            start_time: payload.start_time,
                            end_time: payload.end_time
                        };
                    }
                    setConflictResolution({
                        payload,
                        availability: availRes.data,
                        customSlots: initialSlots,
                        showOptionB: false,
                        resolving: false,
                        error: ""
                    });
                    return;
                }
            }

            const res = await createReservation(payload);
            if (!res.data.success) { setError(res.data.message || "Failed to create reservation."); return; }
            setSuccess(res.data.message || `Reservation${finalDates.length > 1 ? "s" : ""} confirmed!`);
            setTimeout(() => navigate("/player"), 1800);
        } catch (err) {
            const errData = err.response?.data;
            if (err.response?.status === 409 && errData?.has_conflicts && finalDates.length > 1) {
                const initialSlots = {};
                for (const dk of errData.conflicting_dates || []) {
                    initialSlots[dk] = {
                        start_time: payload.start_time,
                        end_time: payload.end_time
                    };
                }
                setConflictResolution({
                    payload,
                    availability: errData,
                    customSlots: initialSlots,
                    showOptionB: false,
                    resolving: false,
                    error: ""
                });
                return;
            }
            if (errData?.errors?.length) setError(errData.errors.join("\n"));
            else setError(errData?.message || "Unable to create reservation.");
        } finally { setSubmitting(false); }
    };

    const handleResolveOptionA = async () => {
        if (!conflictResolution) return;
        const { payload, availability: availData } = conflictResolution;
        const availableDates = availData?.available_dates || [];
        if (availableDates.length === 0) return;

        setConflictResolution((prev) => prev ? { ...prev, resolving: true, error: "" } : null);
        try {
            const res = await createReservation({
                ...payload,
                reservation_dates: availableDates
            });
            setConflictResolution(null);
            setSuccess(
                res.data?.message ||
                `Reserved ${availableDates.length} available date${availableDates.length > 1 ? "s" : ""}. Conflicting dates were excluded.`
            );
            setTimeout(() => navigate("/player"), 1800);
        } catch (err) {
            const ed = err.response?.data;
            setConflictResolution((prev) =>
                prev ? { ...prev, resolving: false, error: ed?.message || "Failed to reserve available dates." } : null
            );
        }
    };

    const handleResolveOptionBSubmit = async (e) => {
        e.preventDefault();
        if (!conflictResolution) return;
        const { payload, availability: availData, customSlots } = conflictResolution;
        const results = availData?.results || [];

        const dateSlots = results
            .filter((r) => r.available || r.conflict_type !== "closed")
            .map((r) => {
                if (r.available) {
                    return {
                        reservation_date: r.date,
                        start_time: payload.start_time,
                        end_time: payload.end_time
                    };
                }
                const custom = customSlots[r.date] || {};
                return {
                    reservation_date: r.date,
                    start_time: custom.start_time || payload.start_time,
                    end_time: custom.end_time || payload.end_time
                };
            });

        if (dateSlots.length === 0) {
            setConflictResolution((prev) =>
                prev ? { ...prev, error: "No bookable dates remain in this range (closed or no operating hours)." } : null
            );
            return;
        }

        for (const slot of dateSlots) {
            if (!slot.start_time || !slot.end_time || slot.start_time >= slot.end_time) {
                setConflictResolution((prev) =>
                    prev ? { ...prev, error: `End time must be after start time for ${fmtDate(slot.reservation_date)}.` } : null
                );
                return;
            }
        }

        setConflictResolution((prev) => prev ? { ...prev, resolving: true, error: "" } : null);
        try {
            const res = await createReservation({
                ...payload,
                date_slots: dateSlots
            });
            setConflictResolution(null);
            setSuccess(res.data?.message || "All reservations confirmed!");
            setTimeout(() => navigate("/player"), 1800);
        } catch (err) {
            const ed = err.response?.data;
            setConflictResolution((prev) =>
                prev
                    ? {
                          ...prev,
                          resolving: false,
                          availability: ed?.results ? ed : prev.availability,
                          error: ed?.errors?.join(" | ") || ed?.message || "Updated times still have a conflict."
                      }
                    : null
            );
        }
    };

    /* ── Loading ── */
    if (loadingCourt) {
        return (
            <div className="cr-page">
                <div className="cr-loading">
                    <div className="cr-spinner" />
                    <p>Loading court information…</p>
                </div>
            </div>
        );
    }

    /* ── Render ── */
    return (
        <div className="cr-page">

            {/* ── Topbar ── */}
            <div className="cr-topbar">
                <button className="cr-back-btn" type="button" onClick={() => navigate(-1)}>
                    ← Back
                </button>
                <div className="cr-topbar-label">
                    <span className="cr-eyebrow">PLAYER PORTAL</span>
                    <span className="cr-topbar-title">New Reservation</span>
                </div>
            </div>

            {/* ── Main content ── */}
            <div className="cr-body">

                {/* ── Left col: Court info + Calendar ── */}
                <div className="cr-left">

                    {/* Court info card */}
                    {court && (
                        <div className="cr-court-card">
                            <div className="cr-court-icon">🏟</div>
                            <div className="cr-court-info">
                                <h2 className="cr-court-name">{court.name}</h2>
                                {court.facility_name && (
                                    <p className="cr-court-facility">📍 {court.facility_name}</p>
                                )}
                                <div className="cr-court-tags">
                                    {court.hourly_rate != null && (
                                        <span className="cr-tag">₱{Number(court.hourly_rate).toFixed(2)} / hr</span>
                                    )}
                                    {court.capacity != null && (
                                        <span className="cr-tag">👥 {court.capacity} players max</span>
                                    )}
                                    {court.sport_name && (
                                        <span className="cr-tag cr-tag-lime">{court.sport_name}</span>
                                    )}
                                </div>
                                {court.description && (
                                    <p className="cr-court-desc">{court.description}</p>
                                )}
                            </div>
                        </div>
                    )}



                    {/* Calendar */}
                    <div className="cr-cal-wrap">
                        <div className="cr-cal-header">
                            <span className="cr-cal-label">
                                {!rangeStart ? "Select a Date" : isRange ? "Date Range Selected" : "Single Date Selected"}
                            </span>
                            <div className="cr-cal-nav">
                                {loadingAvail && <span className="cr-cal-loading">Loading…</span>}
                                <button type="button" className="cr-nav-btn" onClick={prevMonth}>‹</button>
                                <span className="cr-cal-month">
                                    {calMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                                </span>
                                <button type="button" className="cr-nav-btn" onClick={nextMonth}>›</button>
                            </div>
                        </div>

                        {/* Legend */}
                        <div className="cr-legend">
                            <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#28a745" }} />Available</span>
                            <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#ffc107" }} />Some slots</span>
                            <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#dc3545" }} />Full</span>
                            <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#adb5bd" }} />Closed</span>
                            <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#b5e32d" }} />Selected</span>
                            {isRange && (
                                <span className="cr-legend-item"><span className="cr-dot" style={{ background: "#d4f04f", border: "1px solid #b5e32d" }} />In range</span>
                            )}
                        </div>

                        {/* Grid */}
                        <div className="cr-cal-grid">
                            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                                <div key={d} className="cr-cal-dow">{d}</div>
                            ))}
                            {calDays.map((day, idx) => {
                                if (!day) return <div key={`blank-${idx}`} />;
                                const dk        = toDateKey(day);
                                const avail     = availability[dk];
                                const isPast    = dk < todayKey;
                                const isBlocked = isPast || avail === "closed" || avail === "fully_booked";
                                const isToday   = dk === todayKey;

                                const isStart   = dk === rangeStart;
                                const isEnd     = dk === rangeEnd;
                                const isInRange = rangeStart && rangeEnd
                                    ? dk >= Math.min(rangeStart, rangeEnd) && dk <= Math.max(rangeStart, rangeEnd)
                                    : false;
                                const isInPreview = previewRange.has(dk);
                                const isSelected  = isStart || isEnd;

                                let cls = "cr-day";
                                if (isPast)       cls += " past";
                                else if (avail === "closed")       cls += " closed";
                                else if (avail === "fully_booked") cls += " full";
                                else if (avail === "partial")      cls += " partial";
                                else if (avail === "available")    cls += " available";

                                if (isSelected)   cls += " selected";
                                if (isInRange)    cls += " in-range";
                                if (isInPreview && !isSelected) cls += " preview";
                                if (isToday)      cls += " today";

                                return (
                                    <button
                                        key={dk}
                                        type="button"
                                        className={cls}
                                        disabled={isBlocked}
                                        onClick={() => handleDayClick(dk)}
                                        onMouseEnter={() => {
                                            if (rangeStart && !rangeEnd) setHoverDate(dk);
                                            handleDayHover(dk);
                                        }}
                                        onMouseLeave={() => {
                                            setHoverDate("");
                                            handleDayHoverLeave();
                                        }}
                                        title={avail ? avail.replace("_", " ") : undefined}
                                    >
                                        {day.getDate()}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Day preview panel */}
                        {previewedDay && (
                            <div className="cr-day-preview">
                                <div className="cr-day-preview-header">
                                    <span className="cr-day-preview-date">{fmtDate(previewedDay)}</span>
                                    <button
                                        type="button"
                                        className="cr-day-preview-close"
                                        onClick={() => setPreviewedDay(null)}
                                    >
                                        ✕
                                    </button>
                                </div>
                                <div className="cr-day-preview-body">
                                    {dayReservations.length > 0 ? (
                                        <div className="cr-day-preview-reservations">
                                            <p className="cr-day-preview-label">{dayReservations.length} Active Reservation{dayReservations.length !== 1 ? "s" : ""}</p>
                                            {dayReservations.map((res) => (
                                                <div key={res.id} className="cr-reservation-item">
                                                    <span className="cr-res-time">{res.start_time} - {res.end_time}</span>
                                                    <span className="cr-res-name">{res.first_name} {res.last_name}</span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        (() => {
                                            const avail = availability[previewedDay];
                                            const isPast = previewedDay < todayKey;

                                            if (isPast) {
                                                return <p className="cr-day-preview-text">This date has passed.</p>;
                                            }
                                            if (avail === "closed") {
                                                return <p className="cr-day-preview-text">This facility is closed on this date.</p>;
                                            }
                                            if (avail === "fully_booked") {
                                                return <p className="cr-day-preview-text">This date is fully booked.</p>;
                                            }
                                            if (avail === "available") {
                                                return <p className="cr-day-preview-text">✓ Fully available</p>;
                                            }
                                            if (avail === "partial") {
                                                return <p className="cr-day-preview-text">⚠ Some time slots available</p>;
                                            }
                                            return <p className="cr-day-preview-text">Loading availability…</p>;
                                        })()
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                </div>

                {/* ── Right col: booking form ── */}
                <div className="cr-right">
                    <div className="cr-form-card">
                        <h3 className="cr-form-title">Booking Details</h3>

                        {error   && <div className="cr-alert cr-alert-error"   style={{ whiteSpace: "pre-line" }}>{error}</div>}
                        {success && <div className="cr-alert cr-alert-success">{success}</div>}

                        {/* Selected dates chips */}
                        {finalDates.length > 0 && (
                            <div className="cr-dates-preview">
                                <p className="cr-dates-label">
                                    {finalDates.length === 1
                                        ? "Selected date:"
                                        : `${finalDates.length} date${finalDates.length > 1 ? "s" : ""} to be reserved:`}
                                </p>
                                <div className="cr-chips">
                                    {finalDates.slice(0, 8).map((dk) => (
                                        <span key={dk} className="cr-chip">
                                            {fmtDate(dk)}
                                        </span>
                                    ))}
                                    {finalDates.length > 8 && (
                                        <span className="cr-chip cr-chip-more">+{finalDates.length - 8} more</span>
                                    )}
                                </div>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="cr-form">

                            <div className="cr-form-row">
                                <div className="cr-form-group">
                                    <label htmlFor="start_time">Start Time</label>
                                    <TimeInput12 id="start_time" name="start_time" value={form.start_time} onChange={handleChange} required />
                                </div>
                                <div className="cr-form-group">
                                    <label htmlFor="end_time">End Time</label>
                                    <TimeInput12 id="end_time" name="end_time" value={form.end_time} onChange={handleChange} required />
                                </div>
                            </div>

                            <div className="cr-form-group">
                                <label htmlFor="number_of_players">Number of Players</label>
                                <input
                                    type="number" id="number_of_players" name="number_of_players"
                                    min="1" max={court?.capacity || undefined}
                                    value={form.number_of_players} onChange={handleChange} required
                                />
                            </div>

                            <div className="cr-form-group">
                                <label htmlFor="purpose">Purpose <span className="cr-opt">(optional)</span></label>
                                <input type="text" id="purpose" name="purpose"
                                    placeholder="e.g. Basketball practice"
                                    value={form.purpose} onChange={handleChange} />
                            </div>

                            <div className="cr-form-group">
                                <label htmlFor="notes">Notes <span className="cr-opt">(optional)</span></label>
                                <textarea id="notes" name="notes" rows="3"
                                    placeholder="Any additional details…"
                                    value={form.notes} onChange={handleChange} />
                            </div>

                            <PrimaryButton
                                type="submit"
                                fullWidth
                                disabled={submitting || finalDates.length === 0}
                                loading={submitting}
                                loadingText="Submitting…"
                                size="lg"
                            >
                                {finalDates.length > 1
                                    ? `Reserve ${finalDates.length} Days`
                                    : finalDates.length === 1
                                        ? "Submit Reservation"
                                        : "Select a date to continue"}
                            </PrimaryButton>

                        </form>
                    </div>

                    {/* How-to guide */}
                    <div className="cr-howto">
                        <h4 className="cr-howto-title">How it works</h4>
                        <ol className="cr-howto-list">
                            <li><strong>Tap one date</strong> on the calendar for a single-day reservation.</li>
                            <li><strong>Tap a second date</strong> to extend it into a multi-day range.</li>
                            <li>Fill in start time, end time, and player count.</li>
                            <li>Hit <strong>Submit Reservation</strong> — the owner will review your request.</li>
                        </ol>
                    </div>
                </div>

            </div>

            {conflictResolution && (
                <div
                    className="cr-conflict-overlay"
                    onClick={() => !conflictResolution.resolving && setConflictResolution(null)}
                >
                    <div
                        className="cr-conflict-modal"
                        role="dialog"
                        aria-modal="true"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="cr-conflict-head">
                            <div>
                                <span className="cr-conflict-eyebrow">PARTIAL AVAILABILITY DETECTED</span>
                                <h2>Requested reservation</h2>
                                <p>
                                    <strong>
                                        {formatTime12(conflictResolution.payload.start_time)} – {formatTime12(conflictResolution.payload.end_time)}
                                    </strong>
                                    {" · "}
                                    {conflictResolution.availability?.results?.length || 0} dates · Same court · Daily
                                </p>
                            </div>
                            <button
                                type="button"
                                className="cr-conflict-close"
                                disabled={conflictResolution.resolving}
                                onClick={() => setConflictResolution(null)}
                            >
                                ×
                            </button>
                        </div>

                        {conflictResolution.error && (
                            <div className="cr-alert cr-alert-error" style={{ marginBottom: 12 }}>
                                {conflictResolution.error}
                            </div>
                        )}

                        <div className="cr-conflict-list">
                            {(conflictResolution.availability?.results || []).map((item) => {
                                const custom = conflictResolution.customSlots[item.date] || {
                                    start_time: conflictResolution.payload.start_time,
                                    end_time: conflictResolution.payload.end_time
                                };
                                return (
                                    <div
                                        key={item.date}
                                        className={`cr-conflict-row ${item.available ? "is-available" : "is-conflict"}`}
                                    >
                                        <div className="cr-conflict-row-main">
                                            <div>
                                                <strong className="cr-conflict-date">{fmtDate(item.date)}</strong>
                                                <span className="cr-conflict-time">
                                                    {item.available
                                                        ? `${formatTime12(item.start_time)} – ${formatTime12(item.end_time)}`
                                                        : item.conflict_type === "closed"
                                                            ? `${item.reason} (Auto-excluded)`
                                                            : item.reason}
                                                </span>
                                            </div>
                                            <span className={`cr-conflict-badge ${item.available ? "available" : "conflict"}`}>
                                                {item.available ? "Available" : item.conflict_type === "closed" ? "Excluded" : "Conflict"}
                                            </span>
                                        </div>

                                        {!item.available && conflictResolution.showOptionB && item.conflict_type !== "closed" && (
                                            <div className="cr-conflict-alt-box">
                                                {item.occupied_slots?.length > 0 && (
                                                    <div className="cr-conflict-occupied-note">
                                                        Occupied on this date:{" "}
                                                        {item.occupied_slots
                                                            .map((s) => `${formatTime12(s.start_time)} – ${formatTime12(s.end_time)}`)
                                                            .join(", ")}
                                                    </div>
                                                )}
                                                <div className="cr-conflict-alt-inputs">
                                                    <label>
                                                        <span>New Start Time</span>
                                                        <input
                                                            type="time"
                                                            value={custom.start_time}
                                                            onChange={(e) =>
                                                                setConflictResolution((prev) =>
                                                                    prev
                                                                        ? {
                                                                              ...prev,
                                                                              customSlots: {
                                                                                  ...prev.customSlots,
                                                                                  [item.date]: {
                                                                                      ...custom,
                                                                                      start_time: e.target.value
                                                                                  }
                                                                              }
                                                                          }
                                                                        : null
                                                                )
                                                            }
                                                        />
                                                    </label>
                                                    <label>
                                                        <span>New End Time</span>
                                                        <input
                                                            type="time"
                                                            value={custom.end_time}
                                                            onChange={(e) =>
                                                                setConflictResolution((prev) =>
                                                                    prev
                                                                        ? {
                                                                              ...prev,
                                                                              customSlots: {
                                                                                  ...prev.customSlots,
                                                                                  [item.date]: {
                                                                                      ...custom,
                                                                                      end_time: e.target.value
                                                                                  }
                                                                              }
                                                                          }
                                                                        : null
                                                                )
                                                            }
                                                        />
                                                    </label>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="cr-conflict-options">
                            {!conflictResolution.showOptionB ? (
                                <>
                                    <button
                                        type="button"
                                        className="cr-conflict-option-btn option-a"
                                        disabled={
                                            conflictResolution.resolving ||
                                            (conflictResolution.availability?.available_dates?.length || 0) === 0
                                        }
                                        onClick={handleResolveOptionA}
                                    >
                                        <strong>
                                            Option A — Reserve available dates only
                                            <span className="cr-conflict-rec-tag">Recommended</span>
                                        </strong>
                                        <span>
                                            {(conflictResolution.availability?.available_dates?.length || 0) > 0
                                                ? `Book ${conflictResolution.availability.available_dates.length} available date(s) and exclude conflicting date(s).`
                                                : "No available dates in this range."}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        className="cr-conflict-option-btn option-b"
                                        disabled={conflictResolution.resolving}
                                        onClick={() =>
                                            setConflictResolution((prev) =>
                                                prev ? { ...prev, showOptionB: true, error: "" } : null
                                            )
                                        }
                                    >
                                        <strong>Option B — Choose another time for the conflicting date</strong>
                                        <span>Pick an open time slot for each conflicting date and book all dates.</span>
                                    </button>

                                    <button
                                        type="button"
                                        className="cr-conflict-option-btn option-c"
                                        disabled={conflictResolution.resolving}
                                        onClick={() => setConflictResolution(null)}
                                    >
                                        <strong>Option C — Cancel the entire request</strong>
                                        <span>No reservation will be submitted.</span>
                                    </button>
                                </>
                            ) : (
                                <form onSubmit={handleResolveOptionBSubmit} className="cr-conflict-b-actions">
                                    <button
                                        type="button"
                                        className="cr-conflict-btn-sec"
                                        disabled={conflictResolution.resolving}
                                        onClick={() =>
                                            setConflictResolution((prev) =>
                                                prev ? { ...prev, showOptionB: false, error: "" } : null
                                            )
                                        }
                                    >
                                        ← Back to Options
                                    </button>
                                    <button
                                        type="button"
                                        className="cr-conflict-btn-danger"
                                        disabled={conflictResolution.resolving}
                                        onClick={() => setConflictResolution(null)}
                                    >
                                        Cancel Request
                                    </button>
                                    <PrimaryButton type="submit" disabled={conflictResolution.resolving}>
                                        {conflictResolution.resolving ? "Submitting..." : "Confirm & Book All Dates"}
                                    </PrimaryButton>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CreateReservation;