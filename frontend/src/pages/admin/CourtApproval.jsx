import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    getPendingCourts,
    approveCourt,
    rejectCourt
} from "../../services/api";

function CourtApproval() {
    const navigate = useNavigate();

    const [courts, setCourts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [processingId, setProcessingId] = useState(null);

    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadPendingCourts = async () => {
        setLoading(true);
        setError("");

        try {
            const response = await getPendingCourts();

            const data = response.data;

            if (!data.success) {
                setError(
                    data.message ||
                    "Failed to load pending courts."
                );
                return;
            }

            setCourts(data.data || []);

        } catch (error) {
            console.error(
                "Load pending courts error:",
                error
            );

            setError(
                error.response?.data?.message ||
                "Unable to load pending courts."
            );

        } finally {
            setLoading(false);
        }
    };


    useEffect(() => {
        loadPendingCourts();
    }, []);


    const handleApprove = async (courtId) => {
        const confirmed = window.confirm(
            "Are you sure you want to approve this court?"
        );

        if (!confirmed) {
            return;
        }

        setProcessingId(courtId);
        setError("");
        setMessage("");

        try {
            const response =
                await approveCourt(courtId);

            const data = response.data;

            if (!data.success) {
                setError(
                    data.message ||
                    "Failed to approve court."
                );
                return;
            }

            setMessage(
                data.message ||
                "Court approved successfully."
            );

            setCourts((previousCourts) =>
                previousCourts.filter(
                    (court) =>
                        court.id !== courtId
                )
            );

        } catch (error) {
            console.error(
                "Approve court error:",
                error
            );

            setError(
                error.response?.data?.message ||
                "Unable to approve court."
            );

        } finally {
            setProcessingId(null);
        }
    };


    const handleReject = async (courtId) => {
        const confirmed = window.confirm(
            "Are you sure you want to reject this court?"
        );

        if (!confirmed) {
            return;
        }

        setProcessingId(courtId);
        setError("");
        setMessage("");

        try {
            const response =
                await rejectCourt(courtId);

            const data = response.data;

            if (!data.success) {
                setError(
                    data.message ||
                    "Failed to reject court."
                );
                return;
            }

            setMessage(
                data.message ||
                "Court rejected successfully."
            );

            setCourts((previousCourts) =>
                previousCourts.filter(
                    (court) =>
                        court.id !== courtId
                )
            );

        } catch (error) {
            console.error(
                "Reject court error:",
                error
            );

            setError(
                error.response?.data?.message ||
                "Unable to reject court."
            );

        } finally {
            setProcessingId(null);
        }
    };


    return (
        <div className="admin-court-approval-page">

            <div className="admin-court-header">

                <div>
                    <h1>
                        Court Approval
                    </h1>

                    <p>
                        Review courts submitted by
                        facility owners.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() =>
                        navigate("/admin")
                    }
                >
                    Back to Dashboard
                </button>

            </div>


            {error && (
                <div className="error-message">
                    {error}
                </div>
            )}


            {message && (
                <div className="success-message">
                    {message}
                </div>
            )}


            {loading ? (

                <div className="loading-message">
                    Loading pending courts...
                </div>

            ) : courts.length === 0 ? (

                <div className="empty-message">

                    <h2>
                        No Pending Courts
                    </h2>

                    <p>
                        There are currently no courts
                        waiting for approval.
                    </p>

                </div>

            ) : (

                <div className="court-approval-list">

                    {courts.map((court) => (

                        <div
                            className="court-approval-card"
                            key={court.id}
                        >

                            <div className="court-approval-content">

                                <div className="court-approval-main">

                                    <span className="pending-badge">
                                        Pending
                                    </span>

                                    <h2>
                                        {court.name}
                                    </h2>

                                    <p>
                                        {court.description ||
                                            "No description provided."}
                                    </p>

                                </div>


                                <div className="court-details">

                                    <div>
                                        <strong>
                                            Sport
                                        </strong>

                                        <span>
                                            {court.sport_name}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Facility
                                        </strong>

                                        <span>
                                            {court.facility_name}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Address
                                        </strong>

                                        <span>
                                            {court.facility_address},
                                            {" "}
                                            {court.facility_city}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Owner
                                        </strong>

                                        <span>
                                            {court.owner_name}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Owner Email
                                        </strong>

                                        <span>
                                            {court.owner_email}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Hourly Rate
                                        </strong>

                                        <span>
                                            ₱
                                            {Number(
                                                court.hourly_rate
                                            ).toFixed(2)}
                                        </span>
                                    </div>


                                    <div>
                                        <strong>
                                            Capacity
                                        </strong>

                                        <span>
                                            {court.capacity ||
                                                "Not specified"}
                                        </span>
                                    </div>

                                </div>

                            </div>


                            <div className="court-approval-actions">

                                <button
                                    type="button"
                                    className="approve-button"
                                    disabled={
                                        processingId ===
                                        court.id
                                    }
                                    onClick={() =>
                                        handleApprove(
                                            court.id
                                        )
                                    }
                                >
                                    {processingId ===
                                    court.id
                                        ? "Processing..."
                                        : "Approve"}
                                </button>


                                <button
                                    type="button"
                                    className="reject-button"
                                    disabled={
                                        processingId ===
                                        court.id
                                    }
                                    onClick={() =>
                                        handleReject(
                                            court.id
                                        )
                                    }
                                >
                                    {processingId ===
                                    court.id
                                        ? "Processing..."
                                        : "Reject"}
                                </button>

                            </div>

                        </div>

                    ))}

                </div>

            )}

        </div>
    );
}

export default CourtApproval;