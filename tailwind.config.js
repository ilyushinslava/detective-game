import colors from "tailwindcss/colors.js";

/** @type {import('tailwindcss').Config} */
export default {
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        xs: '380px',
        'h-compact': { raw: '(max-height: 620px)' },
        'h-short': { raw: '(max-height: 759px)' },
        'tv-lobby-wide': { raw: '(min-width: 1600px) and (min-height: 900px)' },
      },
      colors: {
        'neo-scrim': 'rgb(var(--neo-scrim) / <alpha-value>)',
        'neo-glass': 'rgb(var(--neo-glass) / <alpha-value>)',
        background: {
          instruction: 'rgb(var(--neo-background-instruction) / <alpha-value>)',
          main: 'rgb(var(--neo-background-main) / <alpha-value>)',
          surface: 'rgb(var(--neo-background-surface) / <alpha-value>)',
          panel: 'rgb(var(--neo-background-panel) / <alpha-value>)',
          card: 'rgb(var(--neo-background-card) / <alpha-value>)',
          tv: 'rgb(var(--neo-background-tv) / <alpha-value>)',
          controller: 'rgb(var(--neo-background-controller) / <alpha-value>)',
        },
        accent: {
          primary: 'rgb(var(--neo-accent-primary) / <alpha-value>)',
          success: 'rgb(var(--neo-accent-success) / <alpha-value>)',
          danger: 'rgb(var(--neo-accent-danger) / <alpha-value>)',
          warning: 'rgb(var(--neo-accent-warning) / <alpha-value>)',
        },
        border: {
          subtle: 'var(--neo-border-subtle)',
          medium: 'var(--neo-border-medium)',
          strong: 'var(--neo-border-strong)',
          glow: 'var(--neo-border-glow)',
        },
        zinc: { ...colors.zinc, 900: 'rgb(var(--neo-recess) / <alpha-value>)' },
        blue: { ...colors.blue, 950: 'rgb(var(--neo-law-deep) / <alpha-value>)', 500: 'rgb(var(--neo-accent-primary) / <alpha-value>)', 600: 'rgb(var(--neo-law) / <alpha-value>)' },
        rose: { ...colors.rose, 100: 'rgb(var(--neo-alert-text) / <alpha-value>)', 950: 'rgb(var(--neo-alert) / <alpha-value>)', 500: 'rgb(var(--neo-accent-danger) / <alpha-value>)', 600: 'rgb(var(--neo-threat) / <alpha-value>)' },
      },
      fontFamily: {
        sans: 'var(--neo-font-sans)',
        display: 'var(--neo-font-display)',
        mono: 'var(--neo-font-mono)',
        'tv-key': 'var(--neo-font-tv-key)',
      },
      fontSize: {
        'neo-notice': 'var(--neo-font-notice-size)',
        'neo-badge': 'var(--neo-font-badge-size)',
        'neo-caption': 'var(--neo-font-caption-size)',
      },
      borderRadius: {
        'neo-panel': 'var(--neo-radius-panel)',
        'neo-panel-large': 'var(--neo-radius-panel-large)',
        'neo-card': 'var(--neo-radius-card)',
        'neo-control': 'var(--neo-radius-control)',
        'neo-badge': 'var(--neo-radius-badge)',
        'neo-card-compact': 'var(--neo-radius-card-compact)',
        'neo-pill': 'var(--neo-radius-pill)',
      },
      spacing: {
        'neo-inline': 'var(--neo-space-inline)',
        'neo-notice-x': 'var(--neo-space-notice-x)',
        'neo-notice-y': 'var(--neo-space-notice-y)',
        'neo-panel': 'var(--neo-space-panel)',
      },
      boxShadow: {
        'neo-status': 'var(--neo-status-depth)',
        'neo-card': 'var(--neo-card-depth)',
        'neo-tv-panel': 'var(--neo-tv-panel-depth)',
        'neo-notice': 'var(--neo-notice-depth)',
        'neo-law': 'var(--neo-glow-law)',
        'neo-threat': 'var(--neo-glow-threat)',
      },
      zIndex: {
        base: '1',
        elevated: '10',
        'board-overlay': '25',
        header: '30',
        dock: '40',
        modal: '50',
        popover: '60',
        toast: '80',
        curtain: '100',
        critical: '9999',
      },
      keyframes: {
        'liquid-gradient': {
          '0%, 100%': {
            transform: 'translate3d(-4%, -2%, 0) scale(1.06)',
          },
          '50%': {
            transform: 'translate3d(4%, 2%, 0) scale(1.06)',
          },
        },
      },
      transitionDuration: { DEFAULT: 'var(--neo-motion-ui)', 'neo-surface': 'var(--neo-motion-surface)' },
      animation: {
        pulse: 'pulse var(--neo-motion-pulse) cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'liquid': 'liquid-gradient var(--neo-motion-liquid) ease infinite',
      },
    },
  },
  plugins: [],
}
