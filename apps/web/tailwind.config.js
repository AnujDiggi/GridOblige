/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9ebff',
          500: '#1d6fe8',
          600: '#1557c0',
          700: '#12469b',
          900: '#0d2b5c',
        },
      },
    },
  },
  plugins: [],
};
