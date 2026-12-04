
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}"
  ],
  presets: [require('nativewind/preset')],
  // "class" (not the default "media") so NativeWind on web doesn't throw when the page sets a color scheme.
  // The app is light-only (app.json userInterfaceStyle), so this doesn't change how anything looks.
  darkMode: 'class',
  theme: {
    extend: {
      // Defined in src/theme/palette.js, which app code also imports for icon, SVG and shadow colours
      colors: require('./src/theme/palette').colors,
      borderRadius: {
        card: '24px',  // Today cards, check-in options, entry rows
        meal: '20px',  // saved meal cards
        tile: '18px',  // Say it / Scan tiles
        note: '16px',  // info notes
      },
      fontSize: {
        // Brand wordmark used across onboarding screens
        brand: '32px',
      },
      fontFamily: {
        lora:              ['Lora_400Regular'],
        ptserif:           ['PTSerif_400Regular'],
        prata:             ['Prata_400Regular'],
        figtree:           ['Figtree_400Regular'],
        'figtree-semibold': ['Figtree_600SemiBold'],
        'figtree-bold':     ['Figtree_700Bold'],
      },
    },
  },
  plugins: [],
}