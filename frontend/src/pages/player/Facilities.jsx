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
			try {
				const [sportsResponse, facilitiesResponse] = await Promise.all([
					getSports(),
					getFacilities(selectedSportId)
				]);

				setSports(sportsResponse.data.data || []);
				setFacilities(facilitiesResponse.data.data || []);
			} catch (error) {
				console.error("Fetch facilities error:", error);
				setError(error.response?.data?.message || "Failed to retrieve facilities.");
			} finally {
				setLoading(false);
			}
		};

		fetchFacilities();
	}, [selectedSportId]);

	const handleSelectFacility = async (facility) => {
		if (!selectedSportId) {
			return;
		}

		try {
			const response = await getFacilityDetails(facility.id, selectedSportId);
			setSelectedFacility(response.data.data);
		} catch (error) {
			setError(error.response?.data?.message || "Failed to retrieve facility details.");
		}
	};

	if (loading) {
		return (
			<div>
				<h1>Find a Court</h1>
				<p>Loading facilities...</p>
			</div>
		);
	}

	if (error) {
		return (
			<div>
				<h1>Find a Court</h1>
				<p>{error}</p>
			</div>
		);
	}

	return (
		<div className="facilities-page">
			<h1>Find a Court</h1>

			<p>
				Locate sports facilities and courts near you.
			</p>

			<label htmlFor="sport-filter">Sport</label>
			<select
				id="sport-filter"
				value={selectedSportId}
				onChange={(event) => {
					setSelectedSportId(event.target.value);
					setSelectedFacility(null);
				}}
			>
				<option value="">All sports</option>
				{sports.map((sport) => (
					<option key={sport.id} value={sport.id}>
						{sport.name}
					</option>
				))}
			</select>

				{facilities.length === 0 ? (
					<p>No active facilities are currently available.</p>
				) : (
					<FacilityMap
						facilities={facilities}
						onSelectFacility={handleSelectFacility}
					/>
				)}

				{selectedFacility && (
					<section className="facility-details">
						<h2>{selectedFacility.facility.name}</h2>
						<p>{selectedFacility.facility.address}, {selectedFacility.facility.city}</p>
						<h3>Available courts</h3>
						<ul>
							{selectedFacility.courts.map((court) => (
								<li key={court.id}>
									{court.name} - {court.hourly_rate} per hour
								</li>
							))}
						</ul>
					</section>
				)}
		</div>
	);
};

export default Facilities;
