import axios from "axios";

const api = axios.create({
	baseURL: "http://localhost:5000/api",
	headers: {
		"Content-Type": "application/json"
	}
});

api.interceptors.request.use((config) => {
	const token = localStorage.getItem("token");

	if (token) {
		config.headers.Authorization = `Bearer ${token}`;
	}

	return config;
});

export default api;

export const getSports = () => api.get("/sports");
export const getFacilities = (sportId) =>
	api.get("/facilities", {
		params: sportId ? { sport_id: sportId } : undefined
	});
export const getFacilityDetails = (facilityId, sportId) =>
	api.get(`/facilities/${facilityId}`, {
		params: { sport_id: sportId }
	});
export const getCourtsByFacility = (facilityId) =>
	api.get(`/courts/facility/${facilityId}`);

export const login = (credentials) => api.post("/auth/login", credentials);
export const register = (details) => api.post("/auth/register", details);
export const getReservations = () => api.get("/reservations");
export const createReservation = (details) => api.post("/reservations", details);
export const cancelReservation = (reservationId) =>
	api.put(`/reservations/${reservationId}/cancel`);
export const getOpenPlaySessions = (params) => api.get("/open-play", { params });
export const getMyOpenPlaySessions = () => api.get("/open-play/me");
export const createOpenPlaySession = (details) => api.post("/open-play", details);
export const joinOpenPlaySession = (sessionId) => api.post(`/open-play/${sessionId}/join`);
export const getPendingReservations = () => api.get("/reservations/pending");
export const reviewReservation = (reservationId, action) =>
	api.put(`/reservations/${reservationId}/${action}`);
export const createFacility = (details) => api.post("/facilities", details);
export const getOwnerStats = () => api.get("/owner/stats");
export const getAdminFacilities = () => api.get("/facilities/map");
export const approveFacility = (facilityId) => api.put(`/facilities/${facilityId}/approve`);
export const deleteFacility = (facilityId) => api.delete(`/facilities/${facilityId}`);
export const createSport = (details) => api.post("/sports", details);
