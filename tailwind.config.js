/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#0a0f1e',
          900: '#0d1424',
          850: '#101a30',
          800: '#14203a',
          700: '#1c2b4d',
          600: '#273a63',
        },
        accent: {
          blue: '#3b82f6',
          cyan: '#22d3ee',
          teal: '#2dd4bf',
        },
        success: {
          DEFAULT: '#34d399',
          dim: '#10b981',
        },
        warning: {
          DEFAULT: '#fbbf24',
        },
        danger: {
          DEFAULT: '#f87171',
        },
        ink: {
          DEFAULT: '#e6ecf7',
          muted: '#94a3b8',
          faint: '#64748b',
        },
        light: {
          bg: '#f4f6fb',
          surface: '#ffffff',
          border: '#e2e8f0',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Sora', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(2, 8, 23, 0.35)',
        card: '0 1px 3px rgba(2, 8, 23, 0.12), 0 4px 16px rgba(2, 8, 23, 0.08)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
      },
    },
  },
  plugins: [],
};
