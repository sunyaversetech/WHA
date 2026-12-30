// The fonts a business website can use (lib/site/theme.ts lists them).
// Self-hosted by next/font. preload is off: the browser only downloads the
// one or two fonts a site actually uses. Plus Jakarta Sans and Bricolage
// Grotesque come from the root layout.
import {
  Archivo_Black,
  Bebas_Neue,
  Cormorant_Garamond,
  DM_Sans,
  DM_Serif_Display,
  Fraunces,
  Inter,
  Lora,
  Manrope,
  Nunito,
  Oswald,
  Playfair_Display,
  Poppins,
  Work_Sans,
} from "next/font/google";

const inter = Inter({ subsets: ["latin"], variable: "--site-font-inter", display: "swap", preload: false });
const dmsans = DM_Sans({ subsets: ["latin"], variable: "--site-font-dmsans", display: "swap", preload: false });
const manrope = Manrope({ subsets: ["latin"], variable: "--site-font-manrope", display: "swap", preload: false });
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--site-font-poppins",
  display: "swap",
  preload: false,
});
const nunito = Nunito({ subsets: ["latin"], variable: "--site-font-nunito", display: "swap", preload: false });
const worksans = Work_Sans({ subsets: ["latin"], variable: "--site-font-worksans", display: "swap", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--site-font-playfair", display: "swap", preload: false });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--site-font-fraunces", display: "swap", preload: false });
const lora = Lora({ subsets: ["latin"], variable: "--site-font-lora", display: "swap", preload: false });
const dmserif = DM_Serif_Display({ subsets: ["latin"], weight: "400", variable: "--site-font-dmserif", display: "swap", preload: false });
const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--site-font-cormorant",
  display: "swap",
  preload: false,
});
const oswald = Oswald({ subsets: ["latin"], variable: "--site-font-oswald", display: "swap", preload: false });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", variable: "--site-font-bebas", display: "swap", preload: false });
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--site-font-archivo", display: "swap", preload: false });

/** Class names that define every site font's CSS variable. */
export const siteFontVariables = [
  inter,
  dmsans,
  manrope,
  poppins,
  nunito,
  worksans,
  playfair,
  fraunces,
  lora,
  dmserif,
  cormorant,
  oswald,
  bebas,
  archivo,
]
  .map((f) => f.variable)
  .join(" ");
