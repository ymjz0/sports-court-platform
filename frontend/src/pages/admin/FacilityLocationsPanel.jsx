import { useEffect, useMemo, useRef, useState } from "react";

import { MapContainer, Marker, useMap } from "react-leaflet";

import "leaflet/dist/leaflet.css";

import PanayMapLayers from "../../components/PanayMapLayers";
import { getStatusMarkerIcon } from "../../components/mapIcons";

import {
    PANAY_MAP_PROPS,
    PANAY_VIEW_BOUNDS,
    PANAY_VIEW_PADDING,
    isWithinPanay
} from "../../services/panay";

const STATUS_LABELS = {
    active: "Active",
    pending: "Pending",
    rejected: "Rejected",
    inactive: "Inactive"
};

const statusTone = (status) =>
    status === "active" ? "active" : status === "pending" ? "pending" : "inactive";

const statusLabel = (status) =>
    STATUS_LABELS[status] ||
    (status ? status.charAt(0).toUpperCase() + status.slice(1) : "Unknown");

const FOCUS_ZOOM = 16;

// Starts on the whole-island view (same framing as the "Focus on Panay"
// button) and remembers it so it can be restored after zooming in.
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
        } else if (homeRef.current) {
            map.flyTo(homeRef.current.center, homeRef.current.zoom, {
                duration: 0.7
            });
        }
    }, [command, homeRef, map]);

    return null;
}

function FacilityLocationsPanel({
    facilities,
    onDeactivate,
    onReactivate,
    onViewPendingDetails,
    busyId = null
}) {
    const [search, setSearch] = useState("");
    const [selectedId, setSelectedId] = useState(null);
    const [viewCommand, setViewCommand] = useState(null);
    const homeRef = useRef(null);
    const cardRefs = useRef({});

    const mappable = useMemo(
        () =>
            facilities.filter((facility) =>
                isWithinPanay(facility.latitude, facility.longitude)
            ),
        [facilities]
    );

    const visible = useMemo(() => {
        const term = search.trim().toLowerCase();

        if (!term) {
            return mappable;
        }

        return mappable.filter((facility) =>
            [
                facility.name,
                facility.owner_name,
                facility.address,
                facility.city
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(term)
        );
    }, [mappable, search]);

    // First click zooms in on the facility; clicking it again zooms back out.
    const toggleFacility = (facility) => {
        if (facility.id === selectedId) {
            setSelectedId(null);
            setViewCommand({ type: "home", key: Date.now() });
            return;
        }

        setSelectedId(facility.id);
        setViewCommand({
            type: "focus",
            lat: Number(facility.latitude),
            lng: Number(facility.longitude),
            key: Date.now()
        });

        cardRefs.current[facility.id]?.scrollIntoView({
            block: "nearest",
            behavior: "smooth"
        });
    };

    return (
        <section className="admin-panel fl-panel">
            <aside className="fl-sidebar">
                <div className="fl-sidebar-head">
                    <h3>Facility locations</h3>
                    <p>
                        {visible.length} of {facilities.length}{" "}
                        {facilities.length === 1 ? "facility" : "facilities"}
                        {mappable.length < facilities.length &&
                            ` · ${facilities.length - mappable.length} without a valid location`}
                    </p>

                    <input
                        type="search"
                        className="fl-search"
                        placeholder="Search facility, owner or location"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        aria-label="Search facility locations"
                    />
                </div>

                <div className="fl-list">
                    {visible.length === 0 ? (
                        <div className="fl-empty">
                            <strong>No facilities found</strong>
                            <span>Try a different search.</span>
                        </div>
                    ) : (
                        visible.map((facility) => (
                            <article
                                key={facility.id}
                                ref={(node) => {
                                    cardRefs.current[facility.id] = node;
                                }}
                                className={`fl-item${facility.id === selectedId ? " selected" : ""}`}
                            >
                                <button
                                    type="button"
                                    className="fl-item-main"
                                    onClick={() => toggleFacility(facility)}
                                >
                                    <span className="fl-item-top">
                                        <span className="fl-item-owner">
                                            {facility.owner_name?.trim() || "Unknown owner"}
                                        </span>

                                        <span
                                            className={`fl-status fl-status-${statusTone(facility.status)}`}
                                        >
                                            <i /> {statusLabel(facility.status)}
                                        </span>
                                    </span>

                                    <strong>{facility.name}</strong>

                                    <span className="fl-item-location">
                                        {[facility.address, facility.city]
                                            .filter(Boolean)
                                            .join(", ")}
                                    </span>
                                </button>

                                {facility.status === "pending" && onViewPendingDetails && (
                                    <button
                                        type="button"
                                        className="fl-action fl-action-view"
                                        disabled={busyId === facility.id}
                                        onClick={() => onViewPendingDetails(facility)}
                                    >
                                        View Details
                                    </button>
                                )}

                                {facility.status === "active" && onDeactivate && (
                                    <button
                                        type="button"
                                        className="fl-action fl-action-deactivate"
                                        disabled={busyId === facility.id}
                                        onClick={() => onDeactivate(facility)}
                                    >
                                        {busyId === facility.id
                                            ? "Deactivating…"
                                            : "Deactivate"}
                                    </button>
                                )}

                                {facility.status === "inactive" && onReactivate && (
                                    <button
                                        type="button"
                                        className="fl-action fl-action-reactivate"
                                        disabled={busyId === facility.id}
                                        onClick={() => onReactivate(facility)}
                                    >
                                        {busyId === facility.id
                                            ? "Reactivating…"
                                            : "Reactivate"}
                                    </button>
                                )}
                            </article>
                        ))
                    )}
                </div>
            </aside>

            <div className="fl-map-wrap">
                <MapContainer
                    {...PANAY_MAP_PROPS}
                    scrollWheelZoom={true}
                    className="fl-map mapcn-map"
                >
                    <PanayMapLayers />
                    <StartView homeRef={homeRef} />
                    <MapViewController command={viewCommand} homeRef={homeRef} />

                    {visible.map((facility) => (
                        <Marker
                            key={facility.id}
                            icon={getStatusMarkerIcon(facility.status)}
                            zIndexOffset={facility.id === selectedId ? 1000 : 0}
                            position={[
                                Number(facility.latitude),
                                Number(facility.longitude)
                            ]}
                            eventHandlers={{
                                click: () => toggleFacility(facility)
                            }}
                        />
                    ))}
                </MapContainer>

                <div className="fl-overlay">
                    <div className="fl-chip">
                        <span className="fl-chip-dot" />
                        Facilities
                        <strong>{visible.length}</strong>
                    </div>

                    <div className="fl-legend">
                        <span>
                            <i className="fl-dot-active" /> Active
                        </span>
                        <span>
                            <i className="fl-dot-pending" /> Pending
                        </span>
                        <span>
                            <i className="fl-dot-inactive" /> Inactive / rejected
                        </span>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default FacilityLocationsPanel;
