import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

// Fix Leaflet marker icons when using Vite
delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
    iconRetinaUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
    iconUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
    shadowUrl:
        "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png"
});

const FacilityMap = ({ facilities, onSelectFacility }) => {
    // Find the first facility that has valid coordinates
    const firstFacility = facilities.find(
        (facility) =>
            facility.latitude !== null &&
            facility.longitude !== null
    );

    // Default map position if no facility coordinates exist
    const center = firstFacility
        ? [
              Number(firstFacility.latitude),
              Number(firstFacility.longitude)
          ]
        : [10.3157, 123.8854]; // Cebu City fallback

    return (
        <MapContainer
            center={center}
            zoom={13}
            style={{
                height: "500px",
                width: "100%"
            }}
        >
            <TileLayer
                attribution='&copy; OpenStreetMap contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {facilities
                .filter(
                    (facility) =>
                        facility.latitude !== null &&
                        facility.longitude !== null
                )
                .map((facility) => (
                    <Marker
                        key={facility.id}
                        position={[
                            Number(facility.latitude),
                            Number(facility.longitude)
                        ]}
                    >
                        <Popup>
                            <div>
                                <h3>{facility.name}</h3>

                                <p>
                                    {facility.address}
                                    <br />
                                    {facility.city}
                                </p>

                                <button
                                    onClick={() =>
                                        onSelectFacility(facility)
                                    }
                                >
                                    View Facility
                                </button>
                            </div>
                        </Popup>
                    </Marker>
                ))}
        </MapContainer>
    );
};

export default FacilityMap;
