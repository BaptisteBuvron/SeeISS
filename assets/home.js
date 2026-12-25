import { drawArc, drawSky } from './sky';
import { baseMap } from './map';
import { share } from './share';
import { setUpPassage } from './passage';
import passageTest from './passageTest';
import { setUpReminders } from './reminder';

const PLACE_KEY = 'seeiss-place';

function readJson(id) {
    const node = document.getElementById(id);
    return node ? JSON.parse(node.textContent) : null;
}

/* ---- Slogan: the next one of the list at each visit ---- */

function showSlogan(slogans) {
    const node = document.getElementById('slogan');
    let turn = Math.floor(Math.random() * slogans.length);
    try {
        const last = parseInt(localStorage.getItem('seeiss-slogan'), 10);
        if (last >= 0) turn = (last + 1) % slogans.length;
        localStorage.setItem('seeiss-slogan', turn);
    } catch (e) { /* private mode: a random one */ }
    node.querySelector('.slogan-text').textContent = slogans[turn];
    node.classList.add('is-passing');
}

/* ---- Choosing a place ---- */

function goTo(place) {
    // Remembered on this device only, so the next visit opens straight on the passes
    try { localStorage.setItem(PLACE_KEY, JSON.stringify(place)); } catch (e) { /* private mode */ }
    window.location.assign(`/?${new URLSearchParams(place)}`);
}

function setUpPlace(words) {
    const form = document.getElementById('place-form');
    const input = document.getElementById('place-input');
    const submit = form.querySelector('[type=submit]');
    const locate = document.getElementById('place-locate');
    const message = document.getElementById('place-message');

    const busy = (button, text) => {
        const label = button.textContent;
        message.textContent = '';
        button.disabled = true;
        button.textContent = text;
        return (error) => {
            button.disabled = false;
            button.textContent = label;
            message.textContent = error;
        };
    };

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const query = input.value.trim();
        if (!query) { input.focus(); return; }
        const fail = busy(submit, words.searching);
        try {
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=${document.documentElement.lang}&q=${encodeURIComponent(query)}`);
            if (!response.ok) throw new Error(response.status);
            const [found] = await response.json();
            if (!found) { fail(words.notFound); input.focus(); return; }
            goTo({ city: found.display_name.split(',')[0].trim(), lat: (+found.lat).toFixed(3), lon: (+found.lon).toFixed(3) });
        } catch (e) {
            fail(words.apiError);
        }
    });

    locate.addEventListener('click', () => {
        const fail = busy(locate, words.locating);
        if (!navigator.geolocation) { fail(words.geoError); input.focus(); return; }
        navigator.geolocation.getCurrentPosition(async ({ coords }) => {
            // Three decimals (about 100 m) are more than a pass needs
            const lat = coords.latitude.toFixed(3);
            const lon = coords.longitude.toFixed(3);
            let city = `${(+lat).toFixed(2)}, ${(+lon).toFixed(2)}`;
            try {
                const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=${document.documentElement.lang}&lat=${lat}&lon=${lon}`);
                const { address = {}, name } = await response.json();
                city = address.city || address.town || address.village || address.municipality || name || city;
            } catch (e) { /* coordinates are enough to compute the passes */ }
            goTo({ city, lat, lon });
        }, () => { fail(words.geoError); input.focus(); }, { timeout: 12000, maximumAge: 600000 });
    });

    // "Change town" is offered wherever a town is named
    const dialog = document.getElementById('place-dialog');
    document.querySelectorAll('[data-change-place]').forEach((button) => button.addEventListener('click', () => {
        if (dialog) dialog.showModal();
        else form.scrollIntoView({ block: 'center' });
        input.focus({ preventScroll: true });
    }));
    // A click outside the box closes it
    if (dialog) dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
}

/* ---- Passes ---- */

const onThemeChange = (run) => document.addEventListener('themechange', run);

function countdown(node, start) {
    const format = new Intl.RelativeTimeFormat(document.documentElement.lang, { numeric: 'always' });
    const tick = () => {
        const minutes = Math.round((start * 1000 - Date.now()) / 60000);
        if (minutes < 1) { node.textContent = ''; return; }
        if (minutes < 60) node.textContent = format.format(minutes, 'minute');
        else if (minutes < 48 * 60) node.textContent = format.format(Math.round(minutes / 60), 'hour');
        else node.textContent = format.format(Math.round(minutes / 1440), 'day');
    };
    tick();
    setInterval(tick, 30000);
}

/** Where the sky sits in the hero: beside the text on a wide screen, under it on a phone. */
function heroView(hero) {
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    const wide = w >= 900;
    const u = wide ? Math.min(w * 0.145, (h - 150) / 2.05) : Math.min((w - 40) / 4, 190);
    return { w, h: h + 32, horizon: h, u, cx: wide ? w * 0.68 : w / 2, clear: wide ? w * 0.4 : 0, clearTop: wide ? 0 : h - 2 * u - 30 };
}

function setUpHero(pass, place, words) {
    const hero = document.querySelector('.hero');
    const svg = hero.querySelector('.hero-sky');
    let lastWidth = 0;
    const draw = (animate) => {
        drawSky(svg, pass, place, { ...heroView(hero), animate, words });
        lastWidth = hero.clientWidth;
    };
    draw(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    onThemeChange(() => draw(false));
    new ResizeObserver(() => { if (hero.clientWidth !== lastWidth) draw(false); }).observe(hero);
    // Fonts and wrapped text can change the height of the hero after the first drawing
    if (document.fonts) document.fonts.ready.then(() => { if (`0 0 ${hero.clientWidth} ${hero.clientHeight + 32}` !== svg.getAttribute('viewBox')) draw(false); });
}

function setUpList(passes, place, words) {
    document.querySelectorAll('.pass').forEach((row) => {
        const pass = passes[+row.dataset.index];
        drawArc(row.querySelector('.pass-arc'), pass);
        let drawn = false;
        row.addEventListener('toggle', () => {
            if (!row.open || drawn) return;
            drawn = true;
            const svg = row.querySelector('.pass-sky');
            const mapNode = row.querySelector('.pass-map');
            // Drawn at the real width of the screen, so its labels keep a readable size on a phone
            let width = 0;
            const draw = () => {
                width = svg.parentNode.clientWidth;
                const u = (width - 44) / 4;
                const horizon = Math.round(2 * u + 34);
                svg.style.height = `${horizon + 32}px`;
                mapNode.style.height = `${Math.max(220, horizon)}px`;
                drawSky(svg, pass, place, { w: width, h: horizon + 32, horizon, u, cx: width / 2, words });
            };
            draw();
            onThemeChange(draw);
            const map = baseMap(mapNode, { zoomControl: false, scrollWheelZoom: false });
            // Keep the line whole when it crosses the 180° meridian
            let shift = 0;
            const path = pass.coord.map(({ lat, lon }, i) => {
                if (i) {
                    const jump = lon - pass.coord[i - 1].lon;
                    if (jump > 180) shift -= 360;
                    if (jump < -180) shift += 360;
                }
                return [lat, lon + shift];
            });
            const line = L.polyline(path, { className: 'map-track', weight: 2.5, smoothFactor: 0.3 }).addTo(map);
            L.circleMarker([place.lat, place.lon], { className: 'map-track', radius: 5, weight: 2, fill: false }).addTo(map);
            const fit = () => map.invalidateSize(false).fitBounds(line.getBounds(), { padding: [16, 16], animate: false });
            fit();
            new ResizeObserver(() => {
                if (!row.open || svg.parentNode.clientWidth === width) return;
                draw();
                fit();
            }).observe(svg.parentNode);
        });
        row.querySelector('.pass-share').addEventListener('click', () => {
            const query = new URLSearchParams({ city: place.city, lat: place.lat, lon: place.lon });
            share({ title: row.querySelector('summary').innerText.replace(/\s+/g, ' ').trim(), url: `${window.location.origin}/?${query}#${row.id}` });
        });
    });

    const openFromHash = () => {
        const target = /^#pass-\d+$/.test(window.location.hash) && document.querySelector(window.location.hash);
        if (!target) return;
        target.open = true;
        target.scrollIntoView({ block: 'center' });
    };
    window.addEventListener('hashchange', openFromHash);
    openFromHash();
}

export default function home() {
    const data = readJson('home-data');
    if (!data) return;
    const { passes, place, words } = data;

    const testing = document.getElementById('test-panel');
    if (data.located && !testing) {
        const query = new URLSearchParams({ city: place.city, lat: place.lat, lon: place.lon });
        window.history.replaceState(null, '', `/?${query}${window.location.hash}`);
    }
    showSlogan(data.slogans);
    setUpPlace(words);
    if (!passes.length) return;
    setUpHero(passes[0], place, words);
    setUpReminders(data);
    if (testing) { passageTest(data, heroView); return; }
    // Once the pass is over, come back with the next one
    if (data.located) setUpPassage(data, { view: heroView, onEnd: () => window.location.reload() });
    setUpList(passes, place, words);
    const node = document.getElementById('countdown');
    if (node) countdown(node, passes[0].utcStart);
}
