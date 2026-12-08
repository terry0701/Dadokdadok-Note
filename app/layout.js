import "./globals.css";

export const metadata = {
  title: "다독다독 | Reading & Study Note",
  description: "독서 기록, 매일 학습, 포트폴리오, 도서관 대출·반납 관리 노트",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "다독다독",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#3A3835",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-[#FAF7F2] text-gray-800 antialiased">
        {children}
      </body>
    </html>
  );
}
