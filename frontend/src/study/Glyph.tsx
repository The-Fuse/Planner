// The app's own icons. One rule for all of them: a single unbroken line and exactly one dot.
// The dot is the thing the icon is about; the line is its setting. 24 × 24, 1.5 stroke, round ends.
import { ReactNode } from 'react';

const dot = (x: number, y: number, r = 1.6) => <circle className="glyphDot" cx={x} cy={y} r={r} />;
const shapes = {
    books: [<path d="M5 20V6m5 14V4m5 16V8m4 12-3-11" />, dot(5, 3.5)],
    review: [<path d="M19 12a7 7 0 1 1-2.6-5.4" />, dot(19, 5.5)],
    // The three daily tasks and the revision steps
    study: [<path d="M3 7c4-2 7-1 9 1 2-2 5-3 9-1v11c-4-2-7-1-9 1-2-2-5-3-9-1z" />, dot(12, 4)],
    revise: [<path d="M12 12a2.5 2.5 0 1 1 2.5 2.5A5 5 0 1 1 17 9.6 7.5 7.5 0 1 1 6 18" />, dot(12, 12, 1.3)],
    recall: [<path d="M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7z" />, dot(12, 12, 2)],
    hidden: [<path d="M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7zM5 4l14 16" />],
    mcq: [<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 18h.01" />, dot(4, 12, 1.9)],
    write: [<path d="M4 20c2-5 9-12 13-15l2 2C16 11 9 18 4 20zm0 0h16" />, dot(18, 5, 1.3)],
    test: [<path d="M6 3h12v18H6zM9 8h6M9 12h6" />, dot(9.5, 16.5)],
    // States and small actions
    done: [<path d="M4 13l5 5L20 6" />],
    start: [<path d="M8 5.5v13l10-6.5z" />],
    pause: [<path d="M8.5 6v12M15.5 6v12" />],
    next: [<path d="M4 12h15m-6-6 6 6-6 6" />],
    back: [<path d="M20 12H5m6-6-6 6 6 6" />],
    open: [<path d="M9 5l7 7-7 7" />],
    close: [<path d="M6 6l12 12M18 6 6 18" />],
    down: [<path d="M5 9l7 7 7-7" />],
    more: [dot(5, 12), dot(12, 12), dot(19, 12)],
    add: [<path d="M12 4v16M4 12h16" />],
    less: [<path d="M4 12h16" />],
    search: [<path d="M20 20l-4.5-4.5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z" />],
    time: [<path d="M12 3a9 9 0 1 0 9 9M12 7v5" />, dot(12, 12, 1.4)],
    rest: [<path d="M19 14.5A8 8 0 0 1 9.5 5 8 8 0 1 0 19 14.5z" />, dot(17, 6)],
    streak: [<path d="M12 21c-4 0-6.5-2.8-6.5-6.2 0-4.8 5-6 5.5-11.8 3.5 2.5 7.5 6.5 7.5 11.8C18.5 18.2 16 21 12 21z" />, dot(12, 16)],
    ai: [<path d="M12 3c.6 5.4 3.6 8.4 9 9-5.4.6-8.4 3.6-9 9-.6-5.4-3.6-8.4-9-9 5.4-.6 8.4-3.6 9-9z" />],
    settings: [
        <path d="M10.130 5.250 10.380 2.540 13.620 2.540 13.870 5.250 15.450 5.910 17.540 4.170 19.830 6.460 18.090 8.550 18.750 10.130 21.460 10.380 21.460 13.620 18.750 13.870 18.090 15.450 19.830 17.540 17.540 19.830 15.450 18.090 13.870 18.750 13.620 21.460 10.380 21.460 10.130 18.750 8.550 18.090 6.460 19.830 4.170 17.540 5.910 15.450 5.250 13.870 2.540 13.620 2.540 10.380 5.250 10.130 5.910 8.550 4.170 6.460 6.460 4.170 8.550 5.910z" />,
        <circle cx="12" cy="12" r="3" />,
    ],
    hint: [<path d="M9.5 17c0-2.5-3-3.8-3-7.5a5.5 5.5 0 0 1 11 0c0 3.700-3 5-3 7.500zM10 20.500h4" />, dot(12, 10)],
    focus: [<path d="M12 4a8 8 0 1 0 8 8M12 8a4 4 0 1 0 4 4" />, dot(12, 12)],
    send: [<path d="M12 20V5m-6 6 6-6 6 6" />],
    attach: [<path d="M19 11l-7.500 7.500a4.500 4.500 0 0 1-6.400-6.400L13 4.300a3 3 0 0 1 4.200 4.200l-7.800 7.800a1.500 1.500 0 0 1-2.100-2.100L14 7.500" />],
    photo: [<path d="M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4z" />, dot(12, 13.2, 2)],
    rate: [<path d="M4 18h3v-4H4zM10.500 18h3v-8h-3zM17 18h3V8h-3z" />, dot(18.5, 4.500)],
    note: [<path d="M5 4h14v11l-5 5H5zM14 20v-5h5" />, dot(9, 9)],
    chart: [<path d="M4 20V10m5.5 10V4M15 20v-7m5.5 7V8" />, dot(15, 9.5)],
    offline: [<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 18zM4 4l16 16" />],
    external: [<path d="M10 5H5v14h14v-5M13 4h7v7m0-7-9 9" />],
    download: [<path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />],
    upload: [<path d="M12 16V5m-5 5 5-5 5 5M5 20h14" />],
    bin: [<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />],
    grow: [<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7" />],
    shrink: [<path d="M20 10h-6V4m0 6 7-7M4 14h6v6m0-6-7 7" />],
    copy: [<path d="M9 9h11v11H9zM5 15V4h11" />],
    refresh: [<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" />],
    edit: [<path d="M4 20l1-4L16 5l3 3L8 19z" />],
    undo: [<path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2" />],
    // A ribbon in a book: open while it waits, solid once kept.
    save: [<path d="M17.500 11v9.500L12 16l-5.500 4.500V6a2.500 2.500 0 0 1 2.500-2.500h3.500" />, dot(17.5, 5.5, 2)],
    saved: [
        <path
            style={{ fill: 'currentColor' }}
            d="M17.500 6v14.500L12 16l-5.500 4.500V6A2.500 2.500 0 0 1 9 3.500h6A2.500 2.500 0 0 1 17.500 6z"
        />,
    ],
} satisfies Record<string, ReactNode[]>;

export type GlyphName = keyof typeof shapes;
// Decorative by default; pass a label when the glyph stands alone without text beside it.
export function Glyph({ name, label, size }: { name: GlyphName; label?: string; size?: number }) {
    return (
        <svg
            className="glyph"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            role={label ? 'img' : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
        >
            {shapes[name].map((shape, i) => (
                <g key={i}>{shape}</g>
            ))}
        </svg>
    );
}
