import { useCallback, useEffect, useRef, useState } from "react";

import { GeoJSON, useMap } from "react-leaflet";

import L from "leaflet";

import { searchPanayPlaces } from "../services/placeSearch";

const SEARCH_DELAY_MS = 700;

const MIN_QUERY_LENGTH = 2;

const LISTBOX_ID = "mapcn-search-results";

// Floating place search for the location picker. Typing flies the map to the best match
// (province, city or barangay); the dropdown lets the owner pick another match.
// Render it inside a <MapContainer>.
function PlaceSearchControl() {
    const map = useMap();

    const rootRef = useRef(null);

    // Set when the input text is changed programmatically, so it does not trigger a search.
    const skipSearchRef = useRef(false);

    const [query, setQuery] = useState("");
    const [results, setResults] = useState([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [approximate, setApproximate] = useState(false);
    const [selected, setSelected] = useState(null);

    // Clicks and scrolling on the search box must not pan or zoom the map underneath.
    useEffect(() => {
        const element = rootRef.current;

        if (element) {
            L.DomEvent.disableClickPropagation(element);
            L.DomEvent.disableScrollPropagation(element);
        }
    }, []);

    const flyToPlace = useCallback(
        (place) => {
            setSelected(place);

            if (place.isPoint) {
                map.flyTo(place.center, 17, {
                    duration: 1.4,
                    easeLinearity: 0.25
                });

                return;
            }

            map.flyToBounds(place.bounds, {
                paddingTopLeft: [40, 84],
                paddingBottomRight: [40, 40],
                maxZoom: 17,
                duration: 1.6,
                easeLinearity: 0.25
            });
        },
        [map]
    );

    useEffect(() => {
        if (skipSearchRef.current) {
            skipSearchRef.current = false;
            return undefined;
        }

        const text = query.trim();

        if (text.length < MIN_QUERY_LENGTH) {
            return undefined;
        }

        const controller = new AbortController();

        const timer = setTimeout(async () => {
            setLoading(true);
            setMessage("");

            try {
                const { results: found, approximate: isApproximate } =
                    await searchPanayPlaces(text, controller.signal);

                setResults(found);
                setApproximate(isApproximate);
                setActiveIndex(0);
                setOpen(true);

                if (found.length > 0) {
                    flyToPlace(found[0]);
                } else {
                    setMessage("No places found in Panay.");
                }
            } catch (error) {
                if (error.name !== "AbortError") {
                    setResults([]);
                    setOpen(true);
                    setMessage("Search is unavailable right now. Please try again.");
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, SEARCH_DELAY_MS);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, flyToPlace]);

    const reset = () => {
        skipSearchRef.current = false;

        setQuery("");
        setResults([]);
        setMessage("");
        setLoading(false);
        setOpen(false);
        setSelected(null);
    };

    const handleChange = (event) => {
        const value = event.target.value;

        setQuery(value);
        setMessage("");

        if (value.trim().length < MIN_QUERY_LENGTH) {
            setResults([]);
            setLoading(false);
            setOpen(false);
            setSelected(null);
        }
    };

    const choosePlace = (place) => {
        if (place.name !== query) {
            skipSearchRef.current = true;
        }

        setQuery(place.name);
        setOpen(false);
        flyToPlace(place);
    };

    const handleKeyDown = (event) => {
        if (event.key === "ArrowDown" && results.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index + 1) % results.length);
        } else if (event.key === "ArrowUp" && results.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex(
                (index) => (index - 1 + results.length) % results.length
            );
        } else if (event.key === "Enter") {
            event.preventDefault();

            if (open && results[activeIndex]) {
                choosePlace(results[activeIndex]);
            }
        } else if (event.key === "Escape") {
            setOpen(false);
        }
    };

    const showList = open && (results.length > 0 || message);

    return (
        <>
            <div
                ref={rootRef}
                className="mapcn-search"
                role="search"
            >
                <div className="mapcn-search-box">
                    <svg
                        className="mapcn-search-icon"
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="11" cy="11" r="7" />
                        <path d="m20 20-3.5-3.5" />
                    </svg>

                    <input
                        type="text"
                        value={query}
                        placeholder="Search barangay, city or province in Panay"
                        autoComplete="off"
                        spellCheck={false}
                        role="combobox"
                        aria-label="Search places in Panay"
                        aria-expanded={Boolean(showList)}
                        aria-controls={LISTBOX_ID}
                        aria-autocomplete="list"
                        aria-activedescendant={
                            showList && results[activeIndex]
                                ? `${LISTBOX_ID}-${activeIndex}`
                                : undefined
                        }
                        onChange={handleChange}
                        onKeyDown={handleKeyDown}
                        onFocus={() => {
                            // Typing in the box must not pan or zoom the map with the keyboard.
                            map.keyboard.disable();
                            setOpen(results.length > 0 || Boolean(message));
                        }}
                        onBlur={() => {
                            map.keyboard.enable();
                            setOpen(false);
                        }}
                    />

                    {loading && (
                        <span
                            className="mapcn-search-spinner"
                            aria-hidden="true"
                        />
                    )}

                    {query && (
                        <button
                            type="button"
                            className="mapcn-search-clear"
                            aria-label="Clear search"
                            onClick={reset}
                        >
                            ×
                        </button>
                    )}
                </div>

                {showList && (
                    <ul
                        id={LISTBOX_ID}
                        className="mapcn-search-results"
                        role="listbox"
                    >
                        {approximate && results.length > 0 && (
                            <li className="mapcn-search-note" role="presentation">
                                No exact match. Showing the closest area.
                            </li>
                        )}

                        {results.map((place, index) => (
                            <li
                                key={place.id}
                                id={`${LISTBOX_ID}-${index}`}
                                role="option"
                                aria-selected={index === activeIndex}
                                className={
                                    index === activeIndex
                                        ? "mapcn-search-option active"
                                        : "mapcn-search-option"
                                }
                                // mousedown keeps the input focused so the click is not lost to blur
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                    choosePlace(place);
                                }}
                                onMouseEnter={() => setActiveIndex(index)}
                            >
                                <span className="mapcn-search-name">
                                    <strong>{place.name}</strong>
                                    <em>{place.kind}</em>
                                </span>

                                {place.subtitle && (
                                    <small>{place.subtitle}</small>
                                )}
                            </li>
                        ))}

                        {results.length === 0 && message && (
                            <li className="mapcn-search-empty">{message}</li>
                        )}
                    </ul>
                )}
            </div>

            {selected?.geometry && (
                <GeoJSON
                    key={selected.id}
                    data={selected.geometry}
                    interactive={false}
                    style={{
                        color: "#0e7c66",
                        weight: 2,
                        dashArray: "6 6",
                        fillColor: "#0e7c66",
                        fillOpacity: 0.1
                    }}
                />
            )}
        </>
    );
}

export default PlaceSearchControl;
