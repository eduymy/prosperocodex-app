import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { MotionScript } from "@/components/motion/motion-script";
import { ThemeScript } from "@/components/theme/theme-script";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Prospero Codex",
  description: "Base de conocimiento de la scene de PS5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <MotionScript />
      </head>
      <body className="min-h-full flex flex-col">
        <a
          href="#contenido"
          className="sr-only rounded-lg bg-background px-4 py-2 text-sm font-medium text-foreground ring-2 ring-ring focus:not-sr-only focus:fixed focus:block focus:top-2 focus:left-2 focus:z-[60]"
        >
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
