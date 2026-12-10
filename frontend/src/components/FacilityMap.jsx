import { MapContainer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import PanayMapLayers from "./PanayMapLayers";
import { mapMarkerIcon } from "./mapIcons";

import {
    PANAY_MAP_PROPS,
    isWithinPanay
} from "../services/panay";

const FacilityMap = ({ facilities, onSelectFacility }) => {
    // The map only covers Panay, so only facilities located there are plotted
    const panayFacilities = facilities.filter(
        (facility) =>
            facility.latitude !== null &&
            facility.longitude !== null &&
            isWithinPanay(facility.latitude, facility.longitude)
    );

    return (
        <MapContainer
            {...PANAY_MAP_PROPS}
            className="mapcn-map"
            style={{
                height: "500px",
                width: "100%"
            }}
        >
            <PanayMapLayers />

            {panayFacilities.map((facility) => (
                    <Marker
                        key={facility.id}
                        icon={mapMarkerIcon}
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
