import type { DmStatus, Me } from '@shared/types';

export type Tone = 'ok' | 'warn' | 'neutral';

export interface DmStatusInfo {
  tone: Tone;
  /** Short status shown next to the account */
  label: string;
  /** What it means and what to do about it */
  help: string;
}

export const DM_STATUS_INFO: Record<DmStatus, DmStatusInfo> = {
  ok: {
    tone: 'ok',
    label: 'รับ DM ได้',
    help: 'แจ้งเตือนจะส่งเข้าข้อความส่วนตัว (DM) ใน Discord ของคุณ',
  },
  unknown: {
    tone: 'neutral',
    label: 'ยังไม่ได้ทดสอบ',
    help: 'กด "ส่ง DM ทดสอบ" เพื่อดูว่าบอทส่งข้อความหาคุณได้',
  },
  dm_closed: {
    tone: 'warn',
    label: 'DM ถูกปิด',
    help: 'Discord ไม่ยอมให้บอทส่งข้อความหาคุณ เปิด "อนุญาตข้อความส่วนตัวจากสมาชิกเซิร์ฟเวอร์" ในการตั้งค่าความเป็นส่วนตัวของเซิร์ฟเวอร์ แล้วกดทดสอบอีกครั้ง',
  },
  not_in_server: {
    tone: 'warn',
    label: 'ยังไม่ได้เข้าเซิร์ฟเวอร์',
    help: 'บอทส่ง DM ได้เฉพาะคนที่อยู่เซิร์ฟเวอร์เดียวกัน เข้าร่วมเซิร์ฟเวอร์ของบอทก่อน แล้วกดทดสอบอีกครั้ง',
  },
};

/** The account needs attention: alerts will not reach it by DM. */
export function needsDmAttention(user: Pick<Me, 'dmStatus'> | null | undefined): boolean {
  return !!user && DM_STATUS_INFO[user.dmStatus].tone === 'warn';
}

const LOGIN_ERRORS: Record<string, string> = {
  cancelled: 'ยกเลิกการเข้าสู่ระบบแล้ว ลองอีกครั้งเมื่อพร้อม',
  state: 'ลิงก์เข้าสู่ระบบหมดอายุหรือไม่ตรงกัน เริ่มเข้าสู่ระบบใหม่อีกครั้ง',
  discord: 'Discord ไม่ตอบกลับ ลองอีกครั้งในอีกสักครู่',
  unavailable:
    'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า Login with Discord (DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET)',
};

/** Thai message for the `?error=` code the login callback redirects with. */
export function loginErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return LOGIN_ERRORS[code] ?? 'เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง';
}

/** Only same-site paths survive as the "return to" target (mirrors the server's check). */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (raw.startsWith('/api/') || raw.startsWith('/login')) return '/';
  return raw;
}
