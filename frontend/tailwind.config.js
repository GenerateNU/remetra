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
        // Insight states (Ask Remetra, Insights)
        'remetra-trigger-bg':     '#fffbeb',
        'remetra-trigger-line':   '#f59e0b',
        'remetra-trigger-text':   '#78350f',
        'remetra-fine-bg':        '#f0fdf4',
        'remetra-fine-line':      '#247f48',
        'remetra-fine-text':      '#065f46',
        // Symptom calendar + intensity
        'remetra-day-symptoms':   '#c9a3c9',
        'remetra-day-clear':      '#fbd7bf',
        'remetra-day-unlogged':   '#f1ebe6',
        'remetra-day-unlogged-line': '#cdbfb5',
        'remetra-intensity-off':  '#eadfd7',
        // Form errors (login / sign up)
        'remetra-error':          '#dc2626',  // field border
        'remetra-error-soft':     '#fecaca',  // code box border
        'remetra-error-text':     '#7f1d1d',  // message under a field
        // Safety banner
        'remetra-emergency':      '#2a1f1a',
        'remetra-emergency-label': '#3b2230',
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