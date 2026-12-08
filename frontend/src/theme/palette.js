/**
 * The app's colours. tailwind.config.js reads these for the class names (bg-remetra-ink...), and code that
 * can't take a class name (icons, SVG, shadows) imports them from here, so each value lives in one place.
 * Plain CommonJS so the Tailwind config can require it outside the app bundle.
 */

// Figma gives some values more than one semantic token (e.g. background/muted and border/subtle are both
// #f4f0ec). Each shared value is defined once here and every name that uses it points at it.
const INK = '#2a1f1a';      // Figma fill/accent and background/inverse
const OAT = '#f4f0ec';      // Figma background/muted and border/subtle
const OAT_LINE = '#e8e2dc'; // Figma border/default

const colors = {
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
  'remetra-chip-line':      OAT_LINE,
  'remetra-chip-strong':    '#92472a',
  'remetra-peach-line':     '#f2875a',
  'remetra-text-tertiary':  '#7a7068',
  'remetra-line-subtle':    OAT,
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
  'remetra-emergency':      INK,
  'remetra-emergency-label': '#3b2230',
  // Today hub (neutral primary), values from the Figma Theme collection
  'remetra-ink':            INK,  // fill/accent: primary buttons, centre +, Ask Remetra, active tab, logged days
  // Log wash colors
  'remetra-wash-lilac':     '#dcd9f2',
  // Logging sheets (Figma "Logging / …")
  'remetra-ink-soft':       'rgba(26,20,17,0.94)', // button/primary/background
  'remetra-mic':            '#1a1411',  // mic disc behind the listening icon
  'remetra-honey':          '#e8a23a',  // voice waveform, mic halo, bullet dots
  'remetra-text-faint':     '#b5a9a0',  // trailing transcript text
  'remetra-oat':            OAT,  // background/muted: tiles, info notes, food icons, days before joining
  'remetra-oat-line':       OAT_LINE,  // border/default: search field, check-in options, missed days
  'remetra-button-secondary': 'rgba(246, 242, 238, 0.55)', // button/secondary/background
  'remetra-button-ghost':   'rgba(246, 242, 238, 0.38)',   // button/ghost/background
  'remetra-plum':           '#7a3366',  // brand/accent: symptom icon and intensity tag text
  'remetra-plum-wash':      '#f4eaf1',  // brand/accent-subtle: symptom icon and intensity tag background
  'remetra-shadow':         '#63311f',  // colour of every Today shadow
  'remetra-highlight-wash': '#fff6e0',  // highlight/muted: check-in entry icon background
  'remetra-highlight-icon': '#735a27',  // highlight/icon: check-in entry sun
  'remetra-highlight':      '#ffe09e',  // background/highlight: Dinner made check badge
  'remetra-highlight-note': '#fffbf2',  // highlight/background: Highlight info note ("Fits your plan…")
  // Sky behind the Today header
  'remetra-sky-top':        '#fce6c4',
  'remetra-sky-mid':        '#fef2e0',
  'remetra-sky-glow':       '#ffd98a',
  // Sky behind the History header (Figma Screen / 01 History)
  'remetra-history-sky-top':  '#e4d8f2',
  'remetra-history-sky-mid':  '#f6dce2',
  'remetra-history-sky-glow': '#f58c86',
  // Check-in card wash
  'remetra-checkin-wash':   '#f6ddea',
  'remetra-checkin-wash-soft': '#fce7e1',
  'remetra-checkin-glow':   '#ffb894',
  // Check-in suns (Mood sun in Figma)
  'remetra-sun-good-top':   '#ffe3a6',
  'remetra-sun-good-mid':   '#f7a35c',
  'remetra-sun-good-bottom': '#f26a5b',
  'remetra-sun-okay-top':   '#f9b898',
  'remetra-sun-okay-bottom': '#f2875a',
  'remetra-sun-low-top':    '#dec3d6',
  'remetra-sun-low-bottom': '#b286a6',
  'remetra-sun-glow-low':   '#dec2d6',
  'remetra-sun-glow-low-soft': '#f5ebf2',
};

module.exports = { colors };
