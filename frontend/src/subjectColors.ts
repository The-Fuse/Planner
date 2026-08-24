// Single source of truth for subject accent colors (token palette hexes).
// `grad`/`glow` render the saturated hero card — the block being studied right
// now — in the subject's own hue, so identity survives the bold treatment.
export interface SubjectColor {
    text: string;
    bg: string;
    hex: string;
    /** Deep four-stop gradient for the hero card */
    grad: string;
    /** Coloured drop shadow that sits under the hero card */
    glow: string;
}

const INDIGO: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#4a52e2 0%,#2f26ad 30%,#1c1560 62%,#0f0a2c 100%)',
    glow: '0 22px 50px -18px rgba(70,60,220,0.5)',
};
const VIOLET: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#8a49e6 0%,#5d24c0 30%,#361474 62%,#1b0a34 100%)',
    glow: '0 22px 50px -18px rgba(140,70,230,0.5)',
};
const TEAL: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#1fa3d2 0%,#0f6698 30%,#0a375b 62%,#05192c 100%)',
    glow: '0 22px 50px -18px rgba(30,150,200,0.5)',
};
const MAGENTA: Omit<SubjectColor, 'text' | 'bg' | 'hex'> = {
    grad: 'linear-gradient(155deg,#e6348f 0%,#b81572 30%,#711050 62%,#33062b 100%)',
    glow: '0 22px 50px -18px rgba(200,20,120,0.5)',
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

export const subjectColor = (subject: string) => SUBJECT_COLORS[subject] ?? SUBJECT_COLORS.Polity;
