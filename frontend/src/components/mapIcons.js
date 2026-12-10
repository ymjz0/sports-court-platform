import L from "leaflet";

// Teardrop pin: the tip (bottom center) marks the exact coordinate.
const PIN_SVG = `
<svg class="mapcn-pin" viewBox="0 0 32 42" width="32" height="42" aria-hidden="true">
    <path class="mapcn-pin-body"
          d="M16 1C8.3 1 2 7.2 2 14.8c0 10.2 12.2 24.8 13.2 26 .4.5 1.2.5 1.6 0C17.8 39.6 30 25 30 14.8 30 7.2 23.7 1 16 1z" />
    <circle class="mapcn-pin-hole" cx="16" cy="15" r="5.5" />
</svg>`;

const createPinIcon = (variant = "") =>
    L.divIcon({
        className: `mapcn-marker${variant ? ` mapcn-marker--${variant}` : ""}`,
        html: PIN_SVG,
        iconSize: [32, 42],
        iconAnchor: [16, 42],
        popupAnchor: [0, -38]
    });

export const mapMarkerIcon = createPinIcon();

const statusIcons = {
    active: mapMarkerIcon,
    pending: createPinIcon("pending"),
    inactive: createPinIcon("inactive")
};

// Lime for active facilities, amber for pending, red for everything else.
export const getStatusMarkerIcon = (status) =>
    statusIcons[status] || statusIcons.inactive;
