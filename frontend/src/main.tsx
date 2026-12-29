import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';

const classic = Capacitor.isNativePlatform() || new URLSearchParams(location.search).has('classic');
async function boot() {
    // ChatGPT sign-in and direct calls only work on 127.0.0.1, so the dev site never stays on localhost.
    if (import.meta.env.DEV && !classic && location.origin === 'http://localhost:5173') {
        location.replace(location.href.replace('//localhost:', '//127.0.0.1:'));
        return;
    }
    if (classic) {
        for (const href of [
            'https://fonts.googleapis.com/css2?family=Outfit:wght@200;300;400;500;600&family=DotGothic16&family=IBM+Plex+Mono:wght@400;500&display=swap',
            'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap',
        ]) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            document.head.appendChild(link);
        }
        document.documentElement.style.background = '#08090b';
        await import('./index.css');
        document
            .querySelectorAll('meta[name=theme-color]')
            .forEach((meta) => meta.setAttribute('content', '#08090b'));
    }
    const { default: App } = classic ? await import('./App') : await import('./study/Planner');
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>,
    );
    // The paintings and code stay on the device between visits. See public/sw.js.
    if (import.meta.env.PROD && !classic && 'serviceWorker' in navigator) {
        const { paintings } = await import('./study/Cover');
        const { active } = await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
        const used = performance.getEntriesByType('resource').map((x) => x.name);
        active?.postMessage({ keep: [...paintings, ...used].map((x) => new URL(x, location.href).pathname) });
    }
}
void boot().catch((e) => console.error(e));
