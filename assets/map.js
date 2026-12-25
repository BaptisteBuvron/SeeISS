/*
 * Leaflet is loaded from the CDN on the pages that show a map (see map_assets.html.twig).
 * The world itself is drawn from Natural Earth outlines (public domain): no tile server, no API key.
 */
export function baseMap(node, options) {
    const map = L.map(node, { attributionControl: false, minZoom: 1, maxZoom: 6, zoomSnap: 0.5, ...options });
    map.createPane('land').style.zIndex = 250;
    import(/* webpackChunkName: "world" */ './data/world.json').then(({ default: world }) => {
        // Three copies side by side, so the map goes on across the 180° meridian
        [-360, 0, 360].forEach((offset) => L.geoJSON(world, {
            pane: 'land',
            interactive: false,
            coordsToLatLng: ([lon, lat]) => L.latLng(lat, lon + offset),
            style: { className: 'map-land', weight: 0.7, fillOpacity: 1 },
        }).addTo(map));
    });
    return map;
}
