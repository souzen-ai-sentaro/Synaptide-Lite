import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Synaptide",
  description: "Local AI Partner Environment",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="w-full overflow-x-hidden">
      <body className="w-full overflow-x-hidden break-words antialiased bg-[#0d0d0d] text-neutral-200">
        {children}
      </body>
    </html>
  );
}