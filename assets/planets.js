/*
 * Where the planets and the Moon are, to a few hundredths of a degree for the
 * planets and a few tenths for the Moon: far finer than the drawing can show.
 * Planets: E. M. Standish, "Keplerian elements for approximate positions of the
 * major planets" (JPL). Moon: low-precision series of the Astronomical Almanac.
 */
const RAD = Math.PI / 180;
const sin = (d) => Math.sin(d * RAD);
const cos = (d) => Math.cos(d * RAD);

// a, e, inclination, mean longitude, perihelion, node (J2000), then their change per century
const EARTH = [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0];
const PLANETS = [
    ['Mercury', 'Mercure', [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081], (i) => -0.42 + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3],
    ['Venus', 'Vénus', [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418], (i) => -4.4 + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3],
    ['Mars', 'Mars', [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343], (i) => -1.52 + 0.016 * i],
    ['Jupiter', 'Jupiter', [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106], (i) => -9.4 + 0.005 * i],
    ['Saturn', 'Saturne', [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794], () => -8.88],
];

/** Position around the Sun, ecliptic of 2000, in astronomical units. */
function around(elements, centuries) {
    const [a, e, inc, l, peri, node] = elements.slice(0, 6).map((v, i) => v + elements[i + 6] * centuries);
    const m = l - peri;
    let E = m + (e / RAD) * sin(m);
    for (let i = 0; i < 6; i++) E += (m - (E - (e / RAD) * sin(E))) / (1 - e * cos(E));
    const x = a * (cos(E) - e);
    const y = a * Math.sqrt(1 - e * e) * sin(E);
    const w = peri - node;
    const u = x * cos(w) - y * sin(w);
    const v = x * sin(w) + y * cos(w);
    return [u * cos(node) - v * sin(node) * cos(inc), u * sin(node) + v * cos(node) * cos(inc), v * sin(inc)];
}

/** [english, french, right ascension, declination (2000), magnitude] of the naked-eye planets. */
export function planets(days) {
    const t = days / 36525;
    const earth = around(EARTH, t);
    return PLANETS.map(([en, fr, elements, brightness]) => {
        const p = around(elements, t);
        const [x, y, z] = p.map((v, i) => v - earth[i]);
        const r = Math.hypot(...p);
        const d = Math.hypot(x, y, z);
        const phase = Math.acos((r * r + d * d - Math.hypot(...earth) ** 2) / (2 * r * d)) / RAD;
        const yq = y * cos(23.43928) - z * sin(23.43928);
        const zq = y * sin(23.43928) + z * cos(23.43928);
        return [en, fr, Math.atan2(yq, x) / RAD, Math.asin(zq / d) / RAD, brightness(phase) + 5 * Math.log10(r * d)];
    });
}

/** Right ascension, declination (of the date) and horizontal parallax of the Moon. */
export function moon(days) {
    const t = days / 36525;
    const l = 218.32 + 481267.881 * t + 6.29 * sin(135 + 477198.87 * t) - 1.27 * sin(259.3 - 413335.36 * t)
        + 0.66 * sin(235.7 + 890534.22 * t) + 0.21 * sin(269.9 + 954397.74 * t)
        - 0.19 * sin(357.5 + 35999.05 * t) - 0.11 * sin(186.5 + 966404.03 * t);
    const b = 5.13 * sin(93.3 + 483202.02 * t) + 0.28 * sin(228.2 + 960400.89 * t)
        - 0.28 * sin(318.3 + 6003.15 * t) - 0.17 * sin(217.6 - 407332.21 * t);
    const parallax = 0.9508 + 0.0518 * cos(135 + 477198.87 * t) + 0.0095 * cos(259.3 - 413335.36 * t)
        + 0.0078 * cos(235.7 + 890534.22 * t) + 0.0028 * cos(269.9 + 954397.74 * t);
    const x = cos(b) * cos(l);
    const y = 0.9175 * cos(b) * sin(l) - 0.3978 * sin(b);
    const z = 0.3978 * cos(b) * sin(l) + 0.9175 * sin(b);
    return [Math.atan2(y, x) / RAD, Math.asin(z) / RAD, parallax];
}
