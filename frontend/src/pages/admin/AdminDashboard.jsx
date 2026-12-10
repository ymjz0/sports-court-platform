import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";

import {
    getAdminFacilities,
    getFacilityProofDocument,
    approveFacility,
    rejectFacility,
    deactivateFacility,
    reactivateFacility,
    deleteFacility,

    getPendingOwners,
    getAllOwners,
    getOwnerVerificationDocument,
    getOwnerVerificationDocuments,
    approveOwner,
    rejectOwner,
    deactivateOwner,
    activateOwner,
    deleteOwner,

    getPendingCourts,
    getDeletionRequests,
    approveCourt,
    rejectCourt
} from "../../services/api";

import "./AdminDashboard.css";

import DeletionRequestsPanel from "./DeletionRequestsPanel";
import FacilityLocationsPanel from "./FacilityLocationsPanel";


/*
=====================================================
ADMIN DASHBOARD
=====================================================
*/

function AdminDashboard() {

    const { user, logout } = useAuth();

    const navigate = useNavigate();


    /*
    =================================================
    STATE
    =================================================
    */

    const [facilities, setFacilities] = useState([]);

    const [owners, setOwners] = useState([]);

    const [facilityActionId, setFacilityActionId] =
        useState(null);

    const [pendingFacilityDetail, setPendingFacilityDetail] =
        useState(null);

    const [pendingOwners, setPendingOwners] =
        useState([]);

    const [pendingCourts, setPendingCourts] =
        useState([]);

    const [pendingDeletionCount, setPendingDeletionCount] =
        useState(0);

    const [loading, setLoading] =
        useState(true);

    const [courtsLoading, setCourtsLoading] =
        useState(false);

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

    const [ownerDocuments, setOwnerDocuments] = useState(null);
    const [ownerDocumentMeta, setOwnerDocumentMeta] = useState(null);
    const [ownerDocumentLoading, setOwnerDocumentLoading] = useState(false);
    const [ownerDocumentError, setOwnerDocumentError] = useState("");

    const [activeSection, setActiveSection] =
        useState("overview");


    /*
    =================================================
    SECTION CHANGE
    =================================================
    */

    const handleSectionChange = (section) => {

        setMessage("");

        setError("");

        setActiveSection(section);

        /*
         * Whenever admin opens Courts,
         * make sure the latest pending courts
         * are loaded.
         */
        if (section === "courts") {
            loadPendingCourts();
        }
    };


    /*
    =================================================
    LOAD ALL OWNERS
    =================================================
    */

    const loadOwners = async () => {

        try {

            const response =
                await getAllOwners();

            setOwners(
                response.data || []
            );

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to load owners."
            );
        }
    };


    /*
    =================================================
    LOAD PENDING OWNERS
    =================================================
    */

    const loadPendingOwners = async () => {

        try {

            const response =
                await getPendingOwners();

            setPendingOwners(
                response.data || []
            );

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to load pending owners."
            );
        }
    };


    /*
    =================================================
    LOAD FACILITIES
    =================================================
    */

    const loadFacilities = async () => {

        setLoading(true);

        setError("");

        try {

            const response =
                await getAdminFacilities();

            setFacilities(
                response.data?.data || []
            );

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to load facilities."
            );

        } finally {

            setLoading(false);
        }
    };


    /*
    =================================================
    LOAD PENDING COURTS
    =================================================
    */

    const loadPendingCourts = async () => {

        setCourtsLoading(true);

        try {

            const response =
                await getPendingCourts();

            /*
             * Expected backend response:
             *
             * {
             *     success: true,
             *     data: [...]
             * }
             */

            const data = response.data;

            if (!data.success) {

                setError(
                    data.message ||
                    "Unable to load pending courts."
                );

                return;
            }

            setPendingCourts(
                data.data || []
            );

        } catch (requestError) {

            console.error(
                "Load pending courts error:",
                requestError
            );

            setError(
                requestError.response?.data?.message ||
                "Unable to load pending courts."
            );

        } finally {

            setCourtsLoading(false);
        }
    };


    const loadPendingDeletionCount = async () => {

        try {

            const response =
                await getDeletionRequests("pending");

            setPendingDeletionCount(
                (response.data?.data || []).length
            );

        } catch (requestError) {

            console.error(
                "Load deletion request count error:",
                requestError
            );
        }
    };


    /*
    =================================================
    INITIAL LOAD
    =================================================
    */

    useEffect(() => {

        const loadDashboard = async () => {

            await Promise.all([
                loadFacilities(),
                loadPendingOwners(),
                loadOwners(),
                loadPendingCourts(),
                loadPendingDeletionCount()
            ]);

        };

        loadDashboard();

    }, []);


    /*
    =================================================
    PENDING FACILITIES
    =================================================
    */

    const pendingFacilities = useMemo(() => {

        return facilities.filter(
            (facility) =>
                facility.status === "pending"
        );

    }, [facilities]);


    /*
    =================================================
    ACTIVE FACILITIES
    =================================================
    */

    const activeOwners = useMemo(
        () => owners.filter((owner) => owner.status === "active"),
        [owners]
    );


    const activeFacilities = useMemo(() => {

        return facilities.filter(
            (facility) =>
                facility.status === "active"
        );

    }, [facilities]);


    /*
    =================================================
    APPROVE FACILITY
    =================================================
    */

    const handleApprove = async (facilityId) => {

        setError("");

        setMessage("");

        try {

            await approveFacility(
                facilityId
            );

            setMessage(
                "Facility approved successfully."
            );

            await loadFacilities();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to approve facility."
            );
        }
    };


    /*
    =================================================
    DEACTIVATE FACILITY
    =================================================
    */

    const handleDeactivate = async (
        facilityId
    ) => {

        setError("");

        setMessage("");

        try {

            await deleteFacility(
                facilityId
            );

            setMessage(
                "Facility deactivated successfully."
            );

            await loadFacilities();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to deactivate facility."
            );
        }
    };


    /*
    =================================================
    APPROVE OWNER
    =================================================
    */

    const handleApproveOwner = async (
        ownerId
    ) => {

        setError("");

        setMessage("");

        try {

            await approveOwner(
                ownerId
            );

            setMessage(
                "Owner approved successfully."
            );

            await loadOwners();

            await loadPendingOwners();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to approve owner."
            );
        }
    };


    /*
    =================================================
    REJECT OWNER
    =================================================
    */

    const handleRejectOwner = async (
        ownerId
    ) => {

        setError("");

        setMessage("");

        try {

            await rejectOwner(
                ownerId
            );

            setMessage(
                "Owner registration rejected."
            );

            await loadOwners();

            await loadPendingOwners();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to reject owner."
            );
        }
    };


    /*
    =================================================
    DEACTIVATE OWNER
    =================================================
    */

    const handleDeactivateOwner = async (
        ownerId
    ) => {

        setError("");

        setMessage("");

        try {

            await deactivateOwner(
                ownerId
            );

            setMessage(
                "Owner deactivated successfully."
            );

            await loadOwners();

            await loadPendingOwners();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to deactivate owner."
            );
        }
    };


    /*
    =================================================
    ACTIVATE OWNER
    =================================================
    */

    const handleActivateOwner = async (
        ownerId
    ) => {

        setError("");

        setMessage("");

        try {

            await activateOwner(
                ownerId
            );

            setMessage(
                "Owner activated successfully."
            );

            await loadOwners();

            await loadPendingOwners();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to activate owner."
            );
        }
    };


    /*
    =================================================
    DELETE OWNER
    =================================================
    */

    const handleDeleteOwner = async (
        ownerId
    ) => {

        const confirmed = window.confirm(
            "Permanently delete this owner account AND everything linked to it?\n\n" +
            "This removes all of the owner's facilities, courts, reservations (including bookings made by players at those courts), open play sessions, reviews and uploaded documents.\n\n" +
            "This cannot be undone."
        );

        if (!confirmed) {
            return;
        }

        setError("");

        setMessage("");

        try {

            const result = await deleteOwner(
                ownerId
            );

            setMessage(
                result?.message ||
                "Owner deleted successfully."
            );

            await loadOwners();

            await loadPendingOwners();

            await loadFacilities();

            await loadPendingCourts();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                "Unable to delete owner."
            );
        }
    };

    useEffect(() => () => {
        if (pendingFacilityDetail?.proofUrl) {
            URL.revokeObjectURL(pendingFacilityDetail.proofUrl);
        }
    }, [pendingFacilityDetail]);

    const openPendingFacilityDetails = async (facility) => {
        setError("");
        setMessage("");
        setPendingFacilityDetail({
            facility,
            proofUrl: "",
            proofType: facility.proof_document_type || "",
            proofName: facility.proof_document_name || "Facility proof document",
            proofError: "",
            loading: true
        });

        try {
            const response = await getFacilityProofDocument(facility.id);
            const url = URL.createObjectURL(response.data);
            setPendingFacilityDetail((current) =>
                current && current.facility.id === facility.id
                    ? {
                          ...current,
                          proofUrl: url,
                          proofType: response.data?.type || facility.proof_document_type || "",
                          loading: false
                      }
                    : current
            );
        } catch (requestError) {
            setPendingFacilityDetail((current) =>
                current && current.facility.id === facility.id
                    ? {
                          ...current,
                          loading: false,
                          proofError:
                              requestError.response?.data?.message ||
                              "No proof document available for this facility."
                      }
                    : current
            );
        }
    };

    const handleApprovePendingFacility = async (facility) => {
        setError("");
        setMessage("");
        setFacilityActionId(facility.id);

        try {
            await approveFacility(facility.id);
            setMessage(`"${facility.name}" approved successfully.`);
            setPendingFacilityDetail(null);
            await loadFacilities();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Unable to approve facility."
            );
        } finally {
            setFacilityActionId(null);
        }
    };

    const handleRejectPendingFacility = async (facility) => {
        const confirmed = window.confirm(
            `Reject "${facility.name}"? This facility will remain unapproved.`
        );
        if (!confirmed) {
            return;
        }

        setError("");
        setMessage("");
        setFacilityActionId(facility.id);

        try {
            await rejectFacility(facility.id);
            setMessage(`"${facility.name}" rejected.`);
            setPendingFacilityDetail(null);
            await loadFacilities();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                "Unable to reject facility."
            );
        } finally {
            setFacilityActionId(null);
        }
    };

    const handleFacilityStatusChange = async (facility, action) => {

        const isDeactivate = action === "deactivate";

        const confirmed = window.confirm(
            isDeactivate
                ? `Deactivate "${facility.name}"? It will no longer be bookable or shown to players until you reactivate it.`
                : `Reactivate "${facility.name}"?`
        );

        if (!confirmed) {
            return;
        }

        setError("");

        setMessage("");

        setFacilityActionId(facility.id);

        try {

            if (isDeactivate) {
                await deactivateFacility(facility.id);
            } else {
                await reactivateFacility(facility.id);
            }

            setMessage(
                isDeactivate
                    ? "Facility deactivated successfully."
                    : "Facility reactivated successfully."
            );

            await loadFacilities();

        } catch (requestError) {

            setError(
                requestError.response?.data?.message ||
                `Unable to ${action} facility.`
            );

        } finally {

            setFacilityActionId(null);
        }
    };


    /*
    =================================================
    APPROVE COURT
    =================================================
    */

    const handleApproveCourt = async (
        courtId
    ) => {

        const confirmed = window.confirm(
            "Are you sure you want to approve this court?"
        );

        if (!confirmed) {
            return;
        }

        setError("");

        setMessage("");

        try {

            await approveCourt(
                courtId
            );

            setMessage(
                "Court approved successfully."
            );

            await loadPendingCourts();

        } catch (requestError) {

            console.error(
                "Approve court error:",
                requestError
            );

            setError(
                requestError.response?.data?.message ||
                "Unable to approve court."
            );
        }
    };


    /*
    =================================================
    REJECT COURT
    =================================================
    */

    const handleRejectCourt = async (
        courtId
    ) => {

        const confirmed = window.confirm(
            "Are you sure you want to reject this court?"
        );

        if (!confirmed) {
            return;
        }

        setError("");

        setMessage("");

        try {

            await rejectCourt(
                courtId
            );

            setMessage(
                "Court rejected successfully."
            );

            await loadPendingCourts();

        } catch (requestError) {

            console.error(
                "Reject court error:",
                requestError
            );

            setError(
                requestError.response?.data?.message ||
                "Unable to reject court."
            );
        }
    };


    /*
    =================================================
    LOGOUT
    =================================================
    */

    const handleLogout = () => {

        logout();

        navigate("/admin/login");
    };

    const viewOwnerDocuments = async (owner) => {
        setOwnerDocumentError("");
        setOwnerDocumentLoading(true);

        try {
            const listing = await getOwnerVerificationDocuments(owner.id);
            const submitted = listing?.data?.documents || [];

            if (submitted.length === 0) {
                setOwnerDocumentError("No verification documents were submitted for this owner.");
                return;
            }

            const loaded = await Promise.all(
                submitted.map(async (document) => {
                    try {
                        const identifier = document.id || document.key;
                        const response = await getOwnerVerificationDocument(
                            owner.id,
                            identifier
                        );

                        return {
                            id: document.id || document.key,
                            key: document.key,
                            title: document.label,
                            filename: document.file_name,
                            source: document.source,
                            facility_name: document.facility_name,
                            mimeType: response.data?.type || document.file_type,
                            url: URL.createObjectURL(response.data)
                        };
                    } catch (fileErr) {
                        console.error(`Failed to load file for ${document.label}:`, fileErr);
                        return {
                            id: document.id || document.key,
                            key: document.key,
                            title: document.label,
                            filename: document.file_name,
                            source: document.source,
                            facility_name: document.facility_name,
                            mimeType: document.file_type,
                            url: null,
                            loadError: true
                        };
                    }
                })
            );

            setOwnerDocuments(loaded);
            setOwnerDocumentMeta({
                ownerName: `${owner.first_name} ${owner.last_name}`,
                idType: listing?.data?.id_type || null,
                totalCount: submitted.length
            });
        } catch (requestError) {
            setOwnerDocumentError(
                requestError.response?.data?.message ||
                    "Unable to load the owner verification files."
            );
        } finally {
            setOwnerDocumentLoading(false);
        }
    };

    useEffect(() => () => {
        ownerDocuments?.forEach((document) =>
            URL.revokeObjectURL(document.url)
        );
    }, [ownerDocuments]);


    /*
    =================================================
    STATUS BADGE
    =================================================
    */

    const renderStatus = (status) => {

        const label = status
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


    /*
    =================================================
    REFRESH EVERYTHING
    =================================================
    */

    const handleRefresh = async () => {

        setMessage("");

        setError("");

        await Promise.all([
            loadFacilities(),
            loadPendingOwners(),
            loadOwners(),
            loadPendingCourts(),
            loadPendingDeletionCount()
        ]);
    };


    /*
    =================================================
    RENDER
    =================================================
    */

    return (

        <div className="admin-layout">


            {/* =================================================
                SIDEBAR
            ================================================= */}

            <aside className="admin-sidebar">


                {/* SIDEBAR PROFILE */}

                <div className="admin-sidebar-profile">

                    <div className="admin-avatar">

                        {user?.avatar_url ? (
                            <img
                                src={user.avatar_url}
                                alt={`${user?.first_name || "Admin"} avatar`}
                            />
                        ) : (
                            (
                                user?.first_name ||
                                "A"
                            )
                                .charAt(0)
                                .toUpperCase()
                        )}

                    </div>

                    <div className="admin-sidebar-user-info">

                        <strong>

                            {user?.first_name ||
                                "Admin"}{" "}

                            {user?.last_name || ""}

                        </strong>

                        <span>
                            Administrator
                        </span>

                    </div>

                </div>


                {/* NAVIGATION */}

                <nav className="admin-nav">


                    {/* OVERVIEW */}

                    <button
                        className={
                            activeSection === "overview"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            handleSectionChange(
                                "overview"
                            )
                        }
                    >

                        <span>⌂</span>

                        Overview

                    </button>


                    {/* OWNER APPROVALS */}

                    <button
                        className={
                            activeSection === "owners"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            handleSectionChange(
                                "owners"
                            )
                        }
                    >

                        <span>♙</span>

                        Owner Approvals

                        {pendingOwners.length > 0 && (

                            <b className="nav-count">

                                {pendingOwners.length}

                            </b>

                        )}

                    </button>


                    {/* FACILITIES */}

                    <button
                        className={
                            activeSection ===
                            "facilities"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            handleSectionChange(
                                "facilities"
                            )
                        }
                    >

                        <span>▦</span>

                        Facilities

                        {pendingFacilities.length > 0 && (

                            <b className="nav-count">

                                {pendingFacilities.length}

                            </b>

                        )}

                    </button>


                    {/* COURTS */}

                    <button
                        className={
                            activeSection === "courts"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            handleSectionChange(
                                "courts"
                            )
                        }
                    >

                        <span>▤</span>

                        Courts

                        {pendingCourts.length > 0 && (

                            <b className="nav-count">

                                {pendingCourts.length}

                            </b>

                        )}

                    </button>


                    {/* DELETION REQUESTS */}

                    <button
                        className={
                            activeSection === "deletions"
                                ? "active"
                                : ""
                        }
                        onClick={() =>
                            handleSectionChange(
                                "deletions"
                            )
                        }
                    >

                        <span>🗑</span>

                        Deletion Requests

                        {pendingDeletionCount > 0 && (

                            <b className="nav-count">

                                {pendingDeletionCount}

                            </b>

                        )}

                    </button>

                </nav>


                {/* SIDEBAR BOTTOM */}

                <div className="admin-sidebar-bottom">

                    <button
                        className="logout-button"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>

                </div>

            </aside>


            {/* =================================================
                MAIN
            ================================================= */}

            <main className="admin-main">


                {/* TOP BAR */}

                <header className="admin-topbar">

                    <div>

                        <span className="eyebrow">
                            ADMIN PORTAL
                        </span>

                        <h1>

                            {activeSection ===
                                "overview"

                                ? "Overview"

                                : activeSection ===
                                  "owners"

                                ? "Owner Approvals"

                                : activeSection ===
                                  "facilities"

                                ? "Facilities"

                                : activeSection ===
                                  "deletions"

                                ? "Deletion Requests"

                                : "Courts"}

                        </h1>

                    </div>


                    <button
                        className="topbar-action"
                        onClick={handleRefresh}
                    >
                        Refresh
                    </button>

                </header>


                {/* CONTENT */}

                <div className="admin-content">


                    {/* ALERTS */}

                    {message && (

                        <div className="admin-alert success">

                            {message}

                        </div>

                    )}


                    {error && (

                        <div className="admin-alert error">

                            {error}

                        </div>

                    )}


                    {/* LOADING */}

                    {loading ? (

                        <div className="admin-loading">

                            Loading admin dashboard...

                        </div>

                    ) : (


                        /* =================================================
                           OVERVIEW
                        ================================================= */

                        activeSection ===
                        "overview" ? (

                            <>



                                {/* STATS */}

                                <section className="admin-stats">


                                    <div className="admin-stat-card">

                                        <span>Active Facilities</span>

                                        <strong>{activeFacilities.length}</strong>

                                        <small>Currently active</small>

                                    </div>

                                    <div className="admin-stat-card">

                                        <span>Active Owners</span>

                                        <strong>{activeOwners.length}</strong>

                                        <small>Approved owner accounts</small>

                                    </div>

                                    <div className="admin-stat-card">

                                        <span>Pending Facilities</span>

                                        <strong>{pendingFacilities.length}</strong>

                                        <small>Awaiting approval</small>

                                    </div>

                                    <div className="admin-stat-card">

                                        <span>Pending Owners</span>

                                        <strong>{pendingOwners.length}</strong>

                                        <small>Awaiting approval</small>

                                    </div>

                                </section>

                            </>


                        ) : activeSection ===
                          "owners" ? (


                            /* =================================================
                               OWNER MANAGEMENT
                            ================================================= */

                            <section className="admin-panel full-panel">


                                <div className="panel-heading">

                                    <div>

                                        <span>
                                            OWNER MANAGEMENT
                                        </span>

                                        <h3>
                                            Registered Owners
                                        </h3>

                                    </div>


                                    <button
                                        onClick={() => {

                                            setMessage("");

                                            setError("");

                                            loadOwners();

                                            loadPendingOwners();

                                        }}
                                    >
                                        Refresh
                                    </button>

                                </div>


                                {owners.length ===
                                0 ? (

                                    <div className="empty-state">

                                        <h4>
                                            No owners found
                                        </h4>

                                        <p>
                                            Registered owners
                                            will appear here.
                                        </p>

                                    </div>

                                ) : (

                                    <div className="facility-list">

                                        {owners.map(
                                            (
                                                owner
                                            ) => (

                                                <div
                                                    className="facility-row owner-row"
                                                    key={
                                                        owner.id
                                                    }
                                                >


                                                    <div className="facility-icon">

                                                        {owner.first_name
                                                            ?.charAt(
                                                                0
                                                            )
                                                            .toUpperCase()}

                                                    </div>


                                                    <div className="facility-info">

                                                        <strong>

                                                            {
                                                                owner.first_name
                                                            }{" "}

                                                            {
                                                                owner.last_name
                                                            }

                                                        </strong>


                                                        <span>
                                                            {
                                                                owner.email
                                                            }
                                                        </span>


                                                        {owner.phone && (

                                                            <span>
                                                                {
                                                                    owner.phone
                                                                }
                                                            </span>

                                                        )}

                                                        {owner.status === "pending" &&
                                                            (owner.verification_status !== "pending_review" ||
                                                                !owner.has_verification_documents) && (
                                                                <small className="verification-document-notice">
                                                                    {owner.submitted_documents_count && owner.submitted_documents_count > 0
                                                                        ? `${owner.submitted_documents_count} file(s) submitted`
                                                                        : "Verification files required"}
                                                                </small>
                                                            )}

                                                        {owner.id_type && (
                                                            <small className="verification-document-notice">
                                                                ID type: {owner.id_type}
                                                            </small>
                                                        )}

                                                    </div>


                                                    {renderStatus(
                                                        owner.status
                                                    )}


                                                    <div className="row-actions">


                                                        {/* PENDING */}

                                                        {owner.status ===
                                                            "pending" && (

                                                            <>

                                                                {(owner.has_verification_documents || (owner.submitted_documents_count && owner.submitted_documents_count > 0)) ? (
                                                                    <button
                                                                        type="button"
                                                                        className="document-button"
                                                                        disabled={ownerDocumentLoading}
                                                                        onClick={() =>
                                                                            viewOwnerDocuments(owner)
                                                                        }
                                                                    >
                                                                        {ownerDocumentLoading
                                                                            ? "Loading..."
                                                                            : `View documents (${owner.submitted_documents_count || "Files"})`}
                                                                    </button>
                                                                ) : null}

                                                                <button
                                                                    className="approve"
                                                                    disabled={
                                                                        owner.verification_status !== "pending_review" ||
                                                                        !owner.has_verification_documents
                                                                    }
                                                                    title={
                                                                        owner.verification_status === "pending_review" &&
                                                                        owner.has_verification_documents
                                                                            ? "Approve verified owner application"
                                                                            : "Email verification and all required documents are needed"
                                                                    }
                                                                    onClick={() =>
                                                                        handleApproveOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Approve
                                                                </button>


                                                                <button
                                                                    className="reject"
                                                                    onClick={() =>
                                                                        handleRejectOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Reject
                                                                </button>

                                                            </>

                                                        )}


                                                        {/* ACTIVE */}

                                                        {owner.status ===
                                                            "active" && (

                                                            <>

                                                                {(owner.has_verification_documents || (owner.submitted_documents_count && owner.submitted_documents_count > 0)) ? (
                                                                    <button
                                                                        type="button"
                                                                        className="document-button"
                                                                        disabled={ownerDocumentLoading}
                                                                        onClick={() =>
                                                                            viewOwnerDocuments(owner)
                                                                        }
                                                                    >
                                                                        {ownerDocumentLoading ? "Loading..." : "View documents"}
                                                                    </button>
                                                                ) : null}

                                                                <button
                                                                    className="deactivate-button"
                                                                    onClick={() =>
                                                                        handleDeactivateOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Deactivate
                                                                </button>


                                                                <button
                                                                    className="delete-button"
                                                                    onClick={() =>
                                                                        handleDeleteOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Delete
                                                                </button>

                                                            </>

                                                        )}


                                                        {/* INACTIVE */}

                                                        {owner.status ===
                                                            "inactive" && (

                                                            <>

                                                                {(owner.has_verification_documents || (owner.submitted_documents_count && owner.submitted_documents_count > 0)) ? (
                                                                    <button
                                                                        type="button"
                                                                        className="document-button"
                                                                        disabled={ownerDocumentLoading}
                                                                        onClick={() =>
                                                                            viewOwnerDocuments(owner)
                                                                        }
                                                                    >
                                                                        {ownerDocumentLoading ? "Loading..." : "View documents"}
                                                                    </button>
                                                                ) : null}

                                                                <button
                                                                    className="activate-button"
                                                                    onClick={() =>
                                                                        handleActivateOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Activate
                                                                </button>


                                                                <button
                                                                    className="delete-button"
                                                                    onClick={() =>
                                                                        handleDeleteOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Delete
                                                                </button>

                                                            </>

                                                        )}


                                                        {/* REJECTED */}

                                                        {owner.status ===
                                                            "rejected" && (

                                                            <>
                                                                {(owner.has_verification_documents || (owner.submitted_documents_count && owner.submitted_documents_count > 0)) ? (
                                                                    <button
                                                                        type="button"
                                                                        className="document-button"
                                                                        disabled={ownerDocumentLoading}
                                                                        onClick={() =>
                                                                            viewOwnerDocuments(owner)
                                                                        }
                                                                    >
                                                                        {ownerDocumentLoading ? "Loading..." : "View documents"}
                                                                    </button>
                                                                ) : null}

                                                                <button
                                                                    className="delete-button"
                                                                    onClick={() =>
                                                                        handleDeleteOwner(
                                                                            owner.id
                                                                        )
                                                                    }
                                                                >
                                                                    Delete
                                                                </button>
                                                            </>

                                                        )}

                                                    </div>

                                                </div>

                                            )
                                        )}

                                    </div>

                                )}

                            </section>


                        ) : activeSection ===
                          "facilities" ? (


                            /* =================================================
                               FACILITIES
                            ================================================= */

                            <FacilityLocationsPanel
                                busyId={facilityActionId}
                                onViewPendingDetails={openPendingFacilityDetails}
                                onDeactivate={(facility) =>
                                    handleFacilityStatusChange(
                                        facility,
                                        "deactivate"
                                    )
                                }
                                onReactivate={(facility) =>
                                    handleFacilityStatusChange(
                                        facility,
                                        "reactivate"
                                    )
                                }
                                facilities={facilities}
                            />


                        ) : activeSection === "deletions" ? (

                            <DeletionRequestsPanel
                                onPendingCountChange={
                                    setPendingDeletionCount
                                }
                                onChanged={loadFacilities}
                            />

                        ) : (


                            /* =================================================
                               COURTS
                            ================================================= */

                            <section className="admin-panel full-panel">


                                <div className="panel-heading">

                                    <div>

                                        <span>
                                            COURT MANAGEMENT
                                        </span>

                                        <h3>
                                            Pending Court Approvals
                                        </h3>

                                    </div>


                                    <button
                                        onClick={() => {

                                            setMessage("");

                                            setError("");

                                            loadPendingCourts();

                                        }}
                                    >
                                        Refresh
                                    </button>

                                </div>


                                {courtsLoading ? (

                                    <div className="admin-loading">

                                        Loading pending courts...

                                    </div>

                                ) : pendingCourts.length === 0 ? (

                                    <div className="empty-state">

                                        <h4>
                                            No pending courts
                                        </h4>

                                        <p>
                                            There are currently
                                            no courts waiting
                                            for approval.
                                        </p>

                                    </div>

                                ) : (

                                    <div className="facility-list">

                                        {pendingCourts.map(
                                            (
                                                court
                                            ) => (

                                                <div
                                                    className="facility-row facility-row-large"
                                                    key={
                                                        court.id
                                                    }
                                                >

                                                    <div className="facility-icon">

                                                        {court.name
                                                            ?.charAt(
                                                                0
                                                            )
                                                            .toUpperCase()}

                                                    </div>


                                                    <div className="facility-info">

                                                        <strong>
                                                            {
                                                                court.name
                                                            }
                                                        </strong>


                                                        <span>
                                                            Sport:{" "}
                                                            {
                                                                court.sport_name ||
                                                                "Unknown"
                                                            }
                                                        </span>


                                                        <span>
                                                            Facility:{" "}
                                                            {
                                                                court.facility_name ||
                                                                "Unknown"
                                                            }
                                                        </span>


                                                        <span>
                                                            Owner:{" "}
                                                            {
                                                                court.owner_name ||
                                                                "Unknown"
                                                            }
                                                        </span>


                                                        <span>
                                                            Owner Email:{" "}
                                                            {
                                                                court.owner_email ||
                                                                "Unknown"
                                                            }
                                                        </span>


                                                        <span>
                                                            Address:{" "}
                                                            {
                                                                court.facility_address ||
                                                                "Unknown"
                                                            }
                                                            {court.facility_city
                                                                ? `, ${court.facility_city}`
                                                                : ""}
                                                        </span>


                                                        <span>
                                                            Hourly Rate: ₱
                                                            {Number(
                                                                court.hourly_rate || 0
                                                            ).toFixed(2)}
                                                        </span>


                                                        <span>
                                                            Capacity:{" "}
                                                            {
                                                                court.capacity ||
                                                                "Not specified"
                                                            }
                                                        </span>

                                                    </div>


                                                    {renderStatus(
                                                        court.status
                                                    )}


                                                    <div className="row-actions">

                                                        <button
                                                            className="approve"
                                                            onClick={() =>
                                                                handleApproveCourt(
                                                                    court.id
                                                                )
                                                            }
                                                        >
                                                            Approve
                                                        </button>


                                                        <button
                                                            className="reject"
                                                            onClick={() =>
                                                                handleRejectCourt(
                                                                    court.id
                                                                )
                                                            }
                                                        >
                                                            Reject
                                                        </button>

                                                    </div>

                                                </div>

                                            )
                                        )}

                                    </div>

                                )}

                            </section>

                        )

                    )}

                </div>

            </main>

            {ownerDocuments && (
                <div
                    className="admin-document-overlay"
                    onClick={() => setOwnerDocuments(null)}
                >
                    <section
                        className="admin-document-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-document-title"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <header className="admin-document-header">
                            <div>
                                <span>OWNER VERIFICATION & PROOF DOCUMENTS</span>
                                <h2 id="admin-document-title">
                                    Submitted documents ({ownerDocuments.length})
                                </h2>
                                <p>
                                    {ownerDocumentMeta?.ownerName
                                        ? `${ownerDocumentMeta.ownerName} — `
                                        : ""}
                                    {ownerDocumentMeta?.idType
                                        ? `ID type: ${ownerDocumentMeta.idType}. `
                                        : ""}
                                    Showing all {ownerDocuments.length} document{ownerDocuments.length === 1 ? "" : "s"} submitted by this owner.
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close document preview"
                                onClick={() => setOwnerDocuments(null)}
                            >
                                ×
                            </button>
                        </header>

                        <div className="admin-document-grid">
                            {ownerDocuments.map((document, index) => (
                                <article
                                    className="admin-document-card"
                                    key={document.id || document.key || index}
                                >
                                    <div className="admin-document-card-heading">
                                        <div>
                                            <strong>{document.title}</strong>
                                            {document.source && (
                                                <span className={`admin-document-source-badge badge-${document.source}`}>
                                                    {document.source === "facility"
                                                        ? "Facility Proof"
                                                        : document.source === "legacy"
                                                            ? "Legacy File"
                                                            : "Owner Verification"}
                                                </span>
                                            )}
                                        </div>
                                        <span className="admin-document-filename" title={document.filename}>
                                            {document.filename}
                                        </span>
                                    </div>

                                    <div className="admin-document-preview-body">
                                        {document.url ? (
                                            document.mimeType?.startsWith("image/") ? (
                                                <a
                                                    href={document.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="admin-document-img-link"
                                                    title="Click to view full image in a new tab"
                                                >
                                                    <img
                                                        className="admin-document-image"
                                                        src={document.url}
                                                        alt={document.title}
                                                    />
                                                    <span className="admin-document-zoom-hint">🔍 Open full size</span>
                                                </a>
                                            ) : (
                                                <iframe
                                                    className="admin-document-pdf"
                                                    src={document.url}
                                                    title={document.title}
                                                />
                                            )
                                        ) : (
                                            <div className="admin-document-error-box">
                                                <span>⚠️ File preview unavailable</span>
                                                <small>{document.filename}</small>
                                            </div>
                                        )}
                                    </div>

                                    <footer className="admin-document-actions">
                                        {document.url && (
                                            <>
                                                <a
                                                    href={document.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="admin-doc-action-btn view"
                                                >
                                                    Open in new tab
                                                </a>
                                                <a
                                                    href={document.url}
                                                    download={document.filename}
                                                    className="admin-doc-action-btn download"
                                                >
                                                    Download
                                                </a>
                                            </>
                                        )}
                                    </footer>
                                </article>
                            ))}
                        </div>
                    </section>
                </div>
            )}

            {pendingFacilityDetail && (
                <div
                    className="admin-document-overlay"
                    onClick={() => setPendingFacilityDetail(null)}
                >
                    <section
                        className="admin-document-dialog admin-facility-detail-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-facility-detail-title"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <header className="admin-document-header">
                            <div>
                                <span>PENDING FACILITY REVIEW</span>
                                <h2 id="admin-facility-detail-title">
                                    {pendingFacilityDetail.facility.name}
                                </h2>
                                <p>
                                    Owner: {pendingFacilityDetail.facility.owner_name || "Unknown owner"}
                                    {" · "}
                                    {[
                                        pendingFacilityDetail.facility.address,
                                        pendingFacilityDetail.facility.city
                                    ]
                                        .filter(Boolean)
                                        .join(", ")}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close facility details"
                                onClick={() => setPendingFacilityDetail(null)}
                            >
                                ×
                            </button>
                        </header>

                        <div className="admin-facility-detail-body">
                            {pendingFacilityDetail.facility.description && (
                                <div className="admin-facility-detail-desc">
                                    <strong>Description</strong>
                                    <p>{pendingFacilityDetail.facility.description}</p>
                                </div>
                            )}

                            <article className="admin-document-card">
                                <div className="admin-document-card-heading">
                                    <div>
                                        <strong>Facility Proof Document</strong>
                                        <span className="admin-document-source-badge">
                                            {pendingFacilityDetail.proofName}
                                        </span>
                                    </div>
                                </div>

                                <div className="admin-document-preview-body">
                                    {pendingFacilityDetail.loading ? (
                                        <div className="admin-document-error-box">
                                            <span>Loading proof document…</span>
                                        </div>
                                    ) : pendingFacilityDetail.proofUrl ? (
                                        pendingFacilityDetail.proofType?.startsWith("image/") ? (
                                            <a
                                                href={pendingFacilityDetail.proofUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="admin-document-img-link"
                                                title="Click to view full image in a new tab"
                                            >
                                                <img
                                                    className="admin-document-image"
                                                    src={pendingFacilityDetail.proofUrl}
                                                    alt={pendingFacilityDetail.proofName}
                                                />
                                                <span className="admin-document-zoom-hint">🔍 Open full size</span>
                                            </a>
                                        ) : (
                                            <iframe
                                                className="admin-document-pdf"
                                                src={pendingFacilityDetail.proofUrl}
                                                title={pendingFacilityDetail.proofName}
                                            />
                                        )
                                    ) : (
                                        <div className="admin-document-error-box">
                                            <span>⚠️ {pendingFacilityDetail.proofError || "No proof document uploaded"}</span>
                                        </div>
                                    )}
                                </div>

                                {pendingFacilityDetail.proofUrl && (
                                    <footer className="admin-document-actions">
                                        <a
                                            href={pendingFacilityDetail.proofUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="admin-doc-action-btn view"
                                        >
                                            Open in new tab
                                        </a>
                                        <a
                                            href={pendingFacilityDetail.proofUrl}
                                            download={pendingFacilityDetail.proofName}
                                            className="admin-doc-action-btn download"
                                        >
                                            Download
                                        </a>
                                    </footer>
                                )}
                            </article>
                        </div>

                        <footer className="admin-facility-detail-footer">
                            <button
                                type="button"
                                className="admin-facility-btn-secondary"
                                onClick={() => setPendingFacilityDetail(null)}
                            >
                                Close
                            </button>
                            <div className="admin-facility-detail-actions">
                                <button
                                    type="button"
                                    className="reject"
                                    disabled={facilityActionId === pendingFacilityDetail.facility.id}
                                    onClick={() => handleRejectPendingFacility(pendingFacilityDetail.facility)}
                                >
                                    Reject
                                </button>
                                <button
                                    type="button"
                                    className="approve"
                                    disabled={
                                        facilityActionId === pendingFacilityDetail.facility.id ||
                                        !pendingFacilityDetail.proofUrl
                                    }
                                    title={
                                        pendingFacilityDetail.proofUrl
                                            ? "Approve this facility"
                                            : "Facility cannot be approved without a proof document"
                                    }
                                    onClick={() => handleApprovePendingFacility(pendingFacilityDetail.facility)}
                                >
                                    {facilityActionId === pendingFacilityDetail.facility.id
                                        ? "Approving…"
                                        : "Accept & Approve"}
                                </button>
                            </div>
                        </footer>
                    </section>
                </div>
            )}

            {ownerDocumentError && (
                <div className="admin-alert error admin-document-toast" role="alert">
                    {ownerDocumentError}
                    <button
                        type="button"
                        aria-label="Dismiss error"
                        onClick={() => setOwnerDocumentError("")}
                    >
                        ×
                    </button>
                </div>
            )}

        </div>
    );
}


export default AdminDashboard;