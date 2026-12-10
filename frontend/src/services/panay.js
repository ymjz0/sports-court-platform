// Panay Island map settings shared by every map in the app.
// The coastlines live in panayIslands.json (also copied to backend/utils/panayIslands.json).

import islandData from "./panayIslands.json";

export const PANAY_CENTER = [11.1, 122.5];

export const PANAY_DEFAULT_ZOOM = 9;

export const PANAY_MIN_ZOOM = 7;

// View that frames the whole island, Boracay included
// (used for the initial view and the reset button).
export const PANAY_VIEW_BOUNDS = [
    [10.34, 121.8],
    [12.08, 123.21]
];

export const PANAY_VIEW_PADDING = [24, 24];

// Basemap: OpenStreetMap tiles. The mapcn-style light look is applied with CSS
// (see panayMap.css), so no paid or keyed tile provider is needed.
// To use another provider, change the url/attribution here.
export const MAP_TILES = {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
};

// Rectangle the map is allowed to pan within (Panay plus a margin so popups near the
// coast can still be panned fully into view).
export const PANAY_MAX_BOUNDS = [
    [9.7, 121.2],
    [12.8, 124.1]
];

// Real coastlines (OpenStreetMap) of Panay and Boracay as [lat, lng] rings.
export const PANAY_ISLANDS = islandData.islands;

export const PANAY_RINGS = PANAY_ISLANDS.map((island) => island.ring);

// One polygon per island, for drawing the coastline highlight.
export const PANAY_COASTLINES = PANAY_RINGS.map((ring) => [ring]);

// Large rectangle used with the island rings as holes to dim everything outside Panay.
const PANAY_MASK_OUTER = [
    [4, 116],
    [4, 129],
    [18, 129],
    [18, 116]
];

export const PANAY_MASK_POSITIONS = [PANAY_MASK_OUTER, ...PANAY_RINGS];

// Pins slightly offshore (beaches, piers, simplified coastline) are still accepted.
const COAST_TOLERANCE_KM = 2;

export const PANAY_ONLY_MESSAGE =
    "This platform only covers Panay Island. Pin a location on Panay.";

// Props that lock a react-leaflet MapContainer to Panay and frame the whole island.
// Zoom buttons are rendered by <PanayMapLayers /> so the default control is turned off.
export const PANAY_MAP_PROPS = {
    bounds: PANAY_VIEW_BOUNDS,
    boundsOptions: { padding: PANAY_VIEW_PADDING },
    minZoom: PANAY_MIN_ZOOM,
    maxBounds: PANAY_MAX_BOUNDS,
    maxBoundsViscosity: 1.0,
    zoomSnap: 0.25,
    zoomControl: false
};

// Same lock, but centered on a point (react-leaflet ignores center when bounds is set).
export const panayMapPropsAt = (center, zoom = 13) => ({
    minZoom: PANAY_MIN_ZOOM,
    maxBounds: PANAY_MAX_BOUNDS,
    maxBoundsViscosity: 1.0,
    zoomSnap: 0.25,
    zoomControl: false,
    center,
    zoom
});

// Ray-casting point-in-polygon test.
const isInsideRing = (lat, lng, ring) => {
    let inside = false;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [latI, lngI] = ring[i];
        const [latJ, lngJ] = ring[j];

        const crosses =
            (lngI > lng) !== (lngJ > lng) &&
            lat < ((latJ - latI) * (lng - lngI)) / (lngJ - lngI) + latI;

        if (crosses) {
            inside = !inside;
        }
    }

    return inside;
};

const KM_PER_DEGREE = 111.32;

// Distance in km from the point to the closest edge of the ring (flat-earth approximation).
const distanceToRingKm = (lat, lng, ring) => {
    const kmPerDegreeLng = KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
    let closest = Infinity;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const ax = (ring[j][1] - lng) * kmPerDegreeLng;
        const ay = (ring[j][0] - lat) * KM_PER_DEGREE;
        const bx = (ring[i][1] - lng) * kmPerDegreeLng;
        const by = (ring[i][0] - lat) * KM_PER_DEGREE;

        const dx = bx - ax;
        const dy = by - ay;
        const lengthSquared = dx * dx + dy * dy;

        const t = lengthSquared === 0
            ? 0
            : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared));

        closest = Math.min(closest, Math.hypot(ax + t * dx, ay + t * dy));
    }

    return closest;
};

export const isWithinPanay = (latitude, longitude) => {
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return false;
    }

    return PANAY_RINGS.some(
        (ring) =>
            isInsideRing(lat, lng, ring) ||
            distanceToRingKm(lat, lng, ring) <= COAST_TOLERANCE_KM
    );
};
