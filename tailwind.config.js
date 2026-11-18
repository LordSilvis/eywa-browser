/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", '"Segoe UI Variable Text"', '"Segoe UI"', "system-ui", "sans-serif"],
        display: ["Inter", '"Segoe UI Variable Display"', '"Segoe UI"', "system-ui", "sans-serif"],
        serif: ['"Instrument Serif"', "Georgia", "serif"],
        pixel: ["Silkscreen", "monospace"],
      },
      colors: {
        // the theme's text colour, works with /opacity (text-fg/60)
        fg: "rgb(var(--fg) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};
