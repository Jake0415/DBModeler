import { describe, expect, it } from 'vitest';
import { BREAK_GLASS_AUDIT_ACT } from '@neodb/domain';
import { LOGIN_ACTS, PROFILE_TEXT, UNKNOWN_DEVICE, deviceOf, normMail, parseProfileBody, publicSessionId } from '../../src/iam/me-profile.js';

/** T-P4-203b(F-1441) — 마이페이지 프로필 · 보안 순수 함수(목업 mypage.html 174 ~ 179 · 88 ~ 92줄) */
describe('[T-P4-203b] 내 연락처 · 표시 이름 검사 — 목업 PROF_CHECK 그대로', () => {
  const ok = { dispName: '김모델', phone: '010-1234-5678', mail: 'kim@example.go.kr' };
  it('[BH-mypage-004] 앞뒤 공백 지움 · 메일 소문자 · 지역번호 02 · 3자리 국번', () => {
    expect(parseProfileBody({ dispName: ' 김모델 ', phone: ' 02-123-4567 ', mail: ' Kim@Example.GO.kr ' })).toEqual({ ok: true, value: { dispName: '김모델', phone: '02-123-4567', mail: 'kim@example.go.kr' } });
    expect(parseProfileBody({ ...ok, phone: '031-1234-5678' }).ok).toBe(true);
    expect(parseProfileBody({ ...ok, phone: '02-1234-5678' }).ok).toBe(true);
  });
  it('[BH-mypage-008] 표시 이름이 비면 ‘표시 이름을 입력하세요’(첫 오류 — 목업 순서)', () => {
    expect(parseProfileBody({ dispName: '  ', phone: 'x', mail: 'y' })).toEqual({ ok: false, kind: 'invalid', code: 'VALIDATION_REQUIRED_INPUT', field: 'dispName', message: PROFILE_TEXT.dispRequired });
  });
  it('[BH-mypage-005] 전화번호 형식', () => {
    for (const phone of ['', '010-12-5678', '01012345678', '02-12-4567', '1-234-5678', '010-1234-567'])
      expect(parseProfileBody({ ...ok, phone }), phone).toEqual({ ok: false, kind: 'invalid', code: 'VALIDATION_FORMAT', field: 'phone', message: '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)' });
  });
  it('[BH-mypage-006] 이메일 형식', () => {
    for (const mail of ['', 'a', 'a@b', 'a b@c.d', '@c.d'])
      expect(parseProfileBody({ ...ok, mail }), mail).toEqual({ ok: false, kind: 'invalid', code: 'VALIDATION_FORMAT', field: 'mail', message: '이메일 형식이 맞지 않습니다' });
  });
  it('모양이 틀리면(빈 본문 · 배열 · 칸 빠짐 · 다른 칸 · 문자열 아님 · 길이 넘침) malformed', () => {
    for (const b of [null, 'x', [], {}, { dispName: 'a', phone: '010-1234-5678' }, { ...ok, userId: 'tda' }, { ...ok, phone: 1 }, { ...ok, dispName: 'a'.repeat(101) }, { ...ok, mail: `${'a'.repeat(250)}@b.cd` }])
      expect(parseProfileBody(b), JSON.stringify(b)).toEqual({ ok: false, kind: 'malformed' });
  });
  it('normMail — 공백 · 대소문자', () => expect(normMail('  A@B.Cd ')).toBe('a@b.cd'));
});

describe('[T-P4-203b] 접속 중인 세션 · 최근 로그인', () => {
  it('[BH-mypage-048] User-Agent → ‘기기 · 브라우저’(Edge · Opera · Whale을 Chrome으로, Chrome을 Safari로 잘못 보지 않음)', () => {
    const W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    expect(deviceOf(W)).toBe('Windows · Chrome');
    expect(deviceOf(`${W} Edg/131.0.0.0`)).toBe('Windows · Edge');
    expect(deviceOf(`${W} OPR/115.0.0.0`)).toBe('Windows · Opera');
    expect(deviceOf(`${W} Whale/3.28.266.14`)).toBe('Windows · Whale');
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15')).toBe('macOS · Safari');
    expect(deviceOf('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Linux · Firefox');
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1')).toBe('iOS · Chrome');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(deviceOf('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('ChromeOS · Chrome');
    expect(deviceOf('curl/8.4.0')).toBe(UNKNOWN_DEVICE);
    expect(deviceOf('node')).toBe(UNKNOWN_DEVICE);
    expect(deviceOf(null)).toBe(UNKNOWN_DEVICE);
    expect(deviceOf('')).toBe(UNKNOWN_DEVICE);
    expect(deviceOf('SomeAgent (Windows)')).toBe('Windows');
  });
  it('[BH-mypage-049] 화면 세션 id — 세션 행 id(토큰 해시)와 다르고 늘 같다 · 32자 16진수', () => {
    const row = 'a'.repeat(64);
    expect(publicSessionId(row)).toMatch(/^[0-9a-f]{32}$/);
    expect(publicSessionId(row)).toBe(publicSessionId(row));
    expect(row.startsWith(publicSessionId(row))).toBe(false);
    expect(publicSessionId(row)).not.toBe(publicSessionId('b'.repeat(64)));
  });
  it('[BH-mypage-050] 로그인 감사 act → 성공 · 실패', () => {
    expect(LOGIN_ACTS['로그인']).toBe('ok');
    expect(LOGIN_ACTS[BREAK_GLASS_AUDIT_ACT]).toBe('ok');
    expect(LOGIN_ACTS['로그인 실패']).toBe('failed');
    expect(LOGIN_ACTS['계정 잠김']).toBe('failed');
    expect(LOGIN_ACTS['비밀번호 변경']).toBeUndefined();
  });
});
