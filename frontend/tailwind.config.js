/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "on-secondary-container": "#b1b1ff",
        "surface-bright": "#32323a",
        "background": "#08090b",
        "tertiary-fixed": "#bee9ff",
        "on-secondary-fixed-variant": "#332dbc",
        "tertiary": "#7fd9f0",
        "on-surface-variant": "#e6e7ee",
        "on-error-container": "#ffdad6",
        "secondary": "#b9a3f0",
        "primary-fixed-dim": "#adc6ff",
        "on-primary-fixed-variant": "#004493",
        "surface-variant": "#2a2a2e",
        "surface-tint": "#adc6ff",
        "on-background": "#f2f2f5",
        "surface-container": "#101012",
        "surface-container-highest": "#2f2f34",
        "error": "#e9836b",
        "on-tertiary-container": "#002e3d",
        "surface-container-low": "#17171a",
        "on-primary": "#002e69",
        "outline-variant": "#3a3a44",
        "on-tertiary-fixed": "#001f2a",
        "on-error": "#690005",
        "secondary-container": "#3630bf",
        "surface-dim": "#0d0d0f",
        "surface": "#16161a",
        "surface-container-lowest": "#08090b",
        "on-primary-container": "#00285c",
        "outline": "#85869a",
        "on-secondary": "#1800a7",
        "primary-container": "#4b8eff",
        "on-primary-fixed": "#001a41",
        "inverse-on-surface": "#2b2b30",
        "surface-container-high": "#212125",
        "secondary-fixed": "#e2dfff",
        "on-tertiary": "#003546",
        "primary": "#a9b6f0",
        "error-container": "#93000a",
        "inverse-surface": "#f6f6f8",
        "tertiary-fixed-dim": "#7fd9f0",
        "on-surface": "#f6f6f8",
        "on-secondary-fixed": "#0c006b",
        "primary-fixed": "#d8e2ff",
        "secondary-fixed-dim": "#b9a3f0",
        "tertiary-container": "#139cc7",
        "inverse-primary": "#005bc1",
        "on-tertiary-fixed-variant": "#004d64"
      },
      borderRadius: {
        "DEFAULT": "1rem",
        "lg": "2rem",
        "xl": "3rem",
        "full": "9999px"
      },
      spacing: {
        "gutter": "24px",
        "stack-gap": "16px",
        "container-padding-desktop": "40px",
        "container-padding-mobile": "20px",
        "unit": "8px"
      },
      fontFamily: {
        "sans": ["Outfit", "system-ui", "sans-serif"],
        "display": ["Outfit", "system-ui", "sans-serif"],
        // Pixel numerals — counts, page ranges, timers
        "pixel": ["DotGothic16", "ui-monospace", "monospace"],
        // Uppercase micro-labels
        "mono": ["IBM Plex Mono", "ui-monospace", "monospace"]
      },
      // Outfit reads heavy at the usual weights, so every weight utility is
      // shifted two steps lighter. Keeps the airy display look without
      // rewriting `font-semibold` in a few hundred class strings.
      fontWeight: {
        "thin": "200",
        "extralight": "200",
        "light": "200",
        "normal": "300",
        "medium": "400",
        "semibold": "500",
        "bold": "600",
        "extrabold": "600",
        "black": "600"
      },
      fontSize: {
        "body-lg": ["18px", {"lineHeight": "28px", "fontWeight": "400"}],
        "display-lg-mobile": ["32px", {"lineHeight": "40px", "letterSpacing": "-0.02em", "fontWeight": "700"}],
        "display-lg": ["48px", {"lineHeight": "56px", "letterSpacing": "-0.02em", "fontWeight": "700"}],
        "headline-md": ["24px", {"lineHeight": "32px", "letterSpacing": "-0.01em", "fontWeight": "600"}],
        "body-md": ["16px", {"lineHeight": "24px", "fontWeight": "400"}],
        "label-sm": ["12px", {"lineHeight": "16px", "letterSpacing": "0.05em", "fontWeight": "600"}]
      }
    }
  },
  plugins: [
    require('@tailwindcss/container-queries'),
    require('@tailwindcss/forms'),
  ],
}
