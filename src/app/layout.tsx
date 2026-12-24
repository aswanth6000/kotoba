import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { Analytics } from "@vercel/analytics/next";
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
  title: "Kotoba — the daily word",
  applicationName: "Kotoba",
  description: "Play Kotoba, a five-letter daily word puzzle with six guesses and one shared answer.",
  openGraph: {
    title: "Kotoba — the daily word",
    description: "A five-letter daily word puzzle. Six guesses, one shared answer.",
    siteName: "Kotoba",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Kotoba — the daily word",
    description: "A five-letter daily word puzzle. Six guesses, one shared answer.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full min-w-[320px] flex flex-col bg-background font-sans text-foreground">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-center" />
          </TooltipProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
