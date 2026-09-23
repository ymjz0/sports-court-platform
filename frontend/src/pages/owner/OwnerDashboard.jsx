import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { createFacility, getOwnerStats, getPendingReservations, reviewReservation } from "../../services/api";

function OwnerDashboard() {
	const { user, logout } = useAuth();
	const [pending, setPending] = useState([]);
	const [stats, setStats] = useState(null);
	const [form, setForm] = useState({ name: "", address: "", city: "", description: "" });
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");

	const refresh = async () => {
		try {
			const [pendingResponse, statsResponse] = await Promise.all([getPendingReservations(), getOwnerStats()]);
			setPending(pendingResponse.data.data || []);
			setStats(statsResponse.data.data || statsResponse.data);
		} catch (requestError) { setError(requestError.response?.data?.message || "Unable to load owner data."); }
	};

	useEffect(() => { const loadOwnerData = async () => { await refresh(); }; loadOwnerData(); }, []);

	const submitFacility = async (event) => {
		event.preventDefault(); setError(""); setMessage("");
		try { await createFacility(form); setForm({ name: "", address: "", city: "", description: "" }); setMessage("Facility submitted."); }
		catch (requestError) { setError(requestError.response?.data?.message || "Facility creation failed."); }
	};

	const decide = async (id, action) => {
		setError(""); setMessage("");
		try { await reviewReservation(id, action); setMessage(`Reservation ${action}d.`); await refresh(); }
		catch (requestError) { setError(requestError.response?.data?.message || "Reservation review failed."); }
	};

	return (
		<div className="dashboard">
			<header className="dashboard-header"><div><h1>Owner Dashboard</h1><p>Welcome, {user?.first_name || "Owner"}</p></div><button onClick={logout}>Logout</button></header>
			<main className="dashboard-content">
				{message && <p className="success-message">{message}</p>}{error && <p className="error-message">{error}</p>}
				<section className="dashboard-card"><h2>Create facility</h2><form className="form-grid" onSubmit={submitFacility}>
					<input placeholder="Facility name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
					<input placeholder="Address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} required />
					<input placeholder="City" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required />
					<input placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
					<button type="submit">Submit facility</button>
				</form></section>
				<section className="dashboard-card"><h2>Pending reservations</h2>{pending.length === 0 ? <p>No pending reservations.</p> : <ul className="data-list">{pending.map((item) => <li key={item.id}><strong>{item.player_first_name} {item.player_last_name}</strong> · {item.reservation_date} {item.start_time}-{item.end_time} · {item.court_name}<span><button onClick={() => decide(item.id, "approve")}>Approve</button><button onClick={() => decide(item.id, "reject")}>Reject</button></span></li>)}</ul>}</section>
				<section className="dashboard-card"><h2>Monthly stats</h2><pre className="data-block">{stats ? JSON.stringify(stats, null, 2) : "Loading..."}</pre></section>
			</main>
		</div>
	);
}

export default OwnerDashboard;
