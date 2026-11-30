import type { Metadata, Viewport } from "next";
import "./globals.css";

const SITE = process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://ai-talk-room.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Adissam's AI Talk",
  description: "Claude·Gemini·Qwen 등 여러 회사 AI가 한 방에서 대화하고, 네이버·유튜브·인스타·스레드 콘텐츠를 함께 만드는 아디쌤의 AI 오피스 톡방",
  applicationName: "Adissam's AI Talk",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    siteName: "Adissam's AI Talk",
    title: "Adissam's AI Talk",
    description: "여러 회사 AI가 한 방에 모여 대화하고 일하는 아디쌤의 AI 오피스 톡방",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Adissam's AI Talk" }],
    locale: "ko_KR",
  },
  twitter: { card: "summary_large_image", title: "Adissam's AI Talk", images: ["/og.png"] },
  appleWebApp: { capable: true, title: "AI Talk", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#2B2A2A" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Do+Hyeon&family=IBM+Plex+Sans+KR:wght@400;500;600;700&family=Silkscreen&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
