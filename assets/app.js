import './styles/app.css';
import home from './home';
import live from './live';
import { watchReminders } from './reminder';
import { setUpQuotes, share } from './share';

document.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement;
    const theme = document.getElementById('theme-toggle');
    const reflect = () => theme.setAttribute('aria-pressed', String(root.classList.contains('dark')));
    reflect();
    const setTheme = (dark) => {
        root.classList.toggle('dark', dark);
        reflect();
        document.dispatchEvent(new Event('themechange'));
    };
    theme.addEventListener('click', () => {
        const dark = !root.classList.contains('dark');
        localStorage.setItem('color-theme', dark ? 'dark' : 'light');
        setTheme(dark);
    });
    // During a pass the night theme is lent, without touching the choice
    document.addEventListener('lendtheme', (e) => setTheme(e.detail));
    // Until a choice is made here, follow the device
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        if (!localStorage.getItem('color-theme')) setTheme(e.matches);
    });

    document.getElementById('page-share').addEventListener('click', () => share({ title: document.title, url: window.location.href }));
    document.querySelectorAll('time[data-local]').forEach((node) => {
        node.textContent = new Date(node.dateTime).toLocaleDateString(root.lang, { day: 'numeric', month: 'long', year: 'numeric' });
    });

    setUpQuotes();
    home();
    live();
    watchReminders();
});
