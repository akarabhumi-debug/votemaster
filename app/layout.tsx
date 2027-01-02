import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://votemaster-chi.vercel.app'),
  applicationName: 'VoteMaster',
  title: 'VoteMaster — ระบบโหวตสดและประกาศรางวัลแบบเรียลไทม์',
  description:
    'แอปพลิเคชันโหวตสดภายในกลุ่มแบบเรียลไทม์ พร้อมระบบความยุติธรรมซ่อนคะแนนและเวทีประกาศรางวัลพร้อมกันทุกหน้าจอ',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'VoteMaster',
    statusBarStyle: 'default',
  },
  openGraph: {
    title: 'VoteMaster',
    description: 'ระบบโหวตสดและประกาศรางวัลแบบเรียลไทม์',
    images: [{ url: '/og-icon.png', width: 512, height: 512, alt: 'VoteMaster' }],
  },
  twitter: {
    card: 'summary',
    title: 'VoteMaster',
    description: 'ระบบโหวตสดและประกาศรางวัลแบบเรียลไทม์',
    images: ['/og-icon.png'],
  },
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
