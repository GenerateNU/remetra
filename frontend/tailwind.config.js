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
      colors: {
        // Brand palette — warm terracotta/peach tones
        'remetra-accent':         '#eea487',  // primary: labels, titles, links
        'remetra-peach':          '#F8B4A8',  // auth screens brand title, chart fills
        'remetra-orange':         '#fca450',  // food accent / legend dot
        'remetra-coral':          '#D9806E',  // onboarding inputs, medium intensity
        'remetra-rose':           '#C85A4A',  // onboarding text, high intensity, errors
        'remetra-burgundy':       '#B8624F',  // CTAs, save buttons, auth borders
        'remetra-terracotta':     '#ca5e5e',  // chart bar fill
        'remetra-mauve':          '#b2939b',  // screen headers, low intensity, spinners
        'remetra-espresso':       '#5C2E14',  // Dark text on gradient
        'remetra-warm-brown':     '#7A4F35',  // Warmer brown for secondary
        // Structural / semantic
        'remetra-surface':        '#fafafa',  // input & list-item backgrounds
        'remetra-border':         '#ccc',     // generic input / card borders
        'remetra-muted':          '#aaa',     // secondary / meta text
        'remetra-surface-accent': '#fff5f0',  // selected-item card background
        'remetra-text-holder':    '#676767',  // Placeholder text
        // Welcome splash (Remetra v22)
        'remetra-canvas':         '#fef4ee',
        'remetra-primary':        '#b5582f',
        'remetra-text-primary':   '#3b2a24',
        'remetra-text-secondary': '#6e5a50',
        'remetra-ember':          '#c42f55',
        'remetra-sheet':          '#faf8f6',
        'remetra-dawn':           '#fdddcc',
        'remetra-dawn-mid':       '#fef0e7',
        'remetra-chip-line':      '#e8e2dc',
        'remetra-chip-strong':    '#92472a',
        'remetra-peach-line':     '#f2875a',
        'remetra-text-tertiary':  '#7a7068',
        'remetra-line-subtle':    '#f4f0ec',
        'remetra-ember-end':      '#ffe09e',
        // Logging sheets (Figma "Logging / …")
        'remetra-ink':            '#2a1f1a',  // fill/accent: slider fill, solid buttons
        'remetra-ink-soft':       'rgba(26,20,17,0.94)', // button/primary/background
        'remetra-mic':            '#1a1411',  // mic disc behind the listening icon
        'remetra-honey':          '#e8a23a',  // voice waveform, mic halo, bullet dots
        'remetra-text-faint':     '#b5a9a0',  // trailing transcript text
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
      },
    },
  },
  plugins: [],
}