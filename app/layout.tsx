import type { Metadata } from "next";
import "./auth.css";
import "./skeleton-screen.css";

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
