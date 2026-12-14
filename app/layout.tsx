import type { Metadata } from "next";
import SiteMetrics from "@/components/SiteMetrics";
import "./globals.css";
import "../public/exhibit/ribbon.css";
import "highlight.js/styles/github.min.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const THEME_SCRIPT = `try{if(localStorage.getItem("hs-site-theme")==="light")document.documentElement.dataset.siteTheme="light"}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL("https://humanstudy-hub.com"),
  title: "HumanStudy-Hub",
  description: "Open infrastructure for turning human studies into reusable datasets, runnable experiments, and AI-agent evaluations.",
  icons: {
    icon: [{ url: "/favicon.svg?v=2", type: "image/svg+xml" }],
    shortcut: "/favicon.svg?v=2",
    apple: "/favicon.svg?v=2",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="scroll-smooth" suppressHydrationWarning>
      <head>
        {/* Apply the saved light/dark choice before first paint (see components/ThemeToggle.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <Navbar />
        <main id="main-content" tabIndex={-1} className="flex-grow">
          {children}
        </main>
        <Footer />
        <SiteMetrics />
      </body>
    </html>
  );
}
