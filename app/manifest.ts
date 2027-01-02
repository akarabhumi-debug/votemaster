import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VoteMaster',
    short_name: 'VoteMaster',
    description:
      'แอปพลิเคชันโหวตสดภายในกลุ่มแบบเรียลไทม์ พร้อมระบบความยุติธรรมซ่อนคะแนนและเวทีประกาศรางวัลพร้อมกันทุกหน้าจอ',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#4f46e5',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/og-icon.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
