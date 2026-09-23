import { useAuth } from "../../context/AuthContext";

function AdminDashboard() {
	const { user, logout } = useAuth();

	return (
		<div className="dashboard">
			<header className="dashboard-header">
				<div>
					<h1>Admin Dashboard</h1>

					<p>
						Welcome,{" "}
						{user?.first_name || user?.name || "Admin"}
					</p>
				</div>

				<button onClick={logout}>
					Logout
				</button>
			</header>

			<main className="dashboard-content">
				<div className="dashboard-card">
					<h2>Users</h2>
					<p>Manage system users.</p>
				</div>

				<div className="dashboard-card">
					<h2>Sports</h2>
					<p>Manage sports.</p>
				</div>

				<div className="dashboard-card">
					<h2>Facilities</h2>
					<p>Manage facilities.</p>
				</div>

				<div className="dashboard-card">
					<h2>Reservations</h2>
					<p>Monitor reservations.</p>
				</div>

				<div className="dashboard-card">
					<h2>Check-ins</h2>
					<p>View reservation check-ins.</p>
				</div>
			</main>
		</div>
	);
}

export default AdminDashboard;
