const words = () => document.body.dataset;

export function toast(message) {
    const node = document.getElementById('toast');
    node.textContent = message;
    node.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('is-visible'), 2600);
}

export async function copy(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch (e) {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
    }
    toast(words().copied);
}

/** The system share sheet when there is one, otherwise the clipboard. */
export async function share(data) {
    if (!navigator.share) { copy(data.url); return; }
    try { await navigator.share(data); } catch (e) { /* closed by the visitor */ }
}

/** Select a passage in an article to share it with a link that points to that text. */
export function setUpQuotes() {
    if (!document.querySelector('.quotable')) return;
    let quote = '';
    const bar = document.createElement('div');
    bar.className = 'quote-bar';
    bar.hidden = true;
    const link = () => {
        const parts = quote.split(/\s+/);
        const text = parts.length > 6
            ? [parts.slice(0, 3), parts.slice(-3)].map((p) => encodeURIComponent(p.join(' '))).join(',')
            : encodeURIComponent(quote);
        return `${window.location.origin}${window.location.pathname}#:~:text=${text}`;
    };
    const open = (url) => window.open(url, '_blank', 'noopener');
    const short = () => `“${quote.length > 200 ? `${quote.slice(0, 200)}…` : quote}”`;
    const actions = [
        [words().copy, () => copy(link())],
        ['X', () => open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${short()} ${link()}`)}`)],
        ['WhatsApp', () => open(`https://api.whatsapp.com/send?text=${encodeURIComponent(`${short()}\n\n${link()}`)}`)],
        ['Facebook', () => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link())}`)],
    ];
    if (navigator.share) actions.push([words().more, () => share({ title: document.title, text: quote, url: link() })]);
    actions.forEach(([label, run]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', () => { run(); bar.hidden = true; });
        bar.appendChild(button);
    });
    bar.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the selection
    document.body.appendChild(bar);

    const place = () => {
        const selection = window.getSelection();
        const text = selection && !selection.isCollapsed ? selection.toString().replace(/\s+/g, ' ').trim() : '';
        const node = text.length > 2 && selection.getRangeAt(0).commonAncestorContainer;
        const parent = node && (node.nodeType === Node.TEXT_NODE ? node.parentElement : node);
        if (!parent || !parent.closest('.quotable')) { bar.hidden = true; return; }
        quote = text;
        bar.hidden = false;
        const box = selection.getRangeAt(0).getBoundingClientRect();
        const above = box.top - bar.offsetHeight - 10;
        bar.style.top = `${above < 8 ? box.bottom + 10 : above}px`;
        bar.style.left = `${Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, box.left + (box.width - bar.offsetWidth) / 2))}px`;
    };
    let timer;
    document.addEventListener('selectionchange', () => { clearTimeout(timer); timer = setTimeout(place, 180); });
    window.addEventListener('scroll', () => { if (!bar.hidden) place(); }, { passive: true });
}
