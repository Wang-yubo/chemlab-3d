/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        lab: {
          bg: '#0b1118',
          panel: 'rgba(16,24,34,0.72)',
          line: 'rgba(120,180,220,0.18)',
          cyan: '#37d6e8',
          amber: '#f5b544',
          danger: '#ff5d5d',
          ok: '#5dde9a',
        },
      },
      fontFamily: {
        chem: ['"Times New Roman"', 'Georgia', 'serif'],
      },
      backdropBlur: { panel: '14px' },
    },
  },
  plugins: [],
};
