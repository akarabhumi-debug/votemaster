# VoteMaster — Single-Room Live Peer Voting & Award Ceremony

แอปพลิเคชันเว็บแบบ **Mobile-First** สำหรับโหวตสดภายในกลุ่มแบบเรียลไทม์ พร้อมระบบความยุติธรรมซ่อนคะแนน (Blind Fairness), Master List เฉพาะผู้ที่ออนไลน์อยู่จริง, ระบบป้องกันการกดย้อนกลับ 3 ขั้นตอน และเวทีประกาศรางวัลพร้อมกันทุกหน้าจอ

## Tech Stack

- **Framework:** Next.js (App Router) + TypeScript
- **Styling:** Tailwind CSS + Lucide React + HTML5 Canvas Confetti
- **Backend & Realtime:** Supabase (PostgreSQL, Row Level Security, Triggers, RPCs, Realtime Postgres Changes, Realtime Presence)
- **Deployment:** Vercel

---

## 1. การตั้งค่า Supabase

1. สร้างโปรเจกต์ใหม่ที่ [Supabase Dashboard](https://supabase.com/dashboard)
2. ไปที่ **SQL Editor** แล้วคัดลอกคำสั่งทั้งหมดจากไฟล์ `supabase/schema.sql` ไปรัน (Run)
   - สร้างตาราง `room_state` (singleton), `online_participants`, และ `votes`
   - ตั้งค่า Trigger `enforce_vote_rules` (จำกัดสูงสุด 3 คน, ห้ามโหวตตัวเองเมื่อปิดตั้งค่า, ล็อกเมื่อปิดโหวต)
   - ตั้งค่า `ON DELETE CASCADE` และ `ON DELETE SET NULL` เมื่อผู้เข้าร่วมหรือ Room Master ออกจากห้อง
   - สร้าง RPC `get_leaderboard()` (บังคับใช้ Blind Fairness และ Dense Ranking พร้อมรองรับอันดับร่วม)
   - เปิดใช้ Row Level Security (RLS) และเพิ่มทั้ง 3 ตารางเข้า `supabase_realtime` publication
3. ไปที่ **Project Settings → API** แล้วคัดลอกค่าต่อไปนี้:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. การรันบนเครื่อง (Local Development)

```bash
npm install
cp .env.local.example .env.local
```

แก้ไขไฟล์ `.env.local` ด้วยค่าจาก Supabase และตั้งค่ารหัสเข้าห้องตามต้องการ:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
ROOM_SECRET_CODE=SR
ROOM_MASTER_PIN=3333
```

จากนั้นรันเซิร์ฟเวอร์พัฒนา:

```bash
npm run dev
```

> **หมายเหตุ:** หากยังไม่ได้กรอกค่า Supabase ใน `.env.local` ระบบจะทำงานในโหมด In-Memory Local Store ชั่วคราวเพื่อให้ทดลองใช้งานบนเครื่องได้ทันที และจะสลับไปใช้ Supabase โดยอัตโนมัติเมื่อตั้งค่า Environment Variables ครบถ้วน

---

## 3. การ Deploy ขึ้น Vercel

1. Push โค้ดขึ้น GitHub Repository
2. Import โปรเจกต์ใน [Vercel](https://vercel.com/new)
3. เพิ่ม Environment Variables ทั้ง 5 ตัวใน **Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ROOM_SECRET_CODE` (เช่น `SR`)
   - `ROOM_MASTER_PIN` (เช่น `3333`)
4. กด **Deploy**

---

## กติกาการใช้งานโดยย่อ

- **เข้าห้อง:** ทุกคนกรอกชื่อที่แสดง + รหัสลับ (`SR`, ไม่สนตัวพิมพ์เล็ก-ใหญ่) หากเป็น **Room Master** เลือกแท็บ Room Master และกรอก PIN (`3333`)
- **Stealth Room Master:** ชื่อผู้ควบคุมห้องจะอยู่ใน Master List เหมือนทุกคน ไม่มีสัญลักษณ์หรือป้ายใด ๆ แสดงความแตกต่าง
- **โหวตสูงสุด 3 คน:** ให้คะแนน 1–5 ดาวต่อคน และกดบันทึกโพยโหวต
- **Blind Fairness:** ระหว่างเปิดโหวตและมีผู้ควบคุมห้องออนไลน์อยู่ แม้แต่ผู้ควบคุมห้องก็จะไม่เห็นคะแนนหรืออันดับ (เห็นเฉพาะจำนวนผู้ส่งโหวต)
- **ออกจากห้อง = รีเซ็ตคะแนน:** ระบบมีหน้าต่างยืนยัน 3 ขั้นตอนป้องกันการกดย้อนกลับโดยไม่ตั้งใจ หากออกจริงจะลบชื่อและคะแนนโหวตทั้งหมดทันที พร้อมคืนสิทธิ์ให้เพื่อนที่เคยโหวตให้
- **ประกาศรางวัลพร้อมกัน:** ผู้ควบคุมห้องเปิดสวิตช์ **ปิดโหวตและประกาศรางวัล** → นับถอยหลัง `3 → 2 → 1` → ประกาศอันดับ `3 → 2 → 1 (Confetti!)` → สรุปผลทั้งหมด (คัดลอกข้อความ / ดาวน์โหลด CSV ภาษาไทย)
