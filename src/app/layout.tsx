import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { FinanceMotion } from "@/components/finance-motion";
import { Toaster } from "@/components/ui/sonner";
import { DESKTOP_CHROME_BOOT_SCRIPT } from "@/lib/clara-desktop";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "./tuffui.css";
import "./monevo.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Monevo · Finanças e organização pessoal",
  description: "Controle de entradas, saídas, investimentos e metas.",
  applicationName: "Monevo",
  appleWebApp: {
    capable: true,
    title: "Monevo",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: "/app-icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f4" },
    { media: "(prefers-color-scheme: dark)", color: "#08090a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <script
          dangerouslySetInnerHTML={{ __html: DESKTOP_CHROME_BOOT_SCRIPT }}
        />
      </head>
      <body className="min-h-full" suppressHydrationWarning>
        <div className="desktop-titlebar" aria-hidden="true" />
        <FinanceMotion>
          {children}
          <Toaster />
        </FinanceMotion>
      </body>
    </html>
  );
}
