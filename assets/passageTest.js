/* Test page (/test/passage, dev only): the visual of a pass, driven by a clock one can move. */
import { setUpPassage } from './passage';

export default function passageTest(data, view) {
    const panel = document.getElementById('test-panel');
    if (!panel) return false;
    const get = (name) => panel.querySelector(`[name=${name}]`);
    const slider = get('time');
    const play = get('play');
    const choice = get('pass');
    let pass = data.passes[0];
    let at = pass.utcStart - 60;
    let running = true;
    let speed = 1;
    let last = performance.now();

    const now = () => {
        const real = performance.now();
        if (running) at += ((real - last) / 1000) * speed;
        last = real;
        const end = pass.utcStart + pass.duration;
        if (at > end + 100) { at = end + 100; running = false; }
        return at;
    };
    const reflect = () => {
        const time = now();
        const offset = Math.round(time - pass.utcStart);
        slider.min = -660;
        slider.max = pass.duration + 100;
        if (document.activeElement !== slider || running) slider.value = offset;
        play.textContent = running ? play.dataset.pause : play.dataset.play;
        const size = Math.abs(offset);
        panel.querySelector('output').textContent = `${new Date(time * 1000).toLocaleTimeString('fr', { timeZone: pass.zone })}  (${offset < 0 ? '−' : '+'}${Math.floor(size / 60)}:${String(size % 60).padStart(2, '0')})`;
    };
    const go = (time) => { now(); at = time; reflect(); };

    slider.addEventListener('input', () => { running = false; go(pass.utcStart + +slider.value); });
    play.addEventListener('click', () => {
        now();
        if (!running && at >= pass.utcStart + pass.duration + 100) at = pass.utcStart - 60;
        running = !running;
        reflect();
    });
    get('speed').addEventListener('change', (e) => { now(); speed = +e.target.value; });
    choice.addEventListener('change', () => { pass = data.passes[+choice.value]; go(pass.utcStart - 60); });
    panel.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => {
        const end = pass.utcStart + pass.duration;
        go({ long: pass.utcStart - 595, minute: pass.utcStart - 60, start: pass.utcStart - 3, top: pass.utcMax - 3, end: end - 5, after: end + 2, off: pass.utcStart - 655 }[button.dataset.go]);
    }));

    // The clock belongs to one pass at a time, so passes close together do not mix
    setUpPassage(data, { now, view });
    setInterval(reflect, 200);
    reflect();
    return true;
}
