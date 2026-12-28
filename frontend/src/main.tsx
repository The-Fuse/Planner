import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';

const classic = Capacitor.isNativePlatform() || new URLSearchParams(location.search).has('classic');
async function boot() {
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
        document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#08090b');
    }
    const { default: App } = classic ? await import('./App') : await import('./study/Planner');
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>,
    );
}
void boot();
