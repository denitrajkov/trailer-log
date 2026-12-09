import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { ToastHost } from "@/components/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrailerLog · Fleet inspections",
  description: "Trailer inspection and handoff management for Yopo Expedite",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {children}
        <ToastHost />
        <Analytics />
      </body>
    </html>
  );
}
