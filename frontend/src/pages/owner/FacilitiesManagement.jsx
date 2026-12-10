import { useEffect, useState } from "react";

import { useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";

import {
    createFacility,
    getMyDeletionRequests,
    getMyFacilities,
    requestDeletion
} from "../../services/api";

import FacilityLocationPicker
    from "../../components/FacilityLocationPicker";

import "./OwnerDashboard.css";
import "./FacilitiesManagement.css";

const MAX_PROOF_SIZE = 10 * 1024 * 1024;

const ACCEPTED_PROOF_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp"
];


function FacilitiesManagement() {

    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate("/owner/login");
    };

    const [proofFile, setProofFile] =
        useState(null);


    /*
    =====================================================
    FACILITIES
    =====================================================
    */

    const [facilities, setFacilities] =
        useState([]);

    const [pendingDeletionIds, setPendingDeletionIds] =
        useState([]);

    const [rejectedDeletions, setRejectedDeletions] =
        useState({});


    /*
    =====================================================
    FORM VISIBILITY
    =====================================================
    */

    const [showForm, setShowForm] =
        useState(false);


    /*
    =====================================================
    FACILITY FORM
    =====================================================
    */

    const [form, setForm] = useState({

        name: "",

        address: "",

        city: "",

        description: "",

        latitude: null,

        longitude: null

    });


    /*
    =====================================================
    LOADING
    =====================================================
    */

    const [loading, setLoading] =
        useState(true);


    /*
    =====================================================
    SAVING
    =====================================================
    */

    const [saving, setSaving] =
        useState(false);


    /*
    =====================================================
    ERROR / SUCCESS
    =====================================================
    */

    const [error, setError] =
        useState("");

    const [message, setMessage] =
        useState("");


    /*
    =====================================================
    LOAD OWNER FACILITIES
    =====================================================
    */

    const loadFacilities = async () => {

        setLoading(true);

        setError("");

        try {

            const [response, deletionResponse] =
                await Promise.all([
                    getMyFacilities(),
                    getMyDeletionRequests().catch(
                        () => null
                    )
                ]);

            setFacilities(
                response.data?.data || []
            );

            setPendingDeletionIds(
                (
                    deletionResponse?.data?.data || []
                )
                    .filter(
                        (request) =>
                            request.status ===
                                "pending" &&
                            request.entity_type ===
                                "facility"
                    )
                    .map((request) =>
                        Number(
                            request.entity_id
                        )
                    )
            );

            // Requests arrive newest first, so the first one per facility is its latest.
            const latestByFacility = {};

            (deletionResponse?.data?.data || [])
                .filter(
                    (request) =>
                        request.entity_type ===
                        "facility"
                )
                .forEach((request) => {
                    if (
                        !(request.entity_id in latestByFacility)
                    ) {
                        latestByFacility[
                            request.entity_id
                        ] = request;
                    }
                });

            setRejectedDeletions(
                Object.fromEntries(
                    Object.entries(
                        latestByFacility
                    )
                        .filter(
                            ([, request]) =>
                                request.status ===
                                "rejected"
                        )
                        .map(
                            ([id, request]) => [
                                id,
                                request.admin_note ||
                                    "No reason was given."
                            ]
                        )
                )
            );

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to load your facilities."
            );

        } finally {

            setLoading(false);

        }
    };


    /*
    =====================================================
    INITIAL LOAD
    =====================================================
    */

    useEffect(() => {
        let mounted = true;

        const init = async () => {
            try {
                const [response, deletionResponse] =
                    await Promise.all([
                        getMyFacilities(),
                        getMyDeletionRequests().catch(() => null)
                    ]);

                if (!mounted) return;

                setFacilities(response.data?.data || []);

                setPendingDeletionIds(
                    (deletionResponse?.data?.data || [])
                        .filter(
                            (request) =>
                                request.status === "pending" &&
                                request.entity_type === "facility"
                        )
                        .map((request) => Number(request.entity_id))
                );

                const latestByFacility = {};
                (deletionResponse?.data?.data || [])
                    .filter((request) => request.entity_type === "facility")
                    .forEach((request) => {
                        if (!(request.entity_id in latestByFacility)) {
                            latestByFacility[request.entity_id] = request;
                        }
                    });

                setRejectedDeletions(
                    Object.fromEntries(
                        Object.entries(latestByFacility)
                            .filter(([, request]) => request.status === "rejected")
                            .map(([id, request]) => [
                                id,
                                request.admin_note || "No reason was given."
                            ])
                    )
                );
            } catch (requestError) {
                if (mounted) {
                    setError(
                        requestError.response?.data?.message ||
                        "Unable to load your facilities."
                    );
                }
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        };

        init();

        return () => {
            mounted = false;
        };
    }, []);

    const handleRequestDeletion = async (facility) => {

        const reason = window.prompt(
            `Why should "${facility.name}" be deleted? The admin will review your request.`
        );

        if (reason === null) {
            return;
        }

        setError("");

        setMessage("");

        try {

            const response =
                await requestDeletion(
                    "facility",
                    facility.id,
                    reason
                );

            setMessage(
                response.data?.message ||
                "Deletion request sent to the admin."
            );

            await loadFacilities();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to send the deletion request."
            );

        }
    };

    const handleProofFileChange = (event) => {

        const file =
            event.target.files?.[0] || null;

        event.target.value = "";

        if (!file) {
            return;
        }

        if (
            !ACCEPTED_PROOF_TYPES.includes(
                file.type
            )
        ) {

            setError(
                "Proof must be a PDF, PNG, JPG, or WEBP file."
            );

            return;
        }

        if (file.size > MAX_PROOF_SIZE) {

            setError(
                "The proof document must be 10 MB or smaller."
            );

            return;
        }

        setError("");

        setProofFile(file);

    };


    /*
    =====================================================
    HANDLE INPUT CHANGE
    =====================================================
    */

    const handleChange = (event) => {

        setForm({

            ...form,

            [event.target.name]:
                event.target.value

        });

    };


    /*
    =====================================================
    HANDLE MAP LOCATION
    =====================================================
    */

    const handleLocationSelect = ({
        latitude,
        longitude
    }) => {

        setForm({

            ...form,

            latitude,

            longitude

        });

    };


    /*
    =====================================================
    RESET FORM
    =====================================================
    */

    const resetForm = () => {

        setForm({

            name: "",

            address: "",

            city: "",

            description: "",

            latitude: null,

            longitude: null

        });

        setProofFile(null);

    };


    /*
    =====================================================
    CLOSE FORM
    =====================================================
    */

    const closeForm = () => {

        setShowForm(false);

        resetForm();

        setError("");

        setMessage("");

    };


    /*
    =====================================================
    SUBMIT FACILITY
    =====================================================
    */

    const handleSubmit = async (event) => {

        event.preventDefault();

        setSaving(true);

        setError("");

        setMessage("");


        /*
        ---------------------------------------------
        VALIDATE LOCATION
        ---------------------------------------------
        */

        if (
            form.latitude === null ||
            form.longitude === null
        ) {

            setError(
                "Please pin the facility location on the map."
            );

            setSaving(false);

            return;
        }


        if (!proofFile) {

            setError(
                "Please upload a proof document (business permit, ownership title, or lease contract)."
            );

            setSaving(false);

            return;
        }


        try {

            /*
            -----------------------------------------
            SEND FACILITY TO BACKEND
            -----------------------------------------
            */

            const payload = new FormData();

            payload.append("name", form.name.trim());

            payload.append("address", form.address.trim());

            payload.append("city", form.city.trim());

            if (form.description.trim()) {
                payload.append(
                    "description",
                    form.description.trim()
                );
            }

            payload.append("latitude", form.latitude);

            payload.append("longitude", form.longitude);

            payload.append("proof_document", proofFile);

            await createFacility(payload);


            setMessage(
                "Facility submitted successfully."
            );


            resetForm();

            setShowForm(false);


            /*
            -----------------------------------------
            REFRESH FACILITIES
            -----------------------------------------
            */

            await loadFacilities();


        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to create facility."
            );

        } finally {

            setSaving(false);

        }

    };


    /*
    =====================================================
    RENDER
    =====================================================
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
                        <span className="eyebrow">
                            OWNER PORTAL
                        </span>

                        <h1>
                            My Facilities
                        </h1>
                    </div>

                    <div className="owner-topbar-actions">
                        <button
                            type="button"
                            className="topbar-action"
                            onClick={() => {
                                setShowForm(!showForm);
                                setError("");
                                setMessage("");
                            }}
                        >
                            {showForm
                                ? "Close Form"
                                : "+ Add Facility"}
                        </button>
                    </div>

                </header>

                <div className="owner-content">
                    <div className="facilities-page facilities-embedded">


            {/* ================================================= */}
            {/* SUCCESS MESSAGE */}
            {/* ================================================= */}

            {message && (

                <div className="facility-alert success">

                    {message}

                </div>

            )}


            {/* ================================================= */}
            {/* ERROR MESSAGE */}
            {/* ================================================= */}

            {error && (

                <div className="facility-alert error">

                    {error}

                </div>

            )}


            {/* ================================================= */}
            {/* CREATE FACILITY FORM */}
            {/* ================================================= */}

            {showForm && (

                <section className="facility-form-panel">


                    <span className="eyebrow">
                        NEW FACILITY
                    </span>


                    <h2>
                        Create a Facility
                    </h2>


                    <p className="facility-form-description">

                        Enter the facility information
                        and pin its location on the map.

                    </p>


                    <form
                        onSubmit={handleSubmit}
                        className="facility-form"
                    >


                        {/* ===================================== */}
                        {/* FACILITY NAME */}
                        {/* ===================================== */}

                        <label>

                            Facility Name

                            <input
                                name="name"
                                value={form.name}
                                onChange={handleChange}
                                placeholder="Example Sports Center"
                                required
                            />

                        </label>


                        {/* ===================================== */}
                        {/* ADDRESS */}
                        {/* ===================================== */}

                        <label>

                            Address

                            <input
                                name="address"
                                value={form.address}
                                onChange={handleChange}
                                placeholder="Complete address"
                                required
                            />

                        </label>


                        {/* ===================================== */}
                        {/* CITY */}
                        {/* ===================================== */}

                        <label>

                            City

                            <input
                                name="city"
                                value={form.city}
                                onChange={handleChange}
                                placeholder="City"
                                required
                            />

                        </label>


                        {/* ===================================== */}
                        {/* DESCRIPTION */}
                        {/* ===================================== */}

                        <label className="full-width">

                            Description

                            <textarea
                                name="description"
                                value={
                                    form.description
                                }
                                onChange={handleChange}
                                placeholder="Describe the sports facility"
                                rows="4"
                            />

                        </label>


                        {/* ===================================== */}
                        {/* PROOF DOCUMENT */}
                        {/* ===================================== */}

                        <div className="full-width facility-proof-group">

                            <span className="facility-proof-header-label">
                                Proof of Facility <span className="required-star">*</span>
                            </span>

                            <p className="facility-proof-hint">
                                Upload a business permit, ownership title, or lease contract
                                (PDF, PNG, JPG or WEBP, up to 10 MB).
                            </p>

                            {proofFile ? (
                                <div className="facility-proof-file-selected">
                                    <span className="file-badge-icon">📄</span>
                                    <div className="file-badge-info">
                                        <strong>{proofFile.name}</strong>
                                        <span>{(proofFile.size / 1024).toFixed(1)} KB</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="file-remove-button"
                                        onClick={() => setProofFile(null)}
                                        disabled={saving}
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <label className="facility-proof-dropzone">
                                    <span className="dropzone-icon">📤</span>
                                    <span className="dropzone-text">
                                        <strong>Choose a proof document</strong>
                                        <span>PDF, PNG, JPG or WEBP</span>
                                    </span>
                                    <input
                                        type="file"
                                        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                                        onChange={handleProofFileChange}
                                        hidden
                                    />
                                </label>
                            )}

                        </div>


                        {/* ===================================== */}
                        {/* MAP */}
                        {/* ===================================== */}

                        <div className="full-width">

                            <FacilityLocationPicker
                                latitude={
                                    form.latitude
                                }
                                longitude={
                                    form.longitude
                                }
                                onLocationSelect={
                                    handleLocationSelect
                                }
                            />

                        </div>


                        {/* ===================================== */}
                        {/* ACTIONS */}
                        {/* ===================================== */}

                        <div className="form-actions">


                            <button
                                type="button"
                                className="secondary-button"
                                onClick={closeForm}
                                disabled={saving}
                            >

                                Cancel

                            </button>


                            <button
                                type="submit"
                                className="primary-button"
                                disabled={
                                    saving
                                }
                            >

                                {saving
                                    ? "Submitting..."
                                    : "Submit Facility"}

                            </button>


                        </div>


                    </form>

                </section>

            )}


            {/* ================================================= */}
            {/* FACILITY LIST */}
            {/* ================================================= */}

            <section className="facility-list-section">


                <div className="section-title">


                    <div>

                        <span className="eyebrow">
                            YOUR FACILITIES
                        </span>


                        <h2>

                            {facilities.length}{" "}

                            {facilities.length === 1
                                ? "Facility"
                                : "Facilities"}

                        </h2>

                    </div>


                    <button
                        className="refresh-button"
                        onClick={
                            loadFacilities
                        }
                    >
                        Refresh
                    </button>


                </div>


                {/* ================================================= */}
                {/* LOADING */}
                {/* ================================================= */}

                {loading ? (

                    <div className="facility-empty">

                        Loading facilities...

                    </div>


                ) : facilities.length === 0 ? (


                    /* ================================================= */
                    /* EMPTY */
                    /* ================================================= */

                    <div className="facility-empty">


                        <div className="empty-icon">
                            +
                        </div>


                        <h3>
                            No facilities yet
                        </h3>


                        <p>

                            Add your first sports
                            facility to start
                            managing courts,
                            operating hours and
                            reservations.

                        </p>


                        <button
                            className="primary-button"
                            onClick={() =>
                                setShowForm(true)
                            }
                        >

                            Add Facility

                        </button>


                    </div>


                ) : (


                    /* ================================================= */
                    /* FACILITY CARDS */
                    /* ================================================= */

                    <div className="facility-grid">


                        {facilities.map(
                            (facility) => (

                                <article
                                    className="facility-management-card"
                                    key={
                                        facility.id
                                    }
                                >


                                    <div className="facility-management-card-top">


                                        <div className="facility-management-card-icon">

                                            {facility.name
                                                ?.charAt(0)
                                                .toUpperCase()}

                                        </div>


                                        <span
                                            className={`facility-status ${facility.status}`}
                                        >

                                            {
                                                facility.status
                                            }

                                        </span>


                                    </div>


                                    <h3>

                                        {
                                            facility.name
                                        }

                                    </h3>


                                    <p>

                                        {
                                            facility.address
                                        }

                                    </p>


                                    <p>

                                        {
                                            facility.city
                                        }

                                    </p>


                                                                        <div className="facility-meta">


                                        <span>

                                            <strong>

                                                {
                                                    facility.court_count ||
                                                    0
                                                }

                                            </strong>{" "}

                                            courts

                                        </span>


                                        <span>

                                            {facility.status ===
                                            "active"
                                                ? "Active"
                                                : "Not active"}

                                        </span>


                                    </div>


                                    <button
                                        className="manage-button"
                                        onClick={() =>
                                            navigate(
                                                `/owner/facilities/${facility.id}`
                                            )
                                        }
                                    >

                                        Manage Facility →

                                    </button>

                                    {facility.status !== "inactive" && (
                                        pendingDeletionIds.includes(
                                            Number(facility.id)
                                        ) ? (
                                            <p className="deletion-requested-note">
                                                Deletion requested. Waiting for admin review.
                                            </p>
                                        ) : (
                                            <>
                                                {rejectedDeletions[facility.id] && (
                                                    <p className="deletion-requested-note">
                                                        Last deletion request was rejected: {rejectedDeletions[facility.id]}
                                                    </p>
                                                )}
                                                <button
                                                    type="button"
                                                    className="delete-facility-button"
                                                    onClick={() =>
                                                        handleRequestDeletion(facility)
                                                    }
                                                >
                                                    Request Deletion
                                                </button>
                                            </>
                                        )
                                    )}


                                </article>

                            )
                        )}


                    </div>

                )}


            </section>



                    </div>
                </div>
            </main>
        </div>

    );

}


export default FacilitiesManagement;