/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#2F80ED',
        emergency: '#E84545',
        safe: '#21B6A8',
        navy: '#071B2E',
        ink: '#102A43',
      },
    },
  },
  plugins: [],
};
