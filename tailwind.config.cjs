/** @type {import('tailwindcss').Config} */
const defaultTheme = require("tailwindcss/defaultTheme")
module.exports = {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue,mjs}"],
  darkMode: "class", // allows toggling dark mode manually
  theme: {
    extend: {
      fontFamily: {
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto",
          "PingFang SC", "HarmonyOS Sans SC", "MiSans", "HONOR Sans", "OPPO Sans",
          "Microsoft YaHei", "Noto Sans CJK SC", "WenQuanYi Micro Hei",
          ...defaultTheme.fontFamily.sans],
      },
      boxShadow: {
        'glow-sm': '0 0 12px oklch(0.75 0.14 var(--hue) / 0.15)',
        'glow': '0 0 20px oklch(0.75 0.14 var(--hue) / 0.2)',
      },
      transitionDuration: {
        '250': '250ms',
        '350': '350ms',
      },
      transitionTimingFunction: {
        'bounce-subtle': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
}
