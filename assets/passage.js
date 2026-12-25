/*
 * The minutes around a pass. From ten minutes before, the top of the home page
 * becomes a sky chart for use outdoors: a countdown, where to look, then the
 * station crossing the sky at its real pace.
 */
import { drawSky } from './sky';
import { share } from './share';

const BEFORE = 600; // seconds
const AFTER = 90;
const NS = 'http://www.w3.org/2000/svg';

export function phaseAt(pass, now) {
    const end = pass.utcStart + pass.duration;
    if (now < pass.utcStart - BEFORE || now > end + AFTER) return null;
    if (now < pass.utcStart) return 'soon';
    return now <= end ? 'now' : 'gone';
}

/** Point of the curve ([x, y, elevation, time]…) at a given time. */
function along(curve, now) {
    const i = curve.findIndex((p) => p[3] >= now);
    if (i < 1) return curve[i < 0 ? curve.length - 1 : 0];
    const [a, b] = [curve[i - 1], curve[i]];
    const t = (now - a[3]) / (b[3] - a[3] || 1);
    return a.map((v, k) => v + (b[k] - v) * t);
}

/** Azimuth and elevation of the station at a given time. */
function aim(track, now) {
    const i = Math.min(track.length - 1, Math.max(1, track.findIndex((p) => p[3] >= now)));
    const [a, b] = [track[i - 1], track[i]];
    const t = Math.min(1, Math.max(0, (now - a[3]) / (b[3] - a[3] || 1)));
    const turn = ((b[0] - a[0] + 540) % 360) - 180;
    return [(a[0] + turn * t + 360) % 360, a[1] + (b[1] - a[1]) * t];
}

/**
 * @param {{passes: object[], days: string[], place: object, words: object}} data
 * @param {{now?: function(): number, onEnd?: function(): void, view: function(Element): object}} options
 *        `now` gives the time in seconds; the test page brings its own clock
 */
export function setUpPassage({ passes, days, place, words }, { now = () => Date.now() / 1000, onEnd, view }) {
    const hero = document.querySelector('.hero');
    const root = document.documentElement;
    const box = document.getElementById('passage');
    const svg = hero.querySelector('.passage-sky');
    const part = (name) => box.querySelector(`.passage-${name}`);
    const live = words.passage;
    const title = document.title;
    const toward = (az) => live.toward[Math.round(az / 22.5) % 16];
    const fill = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.replace(`%${k}%`, v), text);
    // Word joiner: no line break inside "sud-est"
    const put = (node, sentence) => {
        const text = sentence.replace(/-(?=\p{L})/gu, '-\u2060'); if (node.textContent !== text) node.textContent = text; };
    const fists = (height) => {
        const n = Math.max(1, Math.round(height / 10));
        return n === 1 ? live.fist : fill(live.fists, { n });
    };

    let current = null; // index of the pass on screen
    let wasDay = false;
    let sky = null;
    let drawnAt = 0;
    let trail = 0;
    let tip = null; // from the last full step of the trail to the station
    let frame = 0;

    function redraw(time) {
        sky = drawSky(svg, passes[current], place, { ...view(hero, box), words, time, live: true });
        drawnAt = time;
        trail = 0;
        tip = null;
    }

    function enter(index) {
        current = index;
        hero.classList.add('is-passage');
        box.hidden = false;
        // Eyes need the dark: the night theme is lent for the pass, the visitor's own choice is kept
        wasDay = !root.classList.contains('dark');
        if (wasDay) document.dispatchEvent(new CustomEvent('lendtheme', { detail: true }));
    }

    function leave() {
        current = null;
        cancelAnimationFrame(frame);
        hero.classList.remove('is-passage', 'is-soon', 'is-now', 'is-gone');
        box.hidden = true;
        document.title = title;
        if (wasDay) document.dispatchEvent(new CustomEvent('lendtheme', { detail: false }));
        if (onEnd) onEnd();
    }

    function write(pass, phase, time) {
        const end = pass.utcStart + pass.duration;
        const seconds = Math.max(0, Math.ceil((phase === 'soon' ? pass.utcStart : end) - time));
        const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        const visible = pass.track.filter((p) => p[2]);
        const last = visible[visible.length - 1];
        const texts = { title: live[phase], clock, unit: '', guide: '', more: '' };
        if (phase === 'soon') {
            const height = Math.round(visible[0][1]);
            texts.unit = live.before;
            texts.guide = fill(live.prepare, { direction: toward(visible[0][0]) });
            texts.more = fill(live.where, { height, fists: fists(height) });
        } else if (phase === 'now') {
            const [az, height] = aim(pass.track, time);
            texts.unit = live.left;
            texts.guide = fill(live.follow, { direction: toward(az), height: Math.round(height) });
            texts.more = time < pass.utcMax - 5 ? fill(live.rising, { height: pass.maxEl })
                : fill(last[1] > 12 ? live.toShadow : live.toHorizon, { direction: toward(last[0]) });
        } else {
            const next = passes[current + 1];
            // English keeps its capitals for days and months, not for "tomorrow morning"
            const day = next && (root.lang === 'fr' || next.day ? days[current + 1].toLowerCase() : days[current + 1]);
            texts.clock = '';
            texts.guide = last[1] > 12 ? live.shadow : live.horizon;
            texts.more = next ? fill(live.next, { day, time: next.time }) : '';
        }
        Object.entries(texts).forEach(([name, text]) => put(part(name), text));
        document.title = phase === 'gone' ? title : `${clock} · ${live[phase]}`;
    }

    function place2d(pass, phase, time) {
        const dot = sky.station;
        const [x, y] = along(sky.path, time);
        const inSky = time >= sky.path[0][3] && time <= sky.path[sky.path.length - 1][3];
        dot.style.display = inSky ? '' : 'none';
        dot.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        // The trail grows like a long exposure; going back in time (test page) starts it again
        const { curve } = sky;
        let reached = curve.findIndex((p) => p[3] > time) - 1;
        if (reached === -2) reached = curve.length - 1;
        reached = Math.max(0, reached);
        if (reached < trail) { sky.trail.replaceChildren(); trail = 0; tip = null; }
        const set = (line, a, b) => {
            Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'stroke-width': 1.1 + 2.6 * Math.sin((b[2] * Math.PI) / 180) })
                .forEach(([k, v]) => line.setAttribute(k, v.toFixed(2)));
        };
        const add = () => sky.trail.appendChild(document.createElementNS(NS, 'line'));
        for (; trail < reached; trail++) set(add(), curve[trail], curve[trail + 1]);
        tip = tip || add();
        set(tip, curve[reached], along(curve, time));
    }

    function tick() {
        const time = now();
        const index = passes.findIndex((pass) => phaseAt(pass, time));
        if (index < 0) { if (current !== null) leave(); return; }
        if (index !== current) { enter(index); redraw(time); }
        const pass = passes[index];
        const phase = phaseAt(pass, time);
        ['soon', 'now', 'gone'].forEach((name) => hero.classList.toggle(`is-${name}`, name === phase));
        write(pass, phase, time);
        // The stars turn too: a quarter of a degree a minute
        if (Math.abs(time - drawnAt) > 20) redraw(time);
        place2d(pass, phase, time);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
    }

    // The link opens on the same place, so whoever receives it in time sees the pass live
    part('share').addEventListener('click', () => {
        const pass = passes[current];
        const text = fill(live.invite, { city: place.city, time: pass.time, direction: toward(pass.track.find((p) => p[2])[0]) });
        share({ title: text, url: `${window.location.origin}/?${new URLSearchParams({ city: place.city, lat: place.lat, lon: place.lon })}` });
    });

    const refresh = () => { if (current !== null) { redraw(now()); tick(); } };
    document.addEventListener('themechange', refresh);
    new ResizeObserver(refresh).observe(hero);
    if (document.fonts) document.fonts.ready.then(refresh);
    // Animation frames stop in a hidden tab; this keeps the title counting and starts the pass on time
    setInterval(tick, 1000);
    tick();
}
