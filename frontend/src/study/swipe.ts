// A sideways swipe between tabs that sit side by side. Touch only: the page keeps scrolling up and down by itself.
import { PointerEvent, RefObject, useRef } from 'react';

const edge = 28; // the iPhone's own "go back" starts at the side of the screen
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Opens the tab beside the open one. With `still` the page stays where it is and the new tab fades in, for pages with
// a painting fixed behind them. Swipes that start inside `not` are left alone.
export function useSwipe<T>(
    area: RefObject<HTMLElement>,
    tabs: readonly T[],
    open: T,
    turn: (tab: T) => void,
    { still, not = '' }: { still?: boolean; not?: string } = {},
) {
    const has = (step: 1 | -1) => !!tabs[tabs.indexOf(open) + step];
    const from = useRef<{ id: number; x: number; y: number; at: number; on: boolean }>();
    function settle(dx: number) {
        from.current = undefined;
        const el = area.current!;
        el.style.transform = '';
        if (dx && !still && !calm())
            el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
    const shift = (dx: number) => (has(dx < 0 ? 1 : -1) ? dx : dx / 4); // it gives a little where there is no tab
    return {
        onPointerDown(e: PointerEvent) {
            const held = (e.target as Element).closest('input, textarea, .slider, dialog' + not);
            const taken = held && e.currentTarget.contains(held); // what listens may itself be on a full-screen page
            if (e.pointerType !== 'touch' || !e.isPrimary || taken || e.clientX < edge || e.clientX > innerWidth - edge) return;
            from.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, on: false };
        },
        onPointerMove(e: PointerEvent) {
            const f = from.current;
            if (!f || e.pointerId !== f.id) return;
            const dx = e.clientX - f.x;
            const dy = e.clientY - f.y;
            if (!f.on) {
                if (Math.hypot(dx, dy) < 10) return;
                // Clearly sideways, and not a finger choosing text.
                if (Math.abs(dx) < Math.abs(dy) * 1.5 || document.getSelection()?.toString()) {
                    from.current = undefined;
                    return;
                }
                f.on = true;
            }
            if (!still && !calm()) area.current!.style.transform = `translateX(${shift(dx)}px)`;
        },
        onPointerUp(e: PointerEvent) {
            const f = from.current;
            if (!f || e.pointerId !== f.id) return;
            const dx = e.clientX - f.x;
            const quick = Math.abs(dx) > 30 && Math.abs(dx) / (e.timeStamp - f.at) > 0.5;
            const step = dx < 0 ? 1 : -1;
            if (!f.on || (Math.abs(dx) < 80 && !quick) || !has(step)) return settle(f.on ? shift(dx) : 0);
            turn(tabs[tabs.indexOf(open) + step]);
            settle(step * 70); // the new tab comes in from the side it was on
            if (still && !calm()) area.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        },
        onPointerCancel(e: PointerEvent) {
            const f = from.current;
            if (f && e.pointerId === f.id) settle(f.on ? shift(e.clientX - f.x) : 0);
        },
    };
}
