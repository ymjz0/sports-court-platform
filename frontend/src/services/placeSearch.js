import { PANAY_VIEW_BOUNDS, isWithinPanay } from "./panay";

// Place search for the facility location picker, backed by OpenStreetMap Nominatim.
// Nominatim's usage policy allows at most 1 request per second, so requests are spaced out
// and results are cached. For heavy production traffic use a dedicated geocoding service.

const ENDPOINT = "https://nominatim.openstreetmap.org/search";

const MIN_REQUEST_GAP_MS = 1100;

const CACHE_LIMIT = 60;

const cache = new Map();

let lastRequestAt = 0;

const [[viewSouth, viewWest], [viewNorth, viewEast]] = PANAY_VIEW_BOUNDS;

const wait = (ms, signal) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);

        signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
        });
    });

const KIND_LABELS = {
    state: "Province",
    province: "Province",
    county: "Province",
    city: "City / Municipality",
    town: "City / Municipality",
    municipality: "City / Municipality",
    suburb: "Barangay / area",
    village: "Barangay / area",
    hamlet: "Barangay / area",
    quarter: "Barangay / area",
    neighbourhood: "Barangay / area",
    city_district: "Barangay / area",
    island: "Island"
};

const AREA_KINDS = new Set(Object.values(KIND_LABELS));

const toKindLabel = (item) =>
    KIND_LABELS[item.addresstype] ||
    KIND_LABELS[item.type] ||
    (item.type || item.category || "Place").replace(/_/g, " ");

// Keeps the zoom target inside the Panay frame, so a province such as Iloilo
// (whose boundary includes surrounding sea) never zooms out past the island.
const clipToPanay = (south, west, north, east) => {
    const clipped = [
        [Math.max(south, viewSouth), Math.max(west, viewWest)],
        [Math.min(north, viewNorth), Math.min(east, viewEast)]
    ];

    return clipped[0][0] < clipped[1][0] && clipped[0][1] < clipped[1][1]
        ? clipped
        : null;
};

const normalize = (item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);

    // Only places located on Panay are offered.
    if (!isWithinPanay(lat, lng)) {
        return null;
    }

    const [south, north, west, east] = item.boundingbox.map(Number);

    const isPoint = north - south < 0.0008 && east - west < 0.0008;

    const bounds = isPoint ? null : clipToPanay(south, west, north, east);

    const geometry =
        item.geojson &&
        (item.geojson.type === "Polygon" || item.geojson.type === "MultiPolygon")
            ? item.geojson
            : null;

    const parts = item.display_name.split(",").map((part) => part.trim());

    return {
        id: `${item.osm_type}${item.osm_id}`,
        name: item.name || parts[0],
        subtitle: parts
            .slice(1)
            .filter((part) => !/^\d+$/.test(part) && part !== "Philippines")
            .slice(0, 3)
            .join(", "),
        kind: toKindLabel(item),
        center: [lat, lng],
        bounds,
        isPoint: isPoint || !bounds,
        geometry
    };
};

// Areas (province, city, barangay, island) are listed before buildings, roads and shops,
// so the first match - the one the map flies to - is the area the owner is after.
const isArea = (result) => AREA_KINDS.has(result.kind);

// "Barangay Tanza, Roxas City" -> "Tanza Roxas City". Prefixes and punctuation confuse the search.
export const cleanQuery = (text) =>
    text
        .replace(/\b(?:barangay|brgy|brg|bgy)\b\.?/gi, " ")
        .replace(/[.,;]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

// The query itself first, then closer matches with the first or last word removed,
// so "Tanza Roxas City Capiz" still lands on Roxas City when Tanza is not found.
const buildCandidates = (cleaned) => {
    const words = cleaned.split(" ");

    const candidates = [cleaned];

    if (words.length >= 3) {
        candidates.push(words.slice(1).join(" "), words.slice(0, -1).join(" "));
    }

    return [...new Set(candidates)];
};

const fetchPlaces = async (text, signal) => {
    const sinceLast = Date.now() - lastRequestAt;

    if (sinceLast < MIN_REQUEST_GAP_MS) {
        await wait(MIN_REQUEST_GAP_MS - sinceLast, signal);
    }

    lastRequestAt = Date.now();

    const params = new URLSearchParams({
        q: text,
        format: "jsonv2",
        limit: "5",
        countrycodes: "ph",
        viewbox: `${viewWest},${viewNorth},${viewEast},${viewSouth}`,
        bounded: "1",
        addressdetails: "1",
        "accept-language": "en",
        polygon_geojson: "1",
        polygon_threshold: "0.002"
    });

    const url = `${ENDPOINT}?${params}`;

    let response;

    try {
        response = await fetch(url, { signal });
    } catch (error) {
        if (error.name === "AbortError") {
            throw error;
        }

        // One retry for brief network or DNS hiccups.
        await wait(900, signal);

        response = await fetch(url, { signal });
    }

    if (!response.ok) {
        throw new Error(`Place search failed (${response.status}).`);
    }

    let items;

    try {
        items = JSON.parse(await response.text());
    } catch {
        // Nominatim answers some unparseable queries with an XML error page.
        return [];
    }

    const seen = new Set();

    return items
        .map(normalize)
        .filter((result) => {
            if (!result || seen.has(result.id)) {
                return false;
            }

            seen.add(result.id);

            return true;
        })
        .sort((a, b) => Number(!isArea(a)) - Number(!isArea(b)));
};

// Returns { results, approximate }. approximate is true when no place matched the whole
// query and the results are for a shorter, closest-match version of it.
export const searchPanayPlaces = async (query, signal) => {
    const cleaned = cleanQuery(query);

    const key = cleaned.toLowerCase();

    if (cache.has(key)) {
        return cache.get(key);
    }

    let outcome = { results: [], approximate: false };

    const candidates = buildCandidates(cleaned);

    for (let index = 0; index < candidates.length; index += 1) {
        const results = await fetchPlaces(candidates[index], signal);

        if (results.length > 0) {
            outcome = { results, approximate: index > 0 };
            break;
        }
    }

    if (cache.size >= CACHE_LIMIT) {
        cache.delete(cache.keys().next().value);
    }

    cache.set(key, outcome);

    return outcome;
};
