// Single source of truth for subject accent colors (token palette hexes).
// `grad`/`glow` render the saturated hero card — the block being studied right
// now — in the subject's own hue, so identity survives the bold treatment.
// `wash` is the same hue as the page's ambient light behind everything.
export interface SubjectColor {
    text: string;
    bg: string;
    hex: string;
    /** Deep four-stop gradient for the hero card */
    grad: string;
    /** Coloured drop shadow that sits under the hero card */
    glow: string;
    /** Top-bleeding radial for the whole page (see the note below) */
    wash: string;
}

// A hero card is a small surface, so it can be bold. The page wash is the room
// light: every glass card blurs it through, so the same hue has to be carried
// darker and less saturated or the whole page picks up a tint. Same stop
// structure throughout, so switching subjects only changes hue, never shape.
const washOf = (near: string, mid: string, far: string) =>
    `radial-gradient(130% 62% at 50% -14%, ${near} 0%, ${mid} 26%, ${far} 50%, rgba(8, 9, 11, 0) 82%)`;

const INDIGO: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#4a52e2 0%,#2f26ad 30%,#1c1560 62%,#0f0a2c 100%)',
    glow: '0 22px 50px -18px rgba(70,60,220,0.5)',
    wash: washOf('#3a3ecf', '#1d1a8c', '#0c0a38'),
};
const VIOLET: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#8a49e6 0%,#5d24c0 30%,#361474 62%,#1b0a34 100%)',
    glow: '0 22px 50px -18px rgba(140,70,230,0.5)',
    wash: washOf('#5522d8', '#2a0f86', '#12063f'),
};
const TEAL: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#1fa3d2 0%,#0f6698 30%,#0a375b 62%,#05192c 100%)',
    glow: '0 22px 50px -18px rgba(30,150,200,0.5)',
    wash: washOf('#0f7ba8', '#0a4870', '#03202f'),
};
// Art & Culture stays pink, by preference — its accent hex is coral (#e9836b)
// while the big surfaces (hero card, page wash) are magenta. A deliberate
// split, not an oversight: don't "fix" it to coral.
const MAGENTA: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#e6348f 0%,#b81572 30%,#711050 62%,#33062b 100%)',
    glow: '0 22px 50px -18px rgba(200,20,120,0.5)',
    // Magenta reads hotter than the other hues at equal luminance, so it is
    // carried a step darker — otherwise the wash out-shouts the hero card
    wash: washOf('#7d1049', '#500b31', '#210518'),
};

export const SUBJECT_COLORS: Record<string, SubjectColor> = {
    Polity:               { text: 'text-primary',   bg: 'bg-primary',   hex: '#a9b6f0', ...INDIGO },
    History:              { text: 'text-secondary', bg: 'bg-secondary', hex: '#b9a3f0', ...VIOLET },
    Economy:              { text: 'text-tertiary',  bg: 'bg-tertiary',  hex: '#7fd9f0', ...TEAL },
    'Western Philosophy': { text: 'text-primary',   bg: 'bg-primary',   hex: '#a9b6f0', ...INDIGO },
    'Indian Philosophy':  { text: 'text-secondary', bg: 'bg-secondary', hex: '#b9a3f0', ...VIOLET },
    Ethics:               { text: 'text-tertiary',  bg: 'bg-tertiary',  hex: '#7fd9f0', ...TEAL },
    'Art & Culture':      { text: 'text-error',     bg: 'bg-error',     hex: '#e9836b', ...MAGENTA },
};

/** The page's resting light — no block in play, or a day with nothing on it */
export const NEUTRAL_WASH = VIOLET.wash;

export const subjectColor = (subject: string) => SUBJECT_COLORS[subject] ?? SUBJECT_COLORS.Polity;
