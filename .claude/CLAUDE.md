# monitor-server — คู่มือสำหรับ Claude

## อ่าน memory ก่อนทำงานทุกครั้ง

ก่อนเริ่มทำอะไรก็ตาม ให้อ่านไฟล์ใน `.claude/memory/` ก่อนเสมอ:

1. อ่าน `MEMORY.md` เพื่อดูภาพรวม
2. อ่านไฟล์ที่เกี่ยวข้องกับงานที่จะทำ

## เขียน memory ทุกครั้งที่มีการเปลี่ยนแปลง

อัพเดท `.claude/memory/` ทันทีเมื่อ:
- เพิ่ม/แก้/ลบ ไฟล์หรือ component
- เพิ่ม API route หรือเปลี่ยน data structure
- ตัดสินใจเรื่อง architecture หรือ design
- user บอกว่าชอบหรือไม่ชอบอะไร
- แก้ bug ที่มีสาเหตุไม่ชัดเจน

ไฟล์ memory ที่ต้องดูแล:
- `project.md` — ภาพรวม stack, architecture, env vars
- `structure.md` — file tree ปัจจุบัน + API routes
- `decisions.md` — เหตุผลที่เลือกทำหรือไม่ทำอะไร
- `feedback.md` — สิ่งที่ user ชอบ/ไม่ชอบ

## Stack

- **Backend**: Go + Gin, Alpine Docker
- **Frontend**: Next.js 16, Tailwind CSS v4, TypeScript, bun
- **Realtime**: WebSocket (`/ws?token=`)
- **Deploy**: `backend/docker-compose.yml` คือ production จริง

## กฎที่ต้องทำตาม

| เรื่อง | ทำ | ไม่ทำ |
|--------|-----|--------|
| Package manager | `bun`, `bunx` | `npm`, `npx` |
| Styling | Tailwind utility class | CSS-in-JS, inline style |
| Graph | เส้นอย่างเดียว | gradient fill, shadow |
| Docker config | แก้ `backend/docker-compose.yml` ก่อน | แก้แค่ root compose |
| Desktop layout | `h-screen` + 4-row grid | เปลี่ยน layout โดยไม่ถาม |
