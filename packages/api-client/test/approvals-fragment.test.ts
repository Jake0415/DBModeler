import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APPR_DENY_ERROR, APPR_HIDDEN_ERROR, APPR_HIST_ACTS, TEST_ACCOUNTS, type Actor, type ErrorCode } from '@neodb/domain';
import { actorOf, apprTransition, canUserSeeDoc, denyCodeOf, matrixCtx, type ApprActInput, type ApprFlowDoc, type PermId, type RulesCtx } from '@neodb/rules';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-201 approvals 계약 조각(contract/fragments/approvals.openapi.json) — 05 §1 조각 규칙 · 권한 영향 표.
 * api:check에는 조각 모드가 없어(F-285) 401 · 102처럼 조각 검사 시험으로 대신한다 — 빈 허용 목록으로 C1 ~ C13.
 * BE 구현(202 · 203)은 뒤 — 실제 문서 대조 시험은 그때 더한다(catalog-fragment처럼).
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/approvals.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
const addFormats = addFormatsMod as unknown as (a: Ajv2020) => void;
type Resp = { $ref?: string; description?: string; content?: Record<string, { examples?: Record<string, { value?: { code?: string; field?: string; message?: string } }> }> };
type Op = { operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>; requestBody?: { required?: boolean }; responses: Record<string, Resp> };
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, { properties?: Record<string, { minLength?: number; maxLength?: number; pattern?: string; enum?: string[]; description?: string }>; required?: string[]; additionalProperties?: unknown }> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const codesOf = (id: string, status: string) => Object.values(op(id).responses[status]?.content?.['application/json']?.examples ?? {}).map((e) => e.value?.code);
const TRANSITIONS = ['approvalsApprove', 'approvalsReject', 'approvalsRejectItems', 'approvalsWithdraw'];

describe('approvals 계약 조각 — operation · x-perm · x-errors', () => {
  it('[ARCH-13.4] operation 목록(메서드 · 경로 · operationId · x-perm)', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/approval-policy approvalsGetPolicy "settings"',
      'GET /api/v1/approvals approvalsList ["dict.view","model.view"]',
      'GET /api/v1/approvals/{id} approvalsGet ["dict.view","model.view"]',
      'POST /api/v1/approvals approvalsCreate "dict.request"',
      'POST /api/v1/approvals/{id}/approve approvalsApprove ["appr.da","appr.biz","appr.final"]',
      'POST /api/v1/approvals/{id}/comments approvalsComment ["dict.view","model.view"]',
      'POST /api/v1/approvals/{id}/recheck approvalsRecheck ["dict.view"]',
      'POST /api/v1/approvals/{id}/reject approvalsReject ["appr.da","appr.biz","appr.final"]',
      'POST /api/v1/approvals/{id}/reject-items approvalsRejectItems ["appr.da","appr.final"]',
      'POST /api/v1/approvals/{id}/undo approvalsUndo ["appr.da","appr.biz","appr.final"]',
      'POST /api/v1/approvals/{id}/withdraw approvalsWithdraw ["dict.request","model.submit","dict.common"]',
      'PUT /api/v1/approval-policy approvalsUpdatePolicy "settings"',
    ]);
  });

  it('[ARCH-13.4][MD-01] 신청 — Idempotency-Key · 사유 1 ~ 1,000자 · type=dict만 · 예약 충돌 409 CONFLICT_DUPLICATE · 기대 버전 409 CONFLICT_STALE_REVISION · 결재선 공백 409 CONFLICT_STATE', () => {
    const c = op('approvalsCreate');
    expect((c.parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IdempotencyKey');
    const body = doc.components.schemas.ApprovalCreate;
    expect(body.properties?.why).toMatchObject({ minLength: 1, maxLength: 1000 });
    expect(body.properties?.type?.enum).toEqual(['dict']);
    expect(body.additionalProperties).toBe(false);
    expect(c['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_SELECT']));
    expect(codesOf('approvalsCreate', '409').sort()).toEqual(['CONFLICT_DUPLICATE', 'CONFLICT_DUPLICATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SESSION_ACTOR_MISMATCH']); // F-721 행위자 확인(T-P3-001)
    expect(c.description).toMatch(/reservationKeys/);
    expect(c.description).toMatch(/basketOrder/);
  });

  it('[ARCH-13.4] 전이(승인 · 반려 · 항목별 반려 · 회수)는 모두 If-Match — rev 어긋남 409 CONFLICT_STALE_REVISION · 단계 불일치 409 CONFLICT_STATE · 볼 수 없으면 404', () => {
    for (const id of TRANSITIONS) {
      const o = op(id);
      expect((o.parameters ?? []).map((p) => p.$ref), id).toContain('#/components/parameters/IfMatch');
      expect(o['x-errors'], id).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'NOT_FOUND', 'FORBIDDEN']));
      expect(codesOf(id, '409'), id).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'CONFLICT_STATE']));
      expect(codesOf(id, '404'), id).toEqual(['NOT_FOUND']);
    }
    // 반려 · 항목별 반려는 사유 필수
    expect(doc.components.schemas.ApprovalRejectBody.required).toEqual(['why']);
    expect(doc.components.schemas.ApprovalRejectItemsBody.required).toEqual(['why', 'items']);
    expect(op('approvalsReject').requestBody?.required).toBe(true);
    // 전이 거부 이유 → 오류 코드가 모두 operation x-errors에 있다
    for (const code of new Set(Object.values(APPR_DENY_ERROR))) expect(op('approvalsRejectItems')['x-errors'], code).toContain(code);
  });

  it('[ARCH-13.4][MD-01] 회수 · 자기 승인은 사유 필수(공백만 = 빈 사유) — 400 VALIDATION_REQUIRED_INPUT(field why) · 회수 본문 why required · minLength 1 (TP2201-02)', () => {
    const wd = doc.components.schemas.ApprovalWithdrawBody;
    expect(wd.required).toEqual(['why']);
    expect(wd.properties?.why).toMatchObject({ minLength: 1, maxLength: 1000, pattern: String.raw`\S` });
    expect(op('approvalsWithdraw').requestBody?.required).toBe(true);
    // 승인 본문은 남의 문서면 사유 선택 — 자기 승인일 때만 필수라 스키마 required가 아니라 설명 · 400 예시로 적는다
    const act = doc.components.schemas.ApprovalActBody;
    expect(act.required ?? []).not.toContain('why');
    expect(act.properties?.why?.description).toMatch(/자기 승인.*필수/);
    for (const id of ['approvalsApprove', 'approvalsWithdraw']) {
      expect(op(id)['x-errors'], id).toContain('VALIDATION_REQUIRED_INPUT');
      const why = Object.values(op(id).responses['400']?.content?.['application/json']?.examples ?? {}).map((e) => e.value).find((v) => v?.field === 'why');
      expect(why?.code, id).toBe('VALIDATION_REQUIRED_INPUT');
    }
    expect(op('approvalsApprove').description).toMatch(/자기 승인.*사유 필수/);
  });

  it('[ARCH-13.4] 자기 승인 — 신청자가 아닌 최종 승인자가 없으면 403 FORBIDDEN(목업 문구) · 판정 selfApprovalHasFinal (TP2201-01)', () => {
    const msgs = Object.values(op('approvalsApprove').responses['403']?.content?.['application/json']?.examples ?? {}).map((e) => e.value);
    expect(msgs).toContainEqual({ code: 'FORBIDDEN', message: '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요' });
    expect(op('approvalsApprove').description).toMatch(/selfApprovalHasFinal/);
  });

  it('[ARCH-13.2] 숨김 응답은 문서 종류마다 404 NOT_FOUND 한 가지 — 상세 · 전이가 같은 설명, 목록은 403이 아니라 빠진다', () => {
    expect(APPR_HIDDEN_ERROR).toEqual({ dict: 'NOT_FOUND', model: 'NOT_FOUND' });
    for (const id of ['approvalsGet', ...TRANSITIONS]) {
      expect(op(id).description, id).toMatch(/404 NOT_FOUND — 문서 종류\(사전 · 모델\)마다 한 가지/);
      expect(op(id)['x-errors'], id).not.toContain('FORBIDDEN_SCOPE');
    }
    expect(op('approvalsList')['x-errors']).not.toContain('NOT_FOUND');
    expect(op('approvalsList').description).toMatch(/403이 아니라 목록에서 빠진다/);
  });

  it('[MD-41][F-322] 결재 정책 — settings 조회 · 수정(If-Match = 정책 판) · 느슨해지는 변경은 관리 변경 확인 요청(T-P4-101), 확인할 사람이 없으면 409', () => {
    expect((op('approvalsUpdatePolicy').parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IfMatch');
    expect(doc.components.schemas.ApprovalPolicyUpdate.required).toEqual(['finalDict', 'selfAppr', 'why']);
    expect(op('approvalsUpdatePolicy').description).toMatch(/policyUpdateLoosening.*AdminRequest.*no_confirmer/);
    expect(op('approvalsUpdatePolicy')['x-errors']).toContain('CONFLICT_STATE');
    expect(Object.keys(doc.components.schemas.ApprovalPolicy.properties ?? {})).toEqual(['ver', 'finalDict', 'selfAppr', 'updatedAt', 'updatedBy']);
  });

  it('[F-438][FB-7][R-02] 이력 act enum = 신청 submit + domain 이력 act 전체(서버 이력 attach_final · biz_unassigned 포함) · 누가 언제 남기는지 설명', () => {
    const act = doc.components.schemas.ApprovalHistoryEntry.properties?.act;
    expect(act?.enum).toEqual(['submit', ...APPR_HIST_ACTS]);
    expect(act?.description).toMatch(/attach_final.*같은 트랜잭션.*R-02/s);
    expect(act?.description).toMatch(/biz_unassigned.*approversFor/s);
  });

  it('[ARCH-13.4] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 12개');
    expect(code).toBe(0);
  });
});

/* ---------- 권한 영향 — 가드(x-perm) × 열람(canUserSeeDoc) × 전이(apprTransition) ---------- */
type Want = null | ErrorCode;
const F = 'FORBIDDEN' as const;
const N = 'NOT_FOUND' as const;
const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const tdo: Actor = { id: 'tdo', name: 'DA+기관 담당자', roles: ['da', 'owner'], systems: ['ERP'], status: 'active', kind: 'in' };
const tmo: Actor = { id: 'tmo', name: '모델러+기관 담당자', roles: ['modeler', 'owner'], systems: ['ERP'], status: 'active', kind: 'in' };
const ctxOf = (org: Partial<RulesCtx['org']> = {}): RulesCtx => ({ ...matrixCtx([...actors, tdo, tmo]), org: { finalDict: true, finalModel: {}, ...org } });
const ids = TEST_ACCOUNTS.map((a) => a.id);
const all = (v: Want) => Object.fromEntries(ids.map((i) => [i, v]));
const guard = (ctx: RulesCtx, u: Actor, perm: string | string[]): Want => {
  const ps = (Array.isArray(perm) ? perm : [perm]) as PermId[];
  const codes = ps.map((p) => denyCodeOf(ctx, u, p));
  return codes.includes(null) ? null : (codes[0] ?? F);
};
/** BE가 따를 판정 순서(202): ① 가드(x-perm 중 하나) 403 → ② 열람(canUserSeeDoc) 아니면 404 → ③ 전이표(apprTransition) 거부 코드 */
function outcome(ctx: RulesCtx, u: Actor, opId: string, d: ApprFlowDoc, input: ApprActInput): Want {
  const g = guard(ctx, u, op(opId)['x-perm']);
  if (g) return g;
  if (!canUserSeeDoc(ctx, u, d)) return APPR_HIDDEN_ERROR[d.type];
  const r = apprTransition(ctx, d, input, u);
  return r.ok ? null : APPR_DENY_ERROR[r.reason];
}
const dictDa = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({ id: 'D1', type: 'dict', step: 'da', req: 'tmod', line: ['da', 'final'], hist: [], rev: 1, ...o });
const modelFinal = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({
  id: 'M1', type: 'model', step: 'final', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], rev: 1, hist: [{ step: 'da', act: 'DA 승인', whoId: 'tda' }], ...o,
});
const table = (fn: (u: Actor) => Want) => Object.fromEntries(actors.map((u) => [u.id, fn(u)]));

describe('권한 영향 — 역할별 기대(시험 계정 전체)', () => {
  const ctx = ctxOf();

  it('[ARCH-13.4][MD-01] 사전 신청(dict.request) — 모델러 · 업무 담당자 · DA 201, Admin · 기관 담당자 · 감리 · 조회만 · 중지 · 기한 403', () => {
    expect(table((u) => guard(ctx, u, op('approvalsCreate')['x-perm']))).toEqual({
      ...all(F), tda: null, tda2: null, tmod: null, tmodin: null, tdatmp: null, tmulti: null, tbiz: null,
    });
  });

  it('[ARCH-13.4] 사전 DA 승인 — DA(기관 전체) 200, 임시 비밀번호 DA · 결재 역할 없음 403, 가드를 지나도 결재 중 문서를 볼 수 없으면 404', () => {
    expect(table((u) => outcome(ctx, u, 'approvalsApprove', dictDa(), { act: 'approve', rev: 1 }))).toEqual({
      ...all(F), tda: null, tda2: null, tmulti: null, tbiz: N, // 임시 비밀번호 DA는 가드(결재 권한 잠김)에서 403, 업무 담당자는 가드를 지나 사전 결재 중 문서를 못 봐 404
    });
  });

  it('[ARCH-13.4] 자기 신청 DA 승인 — 자기 승인 허용이면 200(최종 자동 부착), 꺼짐이면 403', () => {
    const own = dictDa({ req: 'tmulti' });
    const tmulti = actors.find((u) => u.id === 'tmulti')!;
    expect(outcome(ctxOf({ selfAppr: true }), tmulti, 'approvalsApprove', own, { act: 'approve', rev: 1, why: '자기 승인 사유' })).toBeNull();
    expect(outcome(ctxOf({ selfAppr: true }), tmulti, 'approvalsApprove', own, { act: 'approve', rev: 1, why: '  ' })).toBe('VALIDATION_REQUIRED_INPUT');
    expect(outcome(ctxOf({ selfAppr: false }), tmulti, 'approvalsApprove', own, { act: 'approve', rev: 1 })).toBe(F);
  });

  it('[ARCH-13.4] 모델 최종 승인 — 기관 담당자 200, 신청자 · 1단계 승인자인 기관 담당자 403, 결재선 밖은 직접 주소도 404', () => {
    expect(table((u) => outcome(ctx, u, 'approvalsApprove', modelFinal(), { act: 'approve', rev: 1 }))).toEqual({
      ...all(F), town: null, town2: null, tda2: N, tbiz: N, // tda · tmulti는 문서를 보지만(결재선) 최종 단계 처리자가 아니라 403
    });
    expect(outcome(ctx, tmo, 'approvalsApprove', modelFinal({ req: 'tmo' }), { act: 'approve', rev: 1 })).toBe(F);
    expect(outcome(ctx, tdo, 'approvalsApprove', modelFinal({ hist: [{ step: 'da', act: 'DA 승인', whoId: 'tdo' }] }), { act: 'approve', rev: 1 })).toBe(F);
  });

  it('[ARCH-13.2] 결재선 밖 사용자의 결재 중 문서 직접 주소(상세) = 404 NOT_FOUND 한 가지 · 끝나면 조회 범위대로 200', () => {
    const view = (d: ApprFlowDoc) => table((u) => guard(ctx, u, op('approvalsGet')['x-perm']) ?? (canUserSeeDoc(ctx, u, d) ? null : N));
    expect(view(modelFinal())).toEqual({ ...all(N), tmod: null, tda: null, tmulti: null, town: null, town2: null, texp: F, tstop: F });
    expect(view(modelFinal({ step: 'done' }))).toEqual({ ...all(N), tmod: null, tda: null, tda2: null, tdatmp: null, tmulti: null, town: null, town2: null, taud: null, texp: F, tstop: F });
  });

  it('[ARCH-13.4] 회수 — 신청자 200, 남은 403(볼 수 있음) · 404(볼 수 없음), rev 어긋남 409', () => {
    const got = table((u) => outcome(ctx, u, 'approvalsWithdraw', dictDa(), { act: 'withdraw', rev: 1, why: '회수 사유' }));
    // tadm — dict.common으로 가드를 지나(F-1215 · T-P3-055) 결재 중인 남의 문서를 볼 수 없어 404
    expect(got).toEqual({ ...all(F), tmod: null, tdatmp: N, tbiz: N, tmodin: N, tadm: N });
    const tmod = actors.find((u) => u.id === 'tmod')!;
    expect(outcome(ctx, tmod, 'approvalsWithdraw', dictDa(), { act: 'withdraw', rev: 0, why: '회수 사유' })).toBe('CONFLICT_STALE_REVISION');
    expect(outcome(ctx, tmod, 'approvalsWithdraw', dictDa({ step: 'done' }), { act: 'withdraw', rev: 1, why: '회수 사유' })).toBe('CONFLICT_STATE');
  });

  it('[MD-41] 결재 정책 조회 · 수정(settings) — Admin 200, 그 밖 403', () => {
    for (const id of ['approvalsGetPolicy', 'approvalsUpdatePolicy']) expect(table((u) => guard(ctx, u, op(id)['x-perm'])), id).toEqual({ ...all(F), tadm: null });
  });
});

describe('T-P2-602a2 결재 문서 모델 칸(F-455)', () => {
  const S2 = doc.components.schemas as Record<string, { properties?: Record<string, { $ref?: string; type?: unknown; items?: unknown; description?: string }>; required?: string[]; additionalProperties?: unknown } & Record<string, unknown>>;
  const extra = () => S2.ApprovalDetail!;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: 'approvals', components: doc.components });
  const validator = (name: string) => ajv.getSchema(`approvals#/components/schemas/${name}`)!;
  it('[F-455][BH-approvals-076][BH-approvals-086] ApprovalDetail — 603 포트 이름 그대로 평평한 선택 칸 · required에 없음(사전 문서는 없음)', () => {
    const p = extra().properties!;
    for (const k of ['ver', 'snapshotId', 'snapshotHash', 'snapshotLegacy', 'check', 'rate', 'bad', 'exList', 'linkedReqs', 'diffCount', 'stepApprovers']) expect(Object.keys(p)).toContain(k);
    for (const k of ['ver', 'snapshotId', 'snapshotHash', 'snapshotLegacy', 'check', 'rate', 'bad', 'exList', 'linkedReqs', 'diffCount']) expect(extra().required).not.toContain(k);
    expect(p.check!.type ?? null).toBeNull();
    expect(JSON.stringify(p.check)).toContain('ApprovalModelCheckAt');
    expect(JSON.stringify(p.linkedReqs)).toContain('ApprovalLinkedReq');
    expect(JSON.stringify(p.diffCount)).toContain('ModelDiffCount');
    expect(p.snapshotHash!.description).toMatch(/sha256:/);
  });
  it('[F-455][BH-approvals-047][BH-approvals-086] 연결 용어 신청 step은 읽을 때 지금 단계 · 신청 시점 기록은 표시용(승인은 재검사) · 기록 없으면 null', () => {
    const L = S2.ApprovalLinkedReq as unknown as { required: string[]; properties: Record<string, { type?: unknown }> };
    expect(L.required).toEqual(['item', 'entityId', 'attrId', 'docId', 'step']);
    const C = S2.ApprovalModelCheckAt as unknown as { required: string[] };
    expect(C.required).toEqual(['block', 'warn', 'rulesVer']);
    const D = S2.ModelDiffCount as unknown as { required: string[] };
    expect(D.required).toEqual(['addE', 'delE', 'chgE', 'addA', 'delA', 'chgA', 'addR', 'delR', 'chgR', 'total']);
    const g = doc.paths['/api/v1/approvals/{id}']!.get!.description!;
    for (const w of ['submit_meta', '표시용', '재검사', 'approvalModelFields', '신청 시점 기록 없음', 'stepApprovers']) expect(g).toContain(w);
  });
  it('[F-455] 상세 예시 — 모델 문서 칸 · legacy(사본 id 없음 · 기록 없음) · 사전 문서(칸 없음)', () => {
    const ex = doc.paths['/api/v1/approvals/{id}']!.get!.responses['200']!.content!['application/json']!.examples! as Record<string, { value: Record<string, unknown> }>;
    expect(ex.model!.value).toMatchObject({ type: 'model', ver: 3, snapshotLegacy: false });
    expect(String(ex.model!.value.snapshotHash)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(ex.legacy!.value).toMatchObject({ snapshotId: null, snapshotLegacy: true, check: null, exList: null });
    expect(ex.dict!.value.type).toBe('dict');
    expect('ver' in ex.dict!.value).toBe(false);
  });
  it('[TP2602a2-02] ApprovalDetail은 평평한 한 객체(allOf 없음) — 요약 칸 + 상세 칸 + 모델 칸 모두 허용 · 모르는 칸은 거부 · 세 예시를 전체 스키마로 검증', () => {
    const D = S2.ApprovalDetail!;
    expect(D.allOf).toBeUndefined();
    expect(D.additionalProperties).toBe(false);
    const sum = S2.ApprovalSummary!;
    for (const k of Object.keys(sum.properties!)) expect(Object.keys(D.properties!), k).toContain(k);
    expect(D.required).toEqual(expect.arrayContaining([...sum.required!, 'why', 'cc', 'items', 'history', 'actions']));
    const v = validator('ApprovalDetail');
    const ex = doc.paths['/api/v1/approvals/{id}']!.get!.responses['200']!.content!['application/json']!.examples! as Record<string, { value: Record<string, unknown> }>;
    for (const k of ['model', 'legacy', 'dict']) expect(v(ex[k]!.value), `${k}: ${JSON.stringify(v.errors)}`).toBe(true);
    expect(v({ ...ex.model!.value, unknownField: 1 })).toBe(false);
    expect(v({ ...ex.model!.value, snapshotHash: 'a'.repeat(64) })).toBe(false);
    // 다른 operation이 돌려주는 ApprovalDetail 예시도 같은 스키마
    for (const o of ops) for (const r of Object.values(o.responses)) {
      const m = r.content?.['application/json'] as { schema?: { $ref?: string }; examples?: Record<string, { value: unknown }>; example?: unknown } | undefined;
      if (m?.schema?.$ref !== '#/components/schemas/ApprovalDetail') continue;
      for (const [k, e] of Object.entries(m.examples ?? {})) expect(v(e.value), `${o.operationId} ${k}: ${JSON.stringify(v.errors)}`).toBe(true);
      if (m.example !== undefined) expect(v(m.example), `${o.operationId}: ${JSON.stringify(v.errors)}`).toBe(true);
    }
  });
  it('[TP2602a2-01][ARCH-13.2] 연결 사전 문서는 열람자가 볼 수 있을 때만 docId · step — 못 보거나 없으면 둘 다 null(존재 · 진행 상태 비공개)', () => {
    const g = doc.paths['/api/v1/approvals/{id}']!.get!.description!;
    expect(g).toMatch(/canUserSeeDoc/);
    expect(g).not.toMatch(/볼 수 없는 사전 문서도 단계만/);
    const L = S2.ApprovalLinkedReq as unknown as { description: string; properties: Record<string, { description?: string }> };
    expect(L.description).toMatch(/볼 수 없/);
    expect(L.properties.docId!.description).toMatch(/null/);
    const v = validator('ApprovalLinkedReq');
    expect(v({ item: '고객.비밀코드', entityId: 'e1', attrId: 'a9', docId: null, step: null })).toBe(true);
  });
});
