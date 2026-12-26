import { CookbookProvider } from './cookbook/CookbookProvider';
import type { Metadata } from "next";
import Image from "next/image";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Link from 'next/link';
import logo from "./logo.jpg";
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Cyber Ochmistrz",
  description: "Aplikacja pomagająca w przygotowaniu zaopatrzenia na rejsach.",
  manifest:  process.env.__NEXT_ROUTER_BASEPATH + "/manifest.webmanifest"
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <nav className="border-b">
          <div className="container mx-auto py-4 px-4">
            <div className="flex items-center flex-wrap gap-3 justify-between">
              <div className="flex items-center gap-3">
                <Image
                  src={logo}
                  alt="Cyber Ochmistrz Logo"
                  className="rounded-lg shadow-md w-10 h-10"
                />
                <Link href="/" className="text-lg font-bold">
                  Cyber Ochmistrz
                </Link>
              </div>
              <div className="flex flex-wrap gap-4">
                <Link href="/cookbook" className="text-link">Książka</Link>
                <Link href="/recipes" className="text-link">
                  Przepisy
                </Link>
                <Link href="/cruises" className="text-link">
                  Rejsy
                </Link>
                <Link href="/supplies" className="text-link">
                  Składniki
                </Link>
              </div>
            </div>
          </div>
        </nav>
        <CookbookProvider>{children}</CookbookProvider>
      </body>
    </html>
  );
}
