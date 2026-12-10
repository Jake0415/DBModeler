import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors.js';
import { decodeDocCursor, decodeModelCursor, encodeDocCursor, encodeModelCursor } from '../../src/search/search-cursor.js';

/* T-P3-014a 수정 1 — 전체 검색 커서는 우리가 만든 글만 받는다(그 밖은 400 cursor). DB까지 가면 500이 되는 값이 있다 */
const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');
const AT = '2026-12-04T00:00:00.123456Z';

function refused(fn: () => unknown): unknown {
  try { fn(); } catch (e) {
    if (e instanceof AppError) return [e.getStatus(), (e.getResponse() as { code: string }).code, (e.getResponse() as { field?: string }).field];
    throw e;
  }
  return '받음';
}
const BAD = [400, 'VALIDATION_FORMAT', 'cursor'];

describe('전체 검색 커서', () => {
  it('만든 커서는 그대로 풀린다', () => {
    expect(decodeDocCursor(encodeDocCursor({ at: AT, id: 'REQ-2026-0104' }))).toEqual({ at: AT, id: 'REQ-2026-0104' });
    expect(decodeDocCursor(encodeDocCursor({ at: '2024-02-29T23:59:59.999999Z', id: 'REQ-2024-0001' })).at).toBe('2024-02-29T23:59:59.999999Z');
    expect(decodeModelCursor(encodeModelCursor(8))).toBe(8);
  });

  it.each([
    '0000-01-01T00:00:00.000000Z', '-001-01-01T00:00:00.000000Z', '2026-02-29T00:00:00.000000Z', '2026-13-01T00:00:00.000000Z', '2026-00-01T00:00:00.000000Z',
    '2026-12-04T24:00:00.000000Z', '2026-12-04T00:00:60.000000Z', '2026-12-04T00:00:00.000Z', '2026-12-04T00:00:00.000000+09:00', '+002026-12-04T00:00:00.000000Z',
  ])('틀린 날짜 %s → 400', (at) => {
    expect(refused(() => decodeDocCursor(b64(`d:${at}|REQ-2026-0104`)))).toEqual(BAD);
  });

  it.each(['-1', '0', '08', '+8', '1.5', '1e3', ' 8', '8\n', '99999999', '٣', ''])('틀린 위치 %j → 400', (n) => {
    expect(refused(() => decodeModelCursor(b64(`m:${n}`)))).toEqual(BAD);
  });

  // m:1 = bTox, m:12 = bToxMg — 같은 바이트로 풀리지만 우리가 만드는 글이 아니다
  it.each([['채움 =', 'bToxMg=='], ['앞 공백', ' bToxMg'], ['뒤 줄바꿈', 'bToxMg\n'], ['모르는 글자', 'bTo*xMg'], ['남는 비트', 'bToxMh']])('비정규 인코딩(%s) → 400', (_, s) => {
    expect(Buffer.from(s, 'base64url').toString('utf8')).toBe('m:12');
    expect(refused(() => decodeModelCursor(s))).toEqual(BAD);
  });

  it('비정규 인코딩(문서) · 깨진 UTF-8 · 다른 묶음의 커서 → 400', () => {
    const good = encodeDocCursor({ at: AT, id: 'REQ-2026-0104' });
    expect(refused(() => decodeDocCursor(`${good}=`))).toEqual(BAD);
    expect(refused(() => decodeDocCursor(b64(Buffer.concat([Buffer.from(`d:${AT}|REQ`), Buffer.from([0xff])]))))).toEqual(BAD);
    expect(refused(() => decodeDocCursor(encodeModelCursor(8)))).toEqual(BAD);
    expect(refused(() => decodeModelCursor(good))).toEqual(BAD);
  });
});
