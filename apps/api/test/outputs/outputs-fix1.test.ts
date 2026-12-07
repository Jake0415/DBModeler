import { describe, expect, it } from 'vitest';
import { appliedTypeRulesVer, ddlName } from '../../src/outputs/outputs.service';
import { decodeCursor, encodeCursor } from '../../src/outputs/exports.service';
import { contentDisposition } from '../../src/outputs/outputs.sql';

const code = (f: () => unknown) => { try { f(); } catch (e) { const r = (e as { getResponse(): { code: string; field?: string } }).getResponse(); return `${r.code}:${r.field}`; } return 'ok'; };
const cur = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const ID = '0f8c2a6e-1b3d-4c5e-8f7a-9b0c1d2e3f4a';

describe('[OUT-R04] 수정 1 — 파일 이름 · 커서 · 적용 판', () => {
  it('[BH-ddl-023] TP2702-08 — 스키마 이름도 경로 글자 정리, filename(ASCII) · filename*(UTF-8) 두 값', () => {
    const name = ddlName({ schemaName: 'ERP/../X' }, { name: '주문:관리' }, 3, 'review', 'create');
    expect(name).toBe('ERP_.._X_주문_관리_v3_REVIEW.sql');
    const d = contentDisposition(name);
    expect(d).toBe(`attachment; filename="ERP_.._X_______v3_REVIEW.sql"; filename*=UTF-8''${encodeURIComponent(name)}`);
    expect(d).not.toContain('/');
  });

  it('[OUT-R04] TP2702-09 — 커서는 마이크로초 UTC 시각 · 실제 날짜 · UUID만, 아니면 400 VALIDATION_MALFORMED(cursor) — DB에 가기 전에', () => {
    const at = '2026-12-08T01:02:03.123456Z';
    expect(decodeCursor(encodeCursor(at, ID))).toEqual({ at, id: ID });
    for (const bad of [
      cur(['2026-02-30T01:02:03.123456Z', ID]), // 없는 날짜
      cur(['2026-12-08T25:02:03.123456Z', ID]), // 없는 시각
      cur(['2026-12-08T01:02:03.12Z', ID]), // 마이크로초 자리 아님
      cur(['9999-99-99T99:99:99.999999Z', ID]),
      cur([at, '0f8c2a6e-1b3d-4c5e-8f7a-9b0c1d2e3f4']), // 35자
      cur([at, 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz']),
      cur(['0000-01-01T00:00:00.000000Z', ID]), // 연도 0000(Postgres가 받지 않음 — R1-03)
      '', // 빈 커서(R1-03)
      cur([at, ID, 'x']), cur({ at, id: ID }), 'not-base64-json',
    ]) expect(code(() => decodeCursor(bad)), bad).toBe('VALIDATION_MALFORMED:cursor');
  });

  it('[OUT-R04] TP2702-06 — 적용 판 = 지금 타입 매핑 판(저장한 매핑이 없으면 기본 규칙 0)', () => {
    expect(appliedTypeRulesVer(null)).toBe(0);
    expect(appliedTypeRulesVer(7)).toBe(7);
  });
});
