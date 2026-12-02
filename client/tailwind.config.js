/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['selector', '[data-theme="obsidian"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        display: ['"DM Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        plate: 'var(--bg-plate)',
        elevated: 'var(--bg-elevated)',
        recessed: 'var(--bg-recessed)',
        ink: {
          DEFAULT: 'var(--ink-primary)',
          secondary: 'var(--ink-secondary)',
          muted: 'var(--ink-muted)',
        },
        line: {
          DEFAULT: 'var(--border-hairline)',
          strong: 'var(--border-strong)',
        },
        signal: {
          DEFAULT: 'var(--accent-signal)',
          soft: 'var(--accent-signal-soft)',
        },
        moss: {
          DEFAULT: 'var(--accent-moss)',
          soft: 'var(--accent-moss-soft)',
        },
        ochre: {
          DEFAULT: 'var(--accent-ochre)',
          soft: 'var(--accent-ochre-soft)',
        },
        cobalt: {
          DEFAULT: 'var(--accent-cobalt)',
          soft: 'var(--accent-cobalt-soft)',
        },
        plum: {
          DEFAULT: 'var(--accent-plum)',
          soft: 'var(--accent-plum-soft)',
        },
        // Compatibility aliases mapped to Atelier semantic tokens
        background: 'var(--bg-canvas)',
        surface: {
          DEFAULT: 'var(--bg-plate)',
          hover: 'var(--bg-elevated)',
          active: 'var(--bg-recessed)',
          border: 'var(--border-hairline)',
        },
        brand: {
          50: '#fef4f2',
          100: '#fde5df',
          400: 'var(--accent-signal)',
          500: 'var(--accent-signal)',
          600: 'var(--accent-signal-hover)',
          700: 'var(--accent-signal-hover)',
        },
        accent: {
          green: 'var(--accent-moss)',
          amber: 'var(--accent-ochre)',
          rose: 'var(--accent-signal)',
          purple: 'var(--accent-plum)',
          cyan: 'var(--accent-cobalt)',
          teal: 'var(--accent-cobalt)',
        },
        'ios-amber': 'var(--accent-ochre)',
        'ios-emerald': 'var(--accent-moss)',
        'ios-electric': 'var(--accent-cobalt)',
        'ios-purple': 'var(--accent-plum)',
        'ios-rose': 'var(--accent-signal)',
        'ios-cyan': 'var(--accent-cobalt)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.35rem',
        '4xl': '1.75rem',
        'squircle': '1.25rem',
      },
      boxShadow: {
        'plate': 'var(--shadow-plate)',
        'elevated': 'var(--shadow-elevated)',
        'recessed': 'var(--shadow-recessed)',
        'hardware': 'var(--shadow-hardware)',
        'ambient': 'var(--shadow-elevated)',
        'ambient-sm': 'var(--shadow-plate)',
        'inner-light': 'var(--shadow-bezel)',
        'ios-ambient': 'var(--shadow-plate)',
        'ios-diffuse': 'var(--shadow-elevated)',
        'glow-cyan': 'var(--shadow-plate)',
        'glow-brand': 'var(--shadow-plate)',
        'glow-amber': 'var(--shadow-plate)',
        'glow-green': 'var(--shadow-plate)',
        'glow-purple': 'var(--shadow-plate)',
        'glow-rose': 'var(--shadow-plate)',
      },
      minHeight: {
        'touch': '48px',
      },
      minWidth: {
        'touch': '48px',
      },
    },
  },
  plugins: [],
};
