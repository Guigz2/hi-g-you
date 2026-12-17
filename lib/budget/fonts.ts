import { Inter, Silkscreen, Space_Grotesk } from "next/font/google";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const silkscreen = Silkscreen({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-silkscreen",
  display: "swap",
});

/** Classes à poser sur la racine de /budget pour exposer les polices. */
export const budgetFontVariables = `${inter.variable} ${spaceGrotesk.variable} ${silkscreen.variable}`;
