// Panay Island coverage check. The coastlines are in panayIslands.json, a copy of
// frontend/src/services/panayIslands.json (OpenStreetMap contributors, ODbL).

const { islands } = require("./panayIslands.json");

const PANAY_RINGS = islands.map((island) => island.ring);

const PANAY_ONLY_MESSAGE =
    "This platform only covers Panay Island. The facility location must be on Panay.";

// Pins slightly offshore (beaches, piers, simplified coastline) are still accepted.
const COAST_TOLERANCE_KM = 2;

const KM_PER_DEGREE = 111.32;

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

const isWithinPanay = (latitude, longitude) => {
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

module.exports = {
    PANAY_RINGS,
    PANAY_ONLY_MESSAGE,
    isWithinPanay
};
