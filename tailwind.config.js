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
      },
      colors: {
        background: {
          main: 'rgb(var(--neo-background-main) / <alpha-value>)',
          surface: 'rgb(var(--neo-background-surface) / <alpha-value>)',
          panel: 'rgb(var(--neo-background-panel) / <alpha-value>)',
          card: 'rgb(var(--neo-background-card) / <alpha-value>)',
          tv: 'rgb(var(--neo-background-tv) / <alpha-value>)',
          controller: 'rgb(var(--neo-background-controller) / <alpha-value>)',
        },
        accent: {
          primary: 'rgb(var(--neo-accent-primary) / <alpha-value>)',
          secondary: 'rgb(var(--neo-accent-secondary) / <alpha-value>)',
          success: 'rgb(var(--neo-accent-success) / <alpha-value>)',
          danger: 'rgb(var(--neo-accent-danger) / <alpha-value>)',
          warning: 'rgb(var(--neo-accent-warning) / <alpha-value>)',
          purple: 'rgb(var(--neo-accent-purple) / <alpha-value>)',
        },
        border: {
          subtle: 'var(--neo-border-subtle)',
          medium: 'var(--neo-border-medium)',
          strong: 'var(--neo-border-strong)',
          glow: 'var(--neo-border-glow)',
        },
        blue: { ...colors.blue, 500: 'rgb(var(--neo-accent-primary) / <alpha-value>)', 600: 'rgb(var(--neo-law) / <alpha-value>)' },
        rose: { ...colors.rose, 500: 'rgb(var(--neo-accent-danger) / <alpha-value>)', 600: 'rgb(var(--neo-threat) / <alpha-value>)' },
      },
      fontFamily: {
        sans: 'var(--neo-font-sans)',
        display: 'var(--neo-font-display)',
        mono: 'var(--neo-font-mono)',
      },
      fontSize: { 'neo-notice': 'var(--neo-font-notice-size)' },
      borderRadius: {
        'neo-panel': 'var(--neo-radius-panel)',
        'neo-control': 'var(--neo-radius-control)',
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
        'neo-card': 'var(--neo-card-depth)',
        'neo-notice': 'var(--neo-notice-depth)',
      },
      keyframes: {
        'liquid-gradient': {
          '0%, 100%': {
            'background-position': '0% 50%',
          },
          '50%': {
            'background-position': '100% 50%',
          },
        },
      },
      animation: {
        'liquid': 'liquid-gradient var(--neo-motion-liquid) ease infinite',
      },
    },
  },
  plugins: [],
}
