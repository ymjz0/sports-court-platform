import { useEffect, useState } from "react";

import {
    approveDeletionRequest,
    getDeletionRequests,
    rejectDeletionRequest
} from "../../services/api";

import { formatDateTime12 } from "../../utils/time";

const FILTERS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" }
];

const formatDate = formatDateTime12;

function DeletionRequestsPanel({ onPendingCountChange, onChanged }) {
    const [status, setStatus] = useState("pending");
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [reloadKey, setReloadKey] = useState(0);
    const [processingId, setProcessingId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    useEffect(() => {
        let cancelled = false;

        getDeletionRequests(status)
            .then((response) => {
                if (cancelled) {
                    return;
                }

                const list = response.data?.data || [];

                setRequests(list);
                setError("");

                if (status === "pending") {
                    onPendingCountChange?.(list.length);
                }
            })
            .catch((requestError) => {
                if (!cancelled) {
                    setError(
                        requestError.response?.data?.message ||
                        "Unable to load deletion requests."
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [status, reloadKey, onPendingCountChange]);

    const reload = () => {
        setLoading(true);
        setReloadKey((key) => key + 1);
    };

    const changeStatus = (nextStatus) => {
        setMessage("");
        setError("");
        setLoading(true);
        setStatus(nextStatus);
    };

    const review = async (request, action) => {
        let note = "";

        if (action === "approve") {
            const confirmed = window.confirm(
                `Approve deletion of ${request.entity_type} "${request.entity_name}"? It will be removed from player view.`
            );

            if (!confirmed) {
                return;
            }
        } else {
            note = window.prompt(
                "Reason for rejecting (optional, shown to the owner):"
            );

            if (note === null) {
                return;
            }
        }

        setProcessingId(request.id);
        setError("");
        setMessage("");

        try {
            const response = action === "approve"
                ? await approveDeletionRequest(request.id)
                : await rejectDeletionRequest(request.id, note.trim());

            setMessage(response.data?.message || "Request updated.");
            reload();
            onChanged?.();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                `Unable to ${action} the request.`
            );
        } finally {
            setProcessingId(null);
        }
    };

    return (
        <section className="admin-panel full-panel">

            <div className="panel-heading">
                <div>
                    <span>DELETION REQUESTS</span>
                    <h3>Owner Deletion Requests</h3>
                </div>

                <button type="button" onClick={reload}>
                    Refresh
                </button>
            </div>

            <div className="row-actions" style={{ justifyContent: "flex-start", margin: "0 0 14px" }}>
                {FILTERS.map((filter) => (
                    <button
                        key={filter.value}
                        type="button"
                        className={status === filter.value ? "approve" : ""}
                        onClick={() => changeStatus(filter.value)}
                    >
                        {filter.label}
                    </button>
                ))}
            </div>

            {message && (
                <div className="admin-alert success">{message}</div>
            )}

            {error && (
                <div className="admin-alert error">{error}</div>
            )}

            {loading ? (
                <div className="admin-loading">
                    Loading deletion requests...
                </div>
            ) : requests.length === 0 ? (
                <div className="empty-state">
                    <h4>No {status} requests</h4>
                    <p>
                        Owner requests to delete a facility or court appear here.
                    </p>
                </div>
            ) : (
                <div className="facility-list">
                    {requests.map((request) => (
                        <div
                            className="facility-row facility-row-large"
                            key={request.id}
                        >
                            <div className="facility-icon">
                                {request.entity_type === "facility" ? "F" : "C"}
                            </div>

                            <div className="facility-info">
                                <strong>
                                    {request.entity_name || "Deleted record"}
                                    {" "}
                                    ({request.entity_type})
                                </strong>

                                {request.entity_type === "court" && (
                                    <span>
                                        Facility: {request.facility_name || "Unknown"}
                                    </span>
                                )}

                                <span>
                                    Owner: {request.owner_name} ({request.owner_email})
                                </span>

                                <span>Reason: {request.reason}</span>

                                <span>
                                    Requested: {formatDate(request.created_at)}
                                </span>

                                {request.status !== "pending" && (
                                    <span>
                                        Reviewed: {formatDate(request.reviewed_at)}
                                        {request.admin_note
                                            ? ` — ${request.admin_note}`
                                            : ""}
                                    </span>
                                )}

                                {request.status === "pending" && request.blocked && (
                                    <small className="verification-document-notice">
                                        Cannot be approved yet: {request.blocked_reason}
                                    </small>
                                )}
                            </div>

                            <span className={`status-badge status-${request.status}`}>
                                {request.status.charAt(0).toUpperCase() +
                                    request.status.slice(1)}
                            </span>

                            {request.status === "pending" && (
                                <div className="row-actions">
                                    <button
                                        type="button"
                                        className="approve"
                                        disabled={
                                            processingId === request.id ||
                                            request.blocked
                                        }
                                        title={
                                            request.blocked
                                                ? request.blocked_reason
                                                : "Approve and delete"
                                        }
                                        onClick={() => review(request, "approve")}
                                    >
                                        Approve
                                    </button>

                                    <button
                                        type="button"
                                        className="reject"
                                        disabled={processingId === request.id}
                                        onClick={() => review(request, "reject")}
                                    >
                                        Reject
                                    </button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

export default DeletionRequestsPanel;
