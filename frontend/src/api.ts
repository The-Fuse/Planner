import { Capacitor } from '@capacitor/core';

// Development and Docker use the same-origin /api proxy. Native clients retain the hosted API.
// The personal host serves its own database and must never send a key to a build-time URL.
export const API = document.querySelector('meta[name="planner-mode"][content="personal"]')
    ? ''
    : import.meta.env.VITE_API_URL ||
      (Capacitor.isNativePlatform() ? 'https://planner-936q.onrender.com' : '');
