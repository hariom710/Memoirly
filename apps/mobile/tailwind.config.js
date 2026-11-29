/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        canvas: '#FBFAF7',
        ink: '#26252A',
        brand: '#7A6BA8',
        lavender: '#EFEAF8',
      },
    },
  },
  plugins: [],
};
