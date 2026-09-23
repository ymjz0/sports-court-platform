import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import {
	createOpenPlaySession,
	createReservation,
	getCourtsByFacility,
	getFacilities,
	getOpenPlaySessions,
	getReservations,
	getSports,
	joinOpenPlaySession,
	cancelReservation
} from "../../services/api";

function PlayerDashboard() {
	const { user, logout } = useAuth();
	const [facilities, setFacilities] = useState([]);
	const [sports, setSports] = useState([]);
	const [courts, setCourts] = useState([]);
	const [reservations, setReservations] = useState([]);
	const [openPlay, setOpenPlay] = useState([]);
	const [facilityId, setFacilityId] = useState("");
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const [reservation, setReservation] = useState({
		court_id: "", reservation_date: "", start_time: "", end_time: "", number_of_players: 1
	});
	const [session, setSession] = useState({
		sport_id: "", title: "", session_date: "", start_time: "", end_time: "", max_players: 8
	});

	const refresh = async () => {
		try {
			const [facilityResponse, sportResponse, reservationResponse, openPlayResponse] = await Promise.all([
				getFacilities(), getSports(), getReservations(), getOpenPlaySessions()
			]);
			setFacilities(facilityResponse.data.data || []);
			setSports(sportResponse.data.data || []);
			setReservations(reservationResponse.data.data || []);
			setOpenPlay(openPlayResponse.data.data || []);
		} catch (requestError) {
			setError(requestError.response?.data?.message || "Unable to load player data.");
		}
	};

	useEffect(() => {
		const loadPlayerData = async () => {
			await refresh();
		};

		loadPlayerData();
	}, []);

	const selectFacility = async (value) => {
		setFacilityId(value);
		setReservation((current) => ({ ...current, court_id: "" }));
		if (!value) { setCourts([]); return; }
		try {
			const response = await getCourtsByFacility(value);
			setCourts(response.data.data || []);
		} catch (requestError) {
			setError(requestError.response?.data?.message || "Unable to load courts.");
		}
	};

	const submitReservation = async (event) => {
		event.preventDefault(); setError(""); setMessage("");
		try {
			await createReservation(reservation);
			setMessage("Reservation submitted for approval.");
			setReservation({ court_id: "", reservation_date: "", start_time: "", end_time: "", number_of_players: 1 });
			await refresh();
		} catch (requestError) { setError(requestError.response?.data?.message || "Reservation failed."); }
	};

	const submitOpenPlay = async (event) => {
		event.preventDefault(); setError(""); setMessage("");
		try {
			await createOpenPlaySession({ ...session, facility_id: facilityId });
			setMessage("Open Play session created.");
			setSession({ sport_id: "", title: "", session_date: "", start_time: "", end_time: "", max_players: 8 });
			await refresh();
		} catch (requestError) { setError(requestError.response?.data?.message || "Open Play creation failed."); }
	};

	const runAction = async (action, successMessage) => {
		setError(""); setMessage("");
		try { await action(); setMessage(successMessage); await refresh(); }
		catch (requestError) { setError(requestError.response?.data?.message || "Action failed."); }
	};

	return (
		<div className="dashboard">
			<header className="dashboard-header">
				<div>
					<h1>Player Dashboard</h1>
					<p>Welcome, {user?.first_name || "Player"}</p>
				</div>
				<button onClick={logout}>Logout</button>
			</header>
			<main className="dashboard-content">
				{message && <p className="success-message">{message}</p>}
				{error && <p className="error-message">{error}</p>}
				<section className="dashboard-card">
					<h2>Make a reservation</h2>
					<form className="form-grid" onSubmit={submitReservation}>
						<select value={facilityId} onChange={(event) => selectFacility(event.target.value)} required><option value="">Choose facility</option>{facilities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
						<select value={reservation.court_id} onChange={(event) => setReservation({ ...reservation, court_id: event.target.value })} required><option value="">Choose court</option>{courts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
						<input type="date" value={reservation.reservation_date} onChange={(event) => setReservation({ ...reservation, reservation_date: event.target.value })} required />
						<input type="time" value={reservation.start_time} onChange={(event) => setReservation({ ...reservation, start_time: event.target.value })} required />
						<input type="time" value={reservation.end_time} onChange={(event) => setReservation({ ...reservation, end_time: event.target.value })} required />
						<input type="number" min="1" placeholder="Players" value={reservation.number_of_players} onChange={(event) => setReservation({ ...reservation, number_of_players: event.target.value })} />
						<button type="submit">Submit reservation</button>
					</form>
				</section>
				<section className="dashboard-card">
					<h2>Create Open Play</h2>
					<form className="form-grid" onSubmit={submitOpenPlay}>
						<select value={session.sport_id} onChange={(event) => setSession({ ...session, sport_id: event.target.value })} required><option value="">Choose sport</option>{sports.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
						<input placeholder="Session title" value={session.title} onChange={(event) => setSession({ ...session, title: event.target.value })} required />
						<input type="date" value={session.session_date} onChange={(event) => setSession({ ...session, session_date: event.target.value })} required />
						<input type="time" value={session.start_time} onChange={(event) => setSession({ ...session, start_time: event.target.value })} required />
						<input type="time" value={session.end_time} onChange={(event) => setSession({ ...session, end_time: event.target.value })} required />
						<input type="number" min="2" value={session.max_players} onChange={(event) => setSession({ ...session, max_players: event.target.value })} />
						<button type="submit" disabled={!facilityId}>Create Open Play</button>
					</form>
					<p>Select a facility above before creating Open Play.</p>
				</section>
				<section className="dashboard-card"><h2>My reservations</h2>{reservations.length === 0 ? <p>No reservations yet.</p> : <ul className="data-list">{reservations.map((item) => <li key={item.id}><strong>{item.facility_name}</strong> · {item.reservation_date} {item.start_time}-{item.end_time} · {item.status}{item.status === "pending" && <button onClick={() => runAction(() => cancelReservation(item.id), "Reservation cancelled.")}>Cancel</button>}</li>)}</ul>}</section>
				<section className="dashboard-card"><h2>Open Play sessions</h2>{openPlay.length === 0 ? <p>No open sessions found.</p> : <ul className="data-list">{openPlay.map((item) => <li key={item.id}><strong>{item.title}</strong> · {item.session_date} {item.start_time}-{item.end_time} · {item.current_players}/{item.max_players}<button onClick={() => runAction(() => joinOpenPlaySession(item.id), "Joined Open Play session.")}>Join</button></li>)}</ul>}</section>
			</main>
		</div>
	);
}

export default PlayerDashboard;
