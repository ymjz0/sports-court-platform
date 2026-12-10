import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";


import {
    getFacilityDetails,
    getCourtsByFacility,
    getOperatingHours,
    getFacilityClosures
} from "../../services/api";

import "./FacilityDetails.css";
import { formatTime12 } from "../../utils/time";

const DAYS = [
    { value: 1, label: "Monday" },
    { value: 2, label: "Tuesday" },
    { value: 3, label: "Wednesday" },
    { value: 4, label: "Thursday" },
    { value: 5, label: "Friday" },
    { value: 6, label: "Saturday" },
    { value: 7, label: "Sunday" }
];

const formatTime = (time) => formatTime12(time, "-");

const formatDate = (dateValue) => {
    if (!dateValue) return "-";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return dateValue;
    }

    return date.toLocaleDateString([], {
        year: "numeric",
        month: "long",
        day: "numeric"
    });
};

const FacilityDetails = () => {
    const { facilityId } = useParams();
    const navigate = useNavigate();

    const [facility, setFacility] = useState(null);
    const [courts, setCourts] = useState([]);
    const [operatingHours, setOperatingHours] = useState([]);
    const [closures, setClosures] = useState([]);

    const [activeTab, setActiveTab] = useState("overview");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const loadFacility = async () => {
            try {
                setLoading(true);
                setError("");

                const [
                    facilityResult,
                    courtsResult,
                    hoursResult,
                    closuresResult
                ] = await Promise.allSettled([
                    getFacilityDetails(facilityId),
                    getCourtsByFacility(facilityId),
                    getOperatingHours(facilityId),
                    getFacilityClosures(facilityId)
                ]);

                if (facilityResult.status === "rejected") {
                    throw facilityResult.reason;
                }

                setFacility(facilityResult.value.data?.data || null);
                setCourts(
                    courtsResult.status === "fulfilled"
                        ? (courtsResult.value.data?.data || [])
                        : []
                );
                setOperatingHours(
                    hoursResult.status === "fulfilled"
                        ? (hoursResult.value.data?.data || [])
                        : []
                );
                setClosures(
                    closuresResult.status === "fulfilled"
                        ? (closuresResult.value.data?.data || [])
                        : []
                );
            } catch (err) {
                console.error("Load facility details error:", err);

                const message =
                    err.response?.data?.message ||
                    "Unable to load facility information.";

                setError(message);
            } finally {
                setLoading(false);
            }
        };

        if (facilityId) {
            loadFacility();
        }
    }, [facilityId]);

    if (loading) {
        return (
            <div className="player-facility-details-page">
                <div className="details-loading">
                    <div className="loading-spinner"></div>
                    <p>Loading facility information...</p>
                </div>
            </div>
        );
    }

    if (error || !facility) {
        return (
            <div className="player-facility-details-page">
                <div className="facility-alert error">
                    <h2>Facility not found</h2>
                    <p>
                        {error ||
                            "The facility does not exist or is no longer available."}
                    </p>

                    <button
                        type="button"
                        className="primary-button"
                        onClick={() => navigate("/facilities")}
                    >
                        Back to Facilities
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="player-facility-details-page">

            {/* HEADER */}
            <div className="details-header">

                <div>
                    <button
                        type="button"
                        className="back-link"
                        onClick={() => navigate("/facilities")}
                    >
                        ← Back to Facilities
                    </button>

                    <p className="eyebrow">FACILITY INFORMATION</p>

                    <h1>{facility.name}</h1>

                    <p className="facility-location">
                        {facility.address}
                        {facility.city ? `, ${facility.city}` : ""}
                    </p>
                </div>

                <div className="header-actions">
                    <span className={`large-status ${facility.status}`}>
                        {facility.status}
                    </span>

                    <button
                        type="button"
                        className="primary-button"
                        onClick={() => navigate("/login")}
                    >
                        Login to Reserve
                    </button>
                </div>

            </div>

            {/* TABS */}
            <div className="details-tabs">

                <button
                    type="button"
                    className={activeTab === "overview" ? "active" : ""}
                    onClick={() => setActiveTab("overview")}
                >
                    Overview
                </button>

                <button
                    type="button"
                    className={activeTab === "courts" ? "active" : ""}
                    onClick={() => setActiveTab("courts")}
                >
                    Courts
                    <span className="tab-count">
                        {courts.length}
                    </span>
                </button>

                <button
                    type="button"
                    className={activeTab === "hours" ? "active" : ""}
                    onClick={() => setActiveTab("hours")}
                >
                    Operating Hours
                </button>

                <button
                    type="button"
                    className={activeTab === "closures" ? "active" : ""}
                    onClick={() => setActiveTab("closures")}
                >
                    Closures
                    <span className="tab-count">
                        {closures.length}
                    </span>
                </button>

            </div>

            {/* CONTENT */}
            <div className="details-content">

                {/* OVERVIEW */}
                {activeTab === "overview" && (
                    <div className="details-card">

                        <div className="card-heading">
                            <div>
                                <p className="eyebrow">ABOUT THE FACILITY</p>
                                <h2>{facility.name}</h2>
                            </div>
                        </div>

                        <div className="information-grid">

                            <div className="information-item">
                                <span className="information-label">
                                    Address
                                </span>

                                <strong>
                                    {facility.address || "-"}
                                </strong>
                            </div>

                            <div className="information-item">
                                <span className="information-label">
                                    City
                                </span>

                                <strong>
                                    {facility.city || "-"}
                                </strong>
                            </div>

                            <div className="information-item">
                                <span className="information-label">
                                    Contact Number
                                </span>

                                <strong>
                                    {facility.contact_number || "-"}
                                </strong>
                            </div>

                            <div className="information-item">
                                <span className="information-label">
                                    Email
                                </span>

                                <strong>
                                    {facility.email || "-"}
                                </strong>
                            </div>

                        </div>

                        <div className="facility-description">

                            <h3>Description</h3>

                            <p>
                                {facility.description ||
                                    "No description has been provided for this facility."}
                            </p>

                        </div>

                        <div className="overview-summary">

                            <div className="summary-box">
                                <span>Available Courts</span>
                                <strong>{courts.length}</strong>
                            </div>

                            <div className="summary-box">
                                <span>Operating Days</span>
                                <strong>
                                    {
                                        operatingHours.filter(
                                            (item) =>
                                                item.status === "open"
                                        ).length
                                    }
                                </strong>
                            </div>

                            <div className="summary-box">
                                <span>Scheduled Closures</span>
                                <strong>{closures.length}</strong>
                            </div>

                        </div>

                    </div>
                )}

                {/* COURTS */}
                {activeTab === "courts" && (
                    <div className="details-card">

                        <div className="card-heading">
                            <div>
                                <p className="eyebrow">
                                    AVAILABLE COURTS
                                </p>

                                <h2>Courts</h2>

                                <p className="helper-text">
                                    These are the active courts currently
                                    available at this facility.
                                </p>
                            </div>
                        </div>

                        {courts.length === 0 ? (
                            <div className="empty-state">
                                <h3>No courts available</h3>
                                <p>
                                    This facility currently has no active
                                    courts available for reservation.
                                </p>
                            </div>
                        ) : (
                            <div className="court-list">

                                {courts.map((court) => (
                                    <div
                                        className="court-row"
                                        key={court.id}
                                    >

                                        <div className="court-icon">
                                            🏟️
                                        </div>

                                        <div className="court-main">

                                            <h3>{court.name}</h3>

                                            <p>
                                                {court.description ||
                                                    "Sports court"}
                                            </p>

                                            <div className="court-meta">

                                                {court.sport_name && (
                                                    <span>
                                                        Sport:{" "}
                                                        <strong>
                                                            {court.sport_name}
                                                        </strong>
                                                    </span>
                                                )}

                                                {court.capacity && (
                                                    <span>
                                                        Capacity:{" "}
                                                        <strong>
                                                            {court.capacity}
                                                        </strong>
                                                    </span>
                                                )}

                                            </div>

                                        </div>

                                        <div className="court-right">

                                            <strong className="court-price">
                                                ₱
                                                {Number(
                                                    court.hourly_rate || 0
                                                ).toFixed(2)}
                                                /hr
                                            </strong>

                                            <span className="court-status active">
                                                Available
                                            </span>

                                        </div>

                                    </div>
                                ))}

                            </div>
                        )}

                    </div>
                )}

                {/* OPERATING HOURS */}
                {activeTab === "hours" && (
                    <div className="details-card">

                        <div className="card-heading">
                            <div>
                                <p className="eyebrow">
                                    FACILITY SCHEDULE
                                </p>

                                <h2>Operating Hours</h2>

                                <p className="helper-text">
                                    Regular operating hours for this facility.
                                </p>
                            </div>
                        </div>

                        {operatingHours.length === 0 ? (
                            <div className="empty-state">
                                <h3>No operating hours available</h3>
                                <p>
                                    Operating hours have not been configured
                                    for this facility.
                                </p>
                            </div>
                        ) : (
                            <div className="hours-list">

                                {DAYS.map((day) => {

                                    const schedule =
                                        operatingHours.find(
                                            (item) =>
                                                Number(item.day_of_week) ===
                                                day.value
                                        );

                                    const isOpen =
                                        schedule?.status === "open";

                                    return (
                                        <div
                                            className="hours-row"
                                            key={day.value}
                                        >

                                            <div>
                                                <strong>
                                                    {day.label}
                                                </strong>
                                            </div>

                                            {schedule && isOpen ? (
                                                <div className="hours-time">
                                                    {formatTime(
                                                        schedule.open_time
                                                    )}
                                                    {" – "}
                                                    {formatTime(
                                                        schedule.close_time
                                                    )}

                                                    <span className="open-label">
                                                        Open
                                                    </span>
                                                </div>
                                            ) : (
                                                <div className="hours-time">

                                                    <span className="closed-label">
                                                        Closed
                                                    </span>

                                                </div>
                                            )}

                                        </div>
                                    );
                                })}

                            </div>
                        )}

                    </div>
                )}

                {/* CLOSURES */}
                {activeTab === "closures" && (
                    <div className="details-card">

                        <div className="card-heading">
                            <div>
                                <p className="eyebrow">
                                    FACILITY AVAILABILITY
                                </p>

                                <h2>Scheduled Closures</h2>

                                <p className="helper-text">
                                    Dates when the facility is scheduled to
                                    be unavailable.
                                </p>
                            </div>
                        </div>

                        {closures.length === 0 ? (
                            <div className="empty-state">

                                <h3>No scheduled closures</h3>

                                <p>
                                    There are currently no scheduled closure
                                    dates for this facility.
                                </p>

                            </div>
                        ) : (
                            <div className="closure-list">

                                {closures.map((closure) => (
                                    <div
                                        className="closure-row"
                                        key={closure.id}
                                    >

                                        <div className="closure-date">
                                            📅
                                        </div>

                                        <div>
                                            <strong>
                                                {formatDate(
                                                    closure.closure_date ||
                                                    closure.date
                                                )}
                                            </strong>

                                            <p>
                                                {closure.reason ||
                                                    closure.description ||
                                                    (closure.court_name
                                                        ? `${closure.court_name} closed`
                                                        : "Facility closed")}
                                            </p>
                                        </div>

                                    </div>
                                ))}

                            </div>
                        )}

                    </div>
                )}

            </div>
        </div>
    );
};

export default FacilityDetails;