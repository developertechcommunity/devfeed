/** @type {import('tailwindcss').Config} */
module.exports = {
  // Web'de karanlık tema işletim sistemi ayarına değil class'a baksın:
  // NativeWind "media" modunda renk şemasını elle değiştirmeye izin vermiyor.
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // Hazır tonu (#71717a) siyah zeminde küçük yazı için yeterince okunaklı değil
        zinc: { 500: "#878791" },
      },
    },
  },
  plugins: [],
};
