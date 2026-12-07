import { describe, expect, it } from 'vitest';
import { DM_STATUSES } from '@shared/types';
import { DM_STATUS_INFO, loginErrorMessage, needsDmAttention, safeNext } from '../lib/auth';

describe('DM status', () => {
  it('describes every status the server can report', () => {
    for (const status of DM_STATUSES) expect(DM_STATUS_INFO[status].label).toBeTruthy();
  });

  it('flags only the statuses that stop DMs', () => {
    expect(needsDmAttention({ dmStatus: 'dm_closed' })).toBe(true);
    expect(needsDmAttention({ dmStatus: 'not_in_server' })).toBe(true);
    expect(needsDmAttention({ dmStatus: 'ok' })).toBe(false);
    expect(needsDmAttention({ dmStatus: 'unknown' })).toBe(false);
    expect(needsDmAttention(null)).toBe(false);
  });
});

describe('loginErrorMessage', () => {
  it('explains known codes and has a fallback', () => {
    expect(loginErrorMessage(null)).toBeNull();
    expect(loginErrorMessage('cancelled')).toMatch(/ยกเลิก/);
    expect(loginErrorMessage('unavailable')).toMatch(/DISCORD_CLIENT_ID/);
    expect(loginErrorMessage('weird')).toBe('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง');
  });
});

describe('safeNext', () => {
  it.each([
    ['/stock/NVDA', '/stock/NVDA'],
    [null, '/'],
    ['//evil.test', '/'],
    ['/\\evil.test', '/'],
    ['https://evil.test', '/'],
    ['/login?next=/x', '/'],
    ['/api/me', '/'],
  ])('%s → %s', (raw, expected) => {
    expect(safeNext(raw)).toBe(expected);
  });
});
