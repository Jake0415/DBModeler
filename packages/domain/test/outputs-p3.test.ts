import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ERD_NOTATIONS, ERD_ORIENTS, ERD_PAPERS, ERD_PAPER_MM, ERD_PRINT_PATH, ERD_RENDER_DEFAULTS, ERD_RENDER_TOKEN_PARAM, ERD_RENDER_TOKEN_TTL_SEC,
  EXPORT_AUDIT_OPS, EXPORT_FORMATS, EXPORT_KINDS, EXPORT_KIND_SPECS, EXPORT_PICK_MAX, EXPORT_REASON_MAX, PII_EXPORT_ROLES,
  ERROR_CODES, checkExportCreate, erdPageMm, exportAuditAct, exportAuditAfter, exportFileName, exportKindSpec, exportNeedsReason, canExportKind,
  ERD_RENDER_NONCE_RE, ERD_RENDER_TOKEN_REJECTS, checkErdRenderClaims, erdRenderSigningInput, formatErdRenderToken, parseErdRenderToken,
  type ExportCreateInput,
} from '../src/index.js';

/**
 * T-P3-501 — 산출물 나머지 종류 · 테이블 선택(F-808) · 개인정보 사유 감사(R-14) · 공식 ERD 렌더 계약.
 * 기준: 목업 outputs.html 40 ~ 47 카드 · 118 FMT · 196 ~ 204 [만들기] · 29-rbac-r2 R-14 · D-091 덧붙임 16(OUT-R04).
 */
const MOCK = readFileSync(new URL('../../../docs/ux/mockups/outputs.html', import.meta.url), 'utf8');

describe('산출물 종류 — 목업 카드 · 형식과 같다', () => {
  it('[OUT-R04] 종류 = DDL + 목업 카드 순서(테이블 정의서 · 준수검사 · 용어 · 개인정보 · ERD · 모델 검토 · 변경 이력)', () => {
    expect(EXPORT_KINDS).toEqual(['ddl', 'table_def', 'compliance', 'term_usage', 'pii_cols', 'erd', 'model_review', 'change_log']);
    const cards = [...MOCK.matchAll(/class="ocard[^"]*" data-k="([a-z]+)"[^>]*><b>([^<]+)<\/b>/g)].map((m) => [m[1], m[2]]);
    const specCards = EXPORT_KIND_SPECS.map((s) => [s.card, s.title]);
    // 목업 카드(DB 카탈로그 카드 catm · catc는 시스템 범위 — 이 종류 목록 밖)
    expect(cards.filter(([k]) => k !== 'catm' && k !== 'catc')).toEqual(specCards.filter(([k]) => k !== 'ddl').concat([['ddl', 'DDL 스크립트']]));
    expect(EXPORT_KIND_SPECS.map((s) => s.kind).sort()).toEqual([...EXPORT_KINDS].sort());
  });

  it('[OUT-R04] 종류마다 형식 = 목업 FMT(첫 형식이 기본) · DDL은 sql 하나', () => {
    const fmtSrc = /const FMT = (\{[^;]+\});/.exec(MOCK)![1]!.replace(/([a-z]+):/g, '"$1":').replace(/'/g, '"');
    const FMT = JSON.parse(fmtSrc) as Record<string, string[]>;
    for (const s of EXPORT_KIND_SPECS) {
      if (s.kind === 'ddl') { expect(s.formats).toEqual(['sql']); continue; }
      expect(s.formats, s.kind).toEqual(FMT[s.card]);
    }
    for (const s of EXPORT_KIND_SPECS) for (const f of s.formats) expect(EXPORT_FORMATS).toContain(f);
  });

  it('[OUT-R04] 입력 — 모든 종류가 모델 + 사본(?snap=) · 변경 이력만 비교 기준(직전 확정본) · 선택한 테이블은 DDL 말고 모두', () => {
    for (const s of EXPORT_KIND_SPECS) {
      expect(s.inputs, s.kind).toEqual(expect.arrayContaining(['model', 'snap']));
      expect(s.inputs.includes('prevVer'), s.kind).toBe(s.kind === 'change_log');
      expect(s.pick, s.kind).toBe(s.kind !== 'ddl');
      expect(s.via, s.kind).toBe(s.kind === 'ddl' ? 'direct' : 'worker');
    }
    expect(exportKindSpec('erd').title).toBe('ERD');
  });
});

describe('ExportCreate 검사(F-808 · R-14) — 400 오류 코드는 domain에 있는 것', () => {
  const ok: ExportCreateInput = { kind: 'table_def' };
  const codeOf = (x: ExportCreateInput) => checkExportCreate(x)?.code ?? null;
  const fieldOf = (x: ExportCreateInput) => checkExportCreate(x)?.detail.field ?? null;

  it('[OUT-R04][F-808] 범위 ‘전체’면 entityIds 없음 · 보내면 400 VALIDATION_FORMAT', () => {
    expect(checkExportCreate(ok)).toBeNull();
    expect(checkExportCreate({ ...ok, scope: 'area' })).toBeNull();
    expect(codeOf({ ...ok, entityIds: ['e1'] })).toBe('VALIDATION_FORMAT');
    expect(checkExportCreate({ ...ok, scope: 'area', entityIds: [] })?.detail).toEqual({ field: 'entityIds', reason: 'scopeArea' });
  });

  it('[OUT-R04][F-808] 범위 ‘선택한 테이블’ — 1개 이상 · 상한 2,000 · 중복 · 빈 id는 400', () => {
    expect(checkExportCreate({ ...ok, scope: 'pick', entityIds: ['e1', 'e2'] })).toBeNull();
    expect(codeOf({ ...ok, scope: 'pick' })).toBe('VALIDATION_REQUIRED_SELECT');
    expect(codeOf({ ...ok, scope: 'pick', entityIds: [] })).toBe('VALIDATION_REQUIRED_SELECT');
    expect(EXPORT_PICK_MAX).toBe(2000);
    const many = Array.from({ length: EXPORT_PICK_MAX }, (_, i) => `e${i}`);
    expect(checkExportCreate({ ...ok, scope: 'pick', entityIds: many })).toBeNull();
    expect(checkExportCreate({ ...ok, scope: 'pick', entityIds: [...many, 'x'] })?.detail).toEqual({ field: 'entityIds', reason: 'tooMany', max: 2000 });
    expect(checkExportCreate({ ...ok, scope: 'pick', entityIds: ['e1', 'e1'] })?.detail).toEqual({ field: 'entityIds', reason: 'duplicate' });
    expect(checkExportCreate({ ...ok, scope: 'pick', entityIds: [''] })?.detail).toEqual({ field: 'entityIds', reason: 'blank' });
  });

  it('[TP3501-04] 모델에 있는 긴 id도 고를 수 있다 — model-doc은 id 길이를 묶지 않는다(addEntity · validate는 키 = id만 본다)', () => {
    const long = `imp-${'x'.repeat(300)}`;
    expect(checkExportCreate({ kind: 'table_def', scope: 'pick', entityIds: [long, 'e1'] })).toBeNull();
    expect(checkExportCreate({ kind: 'table_def', scope: 'pick', entityIds: [' 공백 포함 id '] })).toBeNull();
  });

  it('[OUT-R04] 형식은 그 종류의 형식만 · DDL은 이 요청으로 만들지 않음 · 비교 기준 · ERD 옵션은 그 종류만', () => {
    expect(checkExportCreate({ kind: 'erd', format: 'svg' })).toBeNull();
    expect(checkExportCreate({ kind: 'compliance', format: 'pdf' })?.detail).toEqual({ field: 'format', reason: 'format', allowed: ['xlsx'] });
    expect(checkExportCreate({ kind: 'ddl' })?.detail).toEqual({ field: 'kind', reason: 'ddlDownload' });
    expect(checkExportCreate({ kind: 'change_log', fromVer: 3 })).toBeNull();
    expect(fieldOf({ kind: 'table_def', fromVer: 3 })).toBe('fromVer');
    expect(checkExportCreate({ kind: 'erd', erd: { paper: 'A3', orient: 'landscape', notation: 'physical' } })).toBeNull();
    expect(fieldOf({ kind: 'table_def', erd: { paper: 'A3' } })).toBe('erd');
  });

  it('[OUT-R04][R-14] 개인정보 컬럼 목록은 사유 필수(빈칸 · 공백만 400 VALIDATION_REQUIRED_INPUT) · 상한 500자', () => {
    expect(codeOf({ kind: 'pii_cols' })).toBe('VALIDATION_REQUIRED_INPUT');
    expect(codeOf({ kind: 'pii_cols', reason: '   ' })).toBe('VALIDATION_REQUIRED_INPUT');
    expect(checkExportCreate({ kind: 'pii_cols', reason: '감리 제출' })).toBeNull();
    expect(EXPORT_REASON_MAX).toBe(500);
    expect(checkExportCreate({ kind: 'pii_cols', reason: 'x'.repeat(501) })?.detail).toEqual({ field: 'reason', reason: 'tooLong', max: 500 });
    for (const c of ['VALIDATION_FORMAT', 'VALIDATION_REQUIRED_SELECT', 'VALIDATION_REQUIRED_INPUT']) expect(ERROR_CODES as readonly string[]).toContain(c);
  });

  it('[OUT-R04][R-14] 사유가 필요한가 — 개인정보 목록은 늘, 테이블 정의서 등은 개인정보 열이 있을 때만, DDL은 개인정보 열이 있을 때만', () => {
    expect(exportNeedsReason('pii_cols', 0)).toBe(true);
    expect(exportNeedsReason('table_def', 0)).toBe(false);
    expect(exportNeedsReason('table_def', 2)).toBe(true);
    expect(exportNeedsReason('ddl', 1)).toBe(true);
    expect(exportNeedsReason('compliance', 3)).toBe(false);
  });

  it('[TP3501-02] ERD — 물리 ERD(물리명 · 타입 열 표시)에 개인정보 열이 들어가면 사유 필수, 논리 ERD는 사유 없음', () => {
    expect(exportNeedsReason('erd', 2, { notation: 'physical' })).toBe(true);
    expect(exportNeedsReason('erd', 0, { notation: 'physical' })).toBe(false);
    expect(exportNeedsReason('erd', 2, { notation: 'logical' })).toBe(false);
    // 옵션이 빠지면 기본 표기(논리)
    expect(exportNeedsReason('erd', 2)).toBe(false);
    expect(exportNeedsReason('erd', 2, {})).toBe(false);
    expect(exportNeedsReason('table_def', 2, { notation: 'logical' })).toBe(true);
  });

  it('[OUT-R04][R-14] 개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만(목업 secBlocked) — 다른 종류는 역할 제한 없음', () => {
    expect(PII_EXPORT_ROLES).toEqual(['da', 'owner', 'auditor']);
    expect(canExportKind(['modeler'], 'pii_cols')).toBe(false);
    expect(canExportKind(['modeler', 'auditor'], 'pii_cols')).toBe(true);
    expect(canExportKind(['modeler'], 'erd')).toBe(true);
  });
});

describe('감사 기록(R-14) · 파일 이름', () => {
  it('[OUT-R04][R-14] 감사 operation 이름 — 만들기 · 내려받기, 검토용 표시 · 기존 DDL · 테이블 정의서 문구 그대로', () => {
    expect(EXPORT_AUDIT_OPS).toEqual({ create: '산출물 만들기', download: '내려받기' });
    expect(exportAuditAct('download', 'ddl', 'confirmed')).toBe('내려받기 — DDL');
    expect(exportAuditAct('download', 'table_def', 'review')).toBe('내려받기 — 테이블 정의서 (검토용)');
    expect(exportAuditAct('create', 'pii_cols', 'confirmed')).toBe('산출물 만들기 — 개인정보 컬럼 목록');
  });

  it('[OUT-R04][R-14] 기록 칸 — 사유 · 종류 · 형식 · 범위(전체 | 선택 n개) · 개인정보 수 · 기준 · 사본 해시', () => {
    const after = exportAuditAfter({ kind: 'pii_cols', format: 'xlsx', entityIds: ['e1', 'e2'], piiCols: 3, reason: ' 감리 제출 ', basis: 'confirmed', ver: 4, docId: 'AP-1', snapshotHash: 'sha256:' + 'a'.repeat(64) });
    expect(after).toEqual({ kind: 'pii_cols', format: 'xlsx', scope: 'pick', entityCount: 2, entityIds: ['e1', 'e2'], piiCols: 3, reason: '감리 제출', basis: 'confirmed', ver: 4, docId: 'AP-1', snapshotHash: 'sha256:' + 'a'.repeat(64) });
    const all = exportAuditAfter({ kind: 'erd', format: 'pdf', entityIds: null, piiCols: 0, reason: null, basis: 'review', ver: 5, docId: 'AP-2', snapshotHash: 'sha256:' + 'b'.repeat(64) });
    expect(all.scope).toBe('area');
    expect(all.entityCount).toBeNull();
    expect('entityIds' in all).toBe(false);
  });

  it('[OUT-R04] 파일 이름 = <모델>_<산출물>_v<버전>(_검토용).<형식>(목업 [만들기] fname)', () => {
    expect(exportFileName({ model: '요구사항·프로젝트', kind: 'erd', ver: 4, basis: 'confirmed', format: 'pdf' })).toBe('요구사항·프로젝트_ERD_v4.pdf');
    expect(exportFileName({ model: '주문', kind: 'pii_cols', ver: 5, basis: 'review', format: 'xlsx' })).toBe('주문_개인정보 컬럼 목록_v5_검토용.xlsx');
    expect(exportFileName({ model: 'a/b\\c', kind: 'compliance', ver: 1, basis: 'confirmed', format: 'xlsx' })).toBe('a_b_c_표준 준수검사 결과_v1.xlsx');
  });
});

describe('공식 ERD 렌더 계약(worker → web 인쇄 전용 경로)', () => {
  it('[OUT-R04] 용지 · 방향 · 표기 값 목록 · 기본값(목업 미리보기 ‘논리 ERD · A3 가로 1쪽’)', () => {
    expect(ERD_PAPERS).toEqual(['A4', 'A3', 'A2', 'A1']);
    expect(ERD_ORIENTS).toEqual(['landscape', 'portrait']);
    expect(ERD_NOTATIONS).toEqual(['logical', 'physical']);
    expect(ERD_RENDER_DEFAULTS).toEqual({ paper: 'A3', orient: 'landscape', notation: 'logical' });
    expect(MOCK).toContain('논리 ERD');
    expect(MOCK).toContain('A3 가로 1쪽');
  });

  it('[OUT-R04] 쪽 크기(mm) — 가로는 긴 변이 너비', () => {
    expect(ERD_PAPER_MM.A4).toEqual([210, 297]);
    expect(erdPageMm('A3', 'landscape')).toEqual({ widthMm: 420, heightMm: 297 });
    expect(erdPageMm('A3', 'portrait')).toEqual({ widthMm: 297, heightMm: 420 });
  });

  it('[OUT-R04] 인쇄 전용 경로 · 일회 토큰 매개변수 · 수명', () => {
    expect(ERD_PRINT_PATH).toBe('/print/erd/:exportId');
    expect(ERD_RENDER_TOKEN_PARAM).toBe('rt');
    expect(ERD_RENDER_TOKEN_TTL_SEC).toBeGreaterThan(0);
    expect(ERD_RENDER_TOKEN_TTL_SEC).toBeLessThanOrEqual(300);
  });
});

describe('[TP3501-01] 렌더 일회 토큰 — 서명 내용 { exportId, nonce, exp } · 경로 export id 일치 · 첫 사용 때 소비', () => {
  const id = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
  const nonce = 'q1w2e3r4t5y6u7i8o9p0aZ';
  const sig = 'A'.repeat(43);
  const claims = { exportId: id, nonce, exp: 1_800_000_000 };

  it('서명할 문자열은 판 · exportId · nonce · exp를 모두 담는다(하나라도 바뀌면 서명이 달라진다)', () => {
    const s = erdRenderSigningInput(claims);
    expect(s).toBe(`neodb-erd-render.v1|${id}|${nonce}|1800000000`);
    expect(erdRenderSigningInput({ ...claims, exportId: 'other' })).not.toBe(s);
    expect(erdRenderSigningInput({ ...claims, nonce: 'z'.repeat(22) })).not.toBe(s);
  });

  it('토큰 모양 <exportId>.<nonce>.<exp>.<서명> — 만들고 읽으면 같고, 모양이 틀리면 null', () => {
    const rt = formatErdRenderToken(claims, sig);
    expect(rt).toBe(`${id}.${nonce}.1800000000.${sig}`);
    expect(parseErdRenderToken(rt)).toEqual({ claims, sig });
    for (const bad of [undefined, null, '', 'abc', `${id}.${nonce}.x.${sig}`, `${id}.short.1800000000.${sig}`, `${id}.${nonce}.1800000000.`, `${id}.${nonce}.1800000000.${sig}.x`, `${id}.${nonce}.-5.${sig}`]) {
      expect(parseErdRenderToken(bad), String(bad)).toBeNull();
    }
    expect(ERD_RENDER_NONCE_RE.test(nonce)).toBe(true);
    expect(ERD_RENDER_NONCE_RE.test('a.b')).toBe(false);
  });

  it('경로의 export id와 다르면 mismatch · 만료면 expired · 맞으면 null(그다음 DB에서 원자적으로 소비)', () => {
    expect(checkErdRenderClaims(claims, id, 1_799_999_999)).toBeNull();
    expect(checkErdRenderClaims(claims, '00000000-0000-4000-8000-000000000000', 1_799_999_999)).toBe('mismatch');
    expect(checkErdRenderClaims(claims, id, 1_800_000_000)).toBe('expired');
    // 수명보다 먼 exp(서버 비밀이 새어 오래 쓰는 토큰)는 받지 않는다
    expect(checkErdRenderClaims(claims, id, 1_800_000_000 - ERD_RENDER_TOKEN_TTL_SEC - 61)).toBe('expired');
  });

  it('거절 → 응답 — 토큰 없음 · 모양 · 서명 · 불일치 · 만료 = 401 AUTH_REQUIRED, 없는 export = 404, running 아님 · 이미 소비 = 409 CONFLICT_STATE', () => {
    expect(ERD_RENDER_TOKEN_REJECTS).toEqual({
      missing: { status: 401, code: 'AUTH_REQUIRED' }, malformed: { status: 401, code: 'AUTH_REQUIRED' }, signature: { status: 401, code: 'AUTH_REQUIRED' },
      mismatch: { status: 401, code: 'AUTH_REQUIRED' }, expired: { status: 401, code: 'AUTH_REQUIRED' },
      notFound: { status: 404, code: 'NOT_FOUND' }, notRunning: { status: 409, code: 'CONFLICT_STATE' }, consumed: { status: 409, code: 'CONFLICT_STATE' },
    });
    for (const r of Object.values(ERD_RENDER_TOKEN_REJECTS)) expect(ERROR_CODES as readonly string[]).toContain(r.code);
  });
});
