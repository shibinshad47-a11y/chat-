import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CHAT — Private Chat for India",
  description: "Fast, private, real-time messaging for India with +91 OTP login.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d9488",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className="min-h-[100dvh] bg-teal-50/40 font-sans text-slate-900 antialiased selection:bg-teal-200 selection:text-teal-950">
        {children}
      </body>
    </html>
  );
}
