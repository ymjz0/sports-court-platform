import { useEffect } from "react";

import { Polygon, TileLayer, ZoomControl, useMap } from "react-leaflet";

import L from "leaflet";

import {
    MAP_TILES,
    PANAY_COASTLINES,
    PANAY_MASK_POSITIONS,
    PANAY_VIEW_BOUNDS,
    PANAY_VIEW_PADDING
} from "../services/panay";

import "./panayMap.css";

// "Focus on Panay" button that flies back to the whole-island view.
function ResetViewControl() {
    const map = useMap();

    useEffect(() => {
        const control = L.control({ position: "bottomright" });

        control.onAdd = () => {
            const container = L.DomUtil.create(
                "div",
                "leaflet-bar mapcn-reset"
            );

            const button = L.DomUtil.create("a", "", container);

            button.href = "#";
            button.setAttribute("role", "button");
            button.title = "Focus on Panay";
            button.setAttribute("aria-label", "Focus on Panay");
            button.innerHTML =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>';

            L.DomEvent.disableClickPropagation(container);

            L.DomEvent.on(button, "click", (event) => {
                L.DomEvent.preventDefault(event);

                map.flyToBounds(PANAY_VIEW_BOUNDS, {
                    padding: PANAY_VIEW_PADDING,
                    duration: 0.8
                });
            });

            return container;
        };

        control.addTo(map);

        return () => {
            control.remove();
        };
    }, [map]);

    return null;
}

// Basemap + controls shared by every map. Place inside a <MapContainer>.
function PanayMapLayers() {
    return (
        <>
            <TileLayer
                attribution={MAP_TILES.attribution}
                url={MAP_TILES.url}
                maxZoom={MAP_TILES.maxZoom}
            />

            {/* Dim everything outside Panay so the island stands out */}
            <Polygon
                positions={PANAY_MASK_POSITIONS}
                interactive={false}
                pathOptions={{
                    stroke: false,
                    fillColor: "#0c1a16",
                    fillOpacity: 0.68
                }}
            />

            {/* Coastline highlight */}
            <Polygon
                positions={PANAY_COASTLINES}
                interactive={false}
                pathOptions={{
                    color: "#0e7c66",
                    weight: 2,
                    opacity: 0.95,
                    fill: false
                }}
            />

            <ZoomControl position="bottomright" />

            <ResetViewControl />
        </>
    );
}

export default PanayMapLayers;
