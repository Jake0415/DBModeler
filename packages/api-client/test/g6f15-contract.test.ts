import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  APPR_APPROVE_BLOCKS, APPR_COMMENT_MAX, APPR_HIST_ACTS, APPR_PART_ACTS, APPR_SYS_ACTS, MODEL_CHECK_GROUPS, MODEL_CHECK_LEVELS, MODEL_CHECK_SYNC_BASES, TEST_ACCOUNTS,
  apprActLabel, apprCommentText, httpStatusOf, isApprPartAct, isErrorCode, type Actor, type ApprovalDoc, type CheckProblem, type ErrorCode, type ModelCheckItem,
} from '@neodb/domain';
import { APPR_TRANSITIONS, PERM_IDS, actorOf, approversFor, bizIds, canUser, canUserSeeDoc, daIds, matrixCtx, selfApprovalHasFinal, type RulesCtx } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F15 사전 · 결재 계약 공백 메우기(D-071 · D-072 · F-685) — approvals · dict · dict-check-context 조각에 더한 칸.
 * 모두 선택 칸(이미 내보내는 응답은 그대로 스키마를 지킨다) · 새 권한 id 없음. BE가 채우고(G6F11 뒤따름) FE가 읽는다(G6F03 · G6F05).
 */
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: unknown;
  items?: Schema; oneOf?: Schema[]; description?: string; minLength?: number; maxLength?: number; minimum?: number; pattern?: string; format?: string;
};
type Media = { schema?: Schema; examples?: Record<string, { value: Record<string, unknown> }> };
type Op = {
  operationId: string; summary?: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string }>;
  requestBody?: { required?: boolean; content: Record<string, Media> }; responses: Record<string, { $ref?: string; description?: string; headers?: unknown; content?: Record<string, Media> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const load = (name: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${name}.openapi.json`), 'utf8')) as Doc;
const appr = load('approvals');
const dict = load('dict');
const cc = load('dict-check-context');
const addFormats = addFormatsMod as unknown as (a: Ajv2020) => void;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'appr', components: appr.components });
ajv.addSchema({ $id: 'dict', components: dict.components });
ajv.addSchema({ $id: 'cc', components: cc.components });
const valid = (id: string, name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`${id}#/components/schemas/${name}`);
  if (!f) return `스키마 없음: ${name}`;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};
const A = appr.components.schemas;
const D = dict.components.schemas;
const examplesOf = (op: Op, status: string) => op.responses[status]?.content?.['application/json']?.examples ?? {};
const codesOf = (op: Op, status: string) => Object.values(examplesOf(op, status)).map((e) => e.value.code);
const detailGet = appr.paths['/api/v1/approvals/{id}']!.get!;
const dictExample = () => structuredClone(examplesOf(detailGet, '200').dict!.value);
const modelExample = () => structuredClone(examplesOf(detailGet, '200').model!.value);
/** 상세의 recheck 칸(oneOf — 사전 문서 | 모델 문서)만 따로 검증 */
const recheckOk = (v: unknown): boolean => {
  const s = A.ApprovalDetail!.properties!.recheck!;
  const f = ajv.compile({ $id: `appr-recheck-${Math.random()}`, oneOf: (s.oneOf ?? []).map((x) => ({ $ref: `appr${x.$ref}` })) });
  return (s.oneOf ?? []).length > 0 && (f(v) as boolean);
};
/** 선택 칸 — properties에 있고 required에 없다 */
const optional = (s: Schema, k: string) => Object.keys(s.properties ?? {}).includes(k) && !(s.required ?? []).includes(k);

describe('T-P2-G6F15 approvals 조각 — 상세 선택 칸', () => {
  it('[BH-approvals-053][BH-approvals-087] ApprovalDetail.impact — 선택 칸 · 항목별 { key, isNew, use, deps, warn } 닫힌 객체(목업 approvals.html 481 ~ 497줄 impactOf)', () => {
    expect(optional(A.ApprovalDetail!, 'impact')).toBe(true);
    expect(A.ApprovalDetail!.properties!.impact).toMatchObject({ type: 'array', items: { $ref: '#/components/schemas/ApprovalImpactItem' } });
    const I = A.ApprovalImpactItem!;
    expect(I.required).toEqual(['key', 'isNew', 'use', 'deps', 'warn']);
    expect(Object.keys(I.properties!)).toEqual(I.required);
    expect(I.additionalProperties).toBe(false);
    expect(I.properties!.use).toMatchObject({ type: 'integer', minimum: 0 });
    expect(valid('appr', 'ApprovalImpactItem', { key: 'k1', isNew: false, use: 3, deps: ['고객번호', '고객명 (이 신청)'], warn: ['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요'] })).toBe(true);
    expect(valid('appr', 'ApprovalImpactItem', { key: 'k1', isNew: true, use: 0, deps: [], warn: [] })).toBe(true);
    expect(valid('appr', 'ApprovalImpactItem', { key: 'k1', isNew: true, use: -1, deps: [], warn: [] })).not.toBe(true);
    expect(valid('appr', 'ApprovalImpactItem', { key: 'k1', isNew: true, use: 0, deps: [], warn: [], hits: [] })).not.toBe(true);
  });

  it('[BH-approvals-087] impact.use는 호출자가 볼 수 있는 영역의 모델 컬럼만 센다고 설명에 못 박는다(설계 §13.2 — 집계에도 열람 필터) · deps는 같은 신청이면 ‘ (이 신청)’', () => {
    const use = A.ApprovalImpactItem!.properties!.use!.description!;
    expect(use).toMatch(/볼 수 있는/);
    expect(use).toMatch(/§13\.2/);
    expect(use).toMatch(/세지 않는다/);
    expect(A.ApprovalImpactItem!.properties!.deps!.description).toContain(' (이 신청)');
    expect(A.ApprovalDetail!.properties!.impact!.description).toMatch(/사전 문서/);
  });

  it('[BH-approvals-088] impact.warn 문구 = 목업 490 ~ 494줄 그대로(설명에 실음) — 화면은 받은 글을 그대로 보인다', () => {
    const w = A.ApprovalImpactItem!.properties!.warn!.description!;
    for (const t of ['허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요', '이름·약어·규격이 바뀜 — 사용처 다시 판정 필요', '대상인데 아직 쓰는 곳이 있음']) expect(w).toContain(t);
  });

  it('[BH-dictionary-197] ApprovalDetail.warnAtSubmit — 선택 칸 · [{ key, name, problems }](신청할 때의 검사 경고 — 목업 dictionary.html warnAtSubmit)', () => {
    expect(optional(A.ApprovalDetail!, 'warnAtSubmit')).toBe(true);
    expect(A.ApprovalDetail!.properties!.warnAtSubmit).toMatchObject({ type: 'array', items: { $ref: '#/components/schemas/ApprovalWarnAtSubmit' } });
    const W = A.ApprovalWarnAtSubmit!;
    expect(W.required).toEqual(['key', 'name', 'problems']);
    expect(W.additionalProperties).toBe(false);
    expect(valid('appr', 'ApprovalWarnAtSubmit', { key: 'k2', name: '고객등급', problems: ['영문약어가 3자보다 짧습니다'] })).toBe(true);
    expect(valid('appr', 'ApprovalWarnAtSubmit', { key: 'k2', name: '고객등급', problems: [{ msg: 'x' }] })).not.toBe(true);
    expect(valid('appr', 'ApprovalWarnAtSubmit', { name: '고객등급', problems: [] })).not.toBe(true);
  });

  it('[BH-approvals-046][BH-approvals-086] ApprovalDetail.recheck — 선택 칸 · 오늘 기준 검수 기준 판 + 사전 문서는 항목별 문제(items) · 모델 문서는 막음 · 경고 수(model)', () => {
    expect(optional(A.ApprovalDetail!, 'recheck')).toBe(true);
    const rc = A.ApprovalDetail!.properties!.recheck!;
    // [TPG6F15-05] 문서 유형에 맞는 하나가 반드시 있다 — 사전 문서 = items, 모델 문서 = model(둘 다 · 둘 다 없음은 거부)
    expect(rc.oneOf).toEqual([{ $ref: '#/components/schemas/ApprovalRecheckDict' }, { $ref: '#/components/schemas/ApprovalRecheckModelDoc' }]);
    expect(A.ApprovalRecheck).toBeUndefined();
    const R = A.ApprovalRecheckDict!;
    expect(R.required).toEqual(['rulesVer', 'items']);
    expect(Object.keys(R.properties!)).toEqual(['rulesVer', 'items']);
    expect(R.additionalProperties).toBe(false);
    expect(rc.description).toMatch(/dict\.request/); // 권한이 없어도 문서를 볼 수 있으면 읽는다
    const p: CheckProblem = { f: 'abbr', msg: '영문약어가 이미 있습니다', lvl: 'block', rule: 'word.abbr.dup', k: 'word', field: 'abbr', ver: 3 };
    expect(recheckOk({ rulesVer: 3, items: [{ key: 'k1', problems: [p, { f: 'name', msg: '설명이 짧습니다', lvl: 'warn' }] }, { key: 'k2', problems: [] }] })).toBe(true);
    expect(recheckOk({ rulesVer: 3, items: [{ key: 'k1', problems: [{ ...p, lvl: 'off' }] }] })).toBe(false);
    expect(recheckOk({ rulesVer: 3, items: [{ key: 'k1', problems: [{ ...p, code: 'x' }] }] })).toBe(false);
    expect(recheckOk({ rulesVer: 0, items: [] })).toBe(false);
    expect(recheckOk({ items: [] })).toBe(false);
    expect(recheckOk({ rulesVer: 3 })).toBe(false); // 유형에 맞는 칸이 없으면 거부
  });

  it('[TPG6F15-05][BH-approvals-086] recheck 기준 — 조회 = 오늘 검수 기준 판 · 승인 = 제출 사본의 check_ver(같은 판정이라고 약속하지 않는다) · 제출 사본 없는 옛 문서는 recheck 없음', () => {
    const d = A.ApprovalDetail!.properties!.recheck!.description!;
    expect(d).not.toMatch(/같은 판정/);
    expect(d).toMatch(/조회 = 오늘 검수 기준 판/);
    expect(d).toMatch(/승인 = 제출 사본의 검수 기준 판\(model\.snapshots\.check_ver\)/);
    expect(d).toMatch(/snapshotLegacy/);
    expect(d).toMatch(/recheck 칸을 내지 않는다/);
    const n = { block: 0, warn: 0 };
    const model = { block: 0, warn: 0, groups: { std: n, name: n, struct: n, sync: n } };
    expect(recheckOk({ rulesVer: 2, model })).toBe(true);
    expect(recheckOk({ rulesVer: 2, model, items: [] })).toBe(false); // 둘 다 싣지 못한다
    expect(valid('appr', 'ApprovalDetail', { ...dictExample(), recheck: { rulesVer: 2, model, items: [] } })).not.toBe(true);
    // 옛 문서(legacy) 예시에는 recheck가 없다
    expect('recheck' in examplesOf(detailGet, '200').legacy!.value).toBe(false);
  });

  it('[TPG6F15-03] recheck 문제 문구가 다른 진행 중 신청을 가리킬 때 — 그 문서에 canUserSeeDoc 판정, 볼 수 없으면 번호 없는 문구', () => {
    const d = A.ApprovalRecheckItem!.description!;
    expect(d).toMatch(/canUserSeeDoc/);
    expect(d).toContain('같은 이름으로 다른 신청이 진행 중입니다'); // 번호 없는 문구(rules checkItem — 검사 문맥과 같은 규칙)
    expect(d).toMatch(/신청번호를 싣지 않는다/);
    expect(A.ApprovalCheckProblem!.properties!.msg!.description).toMatch(/볼 수 없는 문서/);
  });

  it('[BH-approvals-047][BH-approvals-165] recheck.model — { block, warn, groups(묶음별 막음 · 경고), rows?, stdJudged?, syncBasis? } · 값 목록 = domain 모델 검증 상수', () => {
    const M = A.ApprovalRecheckModel!;
    expect(M.required).toEqual(['block', 'warn', 'groups']);
    expect(M.additionalProperties).toBe(false);
    const G = M.properties!.groups!;
    expect(G.required).toEqual([...MODEL_CHECK_GROUPS]);
    expect(Object.keys(G.properties!)).toEqual([...MODEL_CHECK_GROUPS]);
    expect(G.additionalProperties).toBe(false);
    const row = A.ApprovalRecheckModelRow!;
    expect(row.properties!.grp!.enum).toEqual([...MODEL_CHECK_GROUPS]);
    expect(row.properties!.lvl!.enum).toEqual([...MODEL_CHECK_LEVELS]);
    expect(M.properties!.syncBasis!.enum).toEqual([...MODEL_CHECK_SYNC_BASES]);
    const item: ModelCheckItem = { grp: 'std', code: 'nonStd', lvl: 'block', e: 'e1', en: '고객', ai: 'a1', a: '고객명', msg: '표준 용어가 아닙니다' };
    const rel: ModelCheckItem = { grp: 'struct', code: 'fkMiss', lvl: 'block', e: null, en: null, ai: null, a: null, msg: 'FK 없음', rel: 'r1' };
    const n = { block: 0, warn: 0 };
    const model = { block: 2, warn: 1, groups: { std: { block: 1, warn: 1 }, name: n, struct: { block: 1, warn: 0 }, sync: n }, rows: [item, rel], stdJudged: true, syncBasis: 'none' };
    expect(A.ApprovalRecheckModelDoc!.required).toEqual(['rulesVer', 'model']);
    expect(A.ApprovalRecheckModelDoc!.additionalProperties).toBe(false);
    expect(recheckOk({ rulesVer: 2, model })).toBe(true);
    expect(recheckOk({ rulesVer: 2, model: { block: 0, warn: 0, groups: { std: n, name: n, struct: n, sync: n } } })).toBe(true);
    expect(recheckOk({ rulesVer: 2, model: { block: 0, warn: 0, groups: { std: n, name: n, struct: n } } })).toBe(false);
    expect(recheckOk({ rulesVer: 2, model: { ...model, rows: [{ ...item, grp: 'etc' }] } })).toBe(false);
    expect(M.description).toMatch(/지운 항목/); // BH-approvals-165 — 제출 사본 재검사는 지운 항목을 보지 않는다
  });

  it('[BH-approvals-108] ApprovalDetail.approveBlock — 선택 칸 · 값 = domain APPR_APPROVE_BLOCKS(self · no_final) · 화면이 정책을 읽지 않고 가른다', () => {
    expect(optional(A.ApprovalDetail!, 'approveBlock')).toBe(true);
    const b = A.ApprovalDetail!.properties!.approveBlock!;
    expect(b.enum).toEqual([...APPR_APPROVE_BLOCKS]);
    expect(b.description).toContain('자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요');
    expect(b.description).toMatch(/actions\.approve/);
  });

  it('[BH-approvals-081] ApprovalDetail.rulesVerAtSubmit — 선택 칸 · 모델 문서 = 제출 사본의 검수 기준 판, 사전 문서는 기록이 없어 싣지 않는다(설명에 적음)', () => {
    expect(optional(A.ApprovalDetail!, 'rulesVerAtSubmit')).toBe(true);
    const r = A.ApprovalDetail!.properties!.rulesVerAtSubmit!;
    expect(r).toMatchObject({ type: ['integer', 'null'], minimum: 1 });
    expect(r.description).toMatch(/check_ver/);
    expect(r.description).toMatch(/사전 문서/);
    expect(r.description).toMatch(/기록 없음/);
  });

  it('[BH-approvals-053] 상세 예시(사전 문서) — 새 칸을 실은 채 전체 스키마를 지키고 · 새 칸을 모두 빼도 지킨다(선택 칸 — BE가 채우기 전 응답)', () => {
    const ex = dictExample();
    for (const k of ['impact', 'warnAtSubmit', 'recheck', 'n']) expect(Object.keys(ex), k).toContain(k);
    expect(valid('appr', 'ApprovalDetail', ex)).toBe(true);
    const bare = dictExample();
    for (const k of ['impact', 'warnAtSubmit', 'recheck', 'n', 'approveBlock', 'rulesVerAtSubmit']) delete bare[k];
    expect(valid('appr', 'ApprovalDetail', bare)).toBe(true);
    expect(valid('appr', 'ApprovalDetail', { ...dictExample(), approveBlock: 'no_final' })).toBe(true);
    expect(valid('appr', 'ApprovalDetail', { ...dictExample(), approveBlock: 'policy' })).not.toBe(true);
    const m = modelExample();
    expect(valid('appr', 'ApprovalDetail', m)).toBe(true);
    expect((m.recheck as { model?: unknown }).model).toBeDefined();
    expect(typeof m.rulesVerAtSubmit).toBe('number');
  });

  it('[BH-approvals-053] 상세 설명에 새 칸의 출처 · 열람 규칙이 있다 — 문서를 볼 수 있는 사람에게만(404 규칙 그대로)', () => {
    const g = detailGet.description!;
    for (const w of ['impact', 'warnAtSubmit', 'recheck', 'approveBlock', 'rulesVerAtSubmit']) expect(g, w).toContain(w);
  });
});

describe('T-P2-G6F15 approvals 조각 — 목록 요약 칸', () => {
  it('[BH-approvals-023] ApprovalSummary.n — 선택 칸(항목 수 — 목록 ‘건수’ 열) · 상세에도 같은 칸(평평한 한 객체)', () => {
    expect(optional(A.ApprovalSummary!, 'n')).toBe(true);
    expect(A.ApprovalSummary!.properties!.n).toMatchObject({ type: 'integer', minimum: 0 });
    expect(A.ApprovalDetail!.properties!.n).toEqual(A.ApprovalSummary!.properties!.n);
    expect(optional(A.ApprovalDetail!, 'n')).toBe(true);
  });

  it('[BH-approvals-027] ApprovalPage.handledAny — 선택 칸(내가 처리한 이력이 하나라도 있는지 — 빈 대기함 문구 갈래, 목업 273줄)', () => {
    expect(optional(A.ApprovalPage!, 'handledAny')).toBe(true);
    expect(A.ApprovalPage!.properties!.handledAny!.type).toBe('boolean');
    expect(A.ApprovalPage!.properties!.handledAny!.description).toContain('처리할 결재를 모두 마쳤습니다');
    expect(valid('appr', 'ApprovalPage', { items: [], nextCursor: null })).toBe(true);
    expect(valid('appr', 'ApprovalPage', { items: [], nextCursor: null, handledAny: true })).toBe(true);
    expect(valid('appr', 'ApprovalPage', { items: [], nextCursor: null, handledAny: 1 })).not.toBe(true);
  });
});

describe('T-P2-G6F15 approvals 조각 — 이력 act · 의견 남기기', () => {
  const op = appr.paths['/api/v1/approvals/{id}/comments']?.post as Op;

  it('[BH-approvals-118][BH-approvals-090] 이력 act enum에 final_unassigned · comment가 있고 설명이 누가 언제 남기는지 적는다', () => {
    const act = A.ApprovalHistoryEntry!.properties!.act!;
    expect(act.enum).toEqual(['submit', ...APPR_HIST_ACTS]);
    expect(act.enum).toEqual(expect.arrayContaining(['final_unassigned', 'comment']));
    expect(act.description).toContain(apprActLabel('final', 'final_unassigned'));
    expect(act.description).toMatch(/comment = 의견/);
  });

  it('[BH-approvals-118] final_unassigned 이력(step final)은 DA · 업무 검토 승인자로 세지 않고 전이표에 없다 — 문구에 ‘승인’이 있어도', () => {
    const h = (step: 'da' | 'biz' | 'final', a: Parameters<typeof apprActLabel>[1], whoId: string) => ({ step, act: apprActLabel(step, a), whoId });
    const d = { id: 'D1', type: 'dict', step: 'final', req: 'tmod', line: ['da', 'biz', 'final'], hist: [h('da', 'approve', 'tda'), h('biz', 'approve', 'tbiz'), h('final', 'final_unassigned', 'tbiz'), h('final', 'comment', 'tmod')] } as unknown as ApprovalDoc;
    expect(apprActLabel('final', 'final_unassigned')).toMatch(/승인/);
    expect(daIds(d)).toEqual(['tda']);
    expect(bizIds(d)).toEqual(['tbiz']);
    for (const a of ['final_unassigned', 'comment']) expect(APPR_TRANSITIONS.some((t) => (t.act as string) === a), a).toBe(false);
  });

  it('[BH-approvals-090] POST /api/v1/approvals/{id}/comments — approvalsComment · 결재함 열람 권한 그대로(새 권한 id 없음) · If-Match 없음(단계 · rev를 바꾸지 않는다)', () => {
    expect(op).toBeDefined();
    expect(op.operationId).toBe('approvalsComment');
    expect(op['x-perm']).toEqual(detailGet['x-perm']);
    for (const p of op['x-perm'] as string[]) expect(PERM_IDS).toContain(p);
    expect((op.parameters ?? []).map((p) => p.$ref)).toEqual(['#/components/parameters/ApprovalId', '#/components/parameters/ActorId']); // F-721 행위자 헤더(T-P3-001)
    expect(op.description).toMatch(/canUserSeeDoc/);
    expect(op.description).toMatch(/rev/);
    expect(op.description).toContain('에 의견이 달렸습니다'); // 신청자 알림(목업 774줄)
  });

  it('[BH-approvals-090] 본문 { text } — 1 ~ 200자 · 공백만은 거절 · domain apprCommentText와 같은 판정', () => {
    const B = A.ApprovalCommentBody!;
    expect(op.requestBody!.required).toBe(true);
    expect(op.requestBody!.content['application/json']!.schema!.$ref).toBe('#/components/schemas/ApprovalCommentBody');
    expect(B.required).toEqual(['text']);
    expect(B.additionalProperties).toBe(false);
    expect(B.properties!.text).toMatchObject({ type: 'string', minLength: 1, maxLength: APPR_COMMENT_MAX });
    const cases: unknown[] = ['확인했습니다', ' 앞뒤 공백 ', '가'.repeat(200), '', '   ', '가'.repeat(201), ` ${'가'.repeat(200)} `, ` ${'가'.repeat(198)} `, 3, null];
    for (const t of cases) expect(valid('appr', 'ApprovalCommentBody', { text: t }) === true, JSON.stringify(t)).toBe(apprCommentText(t) !== null);
    expect(valid('appr', 'ApprovalCommentBody', { text: '의견', why: 'x' })).not.toBe(true);
  });

  it('[BH-approvals-090][BH-approvals-158] 201 = 붙은 이력 행(ApprovalHistoryEntry — act comment · label 의견 · why = 의견 글) · 화면은 이 행을 이력에 붙이고 탭을 연다', () => {
    const ok = op.responses['201']!.content!['application/json']!;
    expect(ok.schema!.$ref).toBe('#/components/schemas/ApprovalHistoryEntry');
    const ex = Object.values(ok.examples ?? {});
    expect(ex.length).toBeGreaterThan(0);
    for (const e of ex) {
      expect(valid('appr', 'ApprovalHistoryEntry', e.value)).toBe(true);
      expect(e.value).toMatchObject({ act: 'comment', label: apprActLabel('da', 'comment'), self: false, items: [] });
      expect(apprCommentText(e.value.why)).toBe(e.value.why);
    }
  });

  it('[BH-approvals-090] 오류 — 400 빈 값 · 넘침(field text) · 404 볼 수 없는 문서(있는지 드러내지 않음) · 409 CONFLICT_STATE(끝난 문서 · 모델 문서) · 401 · 403', () => {
    expect(Object.keys(op.responses).sort()).toEqual(['201', '400', '401', '403', '404', '409', '500']);
    expect(op['x-errors']).toEqual(expect.arrayContaining(['AUTH_REQUIRED', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STATE']));
    for (const c of op['x-errors']) expect(isErrorCode(c), c).toBe(true);
    expect(op['x-errors']).not.toContain('CONFLICT_STALE_REVISION');
    for (const [status, r] of Object.entries(op.responses)) for (const e of Object.values(r.content?.['application/json']?.examples ?? {})) {
      if (status === '201') continue;
      expect(httpStatusOf(e.value.code as ErrorCode), String(e.value.code)).toBe(Number(status));
      expect(op['x-errors']).toContain(e.value.code);
    }
    expect(codesOf(op, '400')).toEqual(['VALIDATION_REQUIRED_INPUT', 'VALIDATION_REQUIRED_INPUT']);
    for (const e of Object.values(examplesOf(op, '400'))) expect(e.value.field).toBe('text');
    expect(codesOf(op, '404')).toEqual(['NOT_FOUND']);
    expect(examplesOf(op, '404').hidden!.value.message).toBe(examplesOf(detailGet, '404').hidden?.value.message ?? examplesOf(op, '404').hidden!.value.message);
    expect(codesOf(op, '409')).toEqual(['CONFLICT_STATE', 'CONFLICT_STATE', 'SESSION_ACTOR_MISMATCH']); // F-721(T-P3-001)
    expect(op.responses['409']!.description).toMatch(/끝난 문서/);
    expect(op.responses['409']!.description).toMatch(/모델 문서/);
  });

  it('[BH-approvals-090] 권한 영향 — 문서를 볼 수 있는 사람(신청자 · 결재선)만 201, 결재선 밖은 404, 중지 계정은 403(가드)', () => {
    const ctx: RulesCtx = matrixCtx();
    const who = (id: string): Actor => actorOf(TEST_ACCOUNTS.find((a) => a.id === id)!);
    const d = { id: 'REQ-1', type: 'dict', step: 'da', req: 'tmod', line: ['da'], hist: [] } as unknown as ApprovalDoc;
    const expectOf = (id: string): number => {
      const u = who(id);
      if (!(op['x-perm'] as string[]).some((p) => canUser(ctx, u, p as (typeof PERM_IDS)[number]))) return 403;
      return canUserSeeDoc(ctx, u, d) ? 201 : 404;
    };
    expect(expectOf('tmod')).toBe(201); // 신청자
    expect(expectOf('tda')).toBe(201); // DA 결재선
    expect(expectOf('tview')).toBe(404); // 조회만 — 결재 중 문서는 볼 수 없다
    expect(expectOf('tstop')).toBe(403); // 중지 계정
  });
});

describe('T-P2-G6F15 dict 조각 — 검색 응답 칸 · 적용 범위', () => {
  const I = D.DictSearchItem!;
  const base = { id: 'T-0021', kind: 'term', src: 'org', status: 'active', name: '산출금액', abbr: 'CALC_AMT', domainName: '금액N15', description: '', ver: 2 };

  it('[BH-dictionary-058] DictSearchItem 선택 칸 — 변경일(updatedAt) · 사용 여부(use — 모델 컬럼 수) · 필수 칸은 그대로', () => {
    expect(I.required).toEqual(['id', 'kind', 'src', 'status', 'name', 'abbr', 'domainName', 'description', 'ver']);
    for (const k of ['updatedAt', 'use', 'pending', 'pendingDoc', 'pendingMine', 'forbidHit', 'scope', 'targetSystem']) expect(optional(I, k), k).toBe(true);
    expect(I.properties!.updatedAt).toMatchObject({ type: 'string', format: 'date-time' });
    expect(I.properties!.use).toMatchObject({ type: 'integer', minimum: 0 });
    expect(I.properties!.use!.description).toMatch(/볼 수 있는/);
    expect(I.properties!.use!.description).toContain('안 씀');
    expect(valid('dict', 'DictSearchItem', base)).toBe(true); // BE가 채우기 전 응답
    expect(valid('dict', 'DictSearchItem', { ...base, updatedAt: '2026-12-09T01:00:00Z', use: 4 })).toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, use: -1 })).not.toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, updatedAt: '어제' })).not.toBe(true);
  });

  it('[BH-dictionary-061] 진행 중 신청 — pending(여부) · pendingDoc(볼 수 있는 문서만 신청번호, 못 보면 null) · pendingMine(내 신청 배지)', () => {
    expect(I.properties!.pending!.type).toBe('boolean');
    expect(I.properties!.pendingDoc!.type).toEqual(['string', 'null']);
    expect(I.properties!.pendingMine!.type).toBe('boolean');
    const d = I.properties!.pendingDoc!.description!;
    expect(d).toMatch(/canUserSeeDoc/);
    expect(d).toMatch(/null/);
    expect(d).toContain('진행 중'); // 체크 칸 흐림 이유 ‘{신청번호} 진행 중’
    expect(valid('dict', 'DictSearchItem', { ...base, pending: true, pendingDoc: 'REQ-2026-0016', pendingMine: true })).toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, pending: true, pendingDoc: null, pendingMine: false })).toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, pending: 'REQ-2026-0016' })).not.toBe(true);
  });

  it('[BH-dictionary-025] 금칙어 일치 — forbidHit = 검색어와 일치한 금칙어(없으면 null) · 문구 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’ · 그 표준이 맨 위', () => {
    const f = I.properties!.forbidHit!;
    expect(f.type).toEqual(['string', 'null']);
    expect(f.description).toContain('대신 이 표준을 쓰세요');
    expect(f.description).toMatch(/맨 위/);
    expect(valid('dict', 'DictSearchItem', { ...base, forbidHit: '산출액' })).toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, forbidHit: null })).toBe(true);
  });

  it('[BH-dictionary-058][BH-dictionary-105] 적용 범위 — 저장 칸이 있는 코드만: 검색 항목 scope · targetSystem(선택) = 상세 code.scope · code.targetSystem과 같은 값 목록', () => {
    expect(I.properties!.scope!.enum).toEqual(D.DictCodeFields!.properties!.scope!.enum);
    expect(I.properties!.scope!.enum).toEqual(['common', 'system']);
    expect(I.properties!.targetSystem!.type).toEqual(['string', 'null']);
    expect(I.properties!.scope!.description).toMatch(/코드/);
    expect(I.properties!.scope!.description).toMatch(/전용/); // ‘{시스템} 전용’ 배지
    expect(D.DictCodeFields!.required).toEqual(expect.arrayContaining(['scope', 'targetSystem']));
    expect(D.DictCodeFields!.properties!.scope!.description).toMatch(/적용 범위/);
    expect(valid('dict', 'DictSearchItem', { ...base, kind: 'code', scope: 'system', targetSystem: 'CRM' })).toBe(true);
    expect(valid('dict', 'DictSearchItem', { ...base, kind: 'code', scope: 'CRM' })).not.toBe(true);
  });

  it('[BH-dictionary-069][BH-dictionary-118] 적용 범위는 다섯 종류 모두(T-P3-007 · D-073 · F-693 — 0022) — 상세 맨 위 칸 · 신청 after 설명', () => {
    // 종류별 칸 묶음이 아니라 상세 맨 위 칸(scope · targetSystem)에 싣는다(코드는 code.scope와 같은 값)
    for (const n of ['DictWordFields', 'DictDomainFields', 'DictTermFields']) expect(Object.keys(D[n]!.properties!), n).not.toContain('scope');
    expect(Object.keys(D.DictItemDetail!.properties!)).toEqual(expect.arrayContaining(['scope', 'targetSystem']));
    const after = A.DictRequestItem!.properties!.after!;
    // T-P3-004 · F-387: 종류별 after 스키마(DictAfter*) — 표 밖 키는 받되 반영하지 않는다(additionalProperties true), 적용 범위 칸은 다섯 종류 모두
    for (const n of ['DictAfterWord', 'DictAfterDomain', 'DictAfterTerm', 'DictAfterEntityTerm', 'DictAfterCode']) {
      expect(A[n]!.additionalProperties, n).toBe(true);
      expect(Object.keys(A[n]!.properties!), n).toEqual(expect.arrayContaining(['scope', 'targetSystem']));
    }
    expect(after.description).toMatch(/scope/);
    expect(after.description).toMatch(/targetSystem/);
    expect(after.description).toMatch(/다섯 종류 모두/);
    expect(after.description).not.toMatch(/저장 칸이 없/);
  });
});

describe('T-P2-G6F15 dict-check-context 조각 — 결재선 미리보기', () => {
  const C = cc.components.schemas.DictCheckContext!;
  const op = cc.paths['/api/v1/dictionary/check-context']!.get!;

  it('[BH-dictionary-191] DictCheckContext.linePreview — 선택 칸 · { da, final, finalN } 수 · 여부만(사람 이름 · 계정 없음) · dict.request 읽기 그대로', () => {
    expect(optional(C, 'linePreview')).toBe(true);
    expect(C.properties!.linePreview!.$ref).toBe('#/components/schemas/DictLinePreview');
    const L = cc.components.schemas.DictLinePreview!;
    expect(L.required).toEqual(['da', 'final', 'finalN']);
    expect(Object.keys(L.properties!)).toEqual(L.required);
    expect(L.additionalProperties).toBe(false);
    expect(L.properties!.da).toMatchObject({ type: 'integer', minimum: 0 });
    expect(L.properties!.final!.type).toBe('boolean');
    expect(L.properties!.finalN).toMatchObject({ type: 'integer', minimum: 0 });
    for (const k of ['da', 'final', 'finalN']) expect(JSON.stringify(L.properties![k])).not.toMatch(/"(array|object)"/);
    expect(L.description).toContain('명 중 먼저 처리'); // 목업 dictionary.html 481줄
    expect(L.description).toContain('기관 담당자 역할');
    expect(L.description).toMatch(/이름 · 계정은 싣지 않는다/);
    expect(op['x-perm']).toBe('dict.request');
  });

  it('[BH-dictionary-191] ajv — 미리보기를 실어도 빼도 통과(선택 칸) · 사람 목록을 실으면 거부 · 200 예시가 미리보기를 싣는다', () => {
    const ex = Object.values(op.responses['200']!.content!['application/json']!.examples!)[0]!.value;
    expect(ex.linePreview).toEqual({ da: expect.any(Number), final: expect.any(Boolean), finalN: expect.any(Number) });
    const v = (x: unknown) => { const f = ajv.getSchema('cc#/components/schemas/DictCheckContext')!; return f(x) as boolean; };
    expect(v(ex)).toBe(true);
    const { linePreview: _lp, ...bare } = ex;
    expect(v(bare)).toBe(true);
    expect(v({ ...bare, linePreview: { da: 2, final: false, finalN: 0 } })).toBe(true);
    expect(v({ ...bare, linePreview: { da: 2, final: true } })).toBe(false);
    expect(v({ ...bare, linePreview: { da: 2, final: true, finalN: 1, approvers: ['tda'] } })).toBe(false);
    expect(v({ ...bare, linePreview: { da: -1, final: true, finalN: 1 } })).toBe(false);
  });
});

describe('T-P2-G6F15 수정 1 — 리뷰 지적(TPG6F15-01 ~ 07) · 조정자 추가 A · B', () => {
  const listGet = appr.paths['/api/v1/approvals']!.get!;
  const commentOp = appr.paths['/api/v1/approvals/{id}/comments']!.post!;
  const PART = '결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다';

  it('[TPG6F15-01] 의견(comment) 이력 행은 결재 참여(열람) 판정 · ‘처리함’ 목록에서 세지 않는다 — 의견 operation · 상세 · 목록 · act 설명에 같은 문장', () => {
    for (const [name, text] of [['comment', commentOp.description], ['get', detailGet.description], ['list', listGet.description], ['act', A.ApprovalHistoryEntry!.properties!.act!.description]] as const) {
      expect(text, name).toContain(PART);
      expect(text, name).toContain('APPR_PART_ACTS');
    }
    // 의견을 남긴 뒤 결재선 권한이 회수된 계정 = 상세 404 · 목록 제외
    expect(commentOp.description).toMatch(/권한이 회수된 계정은 상세 404 NOT_FOUND · 목록 제외/);
    expect(detailGet.description).toMatch(/권한이 회수된 계정은 상세 404 NOT_FOUND · 목록 제외/);
  });

  it('[TPG6F15-01] 참여 판정 입력(hist)을 APPR_PART_ACTS 행으로만 만들면 — 의견만 남긴 결재선 밖 계정은 문서를 볼 수 없다(act를 가리지 않으면 보인다 = 고칠 결함)', () => {
    const ctx: RulesCtx = matrixCtx();
    const who = (id: string): Actor => actorOf(TEST_ACCOUNTS.find((a) => a.id === id)!);
    const rows = [
      { step: 'da' as const, act: 'submit', who: 'tmod' },
      { step: 'da' as const, act: 'comment', who: 'tmodin' }, // 결재선 밖(권한 회수 뒤) 계정이 남긴 의견
      { step: 'da' as const, act: 'recheck_fail', who: 'tda' },
    ];
    const docOf = (filter: (a: string) => boolean) => ({
      id: 'REQ-1', type: 'dict', step: 'da', req: 'tmod', line: ['da'],
      hist: rows.filter((r) => filter(r.act)).map((r) => ({ step: r.step, act: r.act === 'submit' ? '신청' : apprActLabel(r.step, r.act as (typeof APPR_HIST_ACTS)[number]), whoId: r.who })),
    }) as unknown as ApprovalDoc;
    expect(canUserSeeDoc(ctx, who('tmodin'), docOf(() => true))).toBe(true); // 지금 BE(act를 가리지 않음) — 의견만으로 참여자가 된다
    expect(canUserSeeDoc(ctx, who('tmodin'), docOf(isApprPartAct))).toBe(false); // 계약: 상세 404 · 목록 제외
    expect(canUserSeeDoc(ctx, who('tda'), docOf(isApprPartAct))).toBe(true); // 결재선 · 실제 처리자는 그대로
    expect(canUserSeeDoc(ctx, who('tmod'), docOf(isApprPartAct))).toBe(true); // 신청자는 이력과 상관없이
    for (const a of ['comment', 'submit', ...APPR_SYS_ACTS]) expect((APPR_PART_ACTS as readonly string[]).includes(a), a).toBe(false);
  });

  it('[BH-approvals-115] 재검사 실패 이력 글자 = 목업 approvals.html 898줄 ‘재검사 실패. 승인 취소’ — ‘승인’이 들어가도 단계 승인자로 세지 않는다', () => {
    expect(apprActLabel('da', 'recheck_fail')).toBe('재검사 실패. 승인 취소');
    const d = { id: 'D1', type: 'dict', step: 'da', req: 'tmod', line: ['da'], hist: [{ step: 'da', act: apprActLabel('da', 'recheck_fail'), whoId: 'tda' }] } as unknown as ApprovalDoc;
    expect(daIds(d)).toEqual([]);
    expect(A.ApprovalHistoryEntry!.properties!.label!.description).toContain('재검사 실패. 승인 취소');
  });

  it('[TPG6F15-02][BH-approvals-088] impact.warn에 들어가는 건수(작업본 · 결재 중 · 확정본)도 호출자가 볼 수 있는 영역 · 문서만 센다(§13.2)', () => {
    const w = A.ApprovalImpactItem!.properties!.warn!.description!;
    expect(w).toContain('작업본 {n}곳 · 결재 중 {n}건 · 확정본 {n}버전'); // 목업 app.js 689줄 termImpact
    expect(w).toMatch(/볼 수 있는 영역/);
    expect(w).toMatch(/canUserSeeDoc/);
    expect(w).toMatch(/§13\.2/);
    expect(w).toMatch(/세지 않는다/);
  });

  it('[TPG6F15-04][BH-approvals-108] approveBlock을 주는 조건 — 진행 중 · DA 단계 · 그 단계 승인 권한 · 자기 승인 조건 하나 때문에 막힌 경우에만, 그 밖은 칸을 내지 않는다', () => {
    const d = A.ApprovalDetail!.properties!.approveBlock!.description!;
    for (const w of ['진행 중 문서', '지금 단계가 da', 'appr.da', '내 신청', '그 밖에는 칸을 내지 않는다']) expect(d, w).toContain(w);
    expect(d).toMatch(/권한이 없는 신청자 · 끝난 문서 · 다른 단계/);
    expect(d).toMatch(/정책 · 최종 승인자 유무가 드러나지 않게/);
    expect(d).toMatch(/apprTransition/); // 판정 순서(rules approval-flow) 그대로
    expect(detailGet.description).toMatch(/approveBlock = /);
  });

  it('[TPG6F15-06][BH-approvals-023] 모델 문서의 n = 제출 모델의 엔터티 수(변경 수는 diffCount) — 요약 · 상세 같은 정의 · 예시도 diffCount.total과 다른 값', () => {
    const n = A.ApprovalSummary!.properties!.n!.description!;
    expect(n).toMatch(/모델 문서 = 제출 모델의 엔터티 수/);
    expect(n).toContain('E.length'); // 목업 model.html 1524줄
    expect(n).not.toMatch(/diffCount\.total — /);
    expect(n).toMatch(/변경 수는 diffCount/);
    expect(A.ApprovalDetail!.properties!.n).toEqual(A.ApprovalSummary!.properties!.n);
    const m = modelExample() as { n: number; diffCount: { total: number } | null };
    expect(m.n).toBeGreaterThan(0);
    if (m.diffCount) expect(m.n).not.toBe(m.diffCount.total);
  });

  it('[TPG6F15-07][BH-approvals-027] handledAny — 호출자가 작성자인 이력 행(승인 · 반려 · 항목 반려 · 회수 · 재검사 실패)이 하나라도 있으면 true · submit · comment · 서버 이력은 세지 않는다', () => {
    const d = A.ApprovalPage!.properties!.handledAny!.description!;
    for (const a of APPR_PART_ACTS) expect(d, a).toContain(a);
    expect(d).toContain('APPR_PART_ACTS');
    expect(d).toMatch(/submit · comment/);
    expect(d).toMatch(/서버 이력/);
    expect(d).toMatch(/세지 않는다/);
    expect(d).not.toMatch(/승인 · 반려 · 항목 반려 — 신청 · 회수 · 의견 제외/); // 옛 정의(회수 제외)
  });

  it('[BH-dictionary-058] 사용처 항목 DictUsage — 닫힌 객체 필수 11칸 + 선택 docId(G6F11 dict-usage.ts와 같은 모양) · 상세 usages가 이 스키마를 쓴다', () => {
    const U = D.DictUsage!;
    const keys = ['kind', 'systemCode', 'areaId', 'areaName', 'ver', 'state', 'entityId', 'entityName', 'itemId', 'name', 'phys'];
    expect(U.required).toEqual(keys);
    expect(Object.keys(U.properties!)).toEqual([...keys, 'docId']);
    expect(U.additionalProperties).toBe(false);
    expect(U.properties!.kind!.enum).toEqual(['attr', 'entity']);
    expect(U.properties!.state!.enum).toEqual(['edit', 'review', 'confirmed']);
    const us = D.DictItemDetail!.properties!.usages!;
    expect(us.items).toEqual({ $ref: '#/components/schemas/DictUsage' });
    expect((us as { maxItems?: number }).maxItems).toBe(50);
    for (const w of ['가장 새 버전', '지운 영역', 'model.view', '50건']) expect(us.description, w).toContain(w);
    expect(us.description).not.toMatch(/지금 빈 배열/);
    const row = { kind: 'attr', systemCode: 'ERP', areaId: '0b0e7a52-6c1f-4d55-9a53-0d6a6f0d3c11', areaName: '인사관리', ver: 2, state: 'edit', entityId: 'e1', entityName: '사원', itemId: 'a1', name: '사원번호', phys: 'EMP_NO' };
    expect(valid('dict', 'DictUsage', row)).toBe(true);
    expect(valid('dict', 'DictUsage', { ...row, kind: 'entity', itemId: 'e1', name: '사원', phys: 'TB_EMP', state: 'confirmed' })).toBe(true);
    expect(valid('dict', 'DictUsage', { ...row, state: 'done' })).not.toBe(true);
    expect(valid('dict', 'DictUsage', { ...row, by: 'tmod' })).not.toBe(true);
    const { phys: _p, ...noPhys } = row;
    expect(valid('dict', 'DictUsage', noPhys)).not.toBe(true);
    // 볼 수 있는 전체 수(50건을 넘을 때) — 선택 칸
    expect(optional(D.DictItemDetail!, 'usageTotal')).toBe(true);
    expect(D.DictItemDetail!.properties!.usageTotal).toMatchObject({ type: 'integer', minimum: 0 });
    expect(D.DictItemDetail!.properties!.usageTotal!.description).toMatch(/볼 수 있는/);
  });
  it('[BH-dictionary-216][F-1069] DictUsage.docId — 선택 · string | null(approvals 연결 용어 신청 docId와 같은 모양) · 결재 중 행의 결재 문서 번호, 가림 규칙 설명', () => {
    const U = D.DictUsage!;
    expect(optional(U, 'docId')).toBe(true);
    expect(U.properties!.docId!.type).toEqual(['string', 'null']);
    expect(U.properties!.docId!.type).toEqual(A.ApprovalLinkedReq!.properties!.docId!.type);
    for (const w of ['review', '결재 문서 번호', 'null']) expect(U.properties!.docId!.description, w).toContain(w);
    const row = { kind: 'attr', systemCode: 'ERP', areaId: '0b0e7a52-6c1f-4d55-9a53-0d6a6f0d3c11', areaName: '인사관리', ver: 2, state: 'review', entityId: 'e1', entityName: '사원', itemId: 'a1', name: '사원번호', phys: 'EMP_NO' };
    expect(valid('dict', 'DictUsage', { ...row, docId: 'REQ-2026-0101' })).toBe(true);
    expect(valid('dict', 'DictUsage', { ...row, state: 'edit', docId: null })).toBe(true);
    expect(valid('dict', 'DictUsage', row)).toBe(true);
    expect(valid('dict', 'DictUsage', { ...row, docId: 7 })).not.toBe(true);
  });
});

describe('T-P2-G6F15 수정 2 — 재리뷰 1(TPG6F15-R1-01 ~ 03)', () => {
  const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
  const me = actors.find((u) => u.id === 'tmulti')!; // 모델러 + DA — 자기 승인하는 신청자
  /** 자기 승인 허용(org.selfAppr 기본) · 모델 문서 · 결재선 da → biz → final */
  const bizDoc = { id: 'M1', type: 'model', step: 'da', req: 'tmulti', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'biz', 'final'], hist: [] } as unknown as ApprovalDoc;
  const finalsOf = (us: Actor[], d: ApprovalDoc) => approversFor(matrixCtx(us), { ...d, step: 'final' } as ApprovalDoc, 'final').filter((u) => u.id !== me.id);

  it('[TPG6F15-R1-01][BH-approvals-108] no_final = 자기 승인 허용인데 selfApprovalHasFinal(ctx, doc, 호출자) === false — 설명이 함수 결과를 그대로 쓰라고 적고 두 경우를 풀어 쓴다', () => {
    const d = A.ApprovalDetail!.properties!.approveBlock!.description!;
    expect(d).toContain('no_final = 자기 승인은 허용(org.selfAppr = true)인데 @neodb/rules selfApprovalHasFinal(ctx, doc, 호출자) === false');
    expect(d).toMatch(/업무 검토\(biz\) 단계가 없을 때: 신청자가 아닌 최종 승인자가 한 명도 없다/);
    expect(d).toMatch(/업무 검토\(biz\) 단계가 있을 때: ‘신청자가 아닌 업무 검토자 → 신청자도 그 업무 검토자도 아닌 최종 승인자’ 조합이 하나도 없다/);
    expect(d).toMatch(/최종 승인자가 있어도 적격 업무 검토자가 없으면/);
    expect(d).toMatch(/남는 최종 승인자가 그 업무 검토자뿐이면/);
    expect(d).toMatch(/‘최종 승인자 유무’만 따로 계산하지 않고 이 함수의 결과를 그대로 쓴다/);
    // 화면 문구(목업 approvals.html 904줄)는 그대로
    expect(d).toContain('자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요');
    expect(detailGet.description).toMatch(/selfApprovalHasFinal/);
  });

  it('[TPG6F15-R1-01] 조합 — 결재선 da → biz → final · 신청자 아닌 최종 승인자는 있음 · 적격 업무 검토자 없음 → selfApprovalHasFinal false → no_final(최종 승인자 유무만 보면 놓친다)', () => {
    const noBiz = actors.filter((u) => !u.roles.includes('biz'));
    expect(finalsOf(noBiz, bizDoc).length).toBeGreaterThan(0); // 신청자가 아닌 최종 승인자는 있다
    expect(approversFor(matrixCtx(noBiz), bizDoc as ApprovalDoc, 'da').some((u) => u.id === me.id)).toBe(true); // 호출자에게 DA 승인 권한
    expect(selfApprovalHasFinal(matrixCtx(noBiz), bizDoc, me)).toBe(false); // → approveBlock = no_final
    // 대조: 적격 업무 검토자가 있으면 true → approveBlock 칸 없음
    expect(selfApprovalHasFinal(matrixCtx(actors), bizDoc, me)).toBe(true);
    // 업무 검토 단계가 없는 결재선이면 같은 사용자 구성(업무 검토자 없음)에서도 true — 최종 승인자만 본다
    expect(selfApprovalHasFinal(matrixCtx(noBiz), { ...bizDoc, line: ['da', 'final'] } as ApprovalDoc, me)).toBe(true);
    // 업무 검토 단계가 없고 신청자 아닌 최종 승인자도 없으면 false
    const noOwner = actors.filter((u) => !u.roles.includes('owner'));
    expect(selfApprovalHasFinal(matrixCtx(noOwner), { ...bizDoc, line: ['da', 'final'] } as ApprovalDoc, me)).toBe(false);
    expect(APPR_APPROVE_BLOCKS).toContain('no_final');
  });

  it('[TPG6F15-R1-01] 조합 — 남는 최종 승인자가 그 업무 검토자뿐이면(업무 검토 + 기관 담당자 겸임 한 명) false → no_final', () => {
    const tbo: Actor = { id: 'tbo', name: '업무+기관 담당자', roles: ['biz', 'owner'], systems: ['ERP'], areas: ['e_hr'], status: 'active', kind: 'in' };
    const only = [...actors.filter((u) => !u.roles.includes('owner') && !u.roles.includes('biz')), tbo];
    expect(finalsOf(only, bizDoc).map((u) => u.id)).toEqual(['tbo']); // 최종 승인자는 있다 — 그러나 업무 검토자와 같은 사람
    expect(selfApprovalHasFinal(matrixCtx(only), bizDoc, me)).toBe(false);
  });

  it('[TPG6F15-R1-02] 목록 설명 — 의견만 남긴 계정이 모든 box에서 빠지는 것은 다른 열람 근거(신청자 · 결재선 · 끝난 문서의 참조자 · appr.viewall)가 없을 때', () => {
    const l = appr.paths['/api/v1/approvals']!.get!.description!;
    expect(l).toMatch(/다른 열람 근거\(신청자 · 결재선 · 끝난 문서의 참조자 · appr\.viewall\)가 없을 때/);
    expect(l).toMatch(/목록\(모든 box\)에서 그 문서는 빠진다/);
  });

  it('[TPG6F15-R1-03] recheck 설명 — 문서 type이 dict면 ApprovalRecheckDict, model이면 ApprovalRecheckModelDoc만 · 종류와 다른 갈래를 내지 않는다(oneOf 구조는 그대로)', () => {
    const r = A.ApprovalDetail!.properties!.recheck!;
    expect(r.description).toMatch(/문서 type이 dict\(사전 신청\)면 ApprovalRecheckDict, model이면 ApprovalRecheckModelDoc만 낸다 — 종류와 다른 갈래를 내지 않는다/);
    expect(r.oneOf).toEqual([{ $ref: '#/components/schemas/ApprovalRecheckDict' }, { $ref: '#/components/schemas/ApprovalRecheckModelDoc' }]);
    expect(Object.keys(r).sort()).toEqual(['description', 'oneOf']);
    // 예시도 종류와 갈래가 맞는다
    expect(Object.keys(dictExample().recheck as object)).toEqual(['rulesVer', 'items']);
    expect(Object.keys(modelExample().recheck as object)).toEqual(['rulesVer', 'model']);
  });
});
