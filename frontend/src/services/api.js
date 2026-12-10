
import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:3001/api",
    headers: {
        "Content-Type": "application/json"
    }
});

api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem("token");

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

api.interceptors.response.use(
    (response) => response,
    (error) => {
        const requestUrl = error.config?.url || "";
        const isLoginRequest = requestUrl.includes("/auth/login");
        const isSessionHydration = requestUrl.includes("/auth/me");

        if (error?.response?.status === 401 && !isLoginRequest) {
            let savedUser;
            try {
                savedUser = JSON.parse(
                    localStorage.getItem("user") || "null"
                );
            } catch {
                savedUser = null;
            }

            localStorage.removeItem("token");
            localStorage.removeItem("user");

            if (!isSessionHydration) {
                const currentPath = window.location.pathname;
                const loginPath =
                    savedUser?.role === "admin" || currentPath.startsWith("/admin")
                        ? "/admin/login"
                        : savedUser?.role === "owner" || currentPath.startsWith("/owner")
                            ? "/owner/login"
                            : "/login";

                if (currentPath !== loginPath) {
                    window.location.href = loginPath;
                }
            }
        }

        return Promise.reject(error);
    }
);

export default api;

/* =========================
   AUTH
========================= */

// Login through the selected account portal.
export const login = (credentials, loginType) =>
    api.post("/auth/login", {
        ...credentials,
        loginType
    });

/* =========================
   SPORTS
========================= */

export const getSports = () =>
    api.get("/sports");

export const createSport = (details) =>
    api.post("/sports", details);

/* =========================
   FACILITIES
========================= */

export const getFacilities = (sportId) =>
    api.get("/facilities", {
        params: sportId ? { sport_id: sportId } : undefined
    });

export const getFacilityDetails = (facilityId, sportId) =>
    api.get(`/facilities/${facilityId}`, {
        params: sportId ? { sport_id: sportId } : undefined
    });

export const createFacility = (details) => {
    if (details instanceof FormData) {
        return api.post("/facilities", details, {
            headers: { "Content-Type": "multipart/form-data" }
        });
    }
    return api.post("/facilities", details);
};

export const getFacilityProofDocument = (facilityId) =>
    api.get(`/facilities/${facilityId}/document`, {
        responseType: "blob"
    });

export const rejectFacility = (facilityId) =>
    api.put(`/facilities/${facilityId}/reject`);

export const getMyFacilities = () =>
    api.get("/facilities/my");

export const getPendingCourts = () =>
    api.get("/courts/admin/pending");

export const approveCourt = (courtId) =>
    api.put(`/courts/admin/${courtId}/approve`);

export const rejectCourt = (courtId) =>
    api.put(`/courts/admin/${courtId}/reject`);

export const updateFacility = (facilityId, details) =>
    api.put(`/facilities/${facilityId}`, details);

export const getAdminFacilities = () =>
    api.get("/facilities/map");

export const approveFacility = (facilityId) =>
    api.put(`/facilities/${facilityId}/approve`);

export const deactivateFacility = (facilityId) =>
    api.put(`/facilities/${facilityId}/deactivate`);

export const reactivateFacility = (facilityId) =>
    api.put(`/facilities/${facilityId}/reactivate`);

export const deleteFacility = (facilityId) =>
    api.delete(`/facilities/${facilityId}`);

/* =========================
   DELETION REQUESTS
========================= */

// Owner asks the admin to delete a facility or court.
export const requestDeletion = (entityType, entityId, reason) =>
    api.post("/deletion-requests", {
        entity_type: entityType,
        entity_id: entityId,
        reason
    });

export const getMyDeletionRequests = () =>
    api.get("/deletion-requests/my");

export const getDeletionRequests = (status = "pending") =>
    api.get("/deletion-requests", { params: { status } });

export const approveDeletionRequest = (requestId, adminNote) =>
    api.patch(`/deletion-requests/${requestId}/approve`, {
        admin_note: adminNote || undefined
    });

export const rejectDeletionRequest = (requestId, adminNote) =>
    api.patch(`/deletion-requests/${requestId}/reject`, {
        admin_note: adminNote || undefined
    });

/* =========================
   COURTS
========================= */

export const getCourtsByFacility = (facilityId) =>
    api.get(`/courts/facility/${facilityId}`);

export const getCourtById = (courtId) =>
    api.get(`/courts/${courtId}`);

export const getCourts = () =>
    api.get("/courts");

export const createCourt = (details) =>
    api.post("/courts", details);

export const updateCourt = (courtId, details) =>
    api.put(`/courts/${courtId}`, details);

export const deleteCourt = (courtId) =>
    api.delete(`/courts/${courtId}`);

export const getCourtAvailability = (courtId, date) =>
    api.get(`/courts/${courtId}/availability`, {
        params: { date }
    });

export const getCourtAvailabilityRange = (courtId, start, end) =>
    api.get(`/courts/${courtId}/availability/range`, {
        params: { start, end }
    });

export const getOwnerCourtsByFacility = (facilityId) =>
    api.get(`/courts/owner/facility/${facilityId}`);

/* =========================
   OPERATING HOURS
========================= */

export const getOperatingHours = (facilityId) =>
    api.get(`/operating-hours/facility/${facilityId}`);

export const createOperatingHours = (details) =>
    api.post("/operating-hours", details);

export const updateOperatingHours = (
    facilityId,
    dayOfWeek,
    details
) =>
    api.put(
        `/operating-hours/facility/${facilityId}/day/${dayOfWeek}`,
        details
    );

export const deleteOperatingHours = (
    facilityId,
    dayOfWeek
) =>
    api.delete(
        `/operating-hours/facility/${facilityId}/day/${dayOfWeek}`
    );

/* =========================
   FACILITY CLOSURES
========================= */

export const getFacilityClosures = (facilityId) =>
    api.get(`/facilities/${facilityId}/closures`);

export const createFacilityClosure = (
    facilityId,
    details
) =>
    api.post(
        `/facilities/${facilityId}/closures`,
        details
    );

export const deleteFacilityClosure = (
    facilityId,
    closureId
) =>
    api.delete(
        `/facilities/${facilityId}/closures/${closureId}`
    );

/* =========================
   RESERVATIONS
========================= */

export const getReservations = () =>
    api.get("/reservations/my");

export const checkReservationAvailability = (details) =>
    api.post("/reservations/check-availability", details);

export const createReservation = (details) =>
    api.post("/reservations", details);

export const getPendingReservations = () =>
    api.get("/reservations/pending");

export const getOwnerReservations = (status) =>
    api.get("/reservations/owner", {
        params: status ? { status } : {}
    });

export const getCourtReservationsByDate = (courtId, date) =>
    api.get(`/reservations/court/${courtId}/date`, {
        params: { date }
    });

export const getReservationById = (reservationId) =>
    api.get(`/reservations/${reservationId}`);

export const cancelReservation = (reservationId) =>
    api.put(`/reservations/${reservationId}/cancel`);

export const reviewReservation = (reservationId, action) =>
    api.put(`/reservations/${reservationId}/${action}`);

export const invitePlayerToReservation = (reservationId, details) =>
    api.post(`/reservations/${reservationId}/invite`, details);

export const respondToReservationInvite = (reservationId, status) =>
    api.post(`/reservations/${reservationId}/invite/respond`, { status });

export const endReservationMatch = (reservationId) =>
    api.post(`/reservations/${reservationId}/match-end`);

export const submitReservationMatchScore = (reservationId, details) =>
    api.post(`/reservations/${reservationId}/submit-score`, details);

export const confirmReservationMatchScore = (reservationId, details) =>
    api.post(`/reservations/${reservationId}/confirm-score`, details);

/* =========================
   RESERVATION QR
========================= */

export const generateReservationQR = (reservationId) =>
    api.post(`/qr/reservations/${reservationId}/qr`);

export const revokeReservationQR = (reservationId) =>
    api.put(`/qr/reservations/${reservationId}/qr/revoke`);

export const verifyReservationQR = (qrToken) =>
    api.post("/qr/reservations/verify-qr", {
        qr_token: qrToken
    });

export const getCheckInStatus = () =>
    api.get("/qr/check-in-status");

/* =========================
   OPEN PLAY
========================= */

export const getOpenPlaySessions = (params) =>
    api.get("/open-play", { params });

export const getOpenPlaySessionById = (sessionId) =>
    api.get(`/open-play/${sessionId}`);

export const getMyOpenPlaySessions = () =>
    api.get("/open-play/me");

export const getOwnerOpenPlaySessions = () =>
    api.get("/open-play/owner");

export const createOpenPlaySession = (details) =>
    api.post("/open-play", details);

export const joinOpenPlaySession = (sessionId) =>
    api.post(`/open-play/${sessionId}/join`);

export const leaveOpenPlaySession = (sessionId) =>
    api.post(`/open-play/${sessionId}/leave`);

export const cancelOpenPlaySession = (sessionId) =>
    api.patch(`/open-play/${sessionId}/cancel`);

export const generateOpenPlayParticipantQR = (sessionId) =>
    api.post(`/open-play/${sessionId}/qr`);

export const verifyOpenPlayParticipantQR = (qrToken) =>
    api.post("/open-play/verify-qr", {
        qr_token: qrToken
    });

export const endOpenPlayMatch = (sessionId, details) =>
    api.post(`/open-play/${sessionId}/match-end`, details || {});

export const submitOpenPlayScore = (sessionId, details) =>
    api.post(`/open-play/${sessionId}/submit-score`, details);

export const confirmOpenPlayScore = (sessionId, details) =>
    api.post(`/open-play/${sessionId}/confirm-score`, details);

export const terminateOpenPlaySession = (sessionId) =>
    api.post(`/open-play/${sessionId}/terminate`);

/* =========================
   OWNER
========================= */

export const getOwnerStats = () =>
    api.get("/owner/stats");

/* =========================
   ADMIN - OWNER MANAGEMENT
========================= */

export const getAllOwners = async () => {
    const response = await api.get("/admin/owners");
    return response.data;
};

export const getPendingOwners = async () => {
    const response = await api.get("/admin/owners/pending");
    return response.data;
};

export const getOwnerVerificationDocuments = async (ownerId) => {
    const response = await api.get(`/admin/owners/${ownerId}/verification`);
    return response.data;
};

export const getOwnerVerificationDocument = (ownerId, documentType) =>
    api.get(`/admin/owners/${ownerId}/verification/${documentType}`, {
        responseType: "blob"
    });

export const approveOwner = async (id) => {
    const response = await api.patch(
        `/admin/owners/${id}/approve`
    );
    return response.data;
};

export const rejectOwner = async (id) => {
    const response = await api.patch(
        `/admin/owners/${id}/reject`
    );
    return response.data;
};

export const deactivateOwner = async (id) => {
    const response = await api.patch(
        `/admin/owners/${id}/deactivate`
    );
    return response.data;
};

export const activateOwner = async (id) => {
    const response = await api.patch(
        `/admin/owners/${id}/activate`
    );
    return response.data;
};

export const deleteOwner = async (id) => {
    const response = await api.delete(
        `/admin/owners/${id}`
    );
    return response.data;
};

/* =========================
   PLAYER PROFILE
========================= */

export const getPlayerProfile = () =>
    api.get("/player/profile");

export const updatePlayerProfile = (details) =>
    api.put("/player/profile", details);

export const updatePlayerAvatar = (avatar_url) =>
    api.put("/player/avatar", { avatar_url });
