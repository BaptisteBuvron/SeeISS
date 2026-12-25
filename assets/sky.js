/*
 * Draws a pass of the station as an observer would see it: standing up, facing
 * the middle of its path, horizon at the bottom and zenith at the top.
 * Stars, twilight colours and the position of the glow are computed for the
 * real time and place of the pass.
 */
import constellations from './data/constellations.json';
import stars from './data/stars.json';
import { moon, planets } from './planets';

const RAD = Math.PI / 180;
const NS = 'http://www.w3.org/2000/svg';
// Names shown on the chart that are written differently in French
const FRENCH = { Vega: 'Véga', Betelgeuse: 'Bételgeuse', Aldebaran: 'Aldébaran', Altair: 'Altaïr', Antares: 'Antarès', Moon: 'Lune' };
const norm = (deg) => ((deg % 360) + 360) % 360;
const delta = (a, b) => norm(a - b + 180) - 180;

/**
 * Right ascension / declination (degrees) to azimuth / elevation, for any latitude.
 * Catalogue positions are those of the year 2000: the slow drift of the axis is added.
 */
export function toHorizontal(ra2000, dec2000, days, lat, lon) {
    const years = days / 365.25;
    const ra = ra2000 + years * (0.012813 + 0.005567 * Math.sin(ra2000 * RAD) * Math.tan(dec2000 * RAD));
    const dec = dec2000 + years * 0.005567 * Math.cos(ra2000 * RAD);
    return fromEquator(ra, dec, days, lat, lon);
}

/** Same, for a position already given for the date. */
function fromEquator(ra, dec, days, lat, lon) {
    const ha = (280.46062 + 360.98564737 * days + lon - ra) * RAD;
    const d = dec * RAD;
    const p = lat * RAD;
    const el = Math.asin(Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(ha));
    const az = Math.atan2(-Math.cos(d) * Math.sin(ha), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(ha));
    return [norm(az / RAD), el / RAD];
}

export function sun(days, lat, lon) {
    const g = (357.529 + 0.98560028 * days) * RAD;
    const l = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = 23.439 * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
    return fromEquator(ra, Math.asin(Math.sin(e) * Math.sin(l)) / RAD, days, lat, lon);
}

/** Direction to face so that the path runs evenly from one side to the other. */
export function facing(track) {
    const first = track[0][0];
    const middle = norm(first + delta(track[track.length - 1][0], first) / 2);
    const top = track.reduce((a, b) => (b[1] > a[1] ? b : a));
    return Math.abs(delta(top[0], middle)) > 90 ? norm(middle + 180) : middle;
}

/** Stereographic projection: the half of the sky in front becomes a half disc of radius 2. */
function project(az, el, face) {
    const a = delta(az, face) * RAD;
    const e = el * RAD;
    const k = 2 / (1 + Math.cos(e) * Math.cos(a));
    return [k * Math.cos(e) * Math.sin(a), k * Math.sin(e)];
}

/** Catmull-Rom subdivision, so five-second samples read as one curve. */
function smooth(points, steps) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [a, b, c, d] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t
                + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
        }
    }
    out.push(points[points.length - 1]);
    return out;
}

function el(name, attrs, parent, text) {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c.join(' ')})`;

/** Colours of the sky between nightfall (sun 6° below the horizon) and full night (18°). */
function twilight(sunEl, dark) {
    const t = Math.min(1, Math.max(0, (-sunEl - 6) / 12));
    // Light theme: the same sky printed as a star atlas, ink on pale paper
    if (!dark) {
        return {
            top: 'rgb(203 218 226)',
            middle: 'rgb(221 229 232)',
            low: 'rgb(240 234 224)',
            glow: 'rgb(244 178 124)',
            glowOpacity: 0.8 - 0.4 * t,
            faintest: 3.9,
        };
    }
    return {
        top: rgb(mix([24, 49, 72], [9, 19, 31], t)),
        middle: rgb(mix([52, 88, 110], [18, 37, 54], t)),
        low: rgb(mix([126, 138, 143], [38, 64, 82], t)),
        glow: rgb(mix([238, 158, 102], [120, 112, 112], t)),
        glowOpacity: 0.85 - 0.65 * t,
        faintest: 2.6 + 1.3 * t,
    };
}

/** The Moon as the eye sees it here: its phase, and the lit side turned towards the Sun. */
function drawMoon(parent, days, place, face, at, sunAt, dim) {
    const [ra, dec, parallax] = moon(days);
    const [az, high] = fromEquator(ra, dec, days, place.lat, place.lon);
    const e = high - parallax * Math.cos(high * RAD); // seen from the ground, not from the centre of the Earth
    if (e < 1 || (Math.abs(delta(az, face)) > 105 && e < 55)) return null;
    const vector = (a, b) => [Math.cos(b * RAD) * Math.sin(a * RAD), Math.cos(b * RAD) * Math.cos(a * RAD), Math.sin(b * RAD)];
    const m = vector(az, e);
    const s = vector(...sunAt);
    const between = Math.acos(m.reduce((sum, v, i) => sum + v * s[i], 0));
    const lit = (1 - Math.cos(between)) / 2;
    const step = m.map((v, i) => v + 0.02 * (s[i] - v * Math.cos(between)));
    const [x, y] = at(az, e);
    const [tx, ty] = at(Math.atan2(step[0], step[1]) / RAD, Math.asin(step[2] / Math.hypot(...step)) / RAD);
    const r = 7;
    const bulge = Math.abs(1 - 2 * lit) * r;
    const g = el('g', { class: 'sky-moon', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.atan2(ty - y, tx - x) / RAD).toFixed(1)})`, opacity: dim(x, y) ? 0.3 : 1 }, parent);
    el('circle', { r, class: 'sky-moon-disc' }, g);
    el('path', { d: `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${bulge.toFixed(2)} ${r} 0 0 ${lit < 0.5 ? 0 : 1} 0 ${-r}Z` }, g);
    return [x, y];
}

let serial = 0;

/**
 * @param {SVGElement} svg
 * @param {object} pass one entry of the passes JSON
 * @param {{lat: number, lon: number}} place
 * @param {{w: number, h: number, cx: number, u: number, horizon: number, animate?: boolean,
 *          clear?: number, clearTop?: number, words: object}} view
 *        `time` (seconds): draw the sky of that moment instead of the middle of the pass
 *        `live`: leave the path to come as dots, and return what is needed to move the station
 *        `clear` / `clearTop`: text sits left of / above this, stars are dimmed there
 */
export function drawSky(svg, pass, place, view) {
    const { w, h, cx, u, horizon, words } = view;
    const id = `sky${serial++}`;
    const days = (view.time || pass.utcMax) / 86400 - 10957.5;
    const french = document.documentElement.lang === 'fr';
    const face = facing(pass.track);
    const [sunAz, sunEl] = sun(days, place.lat, place.lon);
    const dark = document.documentElement.classList.contains('dark');
    const colour = twilight(sunEl, dark);
    const at = (az, e) => {
        const [x, y] = project(az, e, face);
        return [cx + x * u, horizon - y * u];
    };

    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const defs = el('defs', {}, svg);
    const air = el('linearGradient', { id: `${id}a`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    [[0, colour.top], [0.55, colour.middle], [1, colour.low]].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, air));
    const glow = el('radialGradient', { id: `${id}g` }, defs);
    [[0, 1], [0.35, 0.55], [1, 0]].forEach(([o, a]) => el('stop', { offset: o, 'stop-color': colour.glow, 'stop-opacity': a }, glow));
    el('path', { d: `M0 0H${w}V${horizon}H0Z` }, el('clipPath', { id: `${id}c` }, defs));

    const sky = el('g', { 'clip-path': `url(#${id}c)` }, svg);
    el('rect', { width: w, height: horizon, fill: `url(#${id}a)` }, sky);

    // The glow sits where the sun went down (or will come up); behind you, it is only a faint band
    const side = delta(sunAz, face);
    const ahead = Math.abs(side) < 110;
    const gx = ahead ? cx + project(face + Math.max(-95, Math.min(95, side)), 0, face)[0] * u : cx;
    el('ellipse', { cx: gx, cy: horizon, rx: w * 0.62, ry: horizon * 0.42, fill: `url(#${id}g)`, opacity: colour.glowOpacity * (ahead ? 1 : 0.3) }, sky);

    // Path of the station
    const seen = [];
    const before = [];
    const after = [];
    pass.track.forEach(([az, e, visible, time]) => {
        const point = [...at(az, e), e, time];
        if (visible) seen.push(point);
        else (seen.length ? after : before).push(point);
    });
    if (before.length && seen.length) before.push(seen[0]);
    if (after.length && seen.length) after.unshift(seen[seen.length - 1]);

    // Labels first, so star names can keep clear of them
    const taken = [];
    const highest = seen.reduce((a, b) => (b[2] > a[2] ? b : a));
    const [start, end] = [seen[0], seen[seen.length - 1]];
    const toRight = end[0] >= start[0];
    const marks = [
        [start, pass.time, toRight ? 'end' : 'start', toRight ? -12 : 12, 4],
        [end, pass.dateEnd.slice(0, 5), toRight ? 'start' : 'end', toRight ? 12 : -12, 4],
    ];
    if (Math.hypot(highest[0] - start[0], highest[1] - start[1]) > 60 && Math.hypot(highest[0] - end[0], highest[1] - end[1]) > 60) {
        marks.push([highest, `${pass.maxEl}°`, 'middle', 0, -14]);
    }
    // Near the edge there is no room beside the point: write below the curve instead
    marks.forEach((mark) => {
        const [p, , , dx] = mark;
        if (p[0] + dx * 5.2 > w) mark.splice(2, 3, 'end', -6, 20);
        else if (p[0] + dx * 5.2 < 0) mark.splice(2, 3, 'start', 6, 20);
    });
    marks.forEach(([p, , , dx, dy]) => taken.push([p[0] + dx * 2.5, p[1] + dy]));
    const zenith = at(face, 90);
    taken.push(zenith);
    const isClear = (x, y, room = 70) => taken.every(([a, b]) => Math.abs(a - x) > room || Math.abs(b - y) > 20)
        && seen.every((p) => Math.abs(p[0] - x) > 36 || Math.abs(p[1] - y) > 16);

    const dim = (x, y) => x < (view.clear || 0) || y < (view.clearTop || 0);
    const place2d = ([ra, dec]) => {
        const [az, e] = toHorizontal(ra, dec, days, place.lat, place.lon);
        return [...at(az, e), e, Math.abs(delta(az, face))];
    };
    const figures = el('g', { class: 'sky-figures' }, sky);
    const names = [];
    constellations.forEach((figure) => {
        const drawn = figure.lines.map((line) => line.map(place2d));
        // Far behind the observer the projection stretches without limit
        const inView = (p) => (p[3] < 105 || p[2] > 55) && !dim(p[0], p[1]) && p[0] > 0 && p[0] < w && p[1] > 0;
        const risen = drawn.flat().filter((p) => p[2] > 0);
        // A figure is shown whole (the horizon may cut it) or not at all; on a phone, only the main ones
        if (!risen.length || !risen.every(inView) || (w < 600 && !figure.main)) return;
        let d = '';
        drawn.forEach((line) => line.slice(1).forEach((p, i) => {
            if (p[2] > 0 || line[i][2] > 0) d += `M${line[i][0].toFixed(1)} ${line[i][1].toFixed(1)}L${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        }));
        el('path', { d }, figures);
        const middle = place2d(figure.at);
        if (figure.main && inView(middle) && middle[2] > 6) names.push([figure[document.documentElement.lang] || figure.en, middle]);
    });

    const field = el('g', { class: 'sky-stars' }, sky);
    // The Moon and the planets come first: they outshine the stars, and so do their names
    const wanderer = (name, x, y, gap) => {
        if (dim(x, y) || y < 12) return;
        // Beside it, on the side that is free: the Moon and planets often meet
        const side = [1, -1].find((k) => x + k * 80 > 0 && x + k * 80 < w && isClear(x + k * 30, y, 45));
        if (!side) return;
        el('text', { x: x + side * gap, y: y + 4, 'text-anchor': side > 0 ? 'start' : 'end' }, field, name);
        taken.push([x + side * 30, y]);
    };
    const moonAt = drawMoon(field, days, place, face, at, [sunAz, sunEl], dim);
    planets(days).sort((a, b) => a[4] - b[4]).forEach(([en, fr, ra, dec, mag]) => {
        const [x, y, e, away] = place2d([ra, dec]);
        if (e < 1 || (away > 105 && e < 55) || x < 0 || x > w || y < 0 || mag > 3) return;
        el('circle', { class: 'sky-planet', cx: x.toFixed(1), cy: y.toFixed(1), r: Math.min(3.2, 2.1 - mag * 0.3).toFixed(2), opacity: dim(x, y) ? 0.3 : Math.max(0.55, Math.min(1, e / 12)).toFixed(2) }, field);
        wanderer(french ? fr : en, x, y, 8);
    });
    if (moonAt) wanderer(french ? FRENCH.Moon : 'Moon', ...moonAt, 12);

    stars.forEach(([ra, dec, mag, name]) => {
        const [az, e] = toHorizontal(ra, dec, days, place.lat, place.lon);
        if (e < 1) return;
        const [x, y] = at(az, e);
        if (x < 0 || x > w || y < 0) return;
        const behindText = dim(x, y);
        const haze = Math.min(1, e / 18) * (behindText ? 0.35 : 1);
        el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: (Math.max(0.6, 1.9 - mag * 0.38) * (dark ? 1 : 1.35)).toFixed(2), opacity: (haze * (mag > colour.faintest ? (dark ? 0.4 : 0.7) : Math.max(dark ? 0.45 : 0.75, 0.95 - mag * 0.14))).toFixed(2) }, field);
        if (name && mag < 1.3 && e > 8 && !behindText && x < w - 80 && isClear(x + 30, y)) {
            el('text', { x: x + 8, y: y + 4 }, field, (french && FRENCH[name]) || name);
            taken.push([x + 30, y]);
        }
    });

    names.forEach(([name, [x, y]]) => {
        if (x < 50 || x > w - 50 || y < 16 || !isClear(x, y, 92)) return;
        el('text', { class: 'sky-figure-name', x: x.toFixed(1), y: (y + 4).toFixed(1), 'text-anchor': 'middle' }, sky, name);
        taken.push([x, y]);
    });

    el('path', { class: 'sky-zenith', d: `M${zenith[0] - 4} ${zenith[1]}h8M${zenith[0]} ${zenith[1] - 4}v8` }, sky);
    if (seen.every((p) => Math.abs(p[0] - zenith[0]) > 60 || Math.abs(p[1] - zenith[1]) > 26)) {
        el('text', { class: 'sky-note', x: zenith[0], y: zenith[1] - 10, 'text-anchor': 'middle' }, sky, words.zenith);
    }

    [before, after].forEach((part) => {
        if (part.length > 1) el('path', { class: 'sky-dark', d: `M${smooth(part, 2).map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}` }, sky);
    });

    // A long exposure: thicker where the station is closer
    const streak = el('g', { class: `sky-streak${view.animate ? ' is-drawing' : ''}` }, sky);
    const curve = smooth(seen, 2);
    if (view.live) el('path', { class: 'sky-ahead', d: `M${curve.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}` }, sky);
    else curve.slice(1).forEach((p, i) => {
        const line = el('line', {
            x1: curve[i][0].toFixed(1), y1: curve[i][1].toFixed(1), x2: p[0].toFixed(1), y2: p[1].toFixed(1),
            'stroke-width': (1.1 + 2.6 * Math.sin(p[2] * RAD)).toFixed(2),
        }, streak);
        if (view.animate) line.style.animationDelay = `${(0.5 + (2.8 * i) / curve.length).toFixed(3)}s`;
    });

    const labels = el('g', { class: 'sky-labels' }, svg);
    marks.forEach(([p, text, anchor, dx, dy]) => el('text', { x: p[0] + dx, y: Math.min(p[1] + dy, horizon - 8), 'text-anchor': anchor }, labels, text));

    // Compass, below the horizon
    const compass = el('g', { class: 'sky-compass' }, svg);
    for (let az = 0; az < 360; az += 45) {
        if (Math.abs(delta(az, face)) > 88) continue;
        const [x] = at(az, 0);
        el('path', { d: `M${x.toFixed(1)} ${horizon}v6` }, compass);
        el('text', { x: x.toFixed(1), y: horizon + 22, 'text-anchor': 'middle' }, compass, words.compass[az / 45]);
    }

    if (!view.live) return null;
    el('circle', { class: 'sky-beacon', cx: start[0].toFixed(1), cy: start[1].toFixed(1), r: 9 }, sky);
    sky.append(streak);
    const station = el('g', { class: 'sky-station' }, sky);
    const halo = el('radialGradient', { id: `${id}h` }, defs);
    [[0, 0.75], [0.2, 0.3], [1, 0]].forEach(([o, a]) => el('stop', { class: 'sky-station-light', offset: o, 'stop-opacity': a }, halo));
    el('circle', { class: 'sky-station-halo', r: 34, fill: `url(#${id}h)` }, station);
    el('circle', { class: 'sky-station-point', r: 4 }, station);
    return { curve, path: smooth(pass.track.map(([az, e, , time]) => [...at(az, e), e, time]), 2), station, trail: streak };
}

/** The small arc shown in each line of the list. */
export function drawArc(svg, pass) {
    const face = facing(pass.track);
    const at = (p) => project(p[0], p[1], face).map((v, i) => (i ? 33 - v * 15 : 36 + v * 15));
    const line = (points) => (points.length > 1 ? `M${smooth(points.map(at), 1).map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}` : '');
    const visible = pass.track.filter((p) => p[2]);
    svg.setAttribute('viewBox', '0 0 72 36');
    el('path', { class: 'arc-ground', d: 'M2 33.5H70' }, svg);
    el('path', { class: 'arc-dark', d: line(pass.track) }, svg);
    el('path', { class: 'arc-seen', d: line(visible), 'stroke-width': pass.magnitude <= -3 ? 2.6 : pass.magnitude <= -2 ? 1.9 : 1.2 }, svg);
}
