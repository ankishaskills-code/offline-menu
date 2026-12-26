/** Tailwind v3: supports older Android System WebView (Chrome 90+), unlike v4. */
export default {
  content: ['./index.html', './guest/index.html', './guest/admin/index.html', './guest/kitchen/index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'scale(1)' } },
      },
      // Short and GPU-friendly (opacity/transform only) for low-end tablets
      animation: {
        'fade-in': 'fade-in 160ms ease-out',
        'pop-in': 'pop-in 180ms ease-out',
      },
      colors: {
        ink: { 950: '#0f0d0b', 900: '#17130f', 800: '#211b16', 700: '#2e261f', 600: '#4a3f35' },
        cream: '#f4ede2',
        muted: '#a89a8a',
        gold: '#c8a96a',
        chili: '#e2553f',
        veg: '#2e9e4f',
        nonveg: '#c0392b',
      },
    },
  },
  plugins: [],
}
