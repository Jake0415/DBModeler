import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EXPORT_PICK_MAX, ERD_RENDER_TOKEN_TTL_SEC, erdRenderSigningInput, formatErdRenderToken } from '@neodb/domain';
import { parseCreate, exportContentType } from '../../src/outputs/exports.service';
import { toExport, exportWhy, type ExportRow } from '../../src/outputs/outputs.sql';
import { erdRenderSecret, signErdRenderToken, verifyErdRenderToken } from '../../src/outputs/render-token';

// T-P3-502 — ExportCreate 본문(모든 worker 종류) · 렌더 토큰 검사 · 응답 칸(format · entityIds · renderMeta, render_nonce 없음)

const err = (f: () => unknown) => {
  try { f(); } catch (e) { return (e as { getResponse(): { code: string; field?: string; detail?: Record<string, unknown> } }).getResponse(); }
  return null;
};

describe('[OUT-R04][R-14] T-P3-502 ExportCreate 본문(parseCreate)', () => {
  it('[OUT-R04] 모든 worker 종류 · 형식 · 범위 pick · erd 옵션 · fromVer를 받는다', () => {
    expect(parseCreate({ kind: 'compliance' }).x).toMatchObject({ kind: 'compliance' });
    const p = parseCreate({ kind: 'erd', format: 'svg', scope: 'pick', entityIds: ['e1', 'e2'], erd: { paper: 'A2', notation: 'physical' }, reason: '  감리 제출  ' });
    expect(p.x).toMatchObject({ kind: 'erd', format: 'svg', scope: 'pick', entityIds: ['e1', 'e2'], erd: { paper: 'A2', notation: 'physical' } });
    expect(p.reason).toBe('감리 제출');
    expect(parseCreate({ kind: 'change_log', fromVer: 2, format: 'html' }).x).toMatchObject({ fromVer: 2, format: 'html' });
    expect(parseCreate({ kind: 'table_def', basis: 'review', snap: 'RQ-1' }).basis).toEqual({ basis: 'review', snap: 'RQ-1' });
  });

  it('[OUT-R04] 모양 오류 — 모르는 칸 · kind 없음 400 VALIDATION_MALFORMED, 타입 틀림 400 VALIDATION_FORMAT', () => {
    expect(err(() => parseCreate({ kind: 'table_def', x: 1 }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'x' });
    expect(err(() => parseCreate({}))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'kind' });
    expect(err(() => parseCreate([]))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(err(() => parseCreate({ kind: 'nope' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect(err(() => parseCreate({ kind: 'erd', entityIds: 'e1', scope: 'pick' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'entityIds' });
    expect(err(() => parseCreate({ kind: 'erd', erd: { paper: 'B5' } }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'erd' });
    expect(err(() => parseCreate({ kind: 'erd', erd: { paper: 'A3', zoom: 2 } }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'erd' });
    // TP3502-01 — 상속 속성 이름(__proto__ · constructor · toString · hasOwnProperty)도 500이 아니라 400 VALIDATION_FORMAT
    for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(err(() => parseCreate(JSON.parse(`{"kind":"erd","erd":{"${k}":"A3"}}`)))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'erd' });
    }
    expect(err(() => parseCreate(JSON.parse('{"kind":"erd","erd":{"paper":"constructor"}}')))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'erd' });
    expect(err(() => parseCreate({ kind: 'change_log', fromVer: 0 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'fromVer' });
    expect(err(() => parseCreate({ kind: 'table_def', scope: 'all' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'scope' });
  });

  it('[OUT-R04] 업무 검사 = @neodb/domain checkExportCreate — ddl · 형식 짝 · 범위 · 개수 · 중복 · 빈 id · 종류 밖 칸', () => {
    expect(err(() => parseCreate({ kind: 'ddl' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind', detail: { reason: 'ddlDownload' } });
    expect(err(() => parseCreate({ kind: 'compliance', format: 'pdf' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'format', detail: { reason: 'format', allowed: ['xlsx'] } });
    expect(err(() => parseCreate({ kind: 'term_usage', entityIds: ['e1'] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'entityIds', detail: { reason: 'scopeArea' } });
    expect(err(() => parseCreate({ kind: 'term_usage', scope: 'pick' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'entityIds' });
    expect(err(() => parseCreate({ kind: 'term_usage', scope: 'pick', entityIds: [] }))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'entityIds' });
    const many = Array.from({ length: EXPORT_PICK_MAX + 1 }, (_, i) => `e${i}`);
    expect(err(() => parseCreate({ kind: 'term_usage', scope: 'pick', entityIds: many }))).toMatchObject({ field: 'entityIds', detail: { reason: 'tooMany', max: EXPORT_PICK_MAX } });
    expect(err(() => parseCreate({ kind: 'term_usage', scope: 'pick', entityIds: ['a', 'a'] }))).toMatchObject({ detail: { reason: 'duplicate' } });
    expect(err(() => parseCreate({ kind: 'term_usage', scope: 'pick', entityIds: [''] }))).toMatchObject({ detail: { reason: 'blank' } });
    expect(err(() => parseCreate({ kind: 'compliance', fromVer: 1 }))).toMatchObject({ field: 'fromVer', detail: { reason: 'kind' } });
    expect(err(() => parseCreate({ kind: 'compliance', erd: {} }))).toMatchObject({ field: 'erd', detail: { reason: 'kind' } });
    expect(err(() => parseCreate({ kind: 'pii_cols', reason: 'x'.repeat(501) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'reason' });
  });

  it('[R-14] 개인정보 컬럼 목록의 사유 없음은 본문 검사에서 바로 거절하지 않는다 — 역할(403 piiRole) · 사유 감사(denied)를 서비스가 본 뒤에', () => {
    expect(parseCreate({ kind: 'pii_cols' }).reason).toBeNull();
    expect(parseCreate({ kind: 'pii_cols', reason: '   ' }).reason).toBeNull();
  });
});

describe('[R-14] T-P3-502 렌더 토큰(D-095 ③ · TP3501-01)', () => {
  const ID = '0f8c2a6e-1b3d-4c5e-8f7a-9b0c1d2e3f4a';
  const NONCE = 'AAAAAAAAAAAAAAAAAAAAAA';
  const SECRET = Buffer.from('s'.repeat(48));
  const now = 1_800_000_000;
  const tok = (o: Partial<{ exportId: string; nonce: string; exp: number }> = {}, secret = SECRET) =>
    signErdRenderToken({ exportId: ID, nonce: NONCE, exp: now + 60, ...o }, secret);

  it('[R-14] 서명 = HMAC-SHA256(erdRenderSigningInput) base64url — 통과하면 claims', () => {
    const c = { exportId: ID, nonce: NONCE, exp: now + 60 };
    const sig = createHmac('sha256', SECRET).update(erdRenderSigningInput(c)).digest('base64url');
    expect(tok()).toBe(formatErdRenderToken(c, sig));
    expect(verifyErdRenderToken(tok(), ID, SECRET, now)).toEqual({ ok: true, claims: c });
    expect(verifyErdRenderToken(tok(), ID.toUpperCase(), SECRET, now)).toMatchObject({ ok: true });
  });

  it('[R-14] 거절 — 없음 · 모양 · 서명(다른 비밀 · 바꾼 nonce) · 경로 id 다름 · 만료 · 수명보다 먼 exp · 비밀 없음', () => {
    expect(verifyErdRenderToken(undefined, ID, SECRET, now)).toEqual({ ok: false, reason: 'missing' });
    expect(verifyErdRenderToken('', ID, SECRET, now)).toEqual({ ok: false, reason: 'missing' });
    expect(verifyErdRenderToken('a.b.c', ID, SECRET, now)).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyErdRenderToken(tok({}, Buffer.from('t'.repeat(48))), ID, SECRET, now)).toEqual({ ok: false, reason: 'signature' });
    const forged = tok().replace(NONCE, 'BBBBBBBBBBBBBBBBBBBBBB');
    expect(verifyErdRenderToken(forged, ID, SECRET, now)).toEqual({ ok: false, reason: 'signature' });
    expect(verifyErdRenderToken(tok(), '1f8c2a6e-1b3d-4c5e-8f7a-9b0c1d2e3f4a', SECRET, now)).toEqual({ ok: false, reason: 'mismatch' });
    expect(verifyErdRenderToken(tok({ exp: now }), ID, SECRET, now)).toEqual({ ok: false, reason: 'expired' });
    expect(verifyErdRenderToken(tok({ exp: now + ERD_RENDER_TOKEN_TTL_SEC + 3600 }), ID, SECRET, now)).toEqual({ ok: false, reason: 'expired' });
    expect(verifyErdRenderToken(tok(), ID, null, now)).toEqual({ ok: false, reason: 'signature' });
  });

  it('[R-14] 비밀 — ERD_RENDER_SECRET(32자 이상) · 운영에서 없으면 null(렌더 거절) · 개발은 DATABASE_URL에서 끌어낸 고정 값', () => {
    expect(erdRenderSecret({ ERD_RENDER_SECRET: 'k'.repeat(40) })?.toString()).toBe('k'.repeat(40));
    expect(erdRenderSecret({ ERD_RENDER_SECRET: 'short', NODE_ENV: 'production' })).toBeNull();
    expect(erdRenderSecret({ NODE_ENV: 'production', DATABASE_URL: 'postgres://a@b/c' })).toBeNull();
    const dev = erdRenderSecret({ DATABASE_URL: 'postgres://a@b/c' });
    expect(dev).not.toBeNull();
    expect(dev!.equals(erdRenderSecret({ DATABASE_URL: 'postgres://a@b/c' })!)).toBe(true);
    expect(dev!.equals(erdRenderSecret({ DATABASE_URL: 'postgres://a@b/d' })!)).toBe(false);
    expect(dev!.toString('utf8')).not.toContain('postgres');
  });
});

describe('[OUT-R04] T-P3-502 응답 칸 · 파일 형식', () => {
  const row = {
    id: 'x', kind: 'erd', systemCode: 'ERP', areaId: 'a', ver: 1, basisKind: 'confirmed', docId: null, snapshotId: 's', snapshotHash: 'a'.repeat(64), dbms: 'Oracle', preset: null,
    options: { scope: 'pick' }, typeRulesVer: 0, namingTemplateId: 'default', namingTemplateVer: 1, rendererVer: 1, fileName: 'f.pdf', fileKey: null, fileSha256: null, bytes: null,
    lineCount: null, piiCols: [], reason: null, by: 'u', at: new Date('2026-12-11T00:00:00Z'), status: 'running', format: 'svg', entityIds: ['e1'], renderMeta: null, renderNonce: 'AAAAAAAAAAAAAAAAAAAAAA',
  } as unknown as ExportRow;

  it('[OUT-R04] format · entityIds(빈 배열 = null) · renderMeta, render_nonce는 응답에 절대 없다', () => {
    const d = toExport(row, undefined) as unknown as Record<string, unknown>;
    expect(d).toMatchObject({ format: 'svg', entityIds: ['e1'], renderMeta: null });
    expect(JSON.stringify(d)).not.toContain('AAAAAAAAAAAAAAAAAAAAAA');
    expect(Object.keys(d)).not.toContain('renderNonce');
    expect(toExport({ ...row, kind: 'table_def', format: null, entityIds: [] } as ExportRow, undefined)).toMatchObject({ format: 'xlsx', entityIds: null });
    expect(toExport({ ...row, kind: 'ddl', format: null } as ExportRow, undefined)).toMatchObject({ format: 'sql' });
  });

  it('[OUT-R04] 형식별 Content-Type', () => {
    expect(exportContentType('xlsx')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(exportContentType('pdf')).toBe('application/pdf');
    expect(exportContentType('png')).toBe('image/png');
    expect(exportContentType('svg')).toBe('image/svg+xml');
    expect(exportContentType('html')).toBe('text/html; charset=utf-8');
    expect(exportContentType('sql')).toBe('application/sql; charset=utf-8');
  });

  it('[R-14] F-1015 — why에 사유는 한 번(개인정보 없이 사유만 있어도 남는다)', () => {
    const base = { system: 'ERP', ver: 1, basis: 'confirmed' as const, docId: null, hash: 'sha256:x' };
    expect(exportWhy({ ...base, pii: 2, reason: '감리' })).toBe('ERP · v1 확정본 · 결재 문서 기록 없음 · 스냅숏 sha256:x · 개인정보 2개 · 사유 감리');
    expect(exportWhy({ ...base, pii: 0, reason: '감리' })).toBe('ERP · v1 확정본 · 결재 문서 기록 없음 · 스냅숏 sha256:x · 사유 감리');
    expect(exportWhy({ ...base, pii: 0, reason: null })).toBe('ERP · v1 확정본 · 결재 문서 기록 없음 · 스냅숏 sha256:x');
  });
});
