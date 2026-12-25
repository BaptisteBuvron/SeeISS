/*
 * Reminders for a pass. The calendar of the phone or computer is the reliable way:
 * it rings with the site closed. The browser can also notify, as long as a tab stays open.
 */
const KEY = 'seeiss-reminders';
const AHEAD = 600; // seconds

function read() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
}
function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
}
const can = () => 'Notification' in window && !window.matchMedia('(pointer: coarse)').matches;

function ring() {
    const list = read();
    if (!list.length) return;
    const now = Date.now() / 1000;
    const due = list.filter((r) => now >= r.start - AHEAD);
    if (!due.length) return;
    write(list.filter((r) => !due.includes(r)));
    due.filter((r) => now < r.start + 60 && Notification.permission === 'granted').forEach((r) => {
        // Same tag: several open tabs show it only once
        const note = new Notification(r.title, { body: r.body, tag: `seeiss-${r.start}` });
        note.onclick = () => { window.focus(); window.location.assign(r.url); };
    });
}

/** On every page: watch over the reminders already set in this browser. */
export function watchReminders() {
    if (!can()) return;
    ring();
    setInterval(ring, 15000);
}

const stamp = (seconds) => new Date(seconds * 1000).toISOString().replace(/[-:]|\.\d+/g, '');

export function setUpReminders({ passes, place, words }) {
    const dialog = document.getElementById('remind-dialog');
    if (!dialog) return;
    const text = words.remind;
    const when = dialog.querySelector('.remind-when');
    const notify = dialog.querySelector('[name=notify]');
    const status = dialog.querySelector('[role=status]');
    const url = `${window.location.origin}/?${new URLSearchParams({ city: place.city, lat: place.lat, lon: place.lon })}`;
    let pass = null;
    // Read on the day itself: no "tomorrow" here
    const details = () => text.details.replace('%direction%', words.passage.toward[Math.round(pass.azStartDegres / 22.5) % 16]).replace('%height%', pass.maxEl);
    const isSet = () => read().some((r) => r.start === pass.utcStart);
    const reflect = () => { notify.textContent = isSet() ? text.cancel : text.notify; };

    dialog.querySelector('.remind-browser').hidden = !can();
    document.querySelectorAll('[data-remind]').forEach((button) => button.addEventListener('click', () => {
        pass = passes[+button.dataset.remind];
        when.textContent = button.dataset.title;
        status.textContent = '';
        dialog.querySelector('.remind-ics').href = `/pass.ics?${new URLSearchParams({ city: place.city, lat: place.lat, lon: place.lon, start: pass.utcStart })}`;
        dialog.querySelector('.remind-google').href = `https://calendar.google.com/calendar/render?${new URLSearchParams({
            action: 'TEMPLATE', text: text.event, dates: `${stamp(pass.utcStart)}/${stamp(pass.utcStart + pass.duration)}`, details: `${details()}\n${url}`,
        })}`;
        reflect();
        dialog.showModal();
    }));

    notify.addEventListener('click', async () => {
        const rest = read().filter((r) => r.start !== pass.utcStart);
        if (isSet()) { write(rest); status.textContent = text.cancelled; reflect(); return; }
        const answer = await Notification.requestPermission();
        if (answer !== 'granted') { status.textContent = text.blocked; return; }
        write([...rest, { start: pass.utcStart, title: text.event, body: `${pass.time}. ${details()}`, url }]);
        status.textContent = text.done;
        reflect();
        ring();
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
}
