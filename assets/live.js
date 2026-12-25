import { baseMap } from './map';

const STEP = 10; // seconds between two computed positions

export default function live() {
    const source = document.getElementById('live-data');
    if (!source) return;
    const { track, now, icon } = JSON.parse(source.textContent);
    const loaded = performance.now();
    const lang = document.documentElement.lang;

    // Unwrapped longitudes: the line and the station cross the 180° meridian without a jump
    let shift = 0;
    const path = track.map(({ lat, lon }, i) => {
        if (i) {
            const jump = lon - track[i - 1].lon;
            if (jump > 180) shift -= 360;
            if (jump < -180) shift += 360;
        }
        return [lat, lon + shift];
    });

    const position = () => {
        const exact = now + (performance.now() - loaded) / 1000 / STEP;
        const i = Math.floor(exact);
        if (i + 1 >= path.length) return null;
        const t = exact - i;
        const between = (a, b) => a + (b - a) * t;
        return {
            point: [between(path[i][0], path[i + 1][0]), between(path[i][1], path[i + 1][1])],
            alt: between(track[i].alt, track[i + 1].alt),
            speed: between(track[i].velo, track[i + 1].velo) * 3600,
        };
    };

    const node = document.getElementById('live-map');
    const first = position();
    const map = baseMap(node, { scrollWheelZoom: false }).setView(first.point, node.clientWidth < 700 ? 2 : 3);
    // The shaded night half, repeated so it also covers the neighbouring copies of the world
    L.terminator({ fillOpacity: 0.16, stroke: false, longitudeRange: 1080 }).addTo(map);

    // One point a minute: Leaflet rounds to whole pixels, closer points make the line shiver
    [-360, 0, 360].forEach((offset) => {
        const moved = (from, to) => path.slice(from, to).filter((_, i) => i % 6 === 0).map(([lat, lon]) => [lat, lon + offset]);
        L.polyline(moved(0, now + 1), { className: 'map-track', weight: 2, opacity: 0.7, dashArray: '2 7', smoothFactor: 0.3, interactive: false }).addTo(map);
        L.polyline(moved(now), { className: 'map-track', weight: 2, smoothFactor: 0.3, interactive: false }).addTo(map);
    });
    const marker = L.marker(first.point, { icon: L.icon({ iconUrl: icon, iconSize: [90, 36], iconAnchor: [45, 18] }), interactive: false, keyboard: false }).addTo(map);

    let following = true;
    const follow = document.getElementById('live-follow');
    map.on('dragstart', () => { following = false; follow.hidden = false; });
    follow.addEventListener('click', () => {
        following = true;
        follow.hidden = true;
        map.panTo(marker.getLatLng());
    });

    const write = (id, text) => { document.getElementById(id).textContent = text; };
    const degrees = (value, positive, negative) => `${Math.abs(value).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}° ${value >= 0 ? positive : negative}`;
    const update = () => {
        const current = position();
        if (!current) { window.location.reload(); return; }
        const [lat, lon] = current.point;
        marker.setLatLng(current.point);
        if (following) map.panTo(current.point, { animate: false });
        write('live-lat', degrees(lat, 'N', 'S'));
        write('live-lon', degrees(((lon % 360) + 540) % 360 - 180, 'E', lang === 'fr' ? 'O' : 'W'));
        write('live-alt', `${Math.round(current.alt)} km`);
        write('live-speed', `${(Math.round(current.speed / 10) * 10).toLocaleString(lang)} km/h`);
    };
    update();
    setInterval(update, 1000);
}
