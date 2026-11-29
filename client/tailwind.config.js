/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        snakky: {
          50: '#fff5f2',
          100: '#ffe8e2',
          200: '#ffd4c7',
          300: '#ffb39e',
          400: '#ff7e5f',
          500: '#ff4b2b', // Main brand primary
          600: '#e23744', // Accent red
          700: '#c52835',
          800: '#9e222d',
          900: '#7d2028',
          amber: '#fc8019',
          green: '#24963f',
          dark: '#1e2022',
          surface: '#f8f9fa'
        }
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'snakky': '0 8px 30px rgba(0, 0, 0, 0.08)',
        'snakky-hover': '0 14px 40px rgba(255, 75, 43, 0.15)',
      }
    },
  },
  plugins: [],
}
