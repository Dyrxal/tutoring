import type { Metadata } from "next";
import "./globals.css";
import "./graph-plot.css";
import "./leaderboard.css";
import "./shop.css";

export const metadata: Metadata = {
  title: "Notation Education",
  description: "Lessons, practice and progress for focused tutoring.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
