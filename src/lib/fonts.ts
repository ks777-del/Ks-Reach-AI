import {
  Anton,
  Archivo_Black,
  Bangers,
  Bebas_Neue,
  Bricolage_Grotesque,
  Caveat,
  DM_Mono,
  DM_Sans,
  Inter,
  Instrument_Serif,
  Lobster,
  Luckiest_Guy,
  Montserrat,
  Oswald,
  Pacifico,
  Permanent_Marker,
  Playfair_Display,
  Poppins,
  Press_Start_2P,
  Rubik_Mono_One,
} from "next/font/google";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--nf-display", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--nf-serif", display: "swap" });
const body = DM_Sans({ subsets: ["latin"], variable: "--nf-body", display: "swap" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--nf-mono", display: "swap" });

const anton = Anton({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-anton" });
const bangers = Bangers({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-bangers" });
const montserrat = Montserrat({ subsets: ["latin"], display: "swap", preload: false, weight: "900", variable: "--f-montserrat" });
const poppins = Poppins({ subsets: ["latin"], display: "swap", preload: false, weight: "800", variable: "--f-poppins" });
const permanent = Permanent_Marker({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-permanent" });
const bebas = Bebas_Neue({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-bebas" });
const oswald = Oswald({ subsets: ["latin"], display: "swap", preload: false, weight: "700", variable: "--f-oswald" });
const playfair = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false, weight: "800", variable: "--f-playfair" });
const pacifico = Pacifico({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-pacifico" });
const lobster = Lobster({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-lobster" });
const rubikmono = Rubik_Mono_One({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-rubikmono" });
const archivo = Archivo_Black({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-archivo" });
const luckiest = Luckiest_Guy({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-luckiest" });
const pixel = Press_Start_2P({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--f-pixel" });
const caveat = Caveat({ subsets: ["latin"], display: "swap", preload: false, weight: "700", variable: "--f-caveat" });
const inter = Inter({ subsets: ["latin"], display: "swap", preload: false, weight: "900", variable: "--f-inter" });

export const fontVariables = [
  display, serif, body, mono, anton, bangers, montserrat, poppins, permanent, bebas, oswald, playfair,
  pacifico, lobster, rubikmono, archivo, luckiest, pixel, caveat, inter,
]
  .map((f) => f.variable)
  .join(" ");
