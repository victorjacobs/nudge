import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nudge — MSN Messenger Archive",
  description: "A private, local viewer for Adium MSN chat logs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
