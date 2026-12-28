import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ResearchOps — Governed Financial RAG & Eval Workbench",
  description:
    "Hybrid BM25 + vector filing search, sqlglot AST-guarded Text-to-SQL, 55-case automated evaluation harness, OpenTelemetry trace waterfall, and filing tone event study.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased selection:bg-[#09090B] selection:text-white">
        {children}
      </body>
    </html>
  );
}
