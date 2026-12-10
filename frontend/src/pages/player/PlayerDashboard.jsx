import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

import {
    cancelReservation,
    checkReservationAvailability,
    createReservation,
    generateReservationQR,
    invitePlayerToReservation,
    respondToReservationInvite,
    endReservationMatch,
    submitReservationMatchScore,
    confirmReservationMatchScore,
    getCourtAvailabilityRange,
    getCourtsByFacility,
    getFacilities,
    getOpenPlaySessions,
    getMyOpenPlaySessions,
    getReservations,
    getSports,
    joinOpenPlaySession,
    leaveOpenPlaySession,
    endOpenPlayMatch,
    submitOpenPlayScore,
    confirmOpenPlayScore,
    getPlayerProfile,
    updatePlayerProfile,
    updatePlayerAvatar,
    getCheckInStatus
} from "../../services/api";

import PrimaryButton from "../../components/PrimaryButton";
import TimeInput12 from "../../components/TimeInput12";
import "./PlayerDashboard.css";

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

const isSessionExpired = (session) => {
    if (!session) return true;
    if (["completed", "cancelled", "terminated"].includes(session.status)) {
        return true;
    }
    const dateStr = getDateKey(session.session_date);
    if (!dateStr || !session.end_time) return false;

    const timeStr = String(session.end_time).slice(0, 8);
    const fullTimeStr = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
    const sessionEnd = new Date(`${dateStr}T${fullTimeStr}`);

    if (Number.isNaN(sessionEnd.getTime())) return false;
    return new Date() >= sessionEnd;
};

const isReservationExpired = (resItem) => {
    if (!resItem) return true;
    if (["completed", "cancelled", "rejected"].includes(resItem.status)) {
        return true;
    }
    const dateStr = getDateKey(resItem.reservation_date);
    if (!dateStr || !resItem.end_time) return false;

    const timeStr = String(resItem.end_time).slice(0, 8);
    const fullTimeStr = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
    const reservationEnd = new Date(`${dateStr}T${fullTimeStr}`);

    if (Number.isNaN(reservationEnd.getTime())) return false;
    return new Date() >= reservationEnd;
};

function PlayerDashboard() {
    const { user, logout, updateUser } = useAuth();
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState("overview");

    // ---- DARK MODE (always dark) ----
    useEffect(() => {
        document.documentElement.setAttribute("data-player-theme", "dark");
    }, []);

    // ---- PROFILE STATE ----
    const [profileData, setProfileData] = useState(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);
    const [profileMsg, setProfileMsg] = useState({ type: "", text: "" });
    const [editMode, setEditMode] = useState(false);
    const [profileForm, setProfileForm] = useState({ first_name: "", last_name: "", phone: "" });
    const [avatarPreview, setAvatarPreview] = useState(null);
    const [avatarSaving, setAvatarSaving] = useState(false);
    const avatarInputRef = useRef(null);

    const [facilities, setFacilities] = useState([]);
    const [sports, setSports] = useState([]);
    const [courts, setCourts] = useState([]);
    const [reservations, setReservations] = useState([]);
    const [openPlay, setOpenPlay] = useState([]);
    const [selectedCalendarDate, setSelectedCalendarDate] = useState("");
    const [calendarMonth, setCalendarMonth] = useState(() => {
        const today = new Date();
        return new Date(today.getFullYear(), today.getMonth(), 1);
    });

    // Availability overlay for the player calendar (fetched per court context)
    const [calAvailability, setCalAvailability] = useState({});
    const [calReservedSlots, setCalReservedSlots] = useState({});
    const [hoveredAvailDate, setHoveredAvailDate] = useState("");
    const [calAvailLoading, setCalAvailLoading] = useState(false);

    // Reservation tab: facility/court filter for calendar
    const [calFacilityId, setCalFacilityId] = useState("");
    const [calCourtId, setCalCourtId] = useState("");
    const [calFacilityCourts, setCalFacilityCourts] = useState([]);

    // Inline booking: multi-date range selection on the dashboard calendar
    const [calRangeStart, setCalRangeStart] = useState("");
    const [calRangeEnd,   setCalRangeEnd]   = useState("");
    const [calHoverDate,  setCalHoverDate]  = useState("");
    const [inlineBooking, setInlineBooking] = useState({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" });
    const [inlineBookingError,     setInlineBookingError]     = useState("");
    const [inlineBookingSuccess,   setInlineBookingSuccess]   = useState("");
    const [inlineBookingSubmitting,setInlineBookingSubmitting]= useState(false);
    const [conflictResolution,     setConflictResolution]     = useState(null);
    const [inlineFormKey, setInlineFormKey] = useState(0);

    const [facilityId, setFacilityId] = useState("");

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        if (!message && !error) return undefined;
        const timer = setTimeout(() => {
            setMessage("");
            setError("");
        }, 5000);
        return () => clearTimeout(timer);
    }, [message, error]);

    useEffect(() => {
        if (!inlineBookingSuccess && !inlineBookingError) return undefined;
        const timer = setTimeout(() => {
            setInlineBookingSuccess("");
            setInlineBookingError("");
        }, 5000);
        return () => clearTimeout(timer);
    }, [inlineBookingSuccess, inlineBookingError]);

    useEffect(() => {
        if (!profileMsg.text) return undefined;
        const timer = setTimeout(() => {
            setProfileMsg({ type: "", text: "" });
        }, 5000);
        return () => clearTimeout(timer);
    }, [profileMsg]);

    const [showReservationModal, setShowReservationModal] =
        useState(false);

    const [myOpenPlaySessions, setMyOpenPlaySessions] = useState([]);
    const [myOpenPlayHistory, setMyOpenPlayHistory] = useState([]);
    const [openPlaySubTab, setOpenPlaySubTab] = useState("my-sessions");
    const [openPlaySportFilter, setOpenPlaySportFilter] = useState("");
    const [openPlaySearch, setOpenPlaySearch] = useState("");
    const [inviteEmails, setInviteEmails] = useState({});
    const [invitingReservationId, setInvitingReservationId] = useState(null);
    const [showScoreModal, setShowScoreModal] = useState(false);
    const [scoreSession, setScoreSession] = useState(null);
    const [scoreForm, setScoreForm] = useState({
        score_player_one: "",
        score_player_two: ""
    });
    const [submittingScore, setSubmittingScore] = useState(false);

    const [selectedQr, setSelectedQr] = useState(null);
    const [qrLoading, setQrLoading] = useState(false);
    const [checkInNotification, setCheckInNotification] = useState(null);
    const [dismissedCheckIns, setDismissedCheckIns] = useState(new Set());

    const [reservation, setReservation] = useState({
        court_id: "",
        reservation_date: "",
        start_time: "",
        end_time: "",
        number_of_players: 1
    });

    /*
     * =========================================================
     * LOAD PLAYER DATA
     * =========================================================
     */

    const refresh = useCallback(async () => {
        try {
            setError("");

            const facilityResponse = await getFacilities();
            const facilityData = facilityResponse?.data?.data || [];
            setFacilities(facilityData);

            // Load sports, reservations, and open-play sessions independently.
            // getMyOpenPlaySessions requires auth+player role, so isolate it
            // so a failure there does NOT wipe the browse-all sessions list.
            const [sportResponse, reservationResponse, openPlayResponse] =
                await Promise.all([
                    getSports(),
                    getReservations(),
                    getOpenPlaySessions()
                ]);

            setSports(sportResponse?.data?.data || []);
            setReservations(
                (reservationResponse?.data?.data || []).filter((r) => !isReservationExpired(r))
            );
            setOpenPlay(
                (openPlayResponse?.data?.data || []).filter((s) => !isSessionExpired(s))
            );

            // Fetch my sessions separately — silent fallback on any auth error
            try {
                const myOpenPlayResponse = await getMyOpenPlaySessions();
                setMyOpenPlaySessions(
                    (myOpenPlayResponse?.data?.data || []).filter((s) => !isSessionExpired(s))
                );
                setMyOpenPlayHistory(myOpenPlayResponse?.data?.history || []);
            } catch {
                setMyOpenPlaySessions([]);
                setMyOpenPlayHistory([]);
            }
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Unable to load player data."
            );
        }
    }, []);

    // Active (non-expired) reservations
    const activeReservations = useMemo(() => {
        return reservations.filter((r) => !isReservationExpired(r));
    }, [reservations]);

    // Active (non-expired) open play sessions
    const activeMyOpenPlaySessions = useMemo(() => {
        return myOpenPlaySessions.filter((s) => !isSessionExpired(s));
    }, [myOpenPlaySessions]);

    // Any session the player is currently checked-in to (live status)
    const hasLiveCheckedInSession = useMemo(() =>
        activeMyOpenPlaySessions.some((s) => Boolean(s.checked_in)),
    [activeMyOpenPlaySessions]);

    const activeOpenPlaySessions = useMemo(() => {
        return openPlay.filter((s) => !isSessionExpired(s));
    }, [openPlay]);

    useEffect(() => {
        refresh();
        // Periodically refresh every 20s so expired sessions auto-disappear in real time
        const intervalId = setInterval(() => {
            refresh();
        }, 20000);
        return () => clearInterval(intervalId);
    }, [refresh]);

    /*
     * =========================================================
     * CHECK-IN NOTIFICATION POLLING
     * =========================================================
     */

    useEffect(() => {
        const pollCheckIn = async () => {
            try {
                const response = await getCheckInStatus();
                const checkIns = response?.data?.data || [];
                const newCheckIn = checkIns.find(
                    (ci) => !dismissedCheckIns.has(ci.check_in_id)
                );
                if (newCheckIn && (!checkInNotification || checkInNotification.check_in_id !== newCheckIn.check_in_id)) {
                    setCheckInNotification(newCheckIn);
                }
            } catch {
                // silent — non-critical polling
            }
        };

        pollCheckIn();
        const intervalId = setInterval(pollCheckIn, 10000);
        return () => clearInterval(intervalId);
    }, [dismissedCheckIns, checkInNotification]);

    /*
     * =========================================================
     * LOAD PLAYER PROFILE (stats, avatar, recent matches)
     * =========================================================
     */

    const loadProfile = useCallback(async () => {
        setProfileLoading(true);
        setProfileMsg({ type: "", text: "" });
        try {
            const res = await getPlayerProfile();
            const data = res?.data?.data;
            if (data) {
                setProfileData(data);
                setProfileForm({
                    first_name: data.user.first_name || "",
                    last_name:  data.user.last_name  || "",
                    phone:      data.user.phone      || ""
                });
                setAvatarPreview(data.user.avatar_url || null);
            }
        } catch {
            // non-critical – silently fail
        } finally {
            setProfileLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === "settings" || activeTab === "overview") {
            loadProfile();
        }
    }, [activeTab, loadProfile]);

    /* ---------- avatar file pick ---------- */
    const handleAvatarFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => setAvatarPreview(ev.target.result);
        reader.readAsDataURL(file);
    };

    const saveAvatar = async () => {
        setAvatarSaving(true);
        setProfileMsg({ type: "", text: "" });
        try {
            await updatePlayerAvatar(avatarPreview);
            updateUser({ avatar_url: avatarPreview });
            setProfileMsg({ type: "success", text: "Avatar updated!" });
            if (profileData) {
                setProfileData((prev) => ({
                    ...prev,
                    user: { ...prev.user, avatar_url: avatarPreview }
                }));
            }
        } catch {
            setProfileMsg({ type: "error", text: "Failed to save avatar." });
        } finally {
            setAvatarSaving(false);
        }
    };

    const removeAvatar = async () => {
        setAvatarSaving(true);
        try {
            await updatePlayerAvatar(null);
            updateUser({ avatar_url: null });
            setAvatarPreview(null);
            if (profileData) {
                setProfileData((prev) => ({
                    ...prev,
                    user: { ...prev.user, avatar_url: null }
                }));
            }
            setProfileMsg({ type: "success", text: "Avatar removed." });
        } catch {
            setProfileMsg({ type: "error", text: "Failed to remove avatar." });
        } finally {
            setAvatarSaving(false);
        }
    };

    /* ---------- profile info save ---------- */
    const saveProfileInfo = async (e) => {
        e.preventDefault();
        setProfileSaving(true);
        setProfileMsg({ type: "", text: "" });
        try {
            const res = await updatePlayerProfile(profileForm);
            const updatedUser = res?.data?.data?.user;
            if (updatedUser) {
                updateUser(updatedUser);
                setProfileData((prev) => ({
                    ...prev,
                    user: { ...prev.user, ...updatedUser }
                }));
            }
            setEditMode(false);
            setProfileMsg({ type: "success", text: "Profile updated!" });
        } catch (err) {
            setProfileMsg({
                type: "error",
                text: err?.response?.data?.message || "Failed to update profile."
            });
        } finally {
            setProfileSaving(false);
        }
    };

    /* ---------- rank helpers ---------- */
    const RANK_CONFIG = {
        Novice:   { color: "#71807c", bg: "#f1f5f4", icon: "○" },
        Bronze:   { color: "#b45309", bg: "#fef3c7", icon: "◉" },
        Silver:   { color: "#475569", bg: "#e2e8f0", icon: "◎" },
        Gold:     { color: "#d97706", bg: "#fef9c3", icon: "★" },
        Platinum: { color: "#0e7c66", bg: "#e7f6f1", icon: "✦" }
    };

    // Load courts when calFacilityId changes
    useEffect(() => {
        if (!calFacilityId) { setCalFacilityCourts([]); setCalCourtId(""); return; }
        getCourtsByFacility(calFacilityId)
            .then((res) => {
                const list = res?.data?.data || [];
                setCalFacilityCourts(list);
                setCalCourtId(list[0]?.id ? String(list[0].id) : "");
            })
            .catch(() => { setCalFacilityCourts([]); setCalCourtId(""); });
    }, [calFacilityId]);

    // Load availability whenever selected court or month changes
    useEffect(() => {
        if (!calCourtId) {
            setCalAvailability({});
            setCalReservedSlots({});
            return;
        }
        setCalAvailLoading(true);
        const year = calendarMonth.getFullYear();
        const month = calendarMonth.getMonth();
        const start = `${year}-${String(month + 1).padStart(2, "0")}-01`;
        const lastDay = new Date(year, month + 1, 0).getDate();
        const end = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
        getCourtAvailabilityRange(calCourtId, start, end)
            .then((res) => {
                if (res.data.success) {
                    setCalAvailability(res.data.data || {});
                    setCalReservedSlots(res.data.reserved_slots || {});
                }
            })
            .catch(() => {
                setCalAvailability({});
                setCalReservedSlots({});
            })
            .finally(() => setCalAvailLoading(false));
    }, [calCourtId, calendarMonth]);


    /*
     * =================================================================
     * INLINE BOOKING (dashboard calendar)
     * =================================================================
     */

    const calAddDays = (dk, n) => { const d = new Date(dk + "T00:00:00"); d.setDate(d.getDate() + n); return getDateKey(d); };
    const calDatesBetween = (a, b) => { const r = []; let c = a; while (c <= b) { r.push(c); c = calAddDays(c, 1); } return r; };

    const calTodayStr = getDateKey(new Date());

    const calFinalDates = (() => {
        if (!calRangeStart) return [];
        if (!calRangeEnd)   return calAvailability[calRangeStart] === "closed" ? [] : [calRangeStart];
        const s = calRangeStart <= calRangeEnd ? calRangeStart : calRangeEnd;
        const e = calRangeStart <= calRangeEnd ? calRangeEnd   : calRangeStart;
        return calDatesBetween(s, e).filter(
            (dk) => dk >= calTodayStr && calAvailability[dk] !== "closed"
        );
    })();

    const calPreviewSet = (() => {
        if (!calRangeStart || calRangeEnd) return new Set();
        if (!calHoverDate) return new Set([calRangeStart]);
        const s = calRangeStart <= calHoverDate ? calRangeStart : calHoverDate;
        const e = calRangeStart <= calHoverDate ? calHoverDate  : calRangeStart;
        return new Set(calDatesBetween(s, e));
    })();

    const handleCalDayClick = (dk) => {
        const av = calAvailability[dk];
        if (dk < calTodayStr || av === "closed" || av === "fully_booked") return;
        setInlineBookingError(""); setInlineBookingSuccess("");
        if (!calRangeStart) {
            // No selection yet — set as start
            setCalRangeStart(dk); setCalRangeEnd(""); setCalHoverDate("");
        } else if (!calRangeEnd) {
            if (dk === calRangeStart) {
                // Tap same date — deselect
                setCalRangeStart(""); setCalRangeEnd(""); setCalHoverDate("");
            } else if (dk < calRangeStart) {
                // Tapped BEFORE start — make it the new start, reset end
                setCalRangeStart(dk); setCalRangeEnd(""); setCalHoverDate("");
            } else {
                // Tapped AFTER start — set as end date
                setCalRangeEnd(dk); setCalHoverDate("");
            }
        } else {
            // Both already set — reset and start fresh
            setCalRangeStart(dk); setCalRangeEnd(""); setCalHoverDate("");
        }
        setSelectedCalendarDate(dk);
    };

    const submitInlineBooking = async (e) => {
        e.preventDefault();
        setInlineBookingError(""); setInlineBookingSuccess("");
        if (calFinalDates.length === 0) { setInlineBookingError("Please select at least one date."); return; }
        if (!calCourtId)                { setInlineBookingError("Please select a court first."); return; }
        if (!inlineBooking.start_time)  { setInlineBookingError("Start time is required."); return; }
        if (!inlineBooking.end_time)    { setInlineBookingError("End time is required."); return; }
        if (inlineBooking.start_time >= inlineBooking.end_time) { setInlineBookingError("End time must be after start time."); return; }
        const payload = {
            court_id: Number(calCourtId),
            reservation_dates: calFinalDates,
            start_time: inlineBooking.start_time,
            end_time:   inlineBooking.end_time,
            number_of_players: Number(inlineBooking.number_of_players) || 1,
            purpose:    inlineBooking.purpose.trim() || null,
            notes:      inlineBooking.notes.trim()   || null,
        };

        setInlineBookingSubmitting(true);
        try {
            if (calFinalDates.length > 1) {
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
            if (!res.data.success) { setInlineBookingError(res.data.message || "Failed."); return; }
            setInlineBookingSuccess(res.data.message || `Reservation${calFinalDates.length > 1 ? "s" : ""} submitted for approval!`);
            setCalRangeStart(""); setCalRangeEnd(""); setCalHoverDate("");
            setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" });
            await refresh();
        } catch (err) {
            const ed = err.response?.data;
            if (err.response?.status === 409 && ed?.has_conflicts && calFinalDates.length > 1) {
                const initialSlots = {};
                for (const dk of ed.conflicting_dates || []) {
                    initialSlots[dk] = {
                        start_time: payload.start_time,
                        end_time: payload.end_time
                    };
                }
                setConflictResolution({
                    payload,
                    availability: ed,
                    customSlots: initialSlots,
                    showOptionB: false,
                    resolving: false,
                    error: ""
                });
                return;
            }
            setInlineBookingError(ed?.errors?.join("\n") || ed?.message || "Unable to create reservation.");
        } finally { setInlineBookingSubmitting(false); }
    };

    const handleResolveOptionA = async () => {
        if (!conflictResolution) return;
        const { payload, availability } = conflictResolution;
        const availableDates = availability?.available_dates || [];
        if (availableDates.length === 0) return;

        setConflictResolution((prev) => prev ? { ...prev, resolving: true, error: "" } : null);
        try {
            const res = await createReservation({
                ...payload,
                reservation_dates: availableDates
            });
            setConflictResolution(null);
            setInlineBookingSuccess(
                res.data?.message ||
                `Reserved ${availableDates.length} available date${availableDates.length > 1 ? "s" : ""}. Conflicting dates were excluded.`
            );
            setCalRangeStart(""); setCalRangeEnd(""); setCalHoverDate("");
            setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" });
            await refresh();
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
        const { payload, availability, customSlots } = conflictResolution;
        const results = availability?.results || [];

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
                    prev ? { ...prev, error: `End time must be after start time for ${formatDate(slot.reservation_date)}.` } : null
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
            setInlineBookingSuccess(res.data?.message || "All reservations submitted successfully!");
            setCalRangeStart(""); setCalRangeEnd(""); setCalHoverDate("");
            setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" });
            await refresh();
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
/*
     * =========================================================
     * LOAD COURTS FOR SELECTED FACILITY
     * =========================================================
     */

    const loadCourts = useCallback(async (selectedFacilityId) => {
        if (!selectedFacilityId) {
            setCourts([]);
            return;
        }

        try {
            setError("");

            const response = await getCourtsByFacility(
                selectedFacilityId
            );

            const loadedCourts =
                response?.data?.data || [];

            setCourts(loadedCourts);
        } catch (requestError) {
            setCourts([]);

            setError(
                requestError.response?.data?.message ||
                    "Unable to load courts."
            );
        }
    }, []);

    /*
     * =========================================================
     * FACILITY SELECTION
     * =========================================================
     */

    const selectFacility = async (value) => {
        setFacilityId(value);

        setReservation((current) => ({
            ...current,
            court_id: ""
        }));

        setCourts([]);

        if (!value) {
            return;
        }

        await loadCourts(value);
    };

    /*
     * =========================================================
     * RESERVATION MODAL
     * =========================================================
     */
const openReservation = async () => {
    setMessage("");
    setError("");

    try {
        const response = await getFacilities();
        const facilityData = response?.data?.data || [];

        setFacilities(facilityData);
        setShowReservationModal(true);

        if (facilityId) {
            await loadCourts(facilityId);
        }
    } catch (requestError) {
        setError(
            requestError.response?.data?.message ||
                "Unable to load facilities."
        );
    }
};

    const closeReservationModal = () => {
        setShowReservationModal(false);
        setError("");

        setFacilityId("");

        setCourts([]);

        setReservation({
            court_id: "",
            reservation_date: "",
            start_time: "",
            end_time: "",
            number_of_players: 1
        });
    };

    /*
     * =========================================================
     * SUBMIT RESERVATION
     * =========================================================
     */

    const submitReservation = async (event) => {
        event.preventDefault();
        event.stopPropagation();

        setError("");
        setMessage("");

        try {
            if (!facilityId) {
                setError("Please select a facility.");
                return;
            }

            if (!reservation.court_id) {
                setError("Please select a court.");
                return;
            }

            if (!reservation.reservation_date) {
                setError("Please select a reservation date.");
                return;
            }

            if (!reservation.start_time) {
                setError("Please select a start time.");
                return;
            }

            if (!reservation.end_time) {
                setError("Please select an end time.");
                return;
            }

            if (
                reservation.start_time >=
                reservation.end_time
            ) {
                setError(
                    "End time must be later than start time."
                );
                return;
            }

            const reservationData = {
                court_id: Number(reservation.court_id),
                reservation_date:
                    reservation.reservation_date,
                start_time:
                    reservation.start_time,
                end_time:
                    reservation.end_time,
                number_of_players: Number(
                    reservation.number_of_players
                )
            };

            const response =
                await createReservation(
                    reservationData
                );

            setMessage(
                response?.data?.message ||
                "Reservation submitted for approval."
            );

            setShowReservationModal(false);
            setFacilityId("");
            setCourts([]);

            setReservation({
                court_id: "",
                reservation_date: "",
                start_time: "",
                end_time: "",
                number_of_players: 1
            });

            await refresh();
            setActiveTab("reservations");
        } catch (requestError) {
            setError(
            requestError.response?.data?.message ||
                requestError.message ||
                "Reservation failed."
        );
    }
};

    /*
     * =========================================================
     * OPEN PLAY
     * =========================================================
     */

    const handleJoinOpenPlay = async (sessionId) => {
        setError("");
        setMessage("");

        try {
            const response = await joinOpenPlaySession(sessionId);
            setMessage(response.data?.message || "Successfully joined Open Play session!");
            setOpenPlaySubTab("my-sessions");
            await refresh();
            setActiveTab("open-play");
        } catch (joinError) {
            console.error("Join Open Play error:", joinError);
            setError(
                joinError.response?.data?.message ||
                "Failed to join Open Play session."
            );
        }
    };

    const handleLeaveOpenPlay = async (sessionId) => {
        setError("");
        setMessage("");

        try {
            const response = await leaveOpenPlaySession(sessionId);
            setMessage(response.data?.message || "You have left the Open Play session.");
            await refresh();
        } catch (leaveError) {
            console.error("Leave Open Play error:", leaveError);
            setError(
                leaveError.response?.data?.message ||
                "Failed to leave Open Play session."
            );
        }
    };

    const renderSessionParticipants = (item) => (
        <div className="player-participants-bottom">
            <div className="player-avatars-row">
                {item.participants && item.participants.length > 0 ? (
                    item.participants.map((p) => {
                        const participantName = `${p.first_name || "Player"} ${p.last_name || ""}`.trim();
                        return (
                            <div
                                key={p.user_id}
                                className="player-participant-chip"
                                title={participantName}
                            >
                                <div className={`player-avatar-item ${!p.avatar_url ? "initials" : ""}`}>
                                    {p.avatar_url ? (
                                        <img src={p.avatar_url} alt={participantName} />
                                    ) : (
                                        (p.first_name || "P").charAt(0).toUpperCase()
                                    )}
                                </div>
                                <span className="player-participant-name">
                                    {participantName}
                                    {p.checked_in ? " ✓" : ""}
                                </span>
                            </div>
                        );
                    })
                ) : (
                    <div
                        className="player-participant-chip"
                        title={`${user?.first_name || "Player"} ${user?.last_name || ""}`.trim()}
                    >
                        <div className={`player-avatar-item ${!user?.avatar_url ? "initials" : ""}`}>
                            {user?.avatar_url ? (
                                <img src={user.avatar_url} alt={user?.first_name || "Player"} />
                            ) : (
                                (user?.first_name || "P").charAt(0).toUpperCase()
                            )}
                        </div>
                        <span className="player-participant-name">
                            {`${user?.first_name || "Player"} ${user?.last_name || ""}`.trim()}
                        </span>
                    </div>
                )}
            </div>
            <span className="player-avatars-count">
                {item.participants?.length || item.current_players || 1} / {item.max_players} players
            </span>
        </div>
    );
    const handleEndOpenPlayMatch = async (sessionId) => {
        setError("");
        setMessage("");

        try {
            const response = await endOpenPlayMatch(sessionId, {});
            setMessage(response.data?.message || "Match end recorded!");
            await refresh();
        } catch (endError) {
            console.error("End Open Play match error:", endError);
            setError(
                endError.response?.data?.message ||
                "Failed to end Open Play match."
            );
        }
    };

    const openScoreModalForSession = (sessionItem) => {
        setScoreSession(sessionItem);
        setScoreForm({
            score_player_one: "",
            score_player_two: ""
        });
        setError("");
        setShowScoreModal(true);
    };

    const closeScoreModal = () => {
        setShowScoreModal(false);
        setScoreSession(null);
        setScoreForm({
            score_player_one: "",
            score_player_two: ""
        });
    };

    const handleScoreSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setMessage("");

        if (!scoreSession) return;

        const score1 = Number(scoreForm.score_player_one);
        const score2 = Number(scoreForm.score_player_two);

        if (!Number.isInteger(score1) || score1 < 0 || !Number.isInteger(score2) || score2 < 0) {
            setError("Scores must be non-negative whole numbers.");
            return;
        }

        setSubmittingScore(true);

        try {
            const response = scoreSession.isReservation
                ? await submitReservationMatchScore(scoreSession.id, {
                      host_score: score1,
                      guest_score: score2
                  })
                : await submitOpenPlayScore(scoreSession.id, {
                      score_player_one: score1,
                      score_player_two: score2
                  });

            setMessage(response.data?.message || "Score submitted successfully! Waiting for opponent confirmation.");
            closeScoreModal();
            await refresh();
        } catch (scoreError) {
            console.error("Submit Open Play score error:", scoreError);
            setError(
                scoreError.response?.data?.message ||
                "Failed to submit match score."
            );
        } finally {
            setSubmittingScore(false);
        }
    };

    const handleConfirmScore = async (sessionId) => {
        setError("");
        setMessage("");

        try {
            const response = await confirmOpenPlayScore(sessionId, {
                action: "confirm"
            });

            setMessage(response.data?.message || "Score confirmed and player statistics updated!");
            await Promise.all([refresh(), loadProfile()]);
        } catch (confirmError) {
            console.error("Confirm Open Play score error:", confirmError);
            setError(
                confirmError.response?.data?.message ||
                "Failed to confirm match score."
            );
        }
    };

    const handleDisputeScore = async (sessionId) => {
        setError("");
        setMessage("");

        try {
            const response = await confirmOpenPlayScore(sessionId, {
                action: "dispute"
            });

            setMessage(response.data?.message || "Score disputed. You can now submit the corrected score.");
            await refresh();
        } catch (disputeError) {
            console.error("Dispute Open Play score error:", disputeError);
            setError(
                disputeError.response?.data?.message ||
                "Failed to dispute match score."
            );
        }
    };

    const handleInviteToReservation = async (event, reservationId) => {
        event.preventDefault();
        const email = (inviteEmails[reservationId] || "").trim();
        if (!email) {
            setError("Enter the player's email address to send an invitation.");
            return;
        }
        setError("");
        setMessage("");
        setInvitingReservationId(reservationId);
        try {
            const response = await invitePlayerToReservation(reservationId, { email });
            setMessage(response.data?.message || "Player invited!");
            setInviteEmails((prev) => ({ ...prev, [reservationId]: "" }));
            await refresh();
        } catch (inviteError) {
            setError(inviteError.response?.data?.message || "Failed to invite player.");
        } finally {
            setInvitingReservationId(null);
        }
    };

    const handleRespondInvite = async (reservationId, status) => {
        setError("");
        setMessage("");
        try {
            const response = await respondToReservationInvite(reservationId, status);
            setMessage(response.data?.message || `Invitation ${status}.`);
            await refresh();
        } catch (respondError) {
            setError(respondError.response?.data?.message || "Failed to respond to invitation.");
        }
    };

    const handleEndReservationMatch = async (reservationId) => {
        setError("");
        setMessage("");
        try {
            const response = await endReservationMatch(reservationId);
            setMessage(response.data?.message || "Match end recorded!");
            await refresh();
        } catch (endError) {
            setError(endError.response?.data?.message || "Failed to end reservation match.");
        }
    };

    const handleConfirmReservationScore = async (reservationId) => {
        setError("");
        setMessage("");
        try {
            const response = await confirmReservationMatchScore(reservationId, { action: "confirm" });
            setMessage(response.data?.message || "Reservation score confirmed and stats updated!");
            await Promise.all([refresh(), loadProfile()]);
        } catch (confirmError) {
            setError(confirmError.response?.data?.message || "Failed to confirm reservation score.");
        }
    };

    const handleDisputeReservationScore = async (reservationId) => {
        setError("");
        setMessage("");
        try {
            const response = await confirmReservationMatchScore(reservationId, { action: "dispute" });
            setMessage(response.data?.message || "Score disputed. You can now submit the corrected score.");
            await refresh();
        } catch (disputeError) {
            setError(disputeError.response?.data?.message || "Failed to dispute reservation score.");
        }
    };

    const showOpenPlayQr = (sessionItem) => {
        if (!sessionItem.qr_data) {
            setError("QR code is not yet generated for this session.");
            return;
        }

        setSelectedQr({
            qr_data: sessionItem.qr_data,
            qr_token: sessionItem.qr_token,
            status: sessionItem.checked_in ? "used" : (sessionItem.qr_status || "active"),
            expires_at: sessionItem.qr_expires_at || sessionItem.end_time,
            title: sessionItem.title,
            session_id: sessionItem.id,
            facility_name: sessionItem.facility_name,
            court_name: sessionItem.court_names || sessionItem.court_name,
            session_date: sessionItem.session_date,
            start_time: sessionItem.start_time,
            end_time: sessionItem.end_time,
            type: "open_play"
        });

        setActiveTab("qr");
    };

    /*
     * =========================================================
     * GENERAL ACTION
     * =========================================================
     */

    const runAction = async (
        action,
        successMessage
    ) => {
        setError("");
        setMessage("");

        try {
            await action();

            setMessage(successMessage);

            await refresh();
        } catch (requestError) {
            console.error(
                "Action error:",
                requestError
            );

            setError(
                requestError.response?.data?.message ||
                    "Action failed."
            );
        }
    };

    /*
     * =========================================================
     * QR
     * =========================================================
     */

    const generateQr = async (reservationId) => {
        setError("");
        setMessage("");
        setQrLoading(true);

        try {
            const response =
                await generateReservationQR(
                    reservationId
                );

            setSelectedQr(
                response?.data?.data
            );

            setActiveTab("qr");

            setMessage(
                response?.data?.message ||
                    "QR code generated successfully."
            );
        } catch (requestError) {
            console.error(
                "QR generation error:",
                requestError
            );

            setError(
                requestError.response?.data?.message ||
                    "Unable to generate QR code."
            );
        } finally {
            setQrLoading(false);
        }
    };

    /*
     * =========================================================
     * UPCOMING RESERVATIONS
     * =========================================================
     */

    const upcomingReservations = useMemo(() => {
        const now = new Date();

        return activeReservations
            .filter((item) => {
                if (
                    item.status === "cancelled" ||
                    item.status === "rejected"
                ) {
                    return false;
                }

                const dateKey = getDateKey(item.reservation_date);

                if (!dateKey) {
                    return false;
                }

                const reservationDate =
                    new Date(
                        `${dateKey}T${
                            item.start_time ||
                            "00:00:00"
                        }`
                    );

                return reservationDate >= now;
            })
            .sort((a, b) => {
                const first =
                    new Date(
                        `${getDateKey(a.reservation_date)}T${
                            a.start_time ||
                            "00:00:00"
                        }`
                    );

                const second =
                    new Date(
                        `${getDateKey(b.reservation_date)}T${
                            b.start_time ||
                            "00:00:00"
                        }`
                    );

                return first - second;
            });
    }, [activeReservations]);

    const upcomingReservation =
        upcomingReservations[0];

    const facilityCourtReservations = useMemo(() => {
        return activeReservations.filter((item) => {
            if (calFacilityId && String(item.facility_id) !== String(calFacilityId)) {
                return false;
            }
            if (calCourtId && String(item.court_id) !== String(calCourtId)) {
                return false;
            }
            return true;
        });
    }, [activeReservations, calFacilityId, calCourtId]);

    const reservedDateCounts = useMemo(() => {
        const counts = new Map();

        facilityCourtReservations.forEach((item) => {
            if (["cancelled", "rejected"].includes(item.status)) {
                return;
            }

            const dateKey = getDateKey(item.reservation_date);

            if (dateKey) {
                counts.set(dateKey, (counts.get(dateKey) || 0) + 1);
            }
        });

        return counts;
    }, [facilityCourtReservations]);

    const calendarDays = useMemo(() => {
        const year = calendarMonth.getFullYear();
        const month = calendarMonth.getMonth();
        const leadingDays = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        return [
            ...Array(leadingDays).fill(null),
            ...Array.from(
                { length: daysInMonth },
                (_, index) => new Date(year, month, index + 1)
            )
        ];
    }, [calendarMonth]);

    const visibleReservations = useMemo(() => {
        if (!selectedCalendarDate) {
            return facilityCourtReservations;
        }

        return facilityCourtReservations.filter(
            (item) => getDateKey(item.reservation_date) === selectedCalendarDate
        );
    }, [facilityCourtReservations, selectedCalendarDate]);

    const pendingCount =
        activeReservations.filter(
            (item) =>
                item.status === "pending"
        ).length;

    const approvedCount =
        activeReservations.filter(
            (item) =>
                item.status === "approved"
        ).length;

    const cancelledCount =
        activeReservations.filter(
            (item) =>
                item.status === "cancelled"
        ).length;

    /*
     * =========================================================
     * HELPERS
     * =========================================================
     */

    const getFacilityName = (
        facilityIdValue
    ) => {
        const facility =
            facilities.find(
                (item) =>
                    String(item.id) ===
                    String(facilityIdValue)
            );

        return (
            facility?.name ||
            `Facility #${facilityIdValue}`
        );
    };

    const getSportName = (
        sportIdValue
    ) => {
        const sport =
            sports.find(
                (item) =>
                    String(item.id) ===
                    String(sportIdValue)
            );

        return (
            sport?.name ||
            `Sport #${sportIdValue}`
        );
    };

    const formatTime = (time) => {
        if (!time) {
            return "";
        }

        const [hourString, minute] =
            String(time).split(":");

        const hour = Number(hourString);

        if (Number.isNaN(hour)) {
            return time;
        }

        const suffix =
            hour >= 12 ? "PM" : "AM";

        const displayHour =
            hour % 12 || 12;

        return `${displayHour}:${minute} ${suffix}`;
    };

    const formatDate = (date) => {
        const dateKey = getDateKey(date);

        if (!dateKey) {
            return "";
        }

        const [year, month, day] = dateKey
            .split("-")
            .map(Number);
        const parsedDate = new Date(year, month - 1, day);

        return parsedDate.toLocaleDateString(
            "en-US",
            {
                month: "short",
                day: "numeric",
                year: "numeric"
            }
        );
    };

    const formatStatus = (status) => {
        if (!status) {
            return "";
        }

        return (
            status.charAt(0).toUpperCase() +
            status.slice(1)
        );
    };

    const openNewReservation = () => {
        setActiveTab("overview");
        openReservation();
    };

    const openReservationForDate = (date) => {
        setReservation((current) => ({
            ...current,
            reservation_date: date
        }));
        openNewReservation();
    };

    const showOpenPlay = () => {
        setActiveTab("open-play");
    };

    const showQrTab = () => {
        setActiveTab("qr");
    };

    /*
     * =========================================================
     * RENDER
     * =========================================================
     */

    return (
        <div className="player-dashboard">

            {/* MOBILE HEADER */}

            <header className="player-mobile-header">
                <button
                    type="button"
                    className="player-mobile-profile"
                    onClick={() => setActiveTab("settings")}
                >
                    <div className="player-sidebar-avatar">
                        {avatarPreview || user?.avatar_url ? (
                            <img
                                src={avatarPreview || user.avatar_url}
                                alt={`${user?.first_name || "Player"} avatar`}
                            />
                        ) : (
                            (user?.first_name || "P").charAt(0).toUpperCase()
                        )}
                    </div>
                    <div className="player-sidebar-user-info">
                        <strong>
                            {user?.first_name || "Player"}{" "}
                            {user?.last_name || ""}
                        </strong>
                        <span>Player</span>
                    </div>
                </button>

                <button
                    type="button"
                    className="player-btn player-btn-outline player-mobile-logout"
                    onClick={logout}
                >
                    Log out
                </button>
            </header>

            {/* SIDEBAR */}

            <aside className="player-sidebar">

                <button
                    type="button"
                    className="player-sidebar-profile"
                    onClick={() => setActiveTab("settings")}
                    title="View profile settings"
                >
                    <div className="player-sidebar-avatar">
                        {avatarPreview || user?.avatar_url ? (
                            <img
                                src={avatarPreview || user.avatar_url}
                                alt={`${user?.first_name || "Player"} avatar`}
                            />
                        ) : (
                            (user?.first_name || "P").charAt(0).toUpperCase()
                        )}
                    </div>
                    <div className="player-sidebar-user-info">
                        <strong>
                            {user?.first_name || "Player"}{" "}
                            {user?.last_name || ""}
                        </strong>
                        <span>Player</span>
                    </div>
                </button>

                <div className="player-side-label">
                    PLAYER
                </div>

                <button
                    className={`player-side-link ${
                        activeTab === "overview"
                            ? "active"
                            : ""
                    }`}
                    onClick={() => setActiveTab("overview")}
                >
                    <span>⌂</span>
                    Overview
                </button>

                <button
                    className={`player-side-link ${
                        activeTab ===
                        "reservations"
                            ? "active"
                            : ""
                    }`}
                    onClick={() =>
                        setActiveTab(
                            "reservations"
                        )
                    }
                >
                    <span>▣</span>
                    Reservations
                </button>

                <button
                    className={`player-side-link ${
                        activeTab === "qr"
                            ? "active"
                            : ""
                    }`}
                    onClick={() =>
                        setActiveTab("qr")
                    }
                >
                    <span>▦</span>
                    My QR codes
                </button>

                <button
                    className={`player-side-link ${
                        activeTab === "open-play"
                            ? "active"
                            : ""
                    }${hasLiveCheckedInSession ? " player-side-link-live" : ""}`}
                    onClick={() =>
                        setActiveTab(
                            "open-play"
                        )
                    }
                >
                    <span>◉</span>
                    Open play
                    {hasLiveCheckedInSession && (
                        <span className="player-side-live-badge">LIVE</span>
                    )}
                </button>

                <button
                    className={`player-side-link ${
                        activeTab === "settings"
                            ? "active"
                            : ""
                    }`}
                    onClick={() =>
                        setActiveTab("settings")
                    }
                >
                    <span>⚙</span>
                    Settings
                </button>

                <div className="player-side-bottom">

                    <button
                        className="player-side-link"
                        onClick={logout}
                    >
                        <span>↪</span>
                        Log out
                    </button>

                </div>

            </aside>

            {/* MAIN CONTENT */}

            <main className="player-dashboard-content">

                {message && (
                    <div className="player-alert player-alert-success">
                        {message}
                    </div>
                )}

                {checkInNotification && (
                    <div className="player-checkin-toast">
                        <div className="player-checkin-toast-icon">✅</div>
                        <div className="player-checkin-toast-content">
                            <strong>Your time starts now!</strong>
                            <p>
                                Proceed to {checkInNotification.court_name} at {checkInNotification.facility_name}
                            </p>
                        </div>
                        <button
                            type="button"
                            className="player-checkin-toast-dismiss"
                            onClick={() => {
                                setDismissedCheckIns((prev) => new Set([...prev, checkInNotification.check_in_id]));
                                setCheckInNotification(null);
                            }}
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {error && (
                    <div className="player-alert player-alert-error">
                        {error}
                    </div>
                )}

                {/* =====================================================
                    OVERVIEW
                ===================================================== */}

                {activeTab === "overview" && (
                    <section className="player-dash-tab">

                        <div className="player-dash-head">

                            <div>

                                <span className="player-eyebrow">
                                    PLAYER PORTAL
                                </span>

                                <h1>
                                    Good evening,{" "}
                                    {user?.first_name ||
                                        "Player"}
                                    .
                                </h1>

                                <p>
                                    Here is your
                                    reservation
                                    overview.
                                </p>

                            </div>


                        </div>

                        <div className="player-metric-grid player-metric-grid-overview">

                            <div className="player-metric">
                                <span>Upcoming</span>
                                <strong>{upcomingReservations.length}</strong>
                            </div>

                            <div className="player-metric">
                                <span>Total Bookings</span>
                                <strong>{reservations.length}</strong>
                            </div>

                            <div className="player-metric">
                                <span>Matches</span>
                                <strong>{profileData?.stats?.matches_played ?? 0}</strong>
                            </div>

                            <div className="player-metric">
                                <span style={{ color: "var(--lime)" }}>Wins</span>
                                <strong style={{ color: "var(--lime)" }}>{profileData?.stats?.wins ?? 0}</strong>
                            </div>

                            <div className="player-metric">
                                <span style={{ color: "#ef4444" }}>Losses</span>
                                <strong style={{ color: "#ef4444" }}>{profileData?.stats?.losses ?? 0}</strong>
                            </div>

                            <div className="player-metric">
                                <span>Win Rate</span>
                                <strong>{profileData?.stats?.win_rate ?? 0}%</strong>
                            </div>

                        </div>

                        <div className="player-two-col">

                            <div className="player-panel">

                                <div className="player-panel-head">

                                    <h3>
                                        Upcoming
                                        reservation
                                    </h3>

                                    <button
                                        className="player-text-btn"
                                        onClick={() =>
                                            setActiveTab(
                                                "reservations"
                                            )
                                        }
                                    >
                                        View all
                                    </button>

                                </div>

                                {upcomingReservation ? (
                                    <div className="player-booking-preview">

                                        <div className="player-date-box">

                                            <strong>
                                                {new Date(
                                                    `${getDateKey(
                                                        upcomingReservation.reservation_date
                                                    )}T00:00:00`
                                                ).toLocaleDateString(
                                                    "en-US",
                                                    {
                                                        month: "short"
                                                    }
                                                )}
                                            </strong>

                                            <span>
                                                {new Date(
                                                    `${getDateKey(
                                                        upcomingReservation.reservation_date
                                                    )}T00:00:00`
                                                ).getDate()}
                                            </span>

                                        </div>

                                        <div className="player-booking-info">

                                            <strong>
                                                {
                                                    upcomingReservation.facility_name ||
                                                    "Sports Facility"
                                                }
                                            </strong>

                                            <span>
                                                {
                                                    upcomingReservation.court_name ||
                                                    "Court"
                                                }
                                            </span>

                                            <small>
                                                {formatDate(
                                                    upcomingReservation.reservation_date
                                                )}{" "}
                                                ·{" "}
                                                {formatTime(
                                                    upcomingReservation.start_time
                                                )}{" "}
                                                -{" "}
                                                {formatTime(
                                                    upcomingReservation.end_time
                                                )}
                                            </small>

                                        </div>

                                        <span
                                            className={`player-status player-status-${upcomingReservation.status}`}
                                        >
                                            {formatStatus(
                                                upcomingReservation.status
                                            )}
                                        </span>

                                        {upcomingReservation.status === "approved" && (
                                            <button
                                                type="button"
                                                className="player-table-btn player-booking-qr-btn"
                                                onClick={() =>
                                                    generateQr(
                                                        upcomingReservation.id
                                                    )
                                                }
                                                disabled={qrLoading}
                                            >
                                                {qrLoading
                                                    ? "Loading..."
                                                    : "Show QR"}
                                            </button>
                                        )}

                                    </div>
                                ) : (
                                    <div className="player-empty-state">

                                        <h3>
                                            No upcoming
                                            reservation
                                        </h3>

                                        <p>
                                            Book a court
                                            to get
                                            started.
                                        </p>

                                        <button
                                            className="player-btn player-btn-primary"
                                            onClick={() => setActiveTab("reservations")}
                                        >
                                            My Reservations
                                        </button>

                                    </div>
                                )}

                            </div>

                            <div className="player-panel">

                                <div className="player-panel-head">
                                    <h3>
                                        Quick actions
                                    </h3>
                                </div>

                                <div className="player-quick-actions">

                                    <button
                                        onClick={() => setActiveTab("reservations")}
                                    >
                                        <span>▣</span>
                                        My Reservations
                                    </button>

                                    <button
                                        onClick={
                                            showQrTab
                                        }
                                    >
                                        <span>▦</span>
                                        Show QR
                                    </button>

                                    <button
                                        onClick={
                                            showOpenPlay
                                        }
                                    >
                                        <span>◉</span>
                                        Open play
                                    </button>

                                </div>

                            </div>

                        </div>

                        {/* JOINED OPEN PLAY SESSIONS IN OVERVIEW */}
                        {activeMyOpenPlaySessions.length > 0 && (
                            <div className="player-panel player-overview-openplay" style={{ marginTop: "24px" }}>
                                <div className="player-panel-head">
                                    <div>
                                        <span className="player-eyebrow">OPEN PLAY</span>
                                        <h3>My Joined Open Play Sessions</h3>
                                    </div>
                                    <button
                                        className="player-text-btn"
                                        onClick={() => {
                                            setActiveTab("open-play");
                                            setOpenPlaySubTab("my-sessions");
                                        }}
                                    >
                                        View in Open Play ({activeMyOpenPlaySessions.length}) →
                                    </button>
                                </div>

                                <div className="player-match-grid">
                                    {activeMyOpenPlaySessions.map((item) => {
                                        const isCheckedIn = Boolean(item.checked_in || item.participant_status === "checked_in");
                                        return (
                                            <div className="player-match-card" key={item.id}>
                                                <div className="player-match-top">
                                                    <span className="player-match-sport">
                                                        {item.sport_name || getSportName(item.sport_id)}
                                                    </span>
                                                    <span className={`player-status player-status-${isCheckedIn ? "approved" : "pending"}`}>
                                                        {isCheckedIn ? "Checked In" : "Check-in Required"}
                                                    </span>
                                                </div>

                                                <h3>{item.title}</h3>
                                                <p><strong>Facility:</strong> {item.facility_name}</p>
                                                {(item.court_names || item.court_name) && (
                                                    <p><strong>Court(s):</strong> {item.court_names || item.court_name}</p>
                                                )}
                                                <p><strong>Date:</strong> {formatDate(item.session_date)}</p>
                                                <p><strong>Time:</strong> {formatTime(item.start_time)} - {formatTime(item.end_time)}</p>

                                                {item.qr_data && !isCheckedIn && (
                                                    <button
                                                        type="button"
                                                        className="player-btn player-btn-secondary player-full-btn"
                                                        style={{ marginTop: "10px" }}
                                                        onClick={() => showOpenPlayQr(item)}
                                                    >
                                                        Show Check-in QR
                                                    </button>
                                                )}

                                                {renderSessionParticipants(item)}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                    </section>
                )}

                {/* =====================================================
                    RESERVATIONS
                ===================================================== */}

                {activeTab === "reservations" && (
                    <section className="player-dash-tab">

                        <div className="player-dash-head">

                            <div>

                                <span className="player-eyebrow">
                                    PLAYER PORTAL
                                </span>

                                <h1>
                                    Reservations
                                </h1>

                                <p>
                                    View and manage
                                    your court
                                    reservations.
                                </p>

                            </div>


                        </div>

                        {/* ── Facility & Court Selector ── */}
                        <div style={{ background: "#15181f", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: "18px 20px", marginBottom: 20 }}>
                            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
                                <div style={{ flex: 1, minWidth: 180 }}>
                                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#fff", marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>Facility</label>
                                    <select
                                        style={{ width: "100%", border: calFacilityId ? "1.5px solid #b5e32d" : "1.5px solid rgba(255,255,255,0.15)", borderRadius: 9, padding: "9px 12px", fontSize: 13, background: "rgba(255,255,255,0.06)", color: "#fff", cursor: "pointer", fontFamily: "inherit", outline: "none" }}
                                        value={calFacilityId}
                                        onChange={(e) => { setCalFacilityId(e.target.value); setCalCourtId(""); }}
                                    >
                                        <option value="" style={{ background: "#15181f", color: "rgba(255,255,255,0.4)" }}>-- Choose a facility --</option>
                                        {facilities.map((f) => (
                                            <option key={f.id} value={f.id} style={{ background: "#15181f", color: "#fff" }}>{f.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div style={{ flex: 1, minWidth: 160 }}>
                                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#fff", marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 }}>Court</label>
                                    <select
                                        style={{ width: "100%", border: calCourtId ? "1.5px solid #b5e32d" : "1.5px solid rgba(255,255,255,0.15)", borderRadius: 9, padding: "9px 12px", fontSize: 13, background: "rgba(255,255,255,0.06)", color: "#fff", cursor: calFacilityId ? "pointer" : "not-allowed", fontFamily: "inherit", outline: "none", opacity: calFacilityId ? 1 : 0.5 }}
                                        value={calCourtId}
                                        onChange={(e) => setCalCourtId(e.target.value)}
                                        disabled={!calFacilityId || calFacilityCourts.length === 0}
                                    >
                                        <option value="" style={{ background: "#15181f", color: "rgba(255,255,255,0.4)" }}>{calFacilityId ? "-- Choose a court --" : "Select facility first"}</option>
                                        {calFacilityCourts.map((c) => (
                                            <option key={c.id} value={c.id} style={{ background: "#15181f", color: "#fff" }}>{c.name}</option>
                                        ))}
                                    </select>
                                </div>
                                {calCourtId && (
                                    <PrimaryButton
                                        type="button"
                                        onClick={() => { if (calRangeStart) { setInlineBookingError(""); setInlineBookingSuccess(""); setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" }); } }}
                                        disabled={!calRangeStart}
                                        style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                                    >
                                        Book Selected Date{calRangeEnd && calRangeEnd !== calRangeStart ? "s" : ""}
                                    </PrimaryButton>
                                )}
                            </div>
                            {calCourtId ? (
                                <p style={{ margin: "10px 0 0", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                                    Showing availability for <strong style={{ color: "#b5e32d" }}>{calFacilityCourts.find(c => String(c.id) === String(calCourtId))?.name}</strong>
                                </p>
                            ) : (
                                <p style={{ margin: "10px 0 0", fontSize: 11, color: "rgba(255,255,255,0.45)" }}>Select a facility and court to see live availability on the calendar.</p>
                            )}
                        </div>

                        <div className="player-reservations-layout">

                            <section
                                className="player-calendar-panel"
                                aria-label="Reservation calendar"
                            >

                                <div className="player-calendar-heading">
                                    <h2>Calendar</h2>

                                    <div className="player-calendar-month-controls">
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
                                            {calendarMonth.toLocaleDateString(
                                                "en-US",
                                                {
                                                    month: "long",
                                                    year: "numeric"
                                                }
                                            )}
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

                                <div className="player-calendar-grid">
                                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                                        (weekday) => (
                                            <span
                                                className="player-calendar-weekday"
                                                key={weekday}
                                            >
                                                {weekday}
                                            </span>
                                        )
                                    )}

                                    {calendarDays.map((day, index) => {
                                        if (!day) {
                                            return (
                                                <span
                                                    className="player-calendar-blank"
                                                    key={`blank-${index}`}
                                                    aria-hidden="true"
                                                />
                                            );
                                        }

                                        const dateKey = getDateKey(day);
                                        const reservationCount =
                                            reservedDateCounts.get(dateKey) || 0;
                                        const todayKey = getDateKey(new Date());
                                        const isToday = dateKey === todayKey;
                                        const isPast = day < new Date(new Date().setHours(0,0,0,0));
                                        const isSelected = dateKey === calRangeStart || dateKey === calRangeEnd || dateKey === selectedCalendarDate;
                                        const isRangeStart = dateKey === calRangeStart;
                                        const isRangeEnd   = dateKey === calRangeEnd;
                                        const isInRange    = calRangeStart && calRangeEnd
                                            ? dateKey > (calRangeStart <= calRangeEnd ? calRangeStart : calRangeEnd) && dateKey < (calRangeStart <= calRangeEnd ? calRangeEnd : calRangeStart)
                                            : false;
                                        const isInPreview  = !isSelected && calPreviewSet.has(dateKey);
                                        const avail = calAvailability[dateKey];

                                        // Availability border color
                                        const availBorderMap = {
                                            available:    "#28a745",
                                            partial:      "#ffc107",
                                            fully_booked: "#dc3545",
                                            closed:       "#adb5bd",
                                        };
                                        const availLabelMap = {
                                            available:    "Available",
                                            partial:      "Some slots left",
                                            fully_booked: "Fully booked",
                                            closed:       "Closed",
                                        };
                                        const availBorder = availBorderMap[avail];
                                        const availTitle = avail
                                            ? `${availLabelMap[avail]}${reservationCount ? ` · ${reservationCount} reservation${reservationCount > 1 ? "s" : ""}` : ""}`
                                            : reservationCount
                                                ? `${reservationCount} reservation${reservationCount === 1 ? "" : "s"}`
                                                : undefined;

                                        const hoveredSlots = calReservedSlots[dateKey] || [];
                                        const showHoverCard = !isPast && hoveredAvailDate === dateKey && hoveredSlots.length > 0;
                                        const colIndex = index % 7;
                                        const alignClass = colIndex <= 1 ? " align-left" : colIndex >= 5 ? " align-right" : "";

                                        return (
                                            <button
                                                type="button"
                                                className={`player-calendar-day${reservationCount ? " has-reservation" : ""}${isRangeStart ? " range-start" : ""}${isRangeEnd ? " range-end" : ""}${isSelected ? " selected" : ""}${isInRange ? " in-range" : ""}${isInPreview ? " preview" : ""}${isToday ? " today" : ""}${isPast ? " past" : ""}`}
                                                key={dateKey}
                                                style={
                                                    availBorder && !isSelected
                                                        ? { outline: `2px solid ${availBorder}`, outlineOffset: "-2px" }
                                                        : undefined
                                                }
                                                aria-label={`${day.toLocaleDateString(
                                                    "en-US",
                                                    {
                                                        month: "long",
                                                        day: "numeric",
                                                        year: "numeric"
                                                    }
                                                )}${
                                                    reservationCount
                                                        ? `, ${reservationCount} reservation${
                                                              reservationCount === 1
                                                                  ? ""
                                                                  : "s"
                                                          }`
                                                        : ""
                                                }`}
                                                aria-pressed={isSelected}
                                                aria-current={
                                                    isToday ? "date" : undefined
                                                }
                                                title={availTitle}
                                                disabled={isPast}
                                                onClick={() => handleCalDayClick(dateKey)}
                                                onMouseEnter={() => {
                                                    if (!isPast) setHoveredAvailDate(dateKey);
                                                    if (calRangeStart && !calRangeEnd && !isPast) setCalHoverDate(dateKey);
                                                }}
                                                onMouseLeave={() => {
                                                    setHoveredAvailDate("");
                                                    setCalHoverDate("");
                                                }}
                                                onFocus={() => {
                                                    if (!isPast) setHoveredAvailDate(dateKey);
                                                }}
                                                onBlur={() => setHoveredAvailDate("")}
                                            >
                                                <span>{isPast ? "—" : day.getDate()}</span>
                                                {reservationCount > 0 && (
                                                    <i aria-hidden="true" />
                                                )}
                                                {avail && !reservationCount && (
                                                    <span style={{
                                                        display: "block",
                                                        width: 5, height: 5,
                                                        borderRadius: "50%",
                                                        background: availBorderMap[avail],
                                                        margin: "2px auto 0"
                                                    }} aria-hidden="true" />
                                                )}
                                                {showHoverCard && (
                                                    <div className={`player-cal-hover-card${alignClass}`} role="tooltip">
                                                        <div className="player-cal-hover-head">
                                                            <strong>{formatDate(dateKey)}</strong>
                                                            <span className={`player-cal-hover-pill ${avail || "partial"}`}>
                                                                {avail === "fully_booked" ? "Fully booked" : "Reserved times"}
                                                            </span>
                                                        </div>
                                                        <ul className="player-cal-hover-list">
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

                                <div className="player-calendar-legend">
                                    <span className="player-calendar-legend-dot" />
                                    <span>Reserved</span>
                                    {Object.keys(calAvailability).length > 0 && (<>
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 8 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#28a745", display: "inline-block" }} />
                                            <span style={{ fontSize: 11 }}>Available</span>
                                        </span>
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ffc107", display: "inline-block" }} />
                                            <span style={{ fontSize: 11 }}>Partial</span>
                                        </span>
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#dc3545", display: "inline-block" }} />
                                            <span style={{ fontSize: 11 }}>Full/Closed</span>
                                        </span>
                                    </>)}
                                    {calAvailLoading && <span style={{ fontSize: 11, color: "#888", marginLeft: 6 }}>Loading…</span>}
                                    {(selectedCalendarDate || calRangeStart) && (
                                        <button
                                            type="button"
                                            className="player-calendar-clear"
                                            onClick={() => {
                                                setSelectedCalendarDate("");
                                                setCalRangeStart("");
                                                setCalRangeEnd("");
                                                setCalHoverDate("");
                                                setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" });
                                                setInlineBookingError("");
                                                setInlineBookingSuccess("");
                                            }}
                                        >
                                            Clear dates
                                        </button>
                                    )}
                                </div>

                                {calRangeStart && (
                                    <div style={{ marginTop: 16, background: "#15181f", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, padding: "18px 20px" }}>
                                        <div style={{ marginBottom: 12, fontSize: 13, color: "#b5e32d", fontWeight: 700 }}>
                                            Booking Details
                                            <span style={{ fontWeight: 400, fontSize: 12, color: "rgba(255,255,255,0.5)", marginLeft: 8 }}>
                                                {calRangeEnd && calRangeEnd !== calRangeStart
                                                    ? `${calFinalDates.length} day${calFinalDates.length !== 1 ? "s" : ""} selected`
                                                    : formatDate(calRangeStart)}
                                            </span>
                                            <button type="button" onClick={() => { setInlineBookingError(""); setInlineBookingSuccess(""); setInlineBooking({ start_time: "", end_time: "", number_of_players: 1, purpose: "", notes: "" }); setInlineFormKey(k => k + 1); }} style={{ marginLeft: 10, background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 12 }}>✕ Clear</button>
                                        </div>
                                        {inlineBookingError && <div style={{ background: "rgba(220,53,69,0.15)", border: "1px solid rgba(220,53,69,0.3)", color: "#ff7c8a", borderRadius: 8, padding: "8px 12px", fontSize: 12, marginBottom: 10, whiteSpace: "pre-line" }}>{inlineBookingError}</div>}
                                        {inlineBookingSuccess && <div style={{ background: "rgba(181,227,45,0.12)", border: "1px solid rgba(181,227,45,0.3)", color: "#b5e32d", borderRadius: 8, padding: "8px 12px", fontSize: 12, marginBottom: 10 }}>{inlineBookingSuccess}</div>}
                                        <form key={inlineFormKey} onSubmit={submitInlineBooking} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                                                <div style={{ flex: 1, minWidth: 120 }}>
                                                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>Start Time</label>
                                                    <TimeInput12 value={inlineBooking.start_time} onChange={e => setInlineBooking(p => ({ ...p, start_time: e.target.value }))} required />
                                                </div>
                                                <div style={{ flex: 1, minWidth: 120 }}>
                                                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>End Time</label>
                                                    <TimeInput12 value={inlineBooking.end_time} onChange={e => setInlineBooking(p => ({ ...p, end_time: e.target.value }))} required />
                                                </div>
                                                <div style={{ flex: 1, minWidth: 90 }}>
                                                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>Players</label>
                                                    <input type="number" min="1" value={inlineBooking.number_of_players} onChange={e => setInlineBooking(p => ({ ...p, number_of_players: e.target.value }))} required style={{ width: "100%", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: "8px 10px", color: "#fff", fontSize: 13, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }} />
                                                </div>
                                            </div>
                                            <div>
                                                <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>Purpose <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span></label>
                                                <input type="text" placeholder="e.g. Basketball practice" value={inlineBooking.purpose} onChange={e => setInlineBooking(p => ({ ...p, purpose: e.target.value }))} style={{ width: "100%", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8, padding: "8px 10px", color: "#fff", fontSize: 13, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }} />
                                            </div>
                                            <PrimaryButton
                                                type="submit"
                                                fullWidth
                                                disabled={inlineBookingSubmitting || calFinalDates.length === 0}
                                                loading={inlineBookingSubmitting}
                                                loadingText="Submitting..."
                                                style={{ marginTop: 4 }}
                                            >
                                                {calFinalDates.length > 1 ? `Reserve ${calFinalDates.length} Days` : "Submit Reservation"}
                                            </PrimaryButton>
                                        </form>
                                    </div>
                                )}

                            </section>

                            <div className="player-table-panel">

                                <div className="player-panel-head player-reservation-list-head">
                                    <div>
                                        <h3>
                                            {selectedCalendarDate
                                                ? `Reservations for ${formatDate(
                                                      selectedCalendarDate
                                                  )}`
                                                : "All reservations"}
                                        </h3>
                                        <p>
                                            {visibleReservations.length} reservation
                                            {visibleReservations.length === 1
                                                ? ""
                                                : "s"}
                                        </p>
                                    </div>

                                    {selectedCalendarDate && (
                                        <button
                                            type="button"
                                            className="player-text-btn"
                                            onClick={() =>
                                                setSelectedCalendarDate("")
                                            }
                                        >
                                            Show all
                                        </button>
                                    )}
                                </div>

                            {activeReservations.length ===
                            0 ? (
                                <div className="player-empty-state">

                                    <h3>
                                        No reservations
                                        yet
                                    </h3>

                                    <p>
                                        Your
                                        reservations
                                        will appear
                            ) : visibleReservations.length === 0 ? (
                                <div className="player-empty-state">
                                    <h3>No reservations on this date</h3>
                                    <p>Choose another marked or unmarked day.</p>
                                </div>

                                        here.
                                    </p>

                                </div>
                            ) : (
                                <table className="player-table">

                                    <thead>

                                        <tr>
                                            <th>
                                                Facility
                                            </th>

                                            <th>
                                                Court
                                            </th>

                                            <th>
                                                Date
                                            </th>

                                            <th>
                                                Time
                                            </th>

                                            <th>
                                                Status
                                            </th>

                                            <th>
                                                Action
                                            </th>
                                        </tr>

                                    </thead>

                                    <tbody>

                                        {visibleReservations.map(
                                            (item) => (
                                                <tr
                                                    key={
                                                        item.id
                                                    }
                                                >

                                                    <td>
                                                        <strong>
                                                            {
                                                                item.facility_name ||
                                                                "Facility"
                                                            }
                                                        </strong>
                                                    </td>

                                                    <td>
                                                        {
                                                            item.court_name ||
                                                            "Court"
                                                        }
                                                    </td>

                                                    <td>
                                                        {formatDate(
                                                            item.reservation_date
                                                        )}
                                                    </td>

                                                    <td>
                                                        {formatTime(
                                                            item.start_time
                                                        )}{" "}
                                                        -{" "}
                                                        {formatTime(
                                                            item.end_time
                                                        )}
                                                    </td>

                                                    <td>

                                                        <span
                                                            className={`player-status player-status-${item.status}`}
                                                        >
                                                            {formatStatus(
                                                                item.status
                                                            )}
                                                        </span>

                                                    </td>

                                                    <td className="player-actions-cell">

                                                        {item.status ===
                                                            "approved" && (
                                                            <button
                                                                className="player-table-btn"
                                                                onClick={() =>
                                                                    generateQr(
                                                                        item.id
                                                                    )
                                                                }
                                                                disabled={
                                                                    qrLoading
                                                                }
                                                            >
                                                                {qrLoading
                                                                    ? "Loading..."
                                                                    : "Show QR"}
                                                            </button>
                                                        )}

                                                        {item.status ===
                                                            "pending" && (
                                                            <button
                                                                className="player-table-btn player-table-btn-danger"
                                                                onClick={() =>
                                                                    runAction(
                                                                        () =>
                                                                            cancelReservation(
                                                                                item.id
                                                                            ),
                                                                        "Reservation cancelled."
                                                                    )
                                                                }
                                                            >
                                                                Cancel
                                                            </button>
                                                        )}

                                                    </td>

                                                </tr>
                                            )
                                        )}

                                    </tbody>

                                </table>
                            )}

                        </div>

                        </div>

                    </section>
                )}

                {/* =====================================================
                    QR CODES
                ===================================================== */}

                {activeTab === "qr" && (
                    <section className="player-dash-tab">

                        <div className="player-dash-head">

                            <div>

                                <span className="player-eyebrow">
                                    PLAYER PORTAL
                                </span>

                                <h1>
                                    My QR codes
                                </h1>

                                <p>
                                    Use your approved
                                    reservation QR
                                    code for
                                    facility
                                    check-in.
                                </p>

                            </div>

                        </div>

                        <div className="player-panel player-qr-panel">

                            {selectedQr ? (
                                <div className="player-qr-display">

                                    <div className="player-qr-image-wrapper">

                                        <img
                                            src={
                                                selectedQr.qr_data
                                            }
                                            alt="Reservation QR code"
                                        />

                                    </div>

                                    <div className="player-qr-details">

                                        <span className={`player-status player-status-${selectedQr.status === "used" ? "pending" : "approved"}`}>
                                            {selectedQr.status === "used"
                                                ? "Checked In"
                                                : formatStatus(selectedQr.status)}
                                        </span>

                                        <h2>
                                            {selectedQr.type === "open_play"
                                                ? `Open Play: ${selectedQr.title || `Session #${selectedQr.session_id || ""}`}`
                                                : `Reservation #${selectedQr.reservation_id}`}
                                        </h2>

                                        <p>
                                            {selectedQr.type === "open_play"
                                                ? `Present this QR code when arriving at ${selectedQr.facility_name || "the facility"}${selectedQr.court_name ? ` (${selectedQr.court_name})` : ""}.`
                                                : "This QR code is associated with your approved reservation."}
                                        </p>

                                        <div className="player-qr-info">

                                            <div>
                                                <span>
                                                    QR status
                                                </span>

                                                <strong>
                                                    {selectedQr.status === "used"
                                                        ? "Checked In (Used)"
                                                        : formatStatus(selectedQr.status)}
                                                </strong>
                                            </div>

                                            <div>
                                                <span>
                                                    {selectedQr.type === "open_play" && selectedQr.session_date
                                                        ? "Session Window"
                                                        : "Expires"}
                                                </span>

                                                <strong>
                                                    {selectedQr.type === "open_play" && selectedQr.session_date
                                                        ? `${formatDate(selectedQr.session_date)} · ${formatTime(selectedQr.start_time)} - ${formatTime(selectedQr.end_time)}`
                                                        : selectedQr.expires_at}
                                                </strong>
                                            </div>

                                        </div>

                                        <p className="player-qr-note">
                                            Present this
                                            QR code to
                                            the facility
                                            owner or
                                            administrator
                                            when checking
                                            in.
                                        </p>

                                    </div>

                                </div>
                            ) : (
                                <div className="player-empty-state">

                                    <div className="player-empty-icon">
                                        ▦
                                    </div>

                                    <h3>
                                        No QR code
                                        selected
                                    </h3>

                                    <p>
                                        Go to My
                                        reservations
                                        and select
                                        "Show QR" on
                                        an approved
                                        reservation.
                                    </p>

                                    <button
                                        className="player-btn player-btn-primary"
                                        onClick={() =>
                                            setActiveTab(
                                                "reservations"
                                            )
                                        }
                                    >
                                        View reservations
                                    </button>

                                </div>
                            )}

                        </div>

                        {/* ── PRIVATE RESERVATION INVITES & MATCHES ── */}
                        {activeReservations.some((r) => r.status === "approved") && (
                            <div className="pcm-section">
                                {/* Section Header */}
                                <div className="pcm-section-header">
                                    <div className="pcm-section-header-left">
                                        <span className="pcm-eyebrow">🏟️ PRIVATE COURT MATCHES</span>
                                        <h3 className="pcm-title">Invites, Shared QR &amp; Match Scoring</h3>
                                        <p className="pcm-subtitle">
                                            Invite players to your reservation · Share a QR code · Both must scan to check in · Submit &amp; verify scores to update stats
                                        </p>
                                    </div>
                                </div>

                                <div className="pcm-grid">
                                    {activeReservations
                                        .filter((r) => r.status === "approved")
                                        .map((item) => {
                                            const participants = item.participants || [];
                                            const acceptedPlayers = participants.filter((p) => p.status === "accepted");
                                            const activeGuests = participants.filter(
                                                (p) => p.role !== "host" && ["pending", "accepted"].includes(p.status)
                                            );
                                            const pendingInvites = (item.invites || []).filter((inv) => inv.status === "pending");
                                            const isHost = item.my_role === "host" || Number(item.user_id) === Number(user?.id);
                                            const isPendingGuest = !isHost && item.my_invite_status === "pending";
                                            const totalAllowedPlayers = Math.max(1, Number(item.number_of_players || 1));
                                            const maxGuests = Math.max(0, totalAllowedPlayers - 1);
                                            const hasAcceptedGuest = acceptedPlayers.length >= 2;
                                            const checkedInCount = Number(item.checked_in_count || 0);
                                            const bothCheckedIn = Boolean(item.all_checked_in);
                                            const match = item.match;
                                            const checkinProgress = acceptedPlayers.length > 0
                                                ? Math.round((checkedInCount / Math.max(acceptedPlayers.length, 1)) * 100)
                                                : 0;

                                            const isCurrentUserHost = match && Number(user?.id) === Number(match.host_user_id);
                                            const currentUserEnded = match && (isCurrentUserHost ? !!match.host_ended_at : !!match.guest_ended_at);
                                            const opponentEnded = match && (isCurrentUserHost ? !!match.guest_ended_at : !!match.host_ended_at);
                                            const opponentLabel = match
                                                ? isCurrentUserHost
                                                    ? `${match.guest_first_name || "Guest"} ${match.guest_last_name || ""}`.trim()
                                                    : `${match.host_first_name || "Host"} ${match.host_last_name || ""}`.trim()
                                                : "";

                                            return (
                                                <div className={`pcm-card ${bothCheckedIn ? "pcm-card--active" : ""}`} key={`res-match-${item.id}`}>

                                                    {/* Card Top Row: sport pill + status badge */}
                                                    <div className="pcm-card-top">
                                                        <div className="pcm-sport-pill">
                                                            {item.sport_name || "Private Match"}
                                                            <span className="pcm-role-dot">{isHost ? "HOST" : "GUEST"}</span>
                                                        </div>
                                                        <span className={`pcm-status-badge ${bothCheckedIn ? "pcm-status--in" : isPendingGuest ? "pcm-status--pending" : "pcm-status--waiting"}`}>
                                                            {isPendingGuest
                                                                ? "⏳ Invite Pending"
                                                                : bothCheckedIn
                                                                    ? `✅ All Checked In`
                                                                    : `🔲 ${checkedInCount}/${Math.max(acceptedPlayers.length, 1)} Checked In`}
                                                        </span>
                                                    </div>

                                                    {/* Court & Date info */}
                                                    <div className="pcm-court-info">
                                                        <div className="pcm-court-name">{item.facility_name || "Facility"} — {item.court_name || "Court"}</div>
                                                        <div className="pcm-court-meta">
                                                            <span>📅 {formatDate(item.reservation_date)}</span>
                                                            <span>🕐 {formatTime(item.start_time)} – {formatTime(item.end_time)}</span>
                                                        </div>
                                                    </div>

                                                    {/* Player slots row */}
                                                    <div className="pcm-slots-row">
                                                        <span className="pcm-slots-label">Players booked</span>
                                                        <div className="pcm-slots-track">
                                                            {Array.from({ length: totalAllowedPlayers }).map((_, idx) => {
                                                                const p = acceptedPlayers[idx];
                                                                return (
                                                                    <div
                                                                        key={idx}
                                                                        className={`pcm-slot ${p ? (p.checked_in ? "pcm-slot--checked" : "pcm-slot--filled") : "pcm-slot--empty"}`}
                                                                        title={p ? `${p.first_name} ${p.last_name}${p.checked_in ? " · Checked In ✓" : ""}` : "Open slot"}
                                                                    >
                                                                        {p ? (p.first_name || "P").charAt(0).toUpperCase() : "+"}
                                                                    </div>
                                                                );
                                                            })}
                                                            <span className="pcm-slots-count">{acceptedPlayers.length}/{totalAllowedPlayers}</span>
                                                        </div>
                                                    </div>

                                                    {/* Check-in progress bar (only if has accepted guests) */}
                                                    {hasAcceptedGuest && !bothCheckedIn && (
                                                        <div className="pcm-checkin-progress">
                                                            <div className="pcm-checkin-progress-bar">
                                                                <div className="pcm-checkin-progress-fill" style={{ width: `${checkinProgress}%` }} />
                                                            </div>
                                                            <span className="pcm-checkin-progress-label">{checkedInCount}/{acceptedPlayers.length} scanned</span>
                                                        </div>
                                                    )}

                                                    {/* ── Guest Invite Pending Response ── */}
                                                    {isPendingGuest && (
                                                        <div className="pcm-invite-banner">
                                                            <div className="pcm-invite-banner-icon">🎉</div>
                                                            <div className="pcm-invite-banner-body">
                                                                <strong>{item.host_first_name} {item.host_last_name}</strong> invited you to join this private match!
                                                                <p>Accept to get the shared QR code and play.</p>
                                                            </div>
                                                            <div className="pcm-invite-banner-actions">
                                                                <button
                                                                    type="button"
                                                                    className="player-btn player-btn-primary"
                                                                    onClick={() => handleRespondInvite(item.id, "accepted")}
                                                                >
                                                                    Accept
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="player-btn player-btn-danger"
                                                                    onClick={() => handleRespondInvite(item.id, "declined")}
                                                                >
                                                                    Decline
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* ── Host Invite Form ── */}
                                                    {isHost && maxGuests === 0 && (
                                                        <div className="pcm-solo-note">
                                                            <span>🎾</span> Solo reservation — book with 2+ players to invite others.
                                                        </div>
                                                    )}
                                                    {isHost && maxGuests > 0 && activeGuests.length < maxGuests && (
                                                        <form className="pcm-invite-form" onSubmit={(e) => handleInviteToReservation(e, item.id)}>
                                                            <label className="pcm-invite-label">
                                                                Invite a player by email
                                                                <span className="pcm-invite-quota">({activeGuests.length}/{maxGuests} slots filled)</span>
                                                            </label>
                                                            <div className="pcm-invite-row">
                                                                <input
                                                                    type="email"
                                                                    className="pcm-invite-input"
                                                                    placeholder="player@example.com"
                                                                    value={inviteEmails[item.id] || ""}
                                                                    onChange={(e) =>
                                                                        setInviteEmails((prev) => ({
                                                                            ...prev,
                                                                            [item.id]: e.target.value
                                                                        }))
                                                                    }
                                                                    required
                                                                />
                                                                <button
                                                                    type="submit"
                                                                    className="pcm-invite-btn"
                                                                    disabled={invitingReservationId === item.id}
                                                                >
                                                                    {invitingReservationId === item.id ? "Sending…" : "Send Invite"}
                                                                </button>
                                                            </div>
                                                        </form>
                                                    )}

                                                    {/* Pending invites list */}
                                                    {isHost && pendingInvites.length > 0 && (
                                                        <div className="pcm-pending-invites">
                                                            <span className="pcm-pending-invites-label">⏳ Awaiting response:</span>
                                                            <div className="pcm-pending-invites-list">
                                                                {pendingInvites.map((inv, i) => (
                                                                    <span key={i} className="pcm-pending-chip">
                                                                        {inv.invitee_first_name
                                                                            ? `${inv.invitee_first_name} ${inv.invitee_last_name || ""}`.trim()
                                                                            : inv.email}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* ── Shared QR Button ── */}
                                                    {!isPendingGuest && !bothCheckedIn && (
                                                        <button
                                                            type="button"
                                                            className="pcm-qr-btn"
                                                            onClick={() => generateQr(item.id)}
                                                            disabled={qrLoading}
                                                        >
                                                            <span className="pcm-qr-btn-icon">
                                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                    <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
                                                                    <rect x="3" y="14" width="7" height="7"/>
                                                                </svg>
                                                            </span>
                                                            {qrLoading ? "Generating QR…" : "Show Shared Check-in QR"}
                                                        </button>
                                                    )}

                                                    {/* ── Match Area (unlocks after all checked in) ── */}
                                                    {!isPendingGuest && (
                                                        bothCheckedIn ? (
                                                            <div className="pcm-match-box">
                                                                <div className="pcm-match-box-header">
                                                                    <span className="pcm-match-box-title">⚡ Match Area</span>
                                                                    <span className={`pcm-match-badge pcm-match-badge--${match ? match.status : "waiting"}`}>
                                                                        {match ? match.status.replace(/_/g, " ") : "Ready to Play"}
                                                                    </span>
                                                                </div>

                                                                {match && opponentLabel && (
                                                                    <div className="pcm-match-vs">
                                                                        vs <strong>{opponentLabel}</strong>
                                                                    </div>
                                                                )}

                                                                {match ? (
                                                                    <>
                                                                        {match.status === "confirmed" && (
                                                                            <>
                                                                                <div className="pcm-score-display">
                                                                                    <span>{match.host_score}</span>
                                                                                    <span className="pcm-score-dash">—</span>
                                                                                    <span>{match.guest_score}</span>
                                                                                </div>
                                                                                <p className="pcm-match-note">
                                                                                    {Number(match.winner_user_id) === Number(user?.id)
                                                                                        ? "🏆 You won! Stats updated."
                                                                                        : match.winner_user_id
                                                                                            ? "Match ended. Stats updated."
                                                                                            : "🤝 Tie game. Stats updated."}
                                                                                </p>
                                                                            </>
                                                                        )}

                                                                        {match.status === "score_submitted" && (
                                                                            <>
                                                                                <div className="pcm-score-display">
                                                                                    <span>{match.host_score}</span>
                                                                                    <span className="pcm-score-dash">—</span>
                                                                                    <span>{match.guest_score}</span>
                                                                                </div>
                                                                                {Number(match.submitted_by_user_id) === Number(user?.id) ? (
                                                                                    <p className="pcm-match-note">Score submitted. Waiting for {opponentLabel || "opponent"} to confirm.</p>
                                                                                ) : (
                                                                                    <>
                                                                                        <p className="pcm-match-note">{opponentLabel || "Opponent"} submitted this score. Confirm or dispute:</p>
                                                                                        <div className="player-match-btn-group">
                                                                                            <button type="button" className="player-btn player-btn-primary" onClick={() => handleConfirmReservationScore(item.id)}>Confirm Score</button>
                                                                                            <button type="button" className="player-btn player-btn-danger" onClick={() => handleDisputeReservationScore(item.id)}>Dispute</button>
                                                                                        </div>
                                                                                    </>
                                                                                )}
                                                                            </>
                                                                        )}

                                                                        {match.status === "match_ended" && (
                                                                            <>
                                                                                <p className="pcm-match-note">Both players agreed match has ended. Submit your final score:</p>
                                                                                <button
                                                                                    type="button"
                                                                                    className="player-btn player-btn-primary player-full-btn"
                                                                                    onClick={() => openScoreModalForSession({ ...item, isReservation: true, title: `${item.facility_name} — ${item.court_name}` })}
                                                                                >
                                                                                    Submit Match Score
                                                                                </button>
                                                                            </>
                                                                        )}

                                                                        {match.status === "waiting_for_match_end" && (
                                                                            currentUserEnded ? (
                                                                                <p className="pcm-match-note">Waiting for {opponentLabel || "opponent"} to also click Match End…</p>
                                                                            ) : (
                                                                                <>
                                                                                    <p className="pcm-match-note">
                                                                                        {opponentEnded
                                                                                            ? `${opponentLabel || "Opponent"} marked match ended — click to finalize:`
                                                                                            : "Game complete? Signal match end:"}
                                                                                    </p>
                                                                                    <button type="button" className="player-btn player-btn-secondary player-full-btn" onClick={() => handleEndReservationMatch(item.id)}>
                                                                                        Click Match End
                                                                                    </button>
                                                                                </>
                                                                            )
                                                                        )}
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <p className="pcm-match-note">All players checked in! Signal when your game is complete.</p>
                                                                        <button type="button" className="player-btn player-btn-secondary player-full-btn" onClick={() => handleEndReservationMatch(item.id)}>
                                                                            Signal Match End
                                                                        </button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div className="pcm-checkin-hint">
                                                                <span className="pcm-checkin-hint-icon">🎫</span>
                                                                <div>
                                                                    <strong>
                                                                        {hasAcceptedGuest
                                                                            ? `All players scan the shared QR (${checkedInCount}/${acceptedPlayers.length} done)`
                                                                            : "Invite a player & scan both QRs"}
                                                                    </strong>
                                                                    <p>
                                                                        {hasAcceptedGuest
                                                                            ? "Show the QR code above to the facility owner — each player scans separately."
                                                                            : "Once your invited player accepts, both of you scan the shared QR to unlock match scoring."}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        )
                                                    )}

                                                    {/* ── Participants Chips (bottom) ── */}
                                                    {participants.length > 0 && (
                                                        <div className="pcm-participants">
                                                            {participants.map((p) => (
                                                                <div
                                                                    key={p.user_id}
                                                                    className={`pcm-participant-chip ${p.checked_in ? "pcm-chip--in" : p.status === "pending" ? "pcm-chip--pending" : ""}`}
                                                                    title={`${p.first_name} ${p.last_name} · ${p.role}${p.checked_in ? " · Checked In" : ""}`}
                                                                >
                                                                    <span className="pcm-chip-avatar">
                                                                        {(p.first_name || "P").charAt(0).toUpperCase()}
                                                                    </span>
                                                                    <span className="pcm-chip-name">
                                                                        {`${p.first_name || "Player"} ${p.last_name || ""}`.trim()}
                                                                    </span>
                                                                    <span className="pcm-chip-status">
                                                                        {p.checked_in ? "✓" : p.status === "pending" ? "…" : ""}
                                                                    </span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        )}

                    </section>
                )}

                {/* =====================================================
                    OPEN PLAY
                ===================================================== */}

                {/* =====================================================
                    OPEN PLAY
                ===================================================== */}

                {activeTab === "open-play" && (
                    <section className="player-dash-tab">

                        <div className="player-dash-head">
                            <div>
                                <span className="player-eyebrow">
                                    PLAYER PORTAL
                                </span>
                                <h1>Open Play Sessions</h1>
                                <p>
                                    Join drop-in sessions, check in with QR, and play tracked matches.
                                </p>
                            </div>
                        </div>

                        {/* SUB-NAVIGATION TOGGLE */}
                        <div className="player-subnav">
                            <button
                                type="button"
                                className={`player-subnav-btn ${openPlaySubTab === "my-sessions" ? "active" : ""}`}
                                onClick={() => setOpenPlaySubTab("my-sessions")}
                            >
                                My Sessions
                                <span className="player-subnav-badge">{activeMyOpenPlaySessions.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`player-subnav-btn ${openPlaySubTab === "browse" ? "active" : ""}`}
                                onClick={() => setOpenPlaySubTab("browse")}
                            >
                                Browse All Sessions
                                <span className="player-subnav-badge">{activeOpenPlaySessions.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`player-subnav-btn ${openPlaySubTab === "history" ? "active" : ""}`}
                                onClick={() => setOpenPlaySubTab("history")}
                            >
                                Past &amp; Results
                                <span className="player-subnav-badge">{myOpenPlayHistory.length}</span>
                            </button>
                        </div>

                        {/* TAB 1: MY JOINED SESSIONS */}
                        {openPlaySubTab === "my-sessions" && (
                            activeMyOpenPlaySessions.length === 0 ? (
                                <div className="player-panel">
                                    <div className="player-empty-state">
                                        <div className="player-empty-icon">◉</div>
                                        <h3>No Open Play sessions joined</h3>
                                        <p>You haven't registered for any upcoming Open Play sessions yet.</p>
                                        <button
                                            type="button"
                                            className="player-btn player-btn-primary"
                                            style={{ marginTop: "14px" }}
                                            onClick={() => setOpenPlaySubTab("browse")}
                                        >
                                            Browse Available Sessions
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="player-match-grid">
                                    {activeMyOpenPlaySessions.map((item) => {
                                        const isCheckedIn = Boolean(item.checked_in || item.participant_status === "checked_in");
                                        const match = item.match;
                                        const isCurrentUserPlayerOne = match && Number(user?.id) === Number(match.player_one_user_id);
                                        const currentUserEnded = match && (isCurrentUserPlayerOne ? !!match.player_one_ended_at : !!match.player_two_ended_at);
                                        const opponentEnded = match && (isCurrentUserPlayerOne ? !!match.player_two_ended_at : !!match.player_one_ended_at);
                                        const opponentLabel = match
                                            ? isCurrentUserPlayerOne
                                                ? `${match.player_two_first_name || "Opponent"} ${match.player_two_last_name || ""}`.trim()
                                                : `${match.player_one_first_name || "Opponent"} ${match.player_one_last_name || ""}`.trim()
                                            : "";
                                        const otherPlayers = (item.participants || []).filter(
                                            (p) =>
                                                Number(p.user_id) !== Number(user?.id) &&
                                                Boolean(p.checked_in)
                                        );
                                        const canLeave = !isCheckedIn && !match;

                                        return (
                                            <div className="player-match-card" key={item.id}>
                                                <div className="player-match-top">
                                                    <span className="player-match-sport">
                                                        {item.sport_name || getSportName(item.sport_id)}
                                                    </span>
                                                    <span className={`player-status player-status-${isCheckedIn ? "approved" : "pending"}`}>
                                                        {isCheckedIn ? "Checked In" : "Check-in Required"}
                                                    </span>
                                                </div>

                                                <h3>{item.title}</h3>
                                                {item.description && (
                                                    <p className="player-openplay-desc">{item.description}</p>
                                                )}
                                                <p><strong>Facility:</strong> {item.facility_name}</p>
                                                {(item.court_names || item.court_name) && (
                                                    <p><strong>Court(s):</strong> {item.court_names || item.court_name}</p>
                                                )}
                                                <p><strong>Date:</strong> {formatDate(item.session_date)}</p>
                                                <p><strong>Time:</strong> {formatTime(item.start_time)} - {formatTime(item.end_time)}</p>

                                                <div className="player-openplay-card-actions">
                                                    {canLeave && (
                                                        <button
                                                            type="button"
                                                            className="player-btn player-btn-danger player-full-btn"
                                                            onClick={() => handleLeaveOpenPlay(item.id)}
                                                        >
                                                            Leave Session
                                                        </button>
                                                    )}
                                                </div>

                                                {/* MATCH AREA — only shown after check-in */}
                                                {isCheckedIn ? (
                                                <div className="player-match-box">
                                                    <div className="player-match-status-row">
                                                        <strong>Match Status</strong>
                                                        <span className={`player-match-badge ${match ? match.status : "waiting"}`}>
                                                            {match ? match.status.replace(/_/g, " ") : "Ready to Play"}
                                                        </span>
                                                    </div>

                                                    {match && opponentLabel && (
                                                        <div className="player-match-vs">
                                                            Match vs <strong>{opponentLabel}</strong>
                                                        </div>
                                                    )}

                                                    {match ? (
                                                        <>
                                                            {match.status === "confirmed" && (
                                                                <>
                                                                    <div className="player-score-highlight">
                                                                        Score: {match.player_one_score} - {match.player_two_score}
                                                                    </div>
                                                                    <div className="player-match-prompt">
                                                                        {Number(match.winner_user_id) === Number(user?.id)
                                                                            ? "You won this match! Stats have been updated."
                                                                            : match.winner_user_id
                                                                                ? "Match ended. Stats have been updated."
                                                                                : "Match completed in a tie. Stats have been updated."}
                                                                    </div>
                                                                </>
                                                            )}

                                                            {match.status === "terminated" && (
                                                                <div className="player-match-prompt">
                                                                    Match terminated ({String(match.ended_reason || "Session time expired").replace(/_/g, " ")}).
                                                                </div>
                                                            )}

                                                            {match.status === "score_submitted" && (
                                                                <>
                                                                    <div className="player-score-highlight">
                                                                        Submitted ({match.player_one_first_name || "P1"} vs {match.player_two_first_name || "P2"}): {match.player_one_score} - {match.player_two_score}
                                                                    </div>
                                                                    {Number(match.submitted_by_user_id) === Number(user?.id) ? (
                                                                        <div className="player-match-prompt">
                                                                            You submitted this score. Waiting for {opponentLabel || "your opponent"} to confirm.
                                                                        </div>
                                                                    ) : (
                                                                        <>
                                                                            <div className="player-match-prompt">
                                                                                {opponentLabel || "Opponent"} submitted this score. Please confirm or dispute:
                                                                            </div>
                                                                            <div className="player-match-btn-group">
                                                                                <button
                                                                                    type="button"
                                                                                    className="player-btn player-btn-primary"
                                                                                    onClick={() => handleConfirmScore(item.id)}
                                                                                >
                                                                                    Confirm Score
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    className="player-btn player-btn-danger"
                                                                                    onClick={() => handleDisputeScore(item.id)}
                                                                                >
                                                                                    Dispute
                                                                                </button>
                                                                            </div>
                                                                        </>
                                                                    )}
                                                                </>
                                                            )}

                                                            {match.status === "match_ended" && (
                                                                <>
                                                                    <div className="player-match-prompt">
                                                                        Both players agreed match has ended. Submit your final score:
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="player-btn player-btn-primary player-full-btn"
                                                                        onClick={() => openScoreModalForSession(item)}
                                                                    >
                                                                        Submit Match Score
                                                                    </button>
                                                                </>
                                                            )}

                                                            {match.status === "waiting_for_match_end" && (
                                                                <>
                                                                    {currentUserEnded ? (
                                                                        <div className="player-match-prompt">
                                                                            You clicked Match End. Waiting for {opponentLabel || "opponent"} to also click Match End...
                                                                        </div>
                                                                    ) : (
                                                                        <>
                                                                            <div className="player-match-prompt">
                                                                                {opponentEnded
                                                                                    ? `${opponentLabel || "Your opponent"} marked the match ended! Click Match End to finalize:`
                                                                                    : "Playing match? Click Match End once your game is complete:"}
                                                                            </div>
                                                                            <button
                                                                                type="button"
                                                                                className="player-btn player-btn-secondary player-full-btn"
                                                                                onClick={() => handleEndOpenPlayMatch(item.id)}
                                                                            >
                                                                                Click Match End
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                </>
                                                            )}
                                                        </>
                                                    ) : (
                                                        item.status !== "completed" && item.status !== "cancelled" ? (
                                                            !isCheckedIn ? (
                                                                <div className="player-match-prompt player-match-prompt-warning">
                                                                    ⏳ You need to be <strong>checked in</strong> by the facility owner before you can start a match.
                                                                </div>
                                                            ) : otherPlayers.length === 0 ? (
                                                                <div className="player-match-prompt">
                                                                    Waiting for at least one other checked-in player before starting a match.
                                                                </div>
                                                            ) : (
                                                                <>
                                                                    <div className="player-match-prompt">
                                                                        The system will automatically pair you with an available checked-in opponent. Both players must click Match End before submitting scores.
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        className="player-btn player-btn-secondary player-full-btn"
                                                                        onClick={() => handleEndOpenPlayMatch(item.id)}
                                                                    >
                                                                        Signal Match End
                                                                    </button>
                                                                </>
                                                            )
                                                        ) : (
                                                            <div className="player-match-prompt">
                                                                This session is {item.status}.
                                                            </div>
                                                        )
                                                    )}
                                                </div>
                                                ) : (
                                                    <div className="player-match-box player-match-box-pending">
                                                        <div className="player-match-checkin-prompt">
                                                            <span className="player-match-checkin-icon">🎫</span>
                                                            <div>
                                                                <strong>Check-in required</strong>
                                                                <p>Show your QR code to the facility owner to get checked in. Match options will appear here once you're verified.</p>
                                                            </div>
                                                        </div>
                                                        {item.qr_data && (
                                                            <button
                                                                type="button"
                                                                className="player-btn player-btn-secondary player-full-btn"
                                                                onClick={() => showOpenPlayQr(item)}
                                                            >
                                                                Show Check-in QR
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                                {renderSessionParticipants(item)}
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}

                        {/* TAB 2: BROWSE AVAILABLE SESSIONS */}
                        {openPlaySubTab === "browse" && (() => {
                            const query = openPlaySearch.trim().toLowerCase();
                            const filteredSessions = activeOpenPlaySessions.filter((s) => {
                                if (openPlaySportFilter && String(s.sport_id) !== String(openPlaySportFilter)) {
                                    return false;
                                }
                                if (query) {
                                    const haystack = `${s.title || ""} ${s.facility_name || ""} ${s.facility_city || ""} ${s.sport_name || ""}`.toLowerCase();
                                    if (!haystack.includes(query)) return false;
                                }
                                return true;
                            });

                            return (
                                <div>
                                    <div className="player-openplay-filters">
                                        <div className="player-openplay-filter-group">
                                            <label htmlFor="openplay-sport-filter">Sport:</label>
                                            <select
                                                id="openplay-sport-filter"
                                                value={openPlaySportFilter}
                                                onChange={(e) => setOpenPlaySportFilter(e.target.value)}
                                            >
                                                <option value="">All Sports</option>
                                                {sports.map((sp) => (
                                                    <option key={sp.id} value={sp.id}>{sp.name}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <input
                                            type="search"
                                            className="player-openplay-search"
                                            placeholder="Search by title, facility, or city..."
                                            value={openPlaySearch}
                                            onChange={(e) => setOpenPlaySearch(e.target.value)}
                                        />
                                    </div>

                                    {filteredSessions.length === 0 ? (
                                        <div className="player-panel">
                                            <div className="player-empty-state">
                                                <div className="player-empty-icon">◉</div>
                                                <h3>No Open Play sessions found</h3>
                                                <p>No available Open Play sessions match your current filter.</p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="player-match-grid">
                                            {filteredSessions.map((item) => {
                                                const alreadyJoined = activeMyOpenPlaySessions.some((m) => Number(m.id) === Number(item.id));
                                                const isFull = item.status === "full" || Number(item.current_players) >= Number(item.max_players);

                                                return (
                                                    <div className="player-match-card" key={item.id}>
                                                        <div className="player-match-top">
                                                            <span className="player-match-sport">
                                                                {item.sport_name || getSportName(item.sport_id)}
                                                            </span>
                                                            <span className={`player-status player-status-${isFull ? "cancelled" : "approved"}`}>
                                                                {isFull ? "Full" : `${item.current_players || 0}/${item.max_players} Players`}
                                                            </span>
                                                        </div>

                                                        <h3>{item.title}</h3>
                                                        {item.description && (
                                                            <p className="player-openplay-desc">{item.description}</p>
                                                        )}
                                                        <p><strong>Facility:</strong> {item.facility_name || getFacilityName(item.facility_id)}{item.facility_city ? ` · ${item.facility_city}` : ""}</p>
                                                        {(item.court_names || item.court_name) && (
                                                            <p><strong>Court(s):</strong> {item.court_names || item.court_name}</p>
                                                        )}
                                                        <p><strong>Date:</strong> {formatDate(item.session_date)}</p>
                                                        <p><strong>Time:</strong> {formatTime(item.start_time)} - {formatTime(item.end_time)}</p>

                                                        {alreadyJoined ? (
                                                            <button
                                                                type="button"
                                                                className="player-btn player-btn-secondary player-full-btn"
                                                                onClick={() => setOpenPlaySubTab("my-sessions")}
                                                            >
                                                                View in My Sessions
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="player-btn player-btn-primary player-full-btn"
                                                                disabled={isFull}
                                                                onClick={() => handleJoinOpenPlay(item.id)}
                                                            >
                                                                {isFull ? "Session Full" : "Join Session"}
                                                            </button>
                                                        )}
                                                        {renderSessionParticipants(item)}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* TAB 3: PAST & RESULTS */}
                        {openPlaySubTab === "history" && (
                            myOpenPlayHistory.length === 0 ? (
                                <div className="player-panel">
                                    <div className="player-empty-state">
                                        <div className="player-empty-icon">🏅</div>
                                        <h3>No past Open Play sessions yet</h3>
                                        <p>Completed Open Play sessions and confirmed match results will appear here.</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="player-match-grid">
                                    {myOpenPlayHistory.map((item) => {
                                        const match = item.match;
                                        const isWinner = match && match.winner_user_id && Number(match.winner_user_id) === Number(user?.id);
                                        const isTie = match && match.status === "confirmed" && !match.winner_user_id;

                                        return (
                                            <div className="player-match-card" key={`hist-${item.id}`}>
                                                <div className="player-match-top">
                                                    <span className="player-match-sport">
                                                        {item.sport_name || getSportName(item.sport_id)}
                                                    </span>
                                                    <span className={`player-status player-status-${item.status === "cancelled" ? "cancelled" : "approved"}`}>
                                                        {formatStatus(item.status)}
                                                    </span>
                                                </div>

                                                <h3>{item.title}</h3>
                                                <p><strong>Facility:</strong> {item.facility_name}</p>
                                                {(item.court_names || item.court_name) && (
                                                    <p><strong>Court(s):</strong> {item.court_names || item.court_name}</p>
                                                )}
                                                <p><strong>Date:</strong> {formatDate(item.session_date)}</p>
                                                <p><strong>Time:</strong> {formatTime(item.start_time)} - {formatTime(item.end_time)}</p>

                                                <div className="player-match-box">
                                                    <div className="player-match-status-row">
                                                        <strong>Match Outcome</strong>
                                                        <span className={`player-match-badge ${match ? match.status : "waiting"}`}>
                                                            {match
                                                                ? match.status === "confirmed"
                                                                    ? isTie ? "Tie" : isWinner ? "Won" : "Lost"
                                                                    : match.status.replace(/_/g, " ")
                                                                : "No Match Recorded"}
                                                        </span>
                                                    </div>
                                                    {match && match.player_one_score !== null && match.player_two_score !== null && (
                                                        <div className="player-score-highlight">
                                                            {match.player_one_first_name || "P1"} {match.player_one_score} - {match.player_two_score} {match.player_two_first_name || "P2"}
                                                        </div>
                                                    )}
                                                    {match?.ended_reason && (
                                                        <div className="player-match-prompt">
                                                            Ended: {String(match.ended_reason).replace(/_/g, " ")}
                                                        </div>
                                                    )}
                                                </div>

                                                {renderSessionParticipants(item)}
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}

                    </section>
                )}

                {/* =====================================================
                    PROFILE
                ===================================================== */}

                {activeTab === "settings" && (
                    <section className="player-dash-tab">

                        <div className="player-dash-head">
                            <div>
                                <span className="player-eyebrow">PLAYER PORTAL</span>
                                <h1>Settings</h1>
                                <p>Manage your account, appearance, and preferences.</p>
                            </div>
                        </div>

                        {profileMsg.text && (
                            <div className={`player-alert player-alert-${profileMsg.type === "success" ? "success" : "error"}`}>
                                {profileMsg.text}
                            </div>
                        )}

                        {profileLoading ? (
                            <div className="player-loading">Loading…</div>
                        ) : (
                            <div className="settings-grid">

                                {/* ── LEFT COLUMN ── */}
                                <div className="settings-col">

                                    {/* Avatar card */}
                                    <div className="settings-card">
                                        <h3 className="settings-card-title">🖼 Profile Photo</h3>
                                        <div className="pp-avatar-wrap" style={{ margin: "0 auto 16px" }}>
                                            {avatarPreview ? (
                                                <img src={avatarPreview} alt="avatar" className="pp-avatar-img" />
                                            ) : (
                                                <div className="pp-avatar-initials">
                                                    {(profileData?.user?.first_name || user?.first_name || "P").charAt(0).toUpperCase()}
                                                </div>
                                            )}
                                        </div>
                                        <p className="settings-hint">JPG, PNG or GIF. Max 2 MB recommended.</p>
                                        <div className="pp-avatar-actions">
                                            <input
                                                ref={avatarInputRef}
                                                type="file"
                                                accept="image/*"
                                                style={{ display: "none" }}
                                                onChange={handleAvatarFileChange}
                                            />
                                            <button
                                                className="player-btn player-btn-outline pp-avatar-btn"
                                                onClick={() => avatarInputRef.current?.click()}
                                                disabled={avatarSaving}
                                            >
                                                📷 Choose Photo
                                            </button>
                                            {avatarPreview && avatarPreview !== profileData?.user?.avatar_url && (
                                                <button
                                                    className="player-btn pp-avatar-btn"
                                                    onClick={saveAvatar}
                                                    disabled={avatarSaving}
                                                >
                                                    {avatarSaving ? "Saving…" : "✓ Save Photo"}
                                                </button>
                                            )}
                                            {avatarPreview && (
                                                <button
                                                    className="player-btn player-btn-danger pp-avatar-btn"
                                                    onClick={removeAvatar}
                                                    disabled={avatarSaving}
                                                >
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    </div>


                                </div>

                                {/* ── RIGHT COLUMN ── */}
                                <div className="settings-col">

                                    {/* Account Info card */}
                                    <div className="settings-card">
                                        <div className="settings-card-head">
                                            <h3 className="settings-card-title">👤 Account Info</h3>
                                            {!editMode && (
                                                <button
                                                    className="player-btn player-btn-outline pp-edit-btn"
                                                    onClick={() => setEditMode(true)}
                                                >
                                                    ✎ Edit
                                                </button>
                                            )}
                                        </div>

                                        {editMode ? (
                                            <form onSubmit={saveProfileInfo} className="pp-form">
                                                <div className="pp-form-row">
                                                    <label>First name</label>
                                                    <input
                                                        className="player-input"
                                                        value={profileForm.first_name}
                                                        onChange={(e) => setProfileForm((p) => ({ ...p, first_name: e.target.value }))}
                                                        required
                                                    />
                                                </div>
                                                <div className="pp-form-row">
                                                    <label>Last name</label>
                                                    <input
                                                        className="player-input"
                                                        value={profileForm.last_name}
                                                        onChange={(e) => setProfileForm((p) => ({ ...p, last_name: e.target.value }))}
                                                        required
                                                    />
                                                </div>
                                                <div className="pp-form-row">
                                                    <label>Phone</label>
                                                    <input
                                                        className="player-input"
                                                        value={profileForm.phone}
                                                        onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                                                        placeholder="e.g. +63 912 345 6789"
                                                    />
                                                </div>
                                                <div className="pp-form-actions">
                                                    <button type="submit" className="player-btn" disabled={profileSaving}>
                                                        {profileSaving ? "Saving…" : "Save Changes"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="player-btn player-btn-outline"
                                                        onClick={() => { setEditMode(false); setProfileMsg({ type: "", text: "" }); }}
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            </form>
                                        ) : (
                                            <div className="pp-info-list">
                                                <div className="settings-info-row">
                                                    <span>Name</span>
                                                    <strong>{profileData?.user?.first_name || user?.first_name} {profileData?.user?.last_name || user?.last_name}</strong>
                                                </div>
                                                <div className="settings-info-row">
                                                    <span>Email</span>
                                                    <strong>{profileData?.user?.email || user?.email}</strong>
                                                </div>
                                                <div className="settings-info-row">
                                                    <span>Phone</span>
                                                    <strong>{profileData?.user?.phone || user?.phone || "—"}</strong>
                                                </div>
                                                <div className="settings-info-row">
                                                    <span>Role</span>
                                                    <strong style={{ textTransform: "capitalize" }}>{profileData?.user?.role || user?.role || "player"}</strong>
                                                </div>
                                                <div className="settings-info-row">
                                                    <span>Rank</span>
                                                    <strong>{profileData?.profile?.player_rank || "Novice"}</strong>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Stats summary card */}
                                    <div className="settings-card">
                                        <h3 className="settings-card-title">📊 My Stats</h3>
                                        <div className="pp-stats-grid">
                                            <div className="pp-stat-cell">
                                                <span className="pp-stat-val">{profileData?.stats?.matches_played ?? 0}</span>
                                                <span className="pp-stat-lbl">Matches</span>
                                            </div>
                                            <div className="pp-stat-cell">
                                                <span className="pp-stat-val pp-stat-win">{profileData?.stats?.wins ?? 0}</span>
                                                <span className="pp-stat-lbl">Wins</span>
                                            </div>
                                            <div className="pp-stat-cell">
                                                <span className="pp-stat-val pp-stat-loss">{profileData?.stats?.losses ?? 0}</span>
                                                <span className="pp-stat-lbl">Losses</span>
                                            </div>
                                            <div className="pp-stat-cell">
                                                <span className="pp-stat-val pp-stat-rate">{profileData?.stats?.win_rate ?? 0}%</span>
                                                <span className="pp-stat-lbl">Win Rate</span>
                                            </div>
                                            <div className="pp-stat-cell pp-stat-wide">
                                                <span className="pp-stat-val">{profileData?.stats?.points_scored ?? 0}</span>
                                                <span className="pp-stat-lbl">Points Scored</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Recent matches card */}
                                    <div className="settings-card">
                                        <h3 className="settings-card-title">🏅 Recent Matches</h3>
                                        {profileData?.recent_matches?.length ? (
                                            <ul className="pp-matches-list">
                                                {profileData.recent_matches.map((m) => (
                                                    <li key={m.id} className="pp-match-item">
                                                        <div className="pp-match-top">
                                                            <span className="pp-match-sport">{m.sport_name}</span>
                                                            <span className={`pp-result-badge ${m.is_winner ? "win" : "loss"}`}>
                                                                {m.is_winner ? "WIN" : "LOSS"}
                                                            </span>
                                                        </div>
                                                        <div className="pp-match-mid">
                                                            <span className="pp-match-score">{m.my_score ?? "–"} : {m.opponent_score ?? "–"}</span>
                                                            <span className="pp-match-vs">vs {m.opponent_name || "Opponent"}</span>
                                                        </div>
                                                        <div className="pp-match-bot">
                                                            <span>{m.facility_name}</span>
                                                            <span>{m.session_date}</span>
                                                        </div>
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <p className="pp-empty">No confirmed matches yet.</p>
                                        )}
                                    </div>

                                    {/* Danger zone card */}
                                    <div className="settings-card settings-card-danger">
                                        <h3 className="settings-card-title">⚠️ Account</h3>
                                        <div className="settings-row">
                                            <div>
                                                <span className="settings-row-label">Sign out</span>
                                                <span className="settings-row-hint">Log out of your account on this device</span>
                                            </div>
                                            <button
                                                className="player-btn player-btn-danger"
                                                onClick={logout}
                                                type="button"
                                            >
                                                ↪ Log Out
                                            </button>
                                        </div>
                                    </div>

                                </div>
                            </div>
                        )}

                    </section>
                )}

            </main>

            {/* MOBILE TAB BAR */}

            <nav className="player-tabbar" aria-label="Player navigation">
                {[
                    { key: "overview", label: "Overview", icon: "⌂" },
                    { key: "reservations", label: "Reservations", icon: "▣" },
                    { key: "qr", label: "My QR codes", icon: "▦" },
                    { key: "open-play", label: "Open play", icon: "◉", live: hasLiveCheckedInSession },
                    { key: "settings", label: "Settings", icon: "⚙" }
                ].map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        className={`player-tabbar-item${activeTab === item.key ? " active" : ""}`}
                        aria-current={activeTab === item.key ? "page" : undefined}
                        onClick={() => setActiveTab(item.key)}
                    >
                        <span className="player-tabbar-icon">
                            {item.icon}
                            {item.live && <i className="player-tabbar-live" />}
                        </span>
                        <span>{item.label}</span>
                    </button>
                ))}
            </nav>

            {/* =========================================================
                RESERVATION MODAL
            ========================================================= */}

            {showReservationModal && (
                <div
                    className="player-modal-overlay"
                    onClick={
                        closeReservationModal
                    }
                >

                    <div
                        className="player-modal"
                        onClick={(event) =>
                            event.stopPropagation()
                        }
                    >

                        <div className="player-modal-head">

                            <div>

                                <span className="player-eyebrow">
                                    NEW RESERVATION
                                </span>

                                <h2>
                                    Reserve a court
                                </h2>

                            </div>

                            <button
                                type="button"
                                className="player-modal-close"
                                onClick={
                                    closeReservationModal
                                }
                            >
                                ×
                            </button>

                        </div>

                        <form
                            className="player-form-grid"
                            onSubmit={
                                submitReservation
                            }
                        >

                            {/* FACILITY */}

                            <label>

                                Facility

                                <select
                                    value={
                                        facilityId
                                    }
                                    onChange={(event) =>
                                        selectFacility(
                                            event.target
                                                .value
                                        )
                                    }
                                    required
                                >

                                    <option value="">
                                        Choose facility
                                    </option>

                                    {facilities.map(
                                        (item) => (
                                            <option
                                                key={
                                                    item.id
                                                }
                                                value={
                                                    item.id
                                                }
                                            >
                                                {
                                                    item.name
                                                }
                                            </option>
                                        )
                                    )}

                                </select>

                            </label>

                            {/* COURT */}

                            <label>

                                Court

                                <select
                                    value={
                                        reservation.court_id
                                    }
                                    onChange={(event) =>
                                        setReservation(
                                            (
                                                current
                                            ) => ({
                                                ...current,
                                                court_id:
                                                    event
                                                        .target
                                                        .value
                                            })
                                        )
                                    }
                                    required
                                    disabled={
                                        !facilityId
                                    }
                                >

                                    <option value="">
                                        {facilityId
                                            ? courts.length >
                                              0
                                                ? "Choose court"
                                                : "No courts available"
                                            : "Choose facility first"}
                                    </option>

                                    {courts.map(
                                        (court) => (
                                            <option
                                                key={
                                                    court.id
                                                }
                                                value={
                                                    court.id
                                                }
                                            >
                                                {court.name}
                                                {court.hourly_rate
                                                    ? ` — ₱${Number(
                                                          court.hourly_rate
                                                      ).toFixed(
                                                          2
                                                      )}/hr`
                                                    : ""}
                                            </option>
                                        )
                                    )}

                                </select>

                                {facilityId &&
                                    courts.length ===
                                        0 && (
                                        <small
                                            style={{
                                                display:
                                                    "block",
                                                marginTop:
                                                    "6px",
                                                color:
                                                    "#ef4444"
                                            }}
                                        >
                                            No active
                                            courts were
                                            found for
                                            this
                                            facility.
                                        </small>
                                    )}

                            </label>

                            {/* DATE */}

                            <label>

                                Date

                                <input
                                    type="date"
                                    value={
                                        reservation.reservation_date
                                    }
                                    onChange={(event) =>
                                        setReservation(
                                            (
                                                current
                                            ) => ({
                                                ...current,
                                                reservation_date:
                                                    event
                                                        .target
                                                        .value
                                            })
                                        )
                                    }
                                    required
                                />

                            </label>

                            {/* START */}

                            <label>

                                Start time

                                <TimeInput12
                                    value={
                                        reservation.start_time
                                    }
                                    onChange={(event) =>
                                        setReservation(
                                            (
                                                current
                                            ) => ({
                                                ...current,
                                                start_time:
                                                    event
                                                        .target
                                                        .value
                                            })
                                        )
                                    }
                                    required
                                />

                            </label>

                            {/* END */}

                            <label>

                                End time

                                <TimeInput12
                                    value={
                                        reservation.end_time
                                    }
                                    onChange={(event) =>
                                        setReservation(
                                            (
                                                current
                                            ) => ({
                                                ...current,
                                                end_time:
                                                    event
                                                        .target
                                                        .value
                                            })
                                        )
                                    }
                                    required
                                />

                            </label>

                            {/* PLAYERS */}

                            <label>

                                Number of players

                                <input
                                    type="number"
                                    min="1"
                                    value={
                                        reservation.number_of_players
                                    }
                                    onChange={(event) =>
                                        setReservation(
                                            (
                                                current
                                            ) => ({
                                                ...current,
                                                number_of_players:
                                                    event
                                                        .target
                                                        .value
                                            })
                                        )
                                    }
                                    required
                                />

                            </label>

                            <div className="player-modal-actions">

                                <button
                                    type="button"
                                    className="player-btn player-btn-secondary"
                                    onClick={
                                        closeReservationModal
                                    }
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="player-btn player-btn-primary"
                                    disabled={
                                        !facilityId ||
                                        !reservation.court_id
                                    }
                                >
                                    Submit reservation
                                </button>

                            </div>

                        </form>

                    </div>

                </div>
            )}

            {/* =========================================================
                SCORE SUBMISSION MODAL
            ========================================================= */}

            {showScoreModal && scoreSession && (
                <div
                    className="player-modal-overlay"
                    onClick={closeScoreModal}
                >
                    <div
                        className="player-modal"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="player-modal-head">
                            <div>
                                <span className="player-eyebrow">
                                    {scoreSession.isReservation ? "PRIVATE RESERVATION MATCH" : "OPEN PLAY MATCH"}
                                </span>
                                <h2>Submit Match Score</h2>
                                <p>
                                    {scoreSession.title} ({scoreSession.sport_name || getSportName(scoreSession.sport_id)})
                                </p>
                            </div>
                            <button
                                type="button"
                                className="player-modal-close"
                                onClick={closeScoreModal}
                            >
                                ×
                            </button>
                        </div>

                        <form
                            className="player-form-grid"
                            onSubmit={handleScoreSubmit}
                        >
                            <label>
                                {scoreSession.isReservation
                                    ? (scoreSession.match?.host_first_name
                                          ? `${scoreSession.match.host_first_name}'s Score (Host)`
                                          : "Host Score")
                                    : (scoreSession.match?.player_one_first_name
                                          ? `${scoreSession.match.player_one_first_name}'s Score`
                                          : "Player 1 Score")}
                                <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    required
                                    value={scoreForm.score_player_one}
                                    onChange={(event) =>
                                        setScoreForm((current) => ({
                                            ...current,
                                            score_player_one: event.target.value
                                        }))
                                    }
                                    placeholder="0"
                                />
                            </label>

                            <label>
                                {scoreSession.isReservation
                                    ? (scoreSession.match?.guest_first_name
                                          ? `${scoreSession.match.guest_first_name}'s Score (Guest)`
                                          : "Guest Score")
                                    : (scoreSession.match?.player_two_first_name
                                          ? `${scoreSession.match.player_two_first_name}'s Score`
                                          : "Player 2 Score")}
                                <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    required
                                    value={scoreForm.score_player_two}
                                    onChange={(event) =>
                                        setScoreForm((current) => ({
                                            ...current,
                                            score_player_two: event.target.value
                                        }))
                                    }
                                    placeholder="0"
                                />
                            </label>

                            <p
                                className="player-form-full"
                                style={{
                                    fontSize: "12px",
                                    color: "var(--player-muted)",
                                    margin: "4px 0 12px"
                                }}
                            >
                                Both players must confirm the score. Once confirmed by your opponent, official player statistics will be updated automatically.
                            </p>

                            <div className="player-modal-actions">
                                <button
                                    type="button"
                                    className="player-btn player-btn-secondary"
                                    onClick={closeScoreModal}
                                >
                                    Cancel
                                </button>
                                {scoreSession?.match?.status === "score_submitted" && (
                                    <button
                                        type="button"
                                        className="player-btn player-btn-outline"
                                        onClick={async () => {
                                            if (scoreSession.isReservation) {
                                                await handleDisputeReservationScore(scoreSession.id);
                                            } else {
                                                await handleDisputeScore(scoreSession.id);
                                            }
                                            closeScoreModal();
                                        }}
                                    >
                                        Dispute Score
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    className="player-btn player-btn-primary"
                                    disabled={submittingScore}
                                >
                                    {submittingScore ? "Submitting..." : "Submit Score"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* =========================================================
                MULTI-DATE CONFLICT & PARTIAL AVAILABILITY MODAL
            ========================================================= */}

            {conflictResolution && (
                <div
                    className="player-modal-overlay"
                    onClick={() => !conflictResolution.resolving && setConflictResolution(null)}
                >
                    <div
                        className="player-modal player-conflict-modal"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="player-modal-head">
                            <div>
                                <span className="player-eyebrow">
                                    PARTIAL AVAILABILITY DETECTED
                                </span>
                                <h2>Schedule Conflict Check</h2>
                                <p>
                                    Requested:{" "}
                                    <strong>
                                        {formatTime(conflictResolution.payload.start_time)} – {formatTime(conflictResolution.payload.end_time)}
                                    </strong>
                                    {" · "}
                                    {conflictResolution.availability?.results?.length || 0} dates · Same court · Daily
                                </p>
                            </div>
                            <button
                                type="button"
                                className="player-modal-close"
                                disabled={conflictResolution.resolving}
                                onClick={() => setConflictResolution(null)}
                            >
                                ×
                            </button>
                        </div>

                        {conflictResolution.error && (
                            <div className="player-alert player-alert-error" style={{ marginBottom: 14 }}>
                                {conflictResolution.error}
                            </div>
                        )}

                        <div className="player-conflict-list">
                            {(conflictResolution.availability?.results || []).map((item) => {
                                const isAvailable = Boolean(item.available);
                                const custom = conflictResolution.customSlots[item.date] || {
                                    start_time: conflictResolution.payload.start_time,
                                    end_time: conflictResolution.payload.end_time
                                };

                                return (
                                    <div
                                        key={item.date}
                                        className={`player-conflict-row ${isAvailable ? "is-available" : "is-conflict"}`}
                                    >
                                        <div className="player-conflict-row-main">
                                            <div>
                                                <strong className="player-conflict-date">
                                                    {formatDate(item.date)}
                                                </strong>
                                                <span className="player-conflict-time">
                                                    {isAvailable
                                                        ? `${formatTime(item.start_time)} – ${formatTime(item.end_time)}`
                                                        : item.conflict_type === "closed"
                                                            ? `${item.reason} (Auto-excluded)`
                                                            : item.reason}
                                                </span>
                                            </div>
                                            <span className={`player-conflict-badge ${isAvailable ? "available" : "conflict"}`}>
                                                {isAvailable ? "Available" : item.conflict_type === "closed" ? "Excluded" : "Conflict"}
                                            </span>
                                        </div>

                                        {!isAvailable && conflictResolution.showOptionB && item.conflict_type !== "closed" && (
                                            <div className="player-conflict-alt-box">
                                                {item.occupied_slots?.length > 0 && (
                                                    <div className="player-conflict-occupied-note">
                                                        Occupied on this date:{" "}
                                                        {item.occupied_slots
                                                            .map((s) => `${formatTime(s.start_time)}–${formatTime(s.end_time)}`)
                                                            .join(", ")}
                                                    </div>
                                                )}
                                                <div className="player-conflict-alt-inputs">
                                                    <label>
                                                        New Start
                                                        <TimeInput12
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
                                                        New End
                                                        <TimeInput12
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

                        <div className="player-conflict-options">
                            {!conflictResolution.showOptionB ? (
                                <>
                                    <button
                                        type="button"
                                        className="player-conflict-option-btn option-a"
                                        disabled={
                                            conflictResolution.resolving ||
                                            (conflictResolution.availability?.available_dates?.length || 0) === 0
                                        }
                                        onClick={handleResolveOptionA}
                                    >
                                        <div>
                                            <strong>
                                                Option A — Reserve available dates only
                                                <span className="player-conflict-rec-tag">Recommended</span>
                                            </strong>
                                            <span>
                                                {(conflictResolution.availability?.available_dates?.length || 0) > 0
                                                    ? `Book ${conflictResolution.availability.available_dates.length} available date(s) and exclude conflicting date(s).`
                                                    : "No available dates in this range."}
                                            </span>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        className="player-conflict-option-btn option-b"
                                        disabled={conflictResolution.resolving}
                                        onClick={() =>
                                            setConflictResolution((prev) =>
                                                prev ? { ...prev, showOptionB: true, error: "" } : null
                                            )
                                        }
                                    >
                                        <div>
                                            <strong>Option B — Choose another time for the conflicting date(s)</strong>
                                            <span>Keep all dates by picking a different available time slot for each conflict.</span>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        className="player-conflict-option-btn option-c"
                                        disabled={conflictResolution.resolving}
                                        onClick={() => setConflictResolution(null)}
                                    >
                                        <div>
                                            <strong>Option C — Cancel the entire request</strong>
                                            <span>No reservation will be submitted.</span>
                                        </div>
                                    </button>
                                </>
                            ) : (
                                <form onSubmit={handleResolveOptionBSubmit} className="player-conflict-b-actions">
                                    <button
                                        type="button"
                                        className="player-btn player-btn-secondary"
                                        disabled={conflictResolution.resolving}
                                        onClick={() =>
                                            setConflictResolution((prev) =>
                                                prev ? { ...prev, showOptionB: false, error: "" } : null
                                            )
                                        }
                                    >
                                        Back to Options
                                    </button>
                                    <button
                                        type="button"
                                        className="player-btn player-btn-danger"
                                        disabled={conflictResolution.resolving}
                                        onClick={() => setConflictResolution(null)}
                                    >
                                        Cancel Request
                                    </button>
                                    <button
                                        type="submit"
                                        className="player-btn player-btn-primary"
                                        disabled={conflictResolution.resolving}
                                    >
                                        {conflictResolution.resolving ? "Submitting..." : "Confirm & Book All Dates"}
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}

export default PlayerDashboard;
