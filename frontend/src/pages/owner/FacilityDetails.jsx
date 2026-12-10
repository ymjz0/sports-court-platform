import {
    useCallback,
    useEffect,
    useRef,
    useState
} from "react";

import {
    useNavigate,
    useParams
} from "react-router-dom";

import { useAuth } from "../../context/AuthContext";

import { Html5Qrcode } from "html5-qrcode";

import {
    getFacilityDetails,
    updateFacility,
    getOwnerCourtsByFacility,
    createCourt,
    updateCourt,
    requestDeletion,
    getMyDeletionRequests,
    getSports,
    getOperatingHours,
    createOperatingHours,
    updateOperatingHours,
    deleteOperatingHours,
    getFacilityClosures,
    createFacilityClosure,
    deleteFacilityClosure,
    getOwnerReservations,
    verifyReservationQR,
    verifyOpenPlayParticipantQR
} from "../../services/api";

import FacilityLocationPicker from "../../components/FacilityLocationPicker";

import "./OwnerDashboard.css";
import { formatTime12 } from "../../utils/time";
import "./FacilityDetails.css";

const DAYS = [
    { value: 1, label: "Monday" },
    { value: 2, label: "Tuesday" },
    { value: 3, label: "Wednesday" },
    { value: 4, label: "Thursday" },
    { value: 5, label: "Friday" },
    { value: 6, label: "Saturday" },
    { value: 7, label: "Sunday" }
];

function FacilityDetails() {
    const { facilityId } = useParams();
    const navigate = useNavigate();
    const { user, logout } = useAuth();

    const handleLogout = () => {
        logout();
        navigate("/owner/login");
    };

    /*
    ============================================================
    FACILITY STATE
    ============================================================
    */

    const [facility, setFacility] =
        useState(null);

    const [courts, setCourts] =
        useState([]);

    const [sports, setSports] =
        useState([]);

    const [hours, setHours] =
        useState([]);

    const [hoursDrafts, setHoursDrafts] =
        useState({});

    const [closures, setClosures] =
        useState([]);

    const [reservations, setReservations] =
        useState([]);

    const [pendingDeletions, setPendingDeletions] =
        useState([]);

    /*
    ============================================================
    PAGE STATE
    ============================================================
    */

    const [activeTab, setActiveTab] =
        useState("overview");

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [message, setMessage] =
        useState("");

    /*
    ============================================================
    FACILITY EDITING
    ============================================================
    */

    const [editingFacility, setEditingFacility] =
        useState(false);

    const [facilityForm, setFacilityForm] =
        useState({
            name: "",
            address: "",
            city: "",
            description: "",
            latitude: null,
            longitude: null
        });

    /*
    ============================================================
    COURT FORM
    ============================================================
    */

    const [showCourtForm, setShowCourtForm] =
        useState(false);

    const [editingCourtId, setEditingCourtId] =
        useState(null);

    const [courtForm, setCourtForm] =
        useState({
            sport_id: "",
            name: "",
            description: "",
            hourly_rate: "",
            capacity: ""
        });

    /*
    ============================================================
    CLOSURES
    ============================================================
    */

    const [closureDate, setClosureDate] =
        useState("");

    const [closureCourtId, setClosureCourtId] =
        useState("");

    const [closureReason, setClosureReason] =
        useState("");

    /*
    ============================================================
    QR SCANNER
    ============================================================
    */

    const qrScannerRef =
        useRef(null);

    const [showQRScanner, setShowQRScanner] =
        useState(false);

    const [scanningReservationId, setScanningReservationId] =
        useState(null);

    const [scannedQRValue, setScannedQRValue] =
        useState("");

    const stopQRScanner = async () => {
        try {
            if (qrScannerRef.current) {
                const scanner = qrScannerRef.current;
                try {
                    if (scanner.isScanning) {
                        await scanner.stop();
                    }
                } catch (stopError) {
                    console.warn("Scanner stop warning:", stopError);
                }
                try {
                    await scanner.clear();
                } catch (clearError) {
                    console.warn("Scanner clear warning:", clearError);
                }
                qrScannerRef.current = null;
            }
        } catch (scannerError) {
            console.error("STOP QR SCANNER ERROR:", scannerError);
            qrScannerRef.current = null;
        }

        setShowQRScanner(false);
        setScanningReservationId(null);
    };

    /*
    ============================================================
    LOAD FACILITY
    ============================================================
    */

    const loadFacility = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const [
                facilityResponse,
                courtsResponse,
                sportsResponse,
                hoursResponse,
                closuresResponse,
                pendingResponse,
                approvedResponse,
                deletionResponse
            ] = await Promise.all([
                getFacilityDetails(
                    facilityId
                ),

                getOwnerCourtsByFacility(
                    facilityId
                ),

                getSports(),

                getOperatingHours(
                    facilityId
                ),

                getFacilityClosures(
                    facilityId
                ),

                /*
                Pending reservations
                */

                getOwnerReservations(
                    "pending"
                ),

                /*
                Approved reservations
                */

                getOwnerReservations(
                    "approved"
                ),

                /*
                Deletion requests (non-fatal if unavailable)
                */

                getMyDeletionRequests().catch(
                    () => null
                )
            ]);

            setPendingDeletions(
                (
                    deletionResponse?.data?.data || []
                ).filter(
                    (request) =>
                        request.status ===
                        "pending"
                )
            );

            /*
            ========================================================
            FACILITY
            ========================================================
            */

            const facilityData =
                facilityResponse.data?.data ||
                facilityResponse.data;

            setFacility(
                facilityData
            );

            setFacilityForm({
                name:
                    facilityData?.name ||
                    "",

                address:
                    facilityData?.address ||
                    "",

                city:
                    facilityData?.city ||
                    "",

                description:
                    facilityData?.description ||
                    "",

                latitude:
                    facilityData?.latitude !==
                        null &&
                    facilityData?.latitude !==
                        undefined
                        ? Number(
                              facilityData.latitude
                          )
                        : null,

                longitude:
                    facilityData?.longitude !==
                        null &&
                    facilityData?.longitude !==
                        undefined
                        ? Number(
                              facilityData.longitude
                          )
                        : null
            });

            /*
            ========================================================
            COURTS
            ========================================================
            */

            setCourts(
                courtsResponse.data?.data ||
                []
            );

            /*
            ========================================================
            SPORTS
            ========================================================
            */

            setSports(
                sportsResponse.data?.data ||
                []
            );

            /*
            ========================================================
            HOURS
            ========================================================
            */

            const loadedHours =
                hoursResponse.data?.data ||
                [];

            setHours(loadedHours);

            setHoursDrafts((prev) => {
                const next = { ...prev };
                for (const item of loadedHours) {
                    next[Number(item.day_of_week)] = {
                        open_time: String(item.open_time || "08:00").slice(0, 5),
                        close_time: String(item.close_time || "22:00").slice(0, 5)
                    };
                }
                return next;
            });

            /*
            ========================================================
            CLOSURES
            ========================================================
            */

            setClosures(
                closuresResponse.data?.data ||
                []
            );

            /*
            ========================================================
            RESERVATIONS
            ========================================================
            */

            const pendingReservations =
                pendingResponse.data?.data ||
                [];

            const approvedReservations =
                approvedResponse.data?.data ||
                [];

            const allReservations = [
                ...pendingReservations,
                ...approvedReservations
            ];

            /*
            Only reservations for this facility.
            */

            const facilityReservations =
                allReservations.filter(
                    (reservation) =>
                        Number(
                            reservation.facility_id
                        ) ===
                        Number(
                            facilityId
                        )
                );

            setReservations(
                facilityReservations
            );
        } catch (requestError) {
            console.error(
                "LOAD FACILITY ERROR:",
                requestError
            );

            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to load facility details."
            );

        } finally {
            setLoading(false);
        }
    }, [facilityId]);

    useEffect(() => {
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) {
                loadFacility();
            }
        });

        /*
        Cleanup scanner when leaving page.
        */

        return () => {
            cancelled = true;
            stopQRScanner();
        };
    }, [loadFacility]);

    /*
    ============================================================
    FEEDBACK
    ============================================================
    */

    const clearFeedback = () => {
        setError("");
        setMessage("");
    };

    /*
    ============================================================
    FACILITY LOCATION
    ============================================================
    */

    const handleFacilityLocationSelect = ({
        latitude,
        longitude
    }) => {
        setFacilityForm(
            (previous) => ({
                ...previous,
                latitude,
                longitude
            })
        );
    };

    /*
    ============================================================
    SAVE FACILITY
    ============================================================
    */

    const saveFacility = async (
        event
    ) => {
        event.preventDefault();

        clearFeedback();

        if (
            facilityForm.latitude ===
                null ||
            facilityForm.longitude ===
                null
        ) {
            setError(
                "Please pin the facility location on the map."
            );

            return;
        }

        try {
            await updateFacility(
                facilityId,
                {
                    name:
                        facilityForm.name.trim(),

                    address:
                        facilityForm.address.trim(),

                    city:
                        facilityForm.city.trim(),

                    description:
                        facilityForm.description.trim() ||
                        null,

                    latitude:
                        facilityForm.latitude,

                    longitude:
                        facilityForm.longitude
                }
            );

            setMessage(
                "Facility information updated."
            );

            setEditingFacility(
                false
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to update facility."
            );
        }
    };

    /*
    ============================================================
    COURT FORM
    ============================================================
    */

    const resetCourtForm = () => {
        setShowCourtForm(false);

        setEditingCourtId(null);

        setCourtForm({
            sport_id: "",
            name: "",
            description: "",
            hourly_rate: "",
            capacity: ""
        });
    };

    /*
    ============================================================
    SAVE COURT
    ============================================================
    */

    const saveCourt = async (
        event
    ) => {
        event.preventDefault();

        clearFeedback();

        try {
            const payload = {
                facility_id:
                    Number(
                        facilityId
                    ),

                sport_id:
                    Number(
                        courtForm.sport_id
                    ),

                name:
                    courtForm.name,

                description:
                    courtForm.description ||
                    null,

                hourly_rate:
                    courtForm.hourly_rate ===
                    ""
                        ? 0
                        : Number(
                              courtForm.hourly_rate
                          ),

                capacity:
                    courtForm.capacity ===
                    ""
                        ? null
                        : Number(
                              courtForm.capacity
                          )
            };

            if (editingCourtId) {
                await updateCourt(
                    editingCourtId,
                    payload
                );

                setMessage(
                    "Court updated successfully."
                );

            } else {
                await createCourt(
                    payload
                );

                setMessage(
                    "Court created successfully."
                );
            }

            resetCourtForm();

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to save court."
            );
        }
    };

    /*
    ============================================================
    EDIT COURT
    ============================================================
    */

    const startEditCourt = (
        court
    ) => {
        setEditingCourtId(
            court.id
        );

        setCourtForm({
            sport_id:
                String(
                    court.sport_id ||
                    ""
                ),

            name:
                court.name ||
                "",

            description:
                court.description ||
                "",

            hourly_rate:
                court.hourly_rate ??
                "",

            capacity:
                court.capacity ??
                ""
        });

        setShowCourtForm(true);
    };

    /*
    ============================================================
    DEACTIVATE COURT
    ============================================================
    */

    const hasPendingCourtDeletion = (
        courtId
    ) =>
        pendingDeletions.some(
            (request) =>
                request.entity_type ===
                    "court" &&
                Number(
                    request.entity_id
                ) === Number(courtId)
        );

    const deactivateCourt = async (
        court
    ) => {
        const reason = window.prompt(
            `Why should "${court.name}" be deleted? The admin will review your request.`
        );

        if (reason === null) {
            return;
        }

        clearFeedback();

        try {
            const response =
                await requestDeletion(
                    "court",
                    court.id,
                    reason
                );

            setMessage(
                response.data?.message ||
                "Deletion request sent to the admin."
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to send the deletion request."
            );
        }
    };

    /*
    ============================================================
    OPERATING HOURS
    ============================================================
    */

    const getHoursForDay = (
        day
    ) => {
        return hours.find(
            (item) =>
                Number(
                    item.day_of_week
                ) ===
                day.value
        );
    };

    const getHoursDraft = (day, existing) => {
        const draft = hoursDrafts[day.value];
        if (draft) {
            return draft;
        }

        return {
            open_time: String(existing?.open_time || "08:00").slice(0, 5),
            close_time: String(existing?.close_time || "22:00").slice(0, 5)
        };
    };

    const updateHoursDraft = (dayValue, field, value, existing) => {
        setHoursDrafts((prev) => {
            const current = prev[dayValue] || {
                open_time: String(existing?.open_time || "08:00").slice(0, 5),
                close_time: String(existing?.close_time || "22:00").slice(0, 5)
            };

            return {
                ...prev,
                [dayValue]: {
                    ...current,
                    [field]: value
                }
            };
        });
    };

    const saveHours = async (day, existing) => {
        clearFeedback();
        const { open_time, close_time } = getHoursDraft(day, existing);

        if (!open_time || !close_time || open_time >= close_time) {
            setError(`${day.label}: opening time must be earlier than closing time.`);
            return;
        }

        try {
            if (!existing) {
                await createOperatingHours({
                    facility_id: Number(facilityId),
                    day_of_week: day.value,
                    open_time,
                    close_time,
                    status: "open"
                });
            } else {
                await updateOperatingHours(
                    facilityId,
                    day.value,
                    {
                        open_time,
                        close_time,
                        status: existing.status || "open"
                    }
                );
            }

            setMessage(`${day.label} hours saved.`);
            await loadFacility();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Unable to save operating hours."
            );
        }
    };

    const toggleDay = async (
        day,
        existing
    ) => {
        clearFeedback();

        const { open_time, close_time } = getHoursDraft(day, existing);
        const nextStatus =
            !existing || existing.status !== "open"
                ? "open"
                : "closed";

        if (nextStatus === "open" && (!open_time || !close_time || open_time >= close_time)) {
            setError(`${day.label}: opening time must be earlier than closing time.`);
            return;
        }

        try {
            if (!existing) {
                await createOperatingHours({
                    facility_id: Number(facilityId),
                    day_of_week: day.value,
                    open_time,
                    close_time,
                    status: "open"
                });
            } else {
                await updateOperatingHours(
                    facilityId,
                    day.value,
                    {
                        open_time,
                        close_time,
                        status: nextStatus
                    }
                );
            }

            setMessage(
                `${day.label} hours updated.`
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to update operating hours."
            );
        }
    };

    const removeHours = async (
        day
    ) => {
        clearFeedback();

        try {
            await deleteOperatingHours(
                facilityId,
                day.value
            );

            setMessage(
                `${day.label} hours removed.`
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to remove operating hours."
            );
        }
    };

    /*
    ============================================================
    CLOSURES
    ============================================================
    */

    const addClosure = async (
        event
    ) => {
        event.preventDefault();

        clearFeedback();

        try {
            await createFacilityClosure(
                facilityId,
                {
                    closure_date:
                        closureDate,

                    court_id: closureCourtId
                        ? Number(closureCourtId)
                        : null,

                    reason:
                        closureReason ||
                        null
                }
            );

            setClosureDate("");

            setClosureCourtId("");

            setClosureReason("");

            setMessage(
                closureCourtId
                    ? "Court closure added."
                    : "Facility closure added."
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to create closure."
            );
        }
    };

    const removeClosure = async (
        closureId
    ) => {
        if (
            !window.confirm(
                "Remove this closure?"
            )
        ) {
            return;
        }

        clearFeedback();

        try {
            await deleteFacilityClosure(
                facilityId,
                closureId
            );

            setMessage(
                "Facility closure removed."
            );

            await loadFacility();

        } catch (requestError) {
            setError(
                requestError.response?.data
                    ?.message ||
                "Unable to remove closure."
            );
        }
    };

    /*
    ============================================================
    QR SCANNER
    ============================================================
    */

    const startQRScanner = async (
        reservationId
    ) => {
        clearFeedback();

        setScannedQRValue("");

        setScanningReservationId(
            reservationId
        );

        setShowQRScanner(true);

        /*
        Wait for #qr-reader to render.
        */

        setTimeout(
            async () => {
                try {
                    /*
                    Prevent duplicate scanner.
                    */

                    if (
                        qrScannerRef.current
                    ) {
                        return;
                    }

                    const scanner =
                        new Html5Qrcode(
                            "qr-reader"
                        );

                    qrScannerRef.current =
                        scanner;

                    await scanner.start(
                        {
                            facingMode:
                                "environment"
                        },

                        {
                            fps: 10,

                            qrbox: {
                                width: 250,
                                height: 250
                            },

                            aspectRatio:
                                1.0
                        },

                        async (
                            decodedText
                        ) => {
                            setScannedQRValue(
                                decodedText
                            );

                            await stopQRScanner();

                            try {
                                let payload;
                                try {
                                    payload = JSON.parse(decodedText);
                                } catch {
                                    payload = null;
                                }

                                const qrToken = payload?.qr_token || decodedText;
                                const isOpenPlay = payload?.type === "open_play";

                                if (isOpenPlay) {
                                    const response = await verifyOpenPlayParticipantQR(qrToken.trim());
                                    setMessage(response.data?.message || "Open Play participant verified successfully.");
                                } else {
                                    const response = await verifyReservationQR(qrToken.trim());
                                    setMessage(response.data?.message || `Reservation #${reservationId || ""} verified successfully.`);
                                }

                                await loadFacility();
                            } catch (verifyError) {
                                setError(
                                    verifyError.response?.data?.message ||
                                    "Failed to verify QR code."
                                );
                            }
                        },

                        () => {
                            /*
                            Normal scanning errors
                            are ignored.

                            The scanner continuously
                            searches for a QR code.
                            */
                        }
                    );

                } catch (scannerError) {
                    console.error(
                        "QR SCANNER ERROR:",
                        scannerError
                    );

                    qrScannerRef.current =
                        null;

                    setShowQRScanner(
                        false
                    );

                    setScanningReservationId(
                        null
                    );

                    setError(
                        "Unable to access the camera. Please allow camera permission and try again."
                    );
                }
            },
            150
        );
    };

    /*
    ============================================================
    RESERVATION FILTERS
    ============================================================
    */

    const approvedReservations =
        reservations.filter(
            (reservation) =>
                reservation.status ===
                "approved"
        );

    /*
    ============================================================
    LOADING
    ============================================================
    */

    if (loading) {
        return (
            <div className="facility-details-loading">
                Loading facility...
            </div>
        );
    }

    /*
    ============================================================
    NOT FOUND
    ============================================================
    */

    if (!facility) {
        return (
            <div className="facility-details-loading">

                <div>

                    <h2>
                        Facility not found
                    </h2>

                    <button
                        onClick={() =>
                            navigate(
                                "/owner/facilities"
                            )
                        }
                    >
                        Back to Facilities
                    </button>

                </div>

            </div>
        );
    }

    /*
    ============================================================
    PAGE
    ============================================================
    */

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
                        type="button"
                        onClick={() => navigate("/owner")}
                    >
                        <span>⌂</span>
                        Overview
                    </button>

                    <button
                        type="button"
                        className="active"
                        onClick={() => navigate("/owner/facilities")}
                    >
                        <span>▦</span>
                        My Facilities
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate("/owner/reservations")}
                    >
                        <span>▤</span>
                        Reservations
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate("/owner/open-play")}
                    >
                        <span>⚽</span>
                        Open Play
                    </button>

                </nav>

                <div className="owner-sidebar-bottom">

                    <button
                        type="button"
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
                        <button
                            type="button"
                            className="back-link"
                            onClick={() => navigate("/owner/facilities")}
                        >
                            ← My Facilities
                        </button>

                        <span className="eyebrow">
                            FACILITY MANAGEMENT
                        </span>

                        <h1>
                            {facility.name}
                        </h1>

                        <p className="details-subtitle">
                            {facility.address}
                            {facility.city ? ` · ${facility.city}` : ""}
                        </p>
                    </div>

                    <div className="owner-topbar-actions">
                        <span className={`large-status ${facility.status}`}>
                            {facility.status}
                        </span>
                    </div>

                </header>

                <div className="owner-content">
                    <div className="facility-details-page facility-details-embedded">

            {/* ================================================= */}
            {/* ALERTS */}
            {/* ================================================= */}

            {message && (
                <div className="facility-alert success">
                    {message}
                </div>
            )}

            {error && (
                <div className="facility-alert error">
                    {error}
                </div>
            )}

            {/* ================================================= */}
            {/* TABS */}
            {/* ================================================= */}

            <nav className="details-tabs">

                {[
                    ["overview", "Overview"],
                    ["courts", "Courts"],
                    ["hours", "Operating Hours"],
                    ["closures", "Closures"],
                    [
                        "reservations",
                        "Reservations"
                    ]
                ].map(
                    ([value, label]) => (
                        <button
                            key={value}
                            className={
                                activeTab ===
                                value
                                    ? "active"
                                    : ""
                            }
                            onClick={() =>
                                setActiveTab(
                                    value
                                )
                            }
                        >
                            {label}
                        </button>
                    )
                )}

            </nav>

            <main className="details-content">

                {/* ================================================= */}
                {/* OVERVIEW */}
                {/* ================================================= */}

                {activeTab === "overview" && (
                    <section className="details-card">

                        <div className="card-heading">

                            <div>

                                <span className="eyebrow">
                                    FACILITY
                                </span>

                                <h2>
                                    Facility Information
                                </h2>

                            </div>

                            <button
                                className="secondary-button"
                                onClick={() =>
                                    setEditingFacility(
                                        !editingFacility
                                    )
                                }
                            >
                                {editingFacility
                                    ? "Cancel"
                                    : "Edit"}
                            </button>

                        </div>

                        {editingFacility ? (
                            <form
                                className="details-form"
                                onSubmit={
                                    saveFacility
                                }
                            >

                                <label>
                                    Name

                                    <input
                                        value={
                                            facilityForm.name
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setFacilityForm(
                                                {
                                                    ...facilityForm,
                                                    name:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                        required
                                    />
                                </label>

                                <label>
                                    Address

                                    <input
                                        value={
                                            facilityForm.address
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setFacilityForm(
                                                {
                                                    ...facilityForm,
                                                    address:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                        required
                                    />
                                </label>

                                <label>
                                    City

                                    <input
                                        value={
                                            facilityForm.city
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setFacilityForm(
                                                {
                                                    ...facilityForm,
                                                    city:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                        required
                                    />
                                </label>

                                <label className="full-width">
                                    Description

                                    <textarea
                                        rows="5"
                                        value={
                                            facilityForm.description
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setFacilityForm(
                                                {
                                                    ...facilityForm,
                                                    description:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                    />
                                </label>

                                <div className="full-width facility-location-section">

                                    <div className="location-section-heading">

                                        <strong>
                                            Facility Location
                                        </strong>

                                        <p>
                                            Click the map to move the facility pin.
                                        </p>

                                    </div>

                                    <FacilityLocationPicker
                                        latitude={
                                            facilityForm.latitude
                                        }
                                        longitude={
                                            facilityForm.longitude
                                        }
                                        onLocationSelect={
                                            handleFacilityLocationSelect
                                        }
                                    />

                                </div>

                                <div className="form-actions full-width">

                                    <button
                                        type="button"
                                        className="secondary-button"
                                        onClick={() => {

                                            setFacilityForm({
                                                name:
                                                    facility.name ||
                                                    "",

                                                address:
                                                    facility.address ||
                                                    "",

                                                city:
                                                    facility.city ||
                                                    "",

                                                description:
                                                    facility.description ||
                                                    "",

                                                latitude:
                                                    facility.latitude !==
                                                        null &&
                                                    facility.latitude !==
                                                        undefined
                                                        ? Number(
                                                              facility.latitude
                                                          )
                                                        : null,

                                                longitude:
                                                    facility.longitude !==
                                                        null &&
                                                    facility.longitude !==
                                                        undefined
                                                        ? Number(
                                                              facility.longitude
                                                          )
                                                        : null
                                            });

                                            setEditingFacility(
                                                false
                                            );

                                            clearFeedback();

                                        }}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        className="primary-button"
                                        type="submit"
                                    >
                                        Save Changes
                                    </button>

                                </div>

                            </form>
                        ) : (
                            <div className="information-grid">

                                <div>
                                    <span>
                                        Name
                                    </span>

                                    <strong>
                                        {
                                            facility.name
                                        }
                                    </strong>
                                </div>

                                <div>
                                    <span>
                                        Status
                                    </span>

                                    <strong>
                                        {
                                            facility.status
                                        }
                                    </strong>
                                </div>

                                <div>
                                    <span>
                                        Address
                                    </span>

                                    <strong>
                                        {
                                            facility.address
                                        }
                                    </strong>
                                </div>

                                <div>
                                    <span>
                                        City
                                    </span>

                                    <strong>
                                        {
                                            facility.city
                                        }
                                    </strong>
                                </div>

                                <div className="full-width">

                                    <span>
                                        Description
                                    </span>

                                    <strong>
                                        {
                                            facility.description ||
                                            "No description provided."
                                        }
                                    </strong>

                                </div>

                                <div className="full-width">

                                    <span>
                                        Map Location
                                    </span>

                                    <strong>
                                        {facility.latitude !==
                                            null &&
                                        facility.latitude !==
                                            undefined &&
                                        facility.longitude !==
                                            null &&
                                        facility.longitude !==
                                            undefined
                                            ? `${Number(
                                                  facility.latitude
                                              ).toFixed(
                                                  7
                                              )}, ${Number(
                                                  facility.longitude
                                              ).toFixed(
                                                  7
                                              )}`
                                            : "No map location set."}
                                    </strong>

                                </div>

                            </div>
                        )}

                    </section>
                )}

                {/* ================================================= */}
                {/* COURTS */}
                {/* ================================================= */}

                {activeTab === "courts" && (
                    <section className="details-card">

                        <div className="card-heading">

                            <div>

                                <span className="eyebrow">
                                    COURTS
                                </span>

                                <h2>
                                    Facility Courts
                                </h2>

                            </div>

                            <button
                                className="primary-button"
                                onClick={() => {
                                    resetCourtForm();
                                    setShowCourtForm(
                                        true
                                    );
                                }}
                            >
                                + Add Court
                            </button>

                        </div>

                        {showCourtForm && (
                            <form
                                className="court-form"
                                onSubmit={
                                    saveCourt
                                }
                            >

                                <h3>
                                    {editingCourtId
                                        ? "Edit Court"
                                        : "Add Court"}
                                </h3>

                                <label>
                                    Sport

                                    <select
                                        value={
                                            courtForm.sport_id
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setCourtForm(
                                                {
                                                    ...courtForm,
                                                    sport_id:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                        required
                                    >

                                        <option value="">
                                            Select sport
                                        </option>

                                        {sports.map(
                                            (
                                                sport
                                            ) => (
                                                <option
                                                    key={
                                                        sport.id
                                                    }
                                                    value={
                                                        sport.id
                                                    }
                                                >
                                                    {
                                                        sport.name
                                                    }
                                                </option>
                                            )
                                        )}

                                    </select>
                                </label>

                                <label>
                                    Court Name

                                    <input
                                        value={
                                            courtForm.name
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setCourtForm(
                                                {
                                                    ...courtForm,
                                                    name:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                        required
                                    />
                                </label>

                                <label>
                                    Hourly Rate

                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={
                                            courtForm.hourly_rate
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setCourtForm(
                                                {
                                                    ...courtForm,
                                                    hourly_rate:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                    />
                                </label>

                                <label>
                                    Capacity

                                    <input
                                        type="number"
                                        min="1"
                                        value={
                                            courtForm.capacity
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setCourtForm(
                                                {
                                                    ...courtForm,
                                                    capacity:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                    />
                                </label>

                                <label className="full-width">
                                    Description

                                    <textarea
                                        rows="3"
                                        value={
                                            courtForm.description
                                        }
                                        onChange={(
                                            event
                                        ) =>
                                            setCourtForm(
                                                {
                                                    ...courtForm,
                                                    description:
                                                        event
                                                            .target
                                                            .value
                                                }
                                            )
                                        }
                                    />
                                </label>

                                <div className="form-actions">

                                    <button
                                        type="button"
                                        className="secondary-button"
                                        onClick={
                                            resetCourtForm
                                        }
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="primary-button"
                                    >
                                        {editingCourtId
                                            ? "Save Court"
                                            : "Create Court"}
                                    </button>

                                </div>

                            </form>
                        )}

                        <div className="court-list">

                            {courts.length === 0 ? (
                                <div className="empty-inline">
                                    No active courts
                                    found.
                                </div>
                            ) : (
                                courts.map(
                                    (
                                        court
                                    ) => (
                                        <div
                                            className="court-row"
                                            key={
                                                court.id
                                            }
                                        >

                                            <div className="court-icon">
                                                {court.name
                                                    ?.charAt(
                                                        0
                                                    )
                                                    .toUpperCase()}
                                            </div>

                                            <div>

                                                <strong>
                                                    {
                                                        court.name
                                                    }
                                                </strong>

                                                <span>
                                                    {
                                                        court.sport_name
                                                    }{" "}
                                                    · ₱
                                                    {
                                                        court.hourly_rate
                                                    }
                                                    /hour
                                                </span>

                                            </div>

                                            <span
                                                className={`court-status ${court.status}`}
                                            >
                                                {
                                                    court.status
                                                }
                                            </span>

                                            <button
                                                className="text-button"
                                                onClick={() =>
                                                    startEditCourt(
                                                        court
                                                    )
                                                }
                                            >
                                                Edit
                                            </button>

                                            {court.status !== "inactive" && (
                                                hasPendingCourtDeletion(
                                                    court.id
                                                ) ? (
                                                    <span className="court-status pending">
                                                        Deletion requested
                                                    </span>
                                                ) : (
                                                    <button
                                                        className="danger-button"
                                                        onClick={() =>
                                                            deactivateCourt(
                                                                court
                                                            )
                                                        }
                                                    >
                                                        Request deletion
                                                    </button>
                                                )
                                            )}

                                        </div>
                                    )
                                )
                            )}

                        </div>

                    </section>
                )}

                {/* ================================================= */}
                {/* OPERATING HOURS */}
                {/* ================================================= */}

                {activeTab === "hours" && (
                    <section className="details-card">

                        <div className="card-heading">

                            <div>

                                <span className="eyebrow">
                                    SCHEDULE
                                </span>

                                <h2>
                                    Operating Hours
                                </h2>

                            </div>

                        </div>

                        <div className="hours-list">

                            {DAYS.map(
                                (
                                    day
                                ) => {

                                    const existing =
                                        getHoursForDay(
                                            day
                                        );

                                    const isOpen =
                                        existing?.status ===
                                        "open";

                                    const draft = getHoursDraft(day, existing);
                                    const existingOpen = String(existing?.open_time || "").slice(0, 5);
                                    const existingClose = String(existing?.close_time || "").slice(0, 5);
                                    const hasTimeChanges = Boolean(
                                        existing &&
                                        (draft.open_time !== existingOpen ||
                                            draft.close_time !== existingClose)
                                    );

                                    return (
                                        <div
                                            className="hours-row"
                                            key={
                                                day.value
                                            }
                                        >

                                            <strong>
                                                {
                                                    day.label
                                                }
                                            </strong>

                                            <div className="hours-time-inputs">
                                                <input
                                                    type="time"
                                                    aria-label={`${day.label} opening time`}
                                                    value={draft.open_time}
                                                    onChange={(event) =>
                                                        updateHoursDraft(
                                                            day.value,
                                                            "open_time",
                                                            event.target.value,
                                                            existing
                                                        )
                                                    }
                                                />
                                                <span className="hours-time-separator">to</span>
                                                <input
                                                    type="time"
                                                    aria-label={`${day.label} closing time`}
                                                    value={draft.close_time}
                                                    onChange={(event) =>
                                                        updateHoursDraft(
                                                            day.value,
                                                            "close_time",
                                                            event.target.value,
                                                            existing
                                                        )
                                                    }
                                                />
                                            </div>

                                            <span
                                                className={
                                                    isOpen
                                                        ? "open-label"
                                                        : "closed-label"
                                                }
                                            >
                                                {isOpen
                                                    ? "Open"
                                                    : "Closed"}
                                            </span>

                                            <div className="hours-actions">
                                                {hasTimeChanges && (
                                                    <button
                                                        type="button"
                                                        className="text-button"
                                                        onClick={() =>
                                                            saveHours(
                                                                day,
                                                                existing
                                                            )
                                                        }
                                                    >
                                                        Save
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    className="text-button"
                                                    onClick={() =>
                                                        toggleDay(
                                                            day,
                                                            existing
                                                        )
                                                    }
                                                >
                                                    {isOpen
                                                        ? "Close"
                                                        : "Open"}
                                                </button>

                                                {existing && (
                                                    <button
                                                        type="button"
                                                        className="danger-button"
                                                        onClick={() =>
                                                            removeHours(
                                                                day
                                                            )
                                                        }
                                                    >
                                                        Remove
                                                    </button>
                                                )}
                                            </div>

                                        </div>
                                    );
                                }
                            )}

                        </div>

                        <p className="helper-text">
                            Choose your opening and closing times for each day before clicking Open, or edit times anytime and click Save.
                        </p>

                    </section>
                )}

                {/* ================================================= */}
                {/* CLOSURES */}
                {/* ================================================= */}

                {activeTab === "closures" && (
                    <section className="details-card">

                        <div className="card-heading">

                            <div>

                                <span className="eyebrow">
                                    CLOSED DATES
                                </span>

                                <h2>
                                    Facility Closures
                                </h2>

                            </div>

                        </div>

                        <form
                            className="closure-form"
                            onSubmit={
                                addClosure
                            }
                        >

                            <label>
                                Date

                                <input
                                    type="date"
                                    value={
                                        closureDate
                                    }
                                    onChange={(
                                        event
                                    ) =>
                                        setClosureDate(
                                            event
                                                .target
                                                .value
                                        )
                                    }
                                    required
                                />
                            </label>

                            <label>
                                Apply To
                                <select
                                    value={closureCourtId}
                                    onChange={(event) =>
                                        setClosureCourtId(event.target.value)
                                    }
                                >
                                    <option value="">
                                        Entire Facility (All Courts)
                                    </option>
                                    {courts.map((court) => (
                                        <option
                                            key={court.id}
                                            value={court.id}
                                        >
                                            {court.name}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label>
                                Reason

                                <input
                                    value={
                                        closureReason
                                    }
                                    onChange={(
                                        event
                                    ) =>
                                        setClosureReason(
                                            event
                                                .target
                                                .value
                                        )
                                    }
                                    placeholder="Maintenance, private event, etc."
                                />
                            </label>

                            <button
                                className="primary-button"
                                type="submit"
                            >
                                Add Closure
                            </button>

                        </form>

                        <div className="closure-list">

                            {closures.length ===
                            0 ? (
                                <div className="empty-inline">
                                    No facility
                                    closures.
                                </div>
                            ) : (
                                closures.map(
                                    (
                                        closure
                                    ) => (
                                        <div
                                            className="closure-row"
                                            key={
                                                closure.id
                                            }
                                        >

                                            <div className="closure-date">
                                                {
                                                    closure.closure_date
                                                }
                                            </div>

                                            <div>

                                                <div className="closure-title-row">
                                                    <strong>
                                                        {
                                                            closure.reason ||
                                                            (closure.court_id
                                                                ? "Court closed"
                                                                : "Facility closed")
                                                        }
                                                    </strong>
                                                    <span className={`closure-scope-badge ${closure.court_id ? "court" : "facility"}`}>
                                                        {closure.court_id
                                                            ? (closure.court_name || `Court #${closure.court_id}`)
                                                            : "Entire Facility"}
                                                    </span>
                                                </div>

                                                <span>
                                                    {closure.court_id
                                                        ? `${closure.court_name || "This court"} is unavailable on this date.`
                                                        : "All courts in this facility are unavailable on this date."}
                                                </span>

                                            </div>

                                            <button
                                                className="danger-button"
                                                onClick={() =>
                                                    removeClosure(
                                                        closure.id
                                                    )
                                                }
                                            >
                                                Delete
                                            </button>

                                        </div>
                                    )
                                )
                            )}

                        </div>

                    </section>
                )}

                {/* ================================================= */}
                {/* RESERVATIONS */}
                {/* ================================================= */}

                {activeTab === "reservations" && (
                    <section className="details-card">

                        <div className="card-heading">

                            <div>

                                <span className="eyebrow">
                                    RESERVATIONS
                                </span>

                                <h2>
                                    Reservations
                                </h2>

                            </div>

                        </div>

                        {/* ========================================= */}
                        {/* RESERVATIONS */}
                        {/* ========================================= */}

                        <div className="reservation-section">

                            <div className="reservation-section-heading">

                                <div>

                                    <span className="eyebrow">
                                        FACILITY RESERVATIONS
                                    </span>

                                    <h3>
                                        Reservations
                                    </h3>

                                </div>

                                <span className="reservation-count">
                                    {
                                        approvedReservations.length
                                    }
                                </span>

                            </div>

                            {approvedReservations.length ===
                            0 ? (
                                <div className="empty-inline">
                                    No reservations waiting
                                    for check-in.
                                </div>
                            ) : (
                                <div className="reservation-list">

                                    {approvedReservations.map(
                                        (
                                            reservation
                                        ) => (
                                            <div
                                                className="reservation-row"
                                                key={
                                                    reservation.id
                                                }
                                            >

                                                <div>

                                                    <strong>
                                                        {
                                                            reservation.player_first_name
                                                        }{" "}
                                                        {
                                                            reservation.player_last_name
                                                        }
                                                    </strong>

                                                    <span>
                                                        {
                                                            reservation.court_name
                                                        }
                                                    </span>

                                                </div>

                                                <div>

                                                    <strong>
                                                        {
                                                            reservation.reservation_date
                                                        }
                                                    </strong>

                                                    <span>
                                                        {formatTime12(reservation.start_time)}{" "}
                                                        -{" "}
                                                        {formatTime12(reservation.end_time)}
                                                    </span>

                                                </div>

                                                <div className="reservation-actions">

                                                    <span className="approved-status">
                                                        Approved
                                                    </span>

                                                    <button
                                                        type="button"
                                                        className="primary-button"
                                                        onClick={() =>
                                                            startQRScanner(
                                                                reservation.id
                                                            )
                                                        }
                                                    >
                                                        Scan Player QR
                                                    </button>

                                                </div>

                                            </div>
                                        )
                                    )}

                                </div>
                            )}

                        </div>

                    </section>
                )}

            </main>

            {/* ================================================= */}
            {/* QR SCANNER MODAL */}
            {/* ================================================= */}

            {showQRScanner && (
                <div className="qr-scanner-overlay">

                    <div className="qr-scanner-modal">

                        <div className="qr-scanner-header">

                            <div>

                                <span className="eyebrow">
                                    PLAYER CHECK-IN
                                </span>

                                <h2>
                                    Scan Player QR
                                </h2>

                                <p>
                                    Reservation #
                                    {
                                        scanningReservationId
                                    }
                                </p>

                            </div>

                            <button
                                type="button"
                                className="secondary-button"
                                onClick={
                                    stopQRScanner
                                }
                            >
                                Close
                            </button>

                        </div>

                        <div
                            id="qr-reader"
                            className="qr-reader"
                        />

                        <p className="qr-scanner-help">
                            Point the player's QR
                            code toward the camera.
                        </p>

                        {scannedQRValue && (
                            <div className="qr-result">

                                <strong>
                                    QR Code Detected
                                </strong>

                                <span>
                                    {
                                        scannedQRValue
                                    }
                                </span>

                            </div>
                        )}

                    </div>

                </div>
            )}

                    </div>
                </div>
            </main>
        </div>
    );
}

export default FacilityDetails;