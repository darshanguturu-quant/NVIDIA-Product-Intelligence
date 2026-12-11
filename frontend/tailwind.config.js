/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        nv: { DEFAULT: "#76B900", dark: "#5C9100", light: "#E8F5CC", tint: "#F4FAE6" },
        ink: { 950: "#0B0D0E", 900: "#111315", 800: "#1A1D1F", 700: "#2A2E31", 600: "#4B5155", 500: "#6B7378", 400: "#9AA1A6", 300: "#C9CED1", 200: "#E4E7E9", 100: "#F1F3F4", 50: "#F8F9F9" },
      },
      fontFamily: { sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(16,24,28,.06), 0 1px 1px rgba(16,24,28,.04)", pop: "0 8px 24px rgba(16,24,28,.12)" },
    },
  },
  plugins: [],
};
