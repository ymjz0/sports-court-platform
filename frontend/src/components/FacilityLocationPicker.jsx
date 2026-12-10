import { useState } from "react";

import {
    MapContainer,
    Marker,
    Popup,
    useMapEvents
} from "react-leaflet";

import "leaflet/dist/leaflet.css";

import PanayMapLayers from "./PanayMapLayers";
import PlaceSearchControl from "./PlaceSearchControl";
import { mapMarkerIcon } from "./mapIcons";

import {
    PANAY_MAP_PROPS,
    PANAY_ONLY_MESSAGE,
    isWithinPanay,
    panayMapPropsAt
} from "../services/panay";


/*
=====================================================
MAP CLICK HANDLER
=====================================================
*/

function LocationMarker({
    position,
    onLocationSelect,
    onOutsidePanay
}) {
    useMapEvents({
        click(event) {
            const latitude =
                Number(
                    event.latlng.lat.toFixed(7)
                );

            const longitude =
                Number(
                    event.latlng.lng.toFixed(7)
                );

            if (!isWithinPanay(latitude, longitude)) {
                onOutsidePanay();
                return;
            }

            onLocationSelect({
                latitude,
                longitude
            });
        }
    });

    if (!position) {
        return null;
    }

    return (
        <Marker position={position} icon={mapMarkerIcon}>
            <Popup>
                <strong>
                    Facility Location
                </strong>

                <br />

                Latitude: {position[0]}

                <br />

                Longitude: {position[1]}
            </Popup>
        </Marker>
    );
}


/*
=====================================================
FACILITY LOCATION PICKER
=====================================================
*/

function FacilityLocationPicker({
    latitude,
    longitude,
    onLocationSelect
}) {
    const [outsideNotice, setOutsideNotice] =
        useState(false);

    const position =
        latitude !== null &&
        latitude !== undefined &&
        longitude !== null &&
        longitude !== undefined
            ? [
                Number(latitude),
                Number(longitude)
            ]
            : null;


    const handleSelect = (location) => {

        setOutsideNotice(false);

        onLocationSelect(location);
    };


    return (
        <div className="facility-location-picker">

            <div className="map-instruction">

                <div>

                    <strong>
                        Pin Facility Location
                    </strong>

                    <p>
                        Search for your province, city or barangay,
                        then click the map to place your facility's
                        exact location. This platform only covers Panay Island.
                    </p>

                </div>

                {position && (
                    <div className="selected-location">

                        <span>
                            📍 Location selected
                        </span>

                        <small>
                            {position[0]}, {position[1]}
                        </small>

                    </div>
                )}

            </div>


            <div className="facility-picker-map">

                <MapContainer
                    {...(
                        position &&
                        isWithinPanay(position[0], position[1])
                            ? panayMapPropsAt(position)
                            : PANAY_MAP_PROPS
                    )}
                    className="mapcn-map"
                    scrollWheelZoom={true}
                    style={{
                        height: "420px",
                        width: "100%"
                    }}
                >

                    <PanayMapLayers />

                    <PlaceSearchControl />

                    <LocationMarker
                        position={position}
                        onLocationSelect={
                            handleSelect
                        }
                        onOutsidePanay={() =>
                            setOutsideNotice(true)
                        }
                    />

                </MapContainer>

            </div>


            {outsideNotice && (
                <div className="map-help" role="alert">

                    {PANAY_ONLY_MESSAGE}

                </div>
            )}


            {!position && !outsideNotice && (
                <div className="map-help">

                    Click anywhere on the map to
                    pin the facility location.

                </div>
            )}

            {position && (
                <div className="map-coordinates">

                    <div>

                        <span>
                            Latitude
                        </span>

                        <strong>
                            {position[0]}
                        </strong>

                    </div>

                    <div>

                        <span>
                            Longitude
                        </span>

                        <strong>
                            {position[1]}
                        </strong>

                    </div>

                </div>
            )}

        </div>
    );
}

export default FacilityLocationPicker;