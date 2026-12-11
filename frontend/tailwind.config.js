/** Design tokens live in src/index.css as CSS variables so light/dark share one set of class names. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: v("bg"), surface: v("surface"), raised: v("raised"), sunken: v("sunken"),
        line: v("line"), "line-strong": v("line-strong"),
        fg: v("fg"), muted: v("muted"), subtle: v("subtle"), inverse: v("inverse"), "on-inverse": v("on-inverse"),
        accent: { DEFAULT: v("accent"), strong: v("accent-strong"), soft: v("accent-soft"), on: v("accent-on") },
        warn: { DEFAULT: v("warn"), soft: v("warn-soft"), line: v("warn-line") },
        danger: { DEFAULT: v("danger"), soft: v("danger-soft"), line: v("danger-line") },
        info: { DEFAULT: v("info"), soft: v("info-soft"), line: v("info-line") },
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono Variable"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: { "2xs": ["0.6875rem", { lineHeight: "1rem" }] },
      boxShadow: {
        card: "0 1px 0 rgb(var(--line) / .6), 0 1px 2px rgb(0 0 0 / .04)",
        lift: "0 12px 32px -12px rgb(0 0 0 / .25), 0 0 0 1px rgb(var(--accent) / .35)",
        pop: "0 14px 36px -12px rgb(0 0 0 / .35), 0 0 0 1px rgb(var(--line))",
        glow: "0 0 0 1px rgb(var(--accent) / .45), 0 0 32px -4px rgb(var(--accent) / .35)",
      },
      keyframes: {
        "fade-up": { "0%": { opacity: 0, transform: "translateY(8px)" }, "100%": { opacity: 1, transform: "none" } },
        "fade-in": { "0%": { opacity: 0 }, "100%": { opacity: 1 } },
        "scale-in": { "0%": { opacity: 0, transform: "scale(.97)" }, "100%": { opacity: 1, transform: "none" } },
        shimmer: { "0%": { backgroundPosition: "-480px 0" }, "100%": { backgroundPosition: "480px 0" } },
        pulseDot: { "0%,100%": { opacity: 0.35, transform: "scale(.85)" }, "50%": { opacity: 1, transform: "scale(1)" } },
        drawRing: { "0%": { strokeDashoffset: "var(--ring-len)" }, "100%": { strokeDashoffset: "var(--ring-off)" } },
        caret: { "0%,100%": { opacity: 1 }, "50%": { opacity: 0 } },
      },
      animation: {
        "fade-up": "fade-up .45s cubic-bezier(.2,.7,.2,1) both", "fade-in": "fade-in .3s ease both",
        "scale-in": "scale-in .25s cubic-bezier(.2,.7,.2,1) both", pulseDot: "pulseDot 1.2s ease-in-out infinite",
        ring: "drawRing .9s cubic-bezier(.2,.7,.2,1) both", caret: "caret 1s steps(1) infinite",
      },
    },
  },
  plugins: [],
};
