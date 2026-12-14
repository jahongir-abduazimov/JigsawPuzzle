import type { Metadata, Viewport } from "next";
import { Onest, Unbounded } from "next/font/google";
import "./globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin", "latin-ext"] });
const unbounded = Unbounded({ variable: "--font-unbounded", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: "Jumboq",
  description: "100 ta rasm va o'z rasmlaringiz bilan jigsaw puzzle",
};

export const viewport: Viewport = { themeColor: "#f2f2f0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uz" className={`${onest.variable} ${unbounded.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
