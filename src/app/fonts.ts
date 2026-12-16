import localFont from "next/font/local";

// Atkinson Hyperlegible (Braille Institute, SIL Open Font License), served from
// node_modules at build time: no font is ever fetched from the internet.
export const atkinson = localFont({
  src: "../../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
  variable: "--font-atkinson",
  weight: "200 800",
  display: "swap",
  fallback: ["system-ui", "Segoe UI", "Arial", "sans-serif"],
});

// Used only for codes people read back or type: Request Numbers and Student Codes.
export const atkinsonMono = localFont({
  src: "../../node_modules/@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2",
  variable: "--font-atkinson-mono",
  weight: "200 800",
  display: "swap",
  preload: false,
  fallback: ["ui-monospace", "Consolas", "monospace"],
});
