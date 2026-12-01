/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        imo: {
          blue: '#0088FF',
          darkBlue: '#0066CC',
          lightBlue: '#E6F3FF',
          accent: '#00B0FF',
        },
        slate: {
          850: '#151F32',
          900: '#0F172A',
          950: '#0A0F1D',
        }
      },
    },
  },
  plugins: [],
}
