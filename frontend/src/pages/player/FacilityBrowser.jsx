import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    CircleMarker,
    MapContainer,
    Marker,
    useMap,
    useMapEvents
} from "react-leaflet";

import "leaflet/dist/leaflet.css";

import {
    getFacilities,
    getCourtsByFacility,
    getOperatingHours,
    getSports
} from "../../services/api";

import { useAuth } from "../../context/AuthContext";

import PanayMapLayers from "../../components/PanayMapLayers";
import { mapMarkerIcon } from "../../components/mapIcons";
import { formatTime12 } from "../../utils/time";

import "./FacilityBrowser.css";

import {
    PANAY_MAP_PROPS,
    PANAY_VIEW_BOUNDS,
    PANAY_VIEW_PADDING,
    isWithinPanay
} from "../../services/panay";

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const toRadians = (degrees) => (degrees * Math.PI) / 180;

const distanceKm = (from, to) => {
    const earthRadiusKm = 6371;
    const dLat = toRadians(to.lat - from.lat);
    const dLng = toRadians(to.lng - from.lng);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(from.lat)) *
            Math.cos(toRadians(to.lat)) *
            Math.sin(dLng / 2) ** 2;

    return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatDistance = (km) =>
    km < 1 ? `${Math.round(km * 1000)} m away` : `${km.toFixed(1)} km away`;

const toMinutes = (time) => {
    const [hour, minute] = String(time || "").split(":");
    return Number(hour) * 60 + Number(minute || 0);
};

const getTodayHours = (hours) => {
    if (!Array.isArray(hours) || hours.length === 0) {
        return null;
    }

    const today = hours.find(
        (entry) => Number(entry.day_of_week) === new Date().getDay()
    );

    if (!today || today.status !== "open") {
        return { label: "Closed today", isOpen: false };
    }

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    return {
        label: `${formatTime12(today.open_time)} – ${formatTime12(today.close_time)}`,
        isOpen:
            nowMinutes >= toMinutes(today.open_time) &&
            nowMinutes < toMinutes(today.close_time)
    };
};

const firstSport = (facility) =>
    (facility.sport_names || "").split(",")[0]?.trim() || "Sports";

const formatRating = (facility) =>
    Number(facility.review_count) > 0
        ? `★ ${Number(facility.average_rating).toFixed(1)} (${facility.review_count} ${
              Number(facility.review_count) === 1 ? "review" : "reviews"
          })`
        : "No reviews yet";

const formatCourts = (count) =>
    `${Number(count) || 0} ${Number(count) === 1 ? "court" : "courts"}`;

/* ------------------------------------------------------------------ */
/* icons                                                               */
/* ------------------------------------------------------------------ */

function Icon({ children, size = 16 }) {
    return (
        <svg
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {children}
        </svg>
    );
}

const SearchIcon = () => (
    <Icon>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
    </Icon>
);

const FilterIcon = () => (
    <Icon>
        <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
        <circle cx="16" cy="6" r="2" />
        <circle cx="10" cy="12" r="2" />
        <circle cx="18" cy="18" r="2" />
    </Icon>
);

const PinIcon = () => (
    <Icon>
        <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
        <circle cx="12" cy="10" r="2.5" />
    </Icon>
);

const ClockIcon = () => (
    <Icon>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
    </Icon>
);

const ArrowIcon = () => (
    <Icon size={14}>
        <path d="M7 17 17 7M8 7h9v9" />
    </Icon>
);

const CloseIcon = () => (
    <Icon size={14}>
        <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
);

const CheckIcon = () => (
    <Icon size={12}>
        <path d="m5 12 5 5 9-10" />
    </Icon>
);

function CourtArt() {
    return (
        <svg
            className="fb-card-art-court"
            viewBox="0 0 320 140"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
        >
            <g fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="20" y="14" width="280" height="112" rx="4" />
                <path d="M160 14v112" />
                <circle cx="160" cy="70" r="22" />
                <rect x="20" y="44" width="52" height="52" />
                <rect x="248" y="44" width="52" height="52" />
                <path d="M72 52a18 18 0 0 1 0 36" />
                <path d="M248 52a18 18 0 0 0 0 36" />
            </g>
        </svg>
    );
}

/* ------------------------------------------------------------------ */
/* map helpers (rendered inside <MapContainer>)                        */
/* ------------------------------------------------------------------ */

function MapBoundsTracker({ boundsRef }) {
    const map = useMapEvents({
        moveend: () => {
            boundsRef.current = map.getBounds();
        }
    });

    useEffect(() => {
        boundsRef.current = map.getBounds();
    }, [map, boundsRef]);

    return null;
}

const FOCUS_ZOOM = 16;

// Starts on the whole-island view (same framing as the "Focus on Panay"
// button) and remembers it as the view to return to.
function StartView({ homeRef }) {
    const map = useMap();

    useEffect(() => {
        map.fitBounds(PANAY_VIEW_BOUNDS, {
            padding: PANAY_VIEW_PADDING,
            animate: false
        });

        homeRef.current = {
            center: map.getCenter(),
            zoom: map.getZoom()
        };
    }, [map, homeRef]);

    return null;
}

// focus  -> zoom in on a facility
// locate -> zoom to the visitor; that becomes the view to return to
// home   -> zoom back out to the remembered view
function MapViewController({ command, homeRef }) {
    const map = useMap();

    useEffect(() => {
        if (!command) {
            return;
        }

        if (command.type === "focus") {
            map.flyTo([command.lat, command.lng], FOCUS_ZOOM, {
                duration: 0.7
            });
        } else if (command.type === "locate") {
            homeRef.current = {
                center: [command.lat, command.lng],
                zoom: command.zoom
            };
            map.flyTo([command.lat, command.lng], command.zoom, {
                duration: 0.7
            });
        } else if (homeRef.current) {
            map.flyTo(homeRef.current.center, homeRef.current.zoom, {
                duration: 0.7
            });
        }
    }, [command, homeRef, map]);

    return null;
}

/* ------------------------------------------------------------------ */
/* page                                                                */
/* ------------------------------------------------------------------ */

function FacilityBrowser() {
    const navigate = useNavigate();
    const { user } = useAuth();

    const [facilities, setFacilities] = useState([]);
    const [sports, setSports] = useState([]);
    const [sportId, setSportId] = useState("");
    const [search, setSearch] = useState("");
    const [showFilters, setShowFilters] = useState(false);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [selectedId, setSelectedId] = useState(null);
    const [viewCommand, setViewCommand] = useState(null);
    const homeRef = useRef(null);
    const [hoursByFacility, setHoursByFacility] = useState({});
    const [courtsByFacility, setCourtsByFacility] = useState({});

    const [searchArea, setSearchArea] = useState(null);
    const boundsRef = useRef(null);

    const [userLocation, setUserLocation] = useState(null);
    const [sortMode, setSortMode] = useState("name");
    const [locationNote, setLocationNote] = useState("");

    useEffect(() => {
        let mounted = true;

        getSports()
            .then((response) => {
                if (mounted) {
                    setSports(response.data?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        let mounted = true;

        const loadFacilities = async () => {
            try {
                setError("");

                const response = await getFacilities(sportId || undefined);

                if (mounted) {
                    setFacilities(response.data?.data || []);
                }
            } catch (requestError) {
                console.error("Load facilities error:", requestError);

                if (mounted) {
                    setError(
                        requestError.response?.data?.message ||
                            "Unable to load facilities."
                    );
                }
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        };

        loadFacilities();

        return () => {
            mounted = false;
        };
    }, [sportId]);

    const validFacilities = useMemo(
        () =>
            facilities.filter((facility) =>
                isWithinPanay(facility.latitude, facility.longitude)
            ),
        [facilities]
    );

    const matchingFacilities = useMemo(() => {
        const term = search.trim().toLowerCase();

        if (!term) {
            return validFacilities;
        }

        return validFacilities.filter((facility) =>
            [
                facility.name,
                facility.address,
                facility.city,
                facility.sport_names
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(term)
        );
    }, [validFacilities, search]);

    const listedFacilities = useMemo(() => {
        let list = matchingFacilities.map((facility) => ({
            ...facility,
            distance: userLocation
                ? distanceKm(userLocation, {
                      lat: Number(facility.latitude),
                      lng: Number(facility.longitude)
                  })
                : null
        }));

        if (searchArea) {
            list = list.filter((facility) =>
                searchArea.contains([
                    Number(facility.latitude),
                    Number(facility.longitude)
                ])
            );
        }

        if (sortMode === "nearest" && userLocation) {
            list.sort((a, b) => a.distance - b.distance);
        }

        return list;
    }, [matchingFacilities, searchArea, sortMode, userLocation]);

    const selectedFacility =
        listedFacilities.find((facility) => facility.id === selectedId) ||
        matchingFacilities.find((facility) => facility.id === selectedId) ||
        null;

    const selectedDistance =
        selectedFacility && userLocation
            ? distanceKm(userLocation, {
                  lat: Number(selectedFacility.latitude),
                  lng: Number(selectedFacility.longitude)
              })
            : null;

    useEffect(() => {
        if (!selectedId || hoursByFacility[selectedId] !== undefined) {
            return undefined;
        }

        let mounted = true;

        getOperatingHours(selectedId)
            .then((response) => {
                if (mounted) {
                    setHoursByFacility((current) => ({
                        ...current,
                        [selectedId]: response.data?.data || []
                    }));
                }
            })
            .catch(() => {
                if (mounted) {
                    setHoursByFacility((current) => ({
                        ...current,
                        [selectedId]: []
                    }));
                }
            });

        return () => {
            mounted = false;
        };
    }, [selectedId, hoursByFacility]);

    useEffect(() => {
        if (!selectedId || courtsByFacility[selectedId] !== undefined) {
            return undefined;
        }

        let mounted = true;

        getCourtsByFacility(selectedId)
            .then((response) => {
                if (mounted) {
                    setCourtsByFacility((current) => ({
                        ...current,
                        [selectedId]: response.data?.data || []
                    }));
                }
            })
            .catch(() => {
                if (mounted) {
                    setCourtsByFacility((current) => ({
                        ...current,
                        [selectedId]: []
                    }));
                }
            });

        return () => {
            mounted = false;
        };
    }, [selectedId, courtsByFacility]);

    const selectedCourts = selectedFacility
        ? courtsByFacility[selectedFacility.id]
        : undefined;

    const todayHours = selectedFacility
        ? getTodayHours(hoursByFacility[selectedFacility.id])
        : null;

    const zoomHome = () => setViewCommand({ type: "home", key: Date.now() });

    // First click zooms in on the facility; clicking it again zooms back out.
    const toggleFacility = (facility) => {
        if (facility.id === selectedId) {
            setSelectedId(null);
            zoomHome();
            return;
        }

        setSelectedId(facility.id);
        setViewCommand({
            type: "focus",
            lat: Number(facility.latitude),
            lng: Number(facility.longitude),
            key: Date.now()
        });
    };

    const clearSelection = () => {
        setSelectedId(null);
        zoomHome();
    };

    const handleViewFacility = (facilityId) => {
        navigate(`/facilities/${facilityId}`);
    };

    const locateUser = useCallback(({ silent = false, known = null } = {}) => {
        const showLocation = (location) => {
            setUserLocation(location);
            setSortMode("nearest");

            if (isWithinPanay(location.lat, location.lng)) {
                setLocationNote("");
                setSelectedId(null);
                setViewCommand({
                    type: "locate",
                    ...location,
                    zoom: 14,
                    key: `me-${Date.now()}`
                });
            } else {
                setLocationNote(
                    "You're outside Panay, so the whole island is shown."
                );
            }
        };

        if (known) {
            showLocation(known);
            return;
        }

        if (!navigator.geolocation) {
            if (!silent) {
                setLocationNote("Location is not supported by this browser.");
            }
            return;
        }

        if (!silent) {
            setLocationNote("Finding your location…");
        }

        navigator.geolocation.getCurrentPosition(
            (position) =>
                showLocation({
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                }),
            (positionError) => {
                if (!silent) {
                    setLocationNote(
                        positionError.code === 1
                            ? "Location access is blocked. Allow it in your browser's site settings, then try again."
                            : "We couldn't find your location. Please try again."
                    );
                }
            },
            {
                timeout: silent ? 10000 : 15000,
                maximumAge: silent ? 60000 : 30000,
                enableHighAccuracy: !silent
            }
        );
    }, []);

    useEffect(() => {
        locateUser({ silent: true });
    }, [locateUser]);

    useEffect(() => {
        if (!locationNote || locationNote.startsWith("Finding")) {
            return undefined;
        }

        const timer = window.setTimeout(() => setLocationNote(""), 8000);

        return () => window.clearTimeout(timer);
    }, [locationNote]);

    const handleSortToggle = () => {
        if (sortMode === "nearest") {
            setSortMode("name");
            return;
        }

        if (userLocation) {
            setSortMode("nearest");
            return;
        }

        locateUser();
    };

    const handleSearchArea = () => {
        if (boundsRef.current) {
            setSearchArea(boundsRef.current);
        }
    };

    const header = (
        <header className="fb-topbar">
            <button
                type="button"
                className="fb-brand"
                onClick={() => navigate("/facilities")}
            >
                <span className="fb-brand-mark">SC</span>
                <span className="fb-brand-name">SportsCourt</span>
            </button>

            <div className="fb-topbar-actions">
                {user?.role === "player" ? (
                    <button
                        type="button"
                        className="fb-btn fb-btn-primary"
                        onClick={() => navigate("/player")}
                    >
                        My Dashboard
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className="fb-btn fb-btn-outline"
                            onClick={() => navigate("/login")}
                        >
                            Login
                        </button>
                        <button
                            type="button"
                            className="fb-btn fb-btn-outline"
                            onClick={() => navigate("/register")}
                        >
                            Register
                        </button>
                    </>
                )}
            </div>
        </header>
    );

    if (loading) {
        return (
            <div className="fb-page">
                {header}
                <div className="fb-state">Loading facilities...</div>
            </div>
        );
    }

    return (
        <div className="fb-page">
            {header}

            <section className="fb-hero">
                <div>
                    <span className="fb-eyebrow">
                        LESS SEARCHING. MORE PLAYING.
                    </span>
                    <h1>Your next game starts here.</h1>
                    <p>
                        Discover registered sports facilities. Find your court,
                        bring your team.
                    </p>
                </div>

                <div className="fb-hero-location">
                    <span>
                        <PinIcon /> Panay Island, PH
                    </span>
                    <small>A little closer to your next match.</small>
                </div>
            </section>

            <div className="fb-search-row">
                <label className="fb-search">
                    <SearchIcon />
                    <input
                        type="search"
                        placeholder="Search a facility or neighborhood"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        aria-label="Search facilities"
                    />
                </label>

                <button
                    type="button"
                    className={`fb-btn fb-btn-outline fb-filter-btn${showFilters || sportId ? " active" : ""}`}
                    onClick={() => setShowFilters((current) => !current)}
                    aria-expanded={showFilters}
                >
                    <FilterIcon /> Filters
                    {sportId && <b className="fb-filter-dot" />}
                </button>
            </div>

            {showFilters && (
                <div className="fb-filters">
                    <span>Sport</span>
                    <button
                        type="button"
                        className={`fb-chip${sportId === "" ? " active" : ""}`}
                        onClick={() => setSportId("")}
                    >
                        All
                    </button>
                    {sports.map((sport) => (
                        <button
                            type="button"
                            key={sport.id}
                            className={`fb-chip${String(sportId) === String(sport.id) ? " active" : ""}`}
                            onClick={() => setSportId(String(sport.id))}
                        >
                            {sport.name}
                        </button>
                    ))}
                </div>
            )}

            {error && <div className="fb-error">{error}</div>}

            <section className="fb-panel">
                <aside className="fb-sidebar">
                    <div className="fb-sidebar-head">
                        <div>
                            <h2>Courts near you</h2>
                            <p>
                                {matchingFacilities.length} registered{" "}
                                {matchingFacilities.length === 1
                                    ? "facility"
                                    : "facilities"}
                            </p>
                        </div>

                        <button
                            type="button"
                            className="fb-sort"
                            onClick={handleSortToggle}
                        >
                            {sortMode === "nearest"
                                ? "Nearest first ↓"
                                : "A–Z ↓"}
                        </button>
                    </div>

                    <div className="fb-list">
                        {listedFacilities.length === 0 ? (
                            <div className="fb-list-empty">
                                <strong>No facilities found</strong>
                                <span>
                                    {searchArea
                                        ? "Nothing in this part of the map. Move the map or show all."
                                        : "Try a different search or filter."}
                                </span>
                            </div>
                        ) : (
                            listedFacilities.map((facility) => (
                                <article
                                    key={facility.id}
                                    className={`fb-item${facility.id === selectedId ? " selected" : ""}`}
                                >
                                    <button
                                        type="button"
                                        className="fb-item-main"
                                        onClick={() => toggleFacility(facility)}
                                    >
                                        <span className="fb-item-top">
                                            <span className="fb-item-sport">
                                                {firstSport(facility).toUpperCase()}
                                            </span>
                                            {facility.distance !== null && (
                                                <span className="fb-item-distance">
                                                    {formatDistance(facility.distance)}
                                                </span>
                                            )}
                                        </span>
                                        <strong>{facility.name}</strong>
                                        <span className="fb-item-address">
                                            {[facility.address, facility.city]
                                                .filter(Boolean)
                                                .join(", ")}
                                        </span>
                                        <span className="fb-item-meta">
                                            {formatRating(facility)} ·{" "}
                                            {formatCourts(facility.court_count)}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        className="fb-item-link"
                                        onClick={() => handleViewFacility(facility.id)}
                                    >
                                        {facility.id === selectedId
                                            ? "Viewing details"
                                            : "View details"}{" "}
                                        <ArrowIcon />
                                    </button>
                                </article>
                            ))
                        )}
                    </div>

                    <div className="fb-sidebar-foot">
                        <span>
                            Showing {listedFacilities.length} of{" "}
                            {matchingFacilities.length} facilities
                            {searchArea ? " in this area" : ""}
                        </span>
                        {searchArea ? (
                            <button
                                type="button"
                                className="fb-link"
                                onClick={() => setSearchArea(null)}
                            >
                                Show all facilities
                            </button>
                        ) : (
                            <span>Move the map to explore more</span>
                        )}
                    </div>
                </aside>

                <div className="fb-map-wrap">
                    <MapContainer
                        {...PANAY_MAP_PROPS}
                        scrollWheelZoom={true}
                        className="fb-map mapcn-map"
                    >
                        <PanayMapLayers />
                        <MapBoundsTracker boundsRef={boundsRef} />
                        <StartView homeRef={homeRef} />
                        <MapViewController
                            command={viewCommand}
                            homeRef={homeRef}
                        />

                        {matchingFacilities.map((facility) => (
                            <Marker
                                key={facility.id}
                                icon={mapMarkerIcon}
                                zIndexOffset={
                                    facility.id === selectedId ? 1000 : 0
                                }
                                position={[
                                    Number(facility.latitude),
                                    Number(facility.longitude)
                                ]}
                                eventHandlers={{
                                    click: () => toggleFacility(facility)
                                }}
                            />
                        ))}

                        {userLocation && (
                            <CircleMarker
                                center={[userLocation.lat, userLocation.lng]}
                                radius={7}
                                pathOptions={{
                                    color: "#ffffff",
                                    weight: 2,
                                    fillColor: "#38bdf8",
                                    fillOpacity: 1
                                }}
                            />
                        )}
                    </MapContainer>

                    <div className="fb-overlay">
                        <div className="fb-overlay-top">
                            <div className="fb-chip-card">
                                <span className="fb-dot" />
                                Registered facilities
                                <strong>{matchingFacilities.length}</strong>
                            </div>

                            <button
                                type="button"
                                className="fb-search-area"
                                onClick={handleSearchArea}
                            >
                                Search this area
                            </button>

                            <button
                                type="button"
                                className="fb-locate"
                                onClick={() => locateUser({ known: userLocation })}
                                title="Zoom to my location"
                            >
                                ◎ My location
                            </button>
                        </div>

                        {locationNote && (
                            <p className="fb-locate-note" role="status">
                                {locationNote}
                            </p>
                        )}

                        {selectedFacility && (
                            <aside className="fb-card" aria-label="Facility preview">
                                <div className="fb-card-art">
                                    <CourtArt />
                                    <span className="fb-badge">
                                        <CheckIcon /> Registered
                                    </span>
                                    <button
                                        type="button"
                                        className="fb-card-close"
                                        aria-label="Close preview"
                                        onClick={clearSelection}
                                    >
                                        <CloseIcon />
                                    </button>
                                    <span className="fb-card-art-label">
                                        COURT PREVIEW
                                    </span>
                                </div>

                                <div className="fb-card-body">
                                    <h3>{selectedFacility.name}</h3>

                                    <p className="fb-card-address">
                                        <PinIcon />
                                        {[selectedFacility.address, selectedFacility.city]
                                            .filter(Boolean)
                                            .join(", ")}
                                        {selectedDistance !== null &&
                                            ` · ${formatDistance(selectedDistance)}`}
                                    </p>

                                    <div className="fb-card-rating">
                                        <span>{formatRating(selectedFacility)}</span>
                                        {todayHours && (
                                            <b
                                                className={
                                                    todayHours.isOpen
                                                        ? "open"
                                                        : "closed"
                                                }
                                            >
                                                {todayHours.isOpen
                                                    ? "Open now"
                                                    : "Closed"}
                                            </b>
                                        )}
                                    </div>

                                    <div className="fb-courts">
                                        <span className="fb-courts-title">
                                            COURTS
                                            {Array.isArray(selectedCourts) &&
                                                ` · ${selectedCourts.length}`}
                                        </span>

                                        {selectedCourts === undefined ? (
                                            <p className="fb-courts-note">
                                                Loading courts…
                                            </p>
                                        ) : selectedCourts.length === 0 ? (
                                            <p className="fb-courts-note">
                                                No courts available yet.
                                            </p>
                                        ) : (
                                            <ul className="fb-court-list">
                                                {selectedCourts.map((court) => (
                                                    <li
                                                        key={court.id}
                                                        className="fb-court"
                                                    >
                                                        <div className="fb-court-info">
                                                            <strong>
                                                                {court.name}
                                                            </strong>
                                                            <span>
                                                                {court.sport_name}
                                                            </span>
                                                        </div>

                                                        <div className="fb-court-price">
                                                            {Number(court.hourly_rate) > 0 ? (
                                                                <>
                                                                    <strong>
                                                                        ₱
                                                                        {Number(
                                                                            court.hourly_rate
                                                                        ).toLocaleString("en-PH", {
                                                                            maximumFractionDigits: 0
                                                                        })}
                                                                    </strong>
                                                                    <span>/ hour</span>
                                                                </>
                                                            ) : (
                                                                <span>Free</span>
                                                            )}
                                                        </div>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>

                                    {selectedFacility.description && (
                                        <p className="fb-card-desc">
                                            {selectedFacility.description}
                                        </p>
                                    )}

                                    {todayHours && (
                                        <p className="fb-card-hours">
                                            <ClockIcon /> {todayHours.label}
                                        </p>
                                    )}

                                    <div className="fb-card-foot">
                                        <button
                                            type="button"
                                            className="fb-btn fb-btn-primary"
                                            onClick={() =>
                                                handleViewFacility(selectedFacility.id)
                                            }
                                        >
                                            View full facility <ArrowIcon />
                                        </button>
                                    </div>
                                </div>
                            </aside>
                        )}

                        <div className="fb-legend">
                            {userLocation && (
                                <span>
                                    <i className="fb-legend-you" /> Your location
                                </span>
                            )}
                            <span>
                                <i className="fb-legend-pin" /> Registered facility
                            </span>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}

export default FacilityBrowser;
