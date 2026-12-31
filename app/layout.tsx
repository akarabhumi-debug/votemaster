import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VoteMaster — ระบบโหวตสดและประกาศรางวัลแบบเรียลไทม์',
  description:
    'แอปพลิเคชันโหวตสดภายในกลุ่มแบบเรียลไทม์ พร้อมระบบความยุติธรรมซ่อนคะแนนและเวทีประกาศรางวัลพร้อมกันทุกหน้าจอ',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#4f46e5',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
