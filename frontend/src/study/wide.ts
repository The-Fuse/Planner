// How much room the window has, for the few places that lay out differently rather than only look different.
import { useSyncExternalStore } from 'react';

const screens = new Map<number, MediaQueryList>();
function screen(min: number) {
    if (!screens.has(min)) screens.set(min, matchMedia(`(min-width: ${min}px)`));
    return screens.get(min)!;
}
// 900: a laptop, where a chapter opens beside its list. 1200: room for two full columns on the study sheet.
export const useWide = (min = 900) =>
    useSyncExternalStore(
        (changed) => {
            screen(min).addEventListener('change', changed);
            return () => screen(min).removeEventListener('change', changed);
        },
        () => screen(min).matches,
    );
