# ตั้งค่า Login with Discord และบอทส่ง DM

ระบบใช้ Discord application เดียวกันทำ 2 อย่าง:

- **Login with Discord** — ผู้ใช้เข้าสู่ระบบด้วยบัญชี Discord (ขอแค่ชื่อและรูปโปรไฟล์ scope `identify`)
- **บอท** — ส่งแจ้งเตือนราคาของแต่ละคนเข้าข้อความส่วนตัว (DM) ของคนนั้น

ข่าวสรุปรายวันยังส่งผ่าน webhook เข้าห้องรวมเหมือนเดิม ไม่เกี่ยวกับขั้นตอนนี้
การส่ง DM ผ่านบอทไม่มีค่าใช้จ่าย

## 1. สร้าง application

1. เปิด https://discord.com/developers/applications แล้วกด **New Application** ตั้งชื่อ (เช่น `Shariah Stock Watch`)
2. หน้า **General Information** คัดลอก **Application ID** ใส่ `.env`:
   ```
   DISCORD_CLIENT_ID=123456789012345678
   ```

## 2. ตั้งค่า OAuth2 (สำหรับ login)

1. ไปที่หน้า **OAuth2**
2. **Client Secret** กด **Reset Secret** แล้วคัดลอกใส่ `.env`:
   ```
   DISCORD_CLIENT_SECRET=...
   ```
3. **Redirects** กด **Add Redirect** แล้วใส่ `CLIENT_ORIGIN` ตามด้วย `/api/auth/discord/callback` ให้ตรงทุกตัวอักษร:
   - `npm run dev` → `http://localhost:5173/api/auth/discord/callback`
   - Docker → `http://localhost:8080/api/auth/discord/callback` (หรือ `PUBLIC_URL` ของคุณ)

   ใส่ได้หลายอันถ้าใช้ทั้งสองแบบ

## 3. สร้างบอท

1. ไปที่หน้า **Bot** กด **Reset Token** แล้วคัดลอกใส่ `.env`:
   ```
   DISCORD_BOT_TOKEN=...
   ```
   token นี้เท่ากับรหัสผ่านของบอท ห้ามแชร์หรือ commit ขึ้น git
2. ไม่ต้องเปิด Privileged Gateway Intents ใด ๆ
3. ถ้าไม่อยากให้คนอื่นเชิญบอทไปเซิร์ฟเวอร์อื่น ปิด **Public Bot** ได้

## 4. เชิญบอทเข้าเซิร์ฟเวอร์

Discord ให้บอทส่ง DM ได้เฉพาะคนที่อยู่เซิร์ฟเวอร์เดียวกับบอท

1. หน้า **OAuth2 → URL Generator** เลือก scope **bot** (ไม่ต้องเลือก permission)
2. เปิด URL ที่ได้ เลือกเซิร์ฟเวอร์ของคุณ แล้วกด **Authorize**

## 5. ID และลิงก์เชิญของเซิร์ฟเวอร์

1. ใน Discord เปิด **User Settings → Advanced → Developer Mode**
2. คลิกขวาที่ไอคอนเซิร์ฟเวอร์ → **Copy Server ID** ใส่ `.env`:
   ```
   DISCORD_GUILD_ID=123456789012345678
   ```
   ใช้แยกว่าผู้ใช้ "ยังไม่ได้เข้าเซิร์ฟเวอร์" หรือ "ปิด DM" เพื่อบอกวิธีแก้ที่ถูกต้อง
3. คลิกขวาที่เซิร์ฟเวอร์ → **Invite People** → แก้ลิงก์ให้ **ไม่หมดอายุ** แล้วใส่ `.env`:
   ```
   DISCORD_INVITE_URL=https://discord.gg/xxxxxxx
   ```
   ลิงก์นี้แสดงในหน้าบัญชีให้คนที่ยังไม่ได้เข้าเซิร์ฟเวอร์

## 6. รันใหม่และทดสอบ

รัน `npm run dev` ใหม่ ควรเห็น:

```
[auth] Login with Discord is on
[alerts] DMs via the Discord bot, shared channel as fallback, checking on "*/5 * * * *"
```

แล้วเปิดหน้าเว็บ กด **เข้าสู่ระบบ** → ยอมรับใน Discord → ระบบพาไปหน้า **บัญชีและการรับแจ้งเตือน**
กด **ส่ง DM ทดสอบ** ต้องมีข้อความจากบอทเข้า DM

## ห้องแจ้งเตือนรวม (`DISCORD_WEBHOOK_URL`)

webhook เดิมยังใช้ได้ แต่เปลี่ยนบทบาทเป็นห้องรวม:

- มีบอท → ผู้ใช้เลือกในหน้าบัญชีได้ว่า "ถ้า DM ส่งไม่ถึง ให้ส่งเข้าห้องรวมแทน" (ข้อความจะแท็กชื่อคนนั้น)
- ไม่มีบอท → แจ้งเตือนทุกคนเข้าห้องรวม พร้อมแท็กชื่อเจ้าของกฎ
- ไม่มีทั้งบอทและ webhook → กฎถูกบันทึกแต่ไม่ส่ง

## แก้ปัญหา

| อาการ                                       | สาเหตุ / วิธีแก้                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Discord ขึ้น `Invalid OAuth2 redirect_uri`  | Redirect ในข้อ 2 ไม่ตรงกับ `CLIENT_ORIGIN` + `/api/auth/discord/callback` (เช็ก http/https, พอร์ต, `/` ท้าย)                    |
| หน้า login ขึ้น "ลิงก์หมดอายุหรือไม่ตรงกัน" | เปิดหน้า login ค้างไว้นานเกิน 10 นาที หรือเริ่มจากคนละ origin (เช่น `127.0.0.1` กับ `localhost`) — เริ่มใหม่จาก `CLIENT_ORIGIN` |
| สถานะ DM "ยังไม่ได้เข้าเซิร์ฟเวอร์"         | ผู้ใช้ต้องเข้าเซิร์ฟเวอร์ที่บอทอยู่ (ลิงก์จาก `DISCORD_INVITE_URL`)                                                             |
| สถานะ DM "DM ถูกปิด"                        | ผู้ใช้คลิกขวาที่เซิร์ฟเวอร์ → **Privacy Settings** → เปิด **Direct Messages** แล้วกดทดสอบอีกครั้ง                               |
| ทดสอบแล้วขึ้น `HTTP 401`                    | `DISCORD_BOT_TOKEN` ผิดหรือถูก reset แล้ว — reset ใหม่และแก้ `.env`                                                             |

## อัปเกรดจากเวอร์ชันที่ยังไม่มีบัญชี

กฎแจ้งเตือนที่มีอยู่เดิม (ยังไม่มีเจ้าของ) จะถูกยกให้ **บัญชีแรกที่ login** โดยอัตโนมัติ
ระหว่างที่ยังไม่มีใคร login กฎเดิมยังส่งเข้าห้องรวม (`DISCORD_WEBHOOK_URL`) ตามปกติ
