import { useEffect, useState } from "react";
import FacilityMap from "../../components/FacilityMap";
import {
	getFacilityDetails,
	getFacilities,
	getSports
} from "../../services/api";

const Facilities = () => {
	const [facilities, setFacilities] = useState([]);
	const [sports, setSports] = useState([]);
	const [selectedSportId, setSelectedSportId] = useState("");
	const [selectedFacility, setSelectedFacility] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	useEffect(() => {
		const fetchFacilities = async () => {
			setLoading(true);
			setError("");

			try {
				const [sportsResponse, facilitiesResponse] = await Promise.all([
					getSports(),
					getFacilities(selectedSportId || undefined)
				]);

				setSports(sportsResponse.data.data || []);
				setFacilities(facilitiesResponse.data.data || []);
			} catch (error) {
				console.error("Fetch facilities error:", error);

				setError(
					error.response?.data?.message ||
					"Failed to retrieve facilities."
				);
			} finally {
				setLoading(false);
			}
		};

		fetchFacilities();
	}, [selectedSportId]);

	const handleSelectFacility = async (facility) => {
		setError("");
		setSelectedFacility(null);

		try {
			const response = await getFacilityDetails(
				facility.id,
				selectedSportId || undefined
			);

			setSelectedFacility(response.data.data);
		} catch (error) {
			console.error("Fetch facility details error:", error);

			setError(
				error.response?.data?.message ||
				"Failed to retrieve facility details."
			);
		}
	};

	const handleSportChange = (event) => {
		setSelectedSportId(event.target.value);
		setSelectedFacility(null);
		setError("");
	};

	if (loading) {
		return (
			<div className="facilities-page">
				<h1>Find a Court</h1>
				<p>Loading facilities...</p>
			</div>
		);
	}

	return (
		<div className="facilities-page">
			<h1>Find a Court</h1>

			<p>
				Locate sports facilities and courts near you.
			</p>

			<div className="facility-filter">
				<label htmlFor="sport-filter">
					Sport
				</label>

				<select
					id="sport-filter"
					value={selectedSportId}
					onChange={handleSportChange}
				>
					<option value="">
						All sports
					</option>

					{sports.map((sport) => (
						<option
							key={sport.id}
							value={sport.id}
						>
							{sport.name}
						</option>
					))}
				</select>
			</div>

			{error && (
				<div className="error-message">
					<p>{error}</p>
				</div>
			)}

			{facilities.length === 0 ? (
				<div className="empty-state">
					<p>
						No active facilities are currently available.
					</p>
				</div>
			) : (
				<FacilityMap
					facilities={facilities}
					onSelectFacility={handleSelectFacility}
				/>
			)}

			{selectedFacility && (
				<section className="facility-details">
					<h2>
						{selectedFacility.facility.name}
					</h2>

					<p>
						{selectedFacility.facility.address}
						{selectedFacility.facility.city
							? `, ${selectedFacility.facility.city}`
							: ""}
					</p>

					{selectedFacility.facility.description && (
						<p>
							{selectedFacility.facility.description}
						</p>
					)}

					<h3>
						Available courts
					</h3>

					{selectedFacility.courts?.length > 0 ? (
						<ul>
							{selectedFacility.courts.map((court) => (
								<li key={court.id}>
									<strong>
										{court.name}
									</strong>

									{" - "}

									{court.hourly_rate} per hour
								</li>
							))}
						</ul>
					) : (
						<p>
							No courts are currently available for this sport.
						</p>
					)}
				</section>
			)}
		</div>
	);
};

export default Facilities;