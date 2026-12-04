import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { DisableNumberInputWheel } from "@/components/providers/disable-number-input-wheel";
import { QueryProvider } from "@/components/providers/query-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Adega GS",
  description: "Sistema de gestão da Adega GS",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <DisableNumberInputWheel />
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
