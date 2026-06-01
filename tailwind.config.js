/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        blue: {
          50: '#f0f6ff',
          100: '#e0ecff',
          200: '#c7dffe',
          300: '#a4c9ff',
          400: '#7aacff',
          500: '#4a7fdb',
          600: '#103e7b',
          700: '#0d2e5c',
          800: '#0a2148',
          900: '#071530',
        }
      }
    }
  },
  plugins: [],
}
