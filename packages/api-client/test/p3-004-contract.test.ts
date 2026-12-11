import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APPR_HIST_ACTS, APPR_OP_ID_USED, APPR_OP_ID_USED_MSG, APPR_UNDO_MSG, CLIENT_AUDIT_EVENTS, CLIENT_AUDIT_EVENT_MAX, ERD_IMAGE_FORMATS, ERD_IMAGE_MODES, ERD_IMAGE_SCOPES } from '@neodb/domain';
import { DICT_AFTER_FIELDS } from '@neodb/rules';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P3-004 결재 · 감사 계약 보강 — approvals(실행 취소 · 반려 표시 재검사 · after 종류별) · client-audit(클라이언트 사건 감사) ·
 * model-versions(사본 재추가 · 엔터티 행 전 값 · 목록 docVisible) · dict-changes · dict(변경 내역 docVisible).
 */
type Json = Record<string, unknown>;
type Op = { operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>; requestBody?: { required?: boolean; content?: Json }; responses: Record<string, Json> };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Json & { properties?: Record<string, Json>; required?: string[] }> } };
const load = (f: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${f}.openapi.json`), 'utf8')) as Doc;
const ops = (d: Doc) => Object.entries(d.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const opOf = (d: Doc, id: string) => {
  const o = ops(d).find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const examples = (o: Op, st: string) => Object.values(((o.responses[st]?.content as Json | undefined)?.['application/json'] as { examples?: Record<string, { value: { code: string; message: string } }> } | undefined)?.examples ?? {}).map((e) => e.value);
const addFormats = addFormatsMod as unknown as (a: Ajv2020) => void;
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');

const A = load('approvals');
const C = load('client-audit');
const MV = load('model-versions');
const DC = load('dict-changes');
const D = load('dict');

async function check(file: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((m: unknown) => void out.push(String(m)));
  const e = vi.spyOn(console, 'error').mockImplementation((m: unknown) => void out.push(String(m)));
  const code = await checkMain([resolve(PACKAGE_ROOT, `contract/fragments/${file}.openapi.json`)], { openOperationsFile: EMPTY_OPEN });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

describe('결재 [실행 취소] operation(BH-approvals-131 · 132 · F-690 · F-358)', () => {
  const o = opOf(A, 'approvalsUndo');
  it('[BH-approvals-132] POST /approvals/{id}/undo — 결재 권한 · If-Match · 행위자 헤더 · 200 ApprovalDetail', () => {
    expect(`${o.method} ${o.path}`).toBe('POST /api/v1/approvals/{id}/undo');
    expect(o['x-perm']).toEqual(['appr.da', 'appr.biz', 'appr.final']);
    expect((o.parameters ?? []).map((p) => p.$ref)).toEqual(['#/components/parameters/ApprovalId', '#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
    expect(JSON.stringify(o.responses['200'])).toContain('#/components/schemas/ApprovalDetail');
    expect(o.description).toMatch(/apprUndo/);
    expect(o.description).toMatch(/apprLiveHist/);
  });
  it('[BH-approvals-132] 거부 문구 — 목업 832 · 834줄 글자 그대로(409) · 결정한 사람만(403)', () => {
    const msgs = examples(o, '409').map((x) => x.message);
    expect(msgs).toEqual(expect.arrayContaining([APPR_UNDO_MSG.UNDO_LATER, APPR_UNDO_MSG.UNDO_CHANGED, APPR_UNDO_MSG.UNDO_EXPIRED, APPR_UNDO_MSG.UNDO_APPLIED, APPR_UNDO_MSG.UNDO_NONE]));
    expect(examples(o, '403').map((x) => x.message)).toContain(APPR_UNDO_MSG.UNDO_NOT_DECIDER);
    expect(o['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'FORBIDDEN', 'NOT_FOUND', 'SESSION_ACTOR_MISMATCH']));
  });
  it('[ARCH-13.2] 원래 결정 단계의 권한 · 범위 · 위임을 트랜잭션 안에서 다시 검사 — 잃었으면 403(UNDO_FORBIDDEN · TP3004-01)', () => {
    expect(examples(o, '403').map((x) => x.message)).toContain(APPR_UNDO_MSG.UNDO_FORBIDDEN);
    expect(o.description).toMatch(/UNDO_FORBIDDEN/);
    expect(o.description).toMatch(/canUserActDirect/);
    expect(o.description).toMatch(/canUserActFor/);
    expect(o.description).toMatch(/위임/);
  });
  it('[BH-approvals-131] 같은 처리 = 처리 id(opId · 이력 op_id) — 승인 · 항목별 반려 본문의 선택 칸 uuid, 바로 앞 추정 없음(TP3004-R1-02)', () => {
    for (const b of ['ApprovalActBody', 'ApprovalRejectItemsBody']) {
      const s = A.components.schemas[b]!;
      expect(s.properties!.opId).toMatchObject({ type: 'string', format: 'uuid' });
      expect(s.required ?? []).not.toContain('opId');
    }
    expect(o.description).toMatch(/apprUndoWithItems/);
    expect(o.description).toMatch(/op_id/);
    expect(o.description).not.toMatch(/바로 앞의 사용자 이력/);
    // TP3004-R3-01 — 되돌릴 결정은 이력 행 id로만 찾는다((사람 · 단계 · 처리 id) 값으로 찾지 않음)
    expect(o.description).toMatch(/apprUndoWithItems\(문서 이력, 되돌릴 승인의 이력 행 id\)/);
    expect(o.description).not.toMatch(/되돌릴 승인 행\)/);
  });
  it('[BH-approvals-131] 처리 id는 한 결정에 한 번 — 이미 쓴 처리 id면 409 CONFLICT_STATE(detail.reason OP_ID_USED · TP3004-R2-01)', () => {
    for (const b of ['ApprovalActBody', 'ApprovalRejectItemsBody']) {
      const d = String(A.components.schemas[b]!.properties!.opId!.description);
      expect(d).toMatch(/한 결정에 한 번/);
      expect(d).toMatch(/409 CONFLICT_STATE/);
      expect(d).toMatch(new RegExp(APPR_OP_ID_USED));
    }
    for (const id of ['approvalsApprove', 'approvalsRejectItems']) {
      const ex = Object.values(((opOf(A, id).responses['409']!.content as Json)['application/json'] as { examples: Record<string, { value: Json }> }).examples);
      expect(ex.map((x) => x.value)).toContainEqual({ code: 'CONFLICT_STATE', message: APPR_OP_ID_USED_MSG, detail: { reason: APPR_OP_ID_USED } });
    }
    expect(o.description).toMatch(/doc_history_op_uq/);
  });
  it('[BH-approvals-131] 반려 표시와 함께 한 승인 — 같은 처리에서 반려한 항목 · 풀린 예약도 되돌린다(TP3004-02)', () => {
    expect(o.description).toMatch(/items\.restore/);
    expect(o.description).toMatch(/reservations\.restore_items/);
    expect(o.description).toMatch(/withItems/);
  });
  it('[BH-approvals-132] 이력 act에 undo', () => {
    const act = (A.components.schemas.ApprovalHistoryEntry!.properties!.act as { enum: string[] }).enum;
    expect(act).toEqual(['submit', ...APPR_HIST_ACTS]);
  });
});

describe('반려 표시 재검사 서버 API(F-828)', () => {
  const o = opOf(A, 'approvalsRecheck');
  it('[F-828] POST /approvals/{id}/recheck — 제외 항목 목록을 받아 ApprovalRecheckDict', () => {
    expect(`${o.method} ${o.path}`).toBe('POST /api/v1/approvals/{id}/recheck');
    expect(o['x-perm']).toEqual(['dict.view']);
    expect(JSON.stringify(o.requestBody)).toContain('#/components/schemas/ApprovalRecheckBody');
    expect(JSON.stringify(o.responses['200'])).toContain('#/components/schemas/ApprovalRecheckDict');
    expect(o.description).toMatch(/apprRecheckKeys/);
    expect(o.description).toMatch(/원본/);
    const b = A.components.schemas.ApprovalRecheckBody!;
    expect(b.required).toEqual(['exclude']);
    expect(b.additionalProperties).toBe(false);
    expect(b.properties!.exclude).toMatchObject({ type: 'array', uniqueItems: true, maxItems: 1000 });
    expect(examples(o, '400').map((x) => x.code)).toContain('VALIDATION_FORMAT');
  });
});

describe('클라이언트 사건 감사(F-642 · BH-model-504)', () => {
  const o = opOf(C, 'auditClientEvent');
  it('[F-642] POST /audit/client-events — 사건 권한(model.edit · out.export · model.view) · 204 · 허용 사건만 · 횟수 제한 409', () => {
    expect(`${o.method} ${o.path}`).toBe('POST /api/v1/audit/client-events');
    expect(o['x-perm']).toEqual(Object.values(CLIENT_AUDIT_EVENTS).map((e) => e.perm));
    expect(Object.keys(o.responses)).toContain('204');
    const S = C.components.schemas;
    expect(S.ClientAuditEvent).toMatchObject({ oneOf: [{ $ref: '#/components/schemas/ClientAuditDiscardLeave' }, { $ref: '#/components/schemas/ClientAuditErdExport' }, { $ref: '#/components/schemas/ClientAuditTemplateDownload' }] });
    const ev = S.ClientAuditDiscardLeave!, erd = S.ClientAuditErdExport!, tpl = S.ClientAuditTemplateDownload!;
    expect([ev, erd, tpl].map((x) => x.additionalProperties)).toEqual([false, false, false]);
    expect([ev, erd, tpl].flatMap((x) => (x.properties!.event as { enum: string[] }).enum)).toEqual(Object.keys(CLIENT_AUDIT_EVENTS));
    expect(ev.required).toEqual(['event', 'areaId', 'ver', 'unsaved']);
    expect(erd.required).toEqual(['event', 'areaId', 'ver', 'scope', 'format', 'mode']);
    expect(tpl.required).toEqual(['event', 'system']);
    expect(['scope', 'format', 'mode'].map((k) => (erd.properties![k] as { enum: string[] }).enum)).toEqual([ERD_IMAGE_SCOPES, ERD_IMAGE_FORMATS, ERD_IMAGE_MODES]);
    expect(ev.properties!.keepWhy).toMatchObject({ maxLength: CLIENT_AUDIT_EVENT_MAX });
    expect(o.description).toMatch(/clientAuditRow/);
    expect(o.description).toMatch(/CLIENT_AUDIT_RATE/);
    expect(examples(o, '409').map((x) => x.code)).toContain('CONFLICT_STATE');
  });
  it('[F-642] 조각 검사 C1 ~ C14 통과', async () => {
    const r = await check('client-audit');
    expect(r.out).toContain('계약 검사 통과 — operation 1개');
    expect(r.code).toBe(0);
  });
});

describe('ApprovalCreate area(F-729) · after 종류별 스키마(F-387)', () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: 'approvals', components: A.components });
  const item = ajv.getSchema('approvals#/components/schemas/DictRequestItem')!;
  it('[F-729][BH-approvals-163] 선택 칸 area(uuid)', () => {
    expect(A.components.schemas.ApprovalCreate!.properties!.area).toMatchObject({ type: 'string', format: 'uuid' });
    expect(A.components.schemas.ApprovalCreate!.required).not.toContain('area');
  });
  it('[F-387] 종류별 after 스키마의 칸 = @neodb/rules DICT_AFTER_FIELDS(반영 칸 표)', () => {
    const name = { word: 'DictAfterWord', domain: 'DictAfterDomain', term: 'DictAfterTerm', 'entity-term': 'DictAfterEntityTerm', code: 'DictAfterCode' } as const;
    for (const [k, s] of Object.entries(name)) {
      // T-P3-801 — 더할 칸(x-adds-to)은 804가 approvals 조각 · 앱 문서로 옮길 때까지 rules 조각에 있다
      const added = load('rules').components.schemas[`${s}PrivacyFields`]?.properties ?? {};
      // T-P3-901 — 코드 자체 규격은 902가 옮길 때까지 codes 조각에 있다
      const own = k === 'code' ? load('codes').components.schemas.DictCodeOwnSpecFields!.properties! : {};
      const props = Object.keys({ ...A.components.schemas[s]!.properties!, ...added, ...own });
      for (const f of Object.keys(DICT_AFTER_FIELDS[k as keyof typeof name])) expect(props, `${s}.${f}`).toContain(f);
    }
  });
  it('[F-387] kind에 맞는 after 형식만 — 도메인 length 문자열 · 단어 isFormat 문자열 · 코드 structure 틀림은 거부, 표 밖 키는 통과(반영하지 않음)', () => {
    const base = { key: 'k1', op: 'add', name: '고객' };
    expect(item({ ...base, kind: 'domain', after: { length: 10, dataType: 'VARCHAR' } })).toBe(true);
    expect(item({ ...base, kind: 'domain', after: { length: '10' } })).toBe(false);
    expect(item({ ...base, kind: 'word', after: { isFormat: 'Y' } })).toBe(false);
    expect(item({ ...base, kind: 'code', after: { structure: 'list' } })).toBe(false);
    expect(item({ ...base, kind: 'term', after: { synonyms: ['a'], why: '메모' } })).toBe(true);
    // 다른 종류의 칸은 그 종류에서 형식을 보지 않는다(단어의 length는 반영 칸이 아님)
    expect(item({ ...base, kind: 'word', after: { length: '10' } })).toBe(true);
  });
});

describe('사본 재추가 · 엔터티 행 전 값(BH-approvals-166 · F-754)', () => {
  const row = MV.components.schemas.SnapshotItemRow!;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: 'mv', components: MV.components });
  const v = ajv.getSchema('mv#/components/schemas/SnapshotItemRow')!;
  const r0 = { entityId: 'E1', entity: '고객', table: 'TB_CUST', attrId: 'A1', attr: '고객번호', column: 'CUST_NO', type: 'V', len: 10, scale: null, desc: '', change: 'add' };
  it('[BH-approvals-166] 선택 칸 readd(같은 컬럼명 재추가) · tableReadd(같은 테이블명을 지우고 다시 만듦) — required 아님', () => {
    expect(row.properties!.readd).toMatchObject({ type: 'boolean' });
    expect(row.properties!.tableReadd).toMatchObject({ type: 'boolean' });
    expect(row.required).not.toContain('readd');
    expect(v({ ...r0, readd: true, tableReadd: false })).toBe(true);
  });
  it('[F-754] 엔터티 행 — entityDesc · entityChange · entityWas(전 값 전체: 엔터티명 · 테이블명 · 정의)', () => {
    expect(v({ ...r0, change: 'same', entityDesc: '고객 정보', entityChange: 'change', entityWas: { entity: '거래처', table: 'TB_CUST', desc: '' } })).toBe(true);
    expect(v({ ...r0, entityWas: { entity: '거래처' } })).toBe(false);
    expect(v({ ...r0, entityWas: { entity: '거래처', table: 'T', desc: '', x: 1 } })).toBe(false);
  });
});

describe('목록 docId 열람(F-741 · F-437)', () => {
  it('[F-741] 버전 목록 ModelVersionSummary.docVisible — 호출자가 그 문서를 열람할 수 있는가(D-063 docId는 그대로)', () => {
    expect(MV.components.schemas.ModelVersionSummary!.properties!.docVisible).toMatchObject({ type: 'boolean' });
    expect(String(MV.components.schemas.ModelVersionSummary!.properties!.docVisible!.description)).toMatch(/canUserSeeDoc/);
  });
  it('[F-437] 사전 변경 내역(DictChange) · 항목 이력(DictHistoryEntry).docVisible — false면 번호만(링크 없음)', () => {
    expect(DC.components.schemas.DictChange!.properties!.docVisible).toMatchObject({ type: 'boolean' });
    expect(D.components.schemas.DictHistoryEntry!.properties!.docVisible).toMatchObject({ type: 'boolean' });
  });
});

describe('조각 검사(C1 ~ C14)', () => {
  it.each(['approvals', 'model-versions', 'dict-changes', 'dict'])('[ARCH-13.4] %s 통과', async (f) => {
    const r = await check(f);
    expect(r.out).toContain('계약 검사 통과');
    expect(r.code).toBe(0);
  });
});
