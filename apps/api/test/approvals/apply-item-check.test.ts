import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCheckPolicy, type Actor } from '@neodb/domain';
import type { RulesCtx } from '@neodb/rules';
import { applyLockKeys, computeFinals, factKey, itemCheckInputs, mergeCheckProblems, type ApplyFacts, type RecheckItem } from '../../src/approvals/apply-recheck.js';
import { changeSet } from '../../src/approvals/apply.sql.js';
import type { ApplyInput } from '../../src/approvals/apply.port.js';
import type { ItemCheckPort, ItemCheckResult } from '../../src/approvals/item-check.port.js';
import { parseApprovalCreate } from '../../src/approvals/approvals-input.js';

// T-P2-203b 단위 — 반영 직전 재검사에 신청 검사 포트(rules checkItem) 연결(F-378 · D-036) · F-383 · D-039(신청 시 after 형식 검사)

const state = vi.hoisted(() => ({ facts: null as unknown, rows: new Map<string, Record<string, unknown>>() }));
vi.mock('../../src/approvals/apply.sql.js', async (orig) => {
  const real = await orig<typeof import('../../src/approvals/apply.sql.js')>();
  return {
    ...real,
    loadFacts: vi.fn(async () => ({ facts: state.facts, rows: state.rows })),
    lockApply: vi.fn(async () => undefined),
    lockRows: vi.fn(async () => undefined),
    // 쓰기 경로에 들어왔는지 — 채번이 첫 쓰기 단계
    allocOrgIds: vi.fn(async () => { throw new Error('WRITE'); }),
  };
});

// 정책 읽기는 통합 시험(rules-policy)이 본다 — 여기는 DB 없이 기본 판
vi.mock('../../src/rules-policy/policy-read.js', async (orig) => ({ ...(await orig<object>()), checkPolicyAt: vi.fn(async () => ({ policy: defaultCheckPolicy(), exact: true })) }));

let seq = 0;
const it0 = (o: Partial<RecheckItem> & Pick<RecheckItem, 'kind' | 'op' | 'name'>): RecheckItem => ({
  key: `k${++seq}`, seq, itemId: null, itemVer: null, abbr: '', after: null, ...o,
});
const facts = (o: Partial<ApplyFacts> = {}): ApplyFacts => ({
  current: new Map(), liveDup: new Map(), words: new Map(), domains: new Map(), dependents: new Map(), ...o,
});
const blockP = (msg: string) => ({ f: 'name', msg, lvl: 'block' as const, rule: 'x' });

describe('[F-378][D-036] 반영 재검사 신청 검사 입력 = 최종 값(itemCheckInputs)', () => {
  it('[F-378] 이름만 바꾼 변경 → 이름 = 신청 이름, 약어 = 사전 원본(신청 때 약어 아님)', () => {
    const c = it0({ kind: 'word', op: 'change', name: '옛이름', abbr: 'OLDREQ', itemId: 'W-1', itemVer: 2, after: { name: ' 새이름 ', eng: 'New' } });
    const f = facts({ current: new Map([[factKey('word', 'W-1'), { id: 'W-1', kind: 'word', ver: 2, status: 'active', name: '옛이름', abbr: 'ORIG' }]]) });
    const [x] = itemCheckInputs([c], computeFinals([c], f), f);
    expect(x).toMatchObject({ key: c.key, kind: 'word', op: 'change', itemId: 'W-1', itemVer: 2, name: '새이름', abbr: 'ORIG' });
    // 바뀐 칸 표시(수정 1 TP2203b-02): 신청이 바꾼 이름은 after에 최종값으로 남긴다 — 약어는 바꾸지 않았으므로 after에 없음
    expect(x!.after).toEqual({ name: '새이름', eng: 'New' });
  });

  it('[F-378] 이름을 안 바꾸는 변경 · 사용 중지는 사전 원본 이름 · 약어로, 신규는 다듬은 신청 값 · dom · parts · 사유는 그대로', () => {
    const r = it0({ kind: 'word', op: 'retire', name: '요청때', abbr: 'REQ', itemId: 'W-2', itemVer: 1 });
    const a = it0({ kind: 'term', op: 'add', name: ' 고객번호 ', abbr: 'CUST_NO', after: { dom: '번호V10', parts: ['고객', '번호'], dupReason: '사유' } });
    const f = facts({ current: new Map([[factKey('word', 'W-2'), { id: 'W-2', kind: 'word', ver: 1, status: 'active', name: '원본', abbr: 'ORG' }]]), domains: new Map([['번호V10', 'D-1']]) });
    const [xr, xa] = itemCheckInputs([r, a], computeFinals([r, a], f), f);
    expect(xr).toMatchObject({ name: '원본', abbr: 'ORG', itemId: 'W-2' });
    expect(xa).toMatchObject({ name: '고객번호', abbr: 'CUST_NO', dom: '번호V10', parts: ['고객', '번호'], dupReason: '사유' });
    expect(xa!.itemId).toBeUndefined();
  });

  it('[F-378][F-383][T-P3-008] 코드 범위만 바꾼 변경 → 신청 검사 입력은 신청 값 그대로(원본은 신청 검사가 잠근 행으로 — finalDictScope), 최종값은 대상 없음', () => {
    const c = it0({ kind: 'code', op: 'change', name: '코드', abbr: 'CD', itemId: 'C-1', itemVer: 1, after: { scope: ' common ' } });
    const f = facts({ current: new Map([[factKey('code', 'C-1'), { id: 'C-1', kind: 'code', ver: 1, status: 'active', name: '코드', abbr: 'CD', scope: 'system', targetSystem: '' }]]) });
    const fin = computeFinals([c], f);
    const [x] = itemCheckInputs([c], fin, f);
    expect(x!.after).toEqual({ scope: ' common ' });
    expect(fin.get(c.key)).toMatchObject({ scope: 'common', targetSystem: null });
  });
});

describe('[F-378] 재검사 문제 + 신청 검사 막음 합치기(mergeCheckProblems)', () => {
  it('[F-378] 같은 key는 한 항목(문구 이어 붙임) · 다른 key는 뒤에 · 경고는 넣지 않음', () => {
    const blocked: ItemCheckResult[] = [
      { key: 'a', problems: [blockP('금칙어'), { f: 'eng', msg: '경고만', lvl: 'warn', rule: 'y' } as never] },
      { key: 'b', problems: [blockP('같은 이름이 사전에 있음'), blockP('같은 이름이 사전에 있음')] },
    ];
    expect(mergeCheckProblems([{ key: 'a', message: '버전 다름' }], blocked)).toEqual([
      { key: 'a', message: '버전 다름 · 금칙어' },
      { key: 'b', message: '같은 이름이 사전에 있음' },
    ]);
    expect(mergeCheckProblems([], [])).toEqual([]);
  });
});

describe('[F-378][D-036] ApplyService — 반영 직전 신청 검사 포트 호출', () => {
  const actor = { id: 'town', name: '시험' } as unknown as Actor;
  const ctx = { tag: 'now-policy' } as unknown as RulesCtx;
  const writes: string[] = [];
  const tx = new Proxy({}, { get: (_t, p) => (p === 'insert' || p === 'update' || p === 'delete' ? () => { writes.push(String(p)); throw new Error('WRITE'); } : undefined) });
  const input = (items: ApplyInput['items']): ApplyInput => ({ doc: { id: 'DOC-1', type: 'dict', rev: 2, req: 'tmod', policyVer: 1, checkVer: 3 }, items, actor, ctx, forId: null, ip: null, now: new Date() });
  const addItem = { key: 'w', seq: 1, kind: 'word' as const, op: 'add' as const, itemId: null, itemVer: null, name: '새단어', abbr: 'NEW', dep: [], after: { eng: 'New' }, status: 'pending' as const };

  beforeEach(() => { writes.length = 0; state.facts = facts(); });

  async function svc(result: ItemCheckResult[]) {
    const { ApplyService } = await import('../../src/approvals/apply.service.js');
    const calls: unknown[][] = [];
    const port: ItemCheckPort = { check: async (...a) => { calls.push(a); return result; } };
    return { s: new ApplyService(port), calls };
  }

  it('[F-378] 포트가 막음 1건 → recheck_fail(포트 문구) · 아무것도 쓰지 않음 · 입력 = 실행자 · 지금 ctx · 최종값 · excludeDocId = 반영 문서', async () => {
    const { s, calls } = await svc([{ key: 'w', problems: [blockP("금칙어 — '고객'을(를) 쓰세요")] }]);
    const r = await s.applyFinal(tx as never, input([addItem]));
    expect(r).toEqual({ ok: false, reason: 'recheck_fail', problems: [{ key: 'w', message: "금칙어 — '고객'을(를) 쓰세요" }] });
    expect(writes).toEqual([]);
    expect(calls).toHaveLength(1);
    const [, me, c, items, ex] = calls[0]!;
    expect(me).toBe(actor);
    expect(c).toBe(ctx);
    expect(items).toEqual([expect.objectContaining({ key: 'w', kind: 'word', op: 'add', name: '새단어', abbr: 'NEW' })]);
    expect(ex).toBe('DOC-1');
  });

  it('[F-378] 막음 없음 → 쓰기 단계로 진행', async () => {
    const { s, calls } = await svc([]);
    await expect(s.applyFinal(tx as never, input([addItem]))).rejects.toThrow('WRITE');
    expect(calls).toHaveLength(1);
  });

  it('[F-378] 항목별 반려된 항목은 검사 입력에서 빠진다', async () => {
    const { s, calls } = await svc([]);
    await expect(s.applyFinal(tx as never, input([addItem, { ...addItem, key: 'x', seq: 2, name: '반려됨', abbr: 'REJ', status: 'rejected' }]))).rejects.toThrow('WRITE');
    expect((calls[0]![3] as Array<{ key: string }>).map((x) => x.key)).toEqual(['w']);
  });
});

describe('[F-383] 범위만 바꾸는 코드 변경 쓰기 — 저장될 대상 시스템(빈 문자열 → null) 기준', () => {
  it('[F-383] 대상 시스템이 빈 문자열인 시스템 코드를 common으로 → targetSystem null도 함께 씀(codes_scope_ck)', () => {
    const c = it0({ kind: 'code', op: 'change', name: '코드', abbr: 'CD', itemId: 'C-1', itemVer: 1, after: { scope: 'common' } });
    const f = facts({ current: new Map([[factKey('code', 'C-1'), { id: 'C-1', kind: 'code', ver: 1, status: 'active', name: '코드', abbr: 'CD', scope: 'system', targetSystem: '' }]]) });
    const fin = computeFinals([c], f).get(c.key)!;
    expect(fin).toMatchObject({ scope: 'common', targetSystem: null });
    expect(changeSet('code', c.after, fin, { domainId: null, wordIds: [] })).toEqual({ scope: 'common', targetSystem: null });
  });
});

describe('[D-039] 신청 시 after 형식 검사', () => {
  const base = { type: 'dict', basket: 'b1', title: '제목', why: '이유', cc: [] };
  it('[D-039] 문자열 synonyms → 400 VALIDATION_FORMAT · field items[i].after.<칸> · 문구', () => {
    let e: unknown;
    try {
      parseApprovalCreate({ ...base, items: [
        { key: 'a', kind: 'word', op: 'add', name: '정상', abbr: 'OK', after: { synonyms: ['동의'] } },
        { key: 'b', kind: 'word', op: 'add', name: '형식', abbr: 'FMT', after: { synonyms: '문자열', isFormat: 'Y' } },
      ] });
    } catch (x) { e = x; }
    expect((e as { getStatus(): number }).getStatus()).toBe(400);
    expect((e as { getResponse(): unknown }).getResponse()).toEqual({ code: 'VALIDATION_FORMAT', field: 'items[1].after.synonyms', message: '신청 값 형식이 맞지 않습니다 — synonyms' });
  });
  it('[D-039] 형식이 맞는 신청(코드 values · 공백 scope 포함)은 그대로 통과', () => {
    const r = parseApprovalCreate({ ...base, items: [{ key: 'c', kind: 'code', op: 'add', name: '코드', abbr: 'CD', after: { scope: ' ', values: [{ value: '1', meaning: '하나' }] } }] });
    expect(r.items).toHaveLength(1);
  });
});

describe('[TP2203b-03] 최종 잠금 키 = 이름 키 · 약어 키 따로(이름만 같은 두 변경도 같은 키에서 차례로)', () => {
  it('[TP2203b-03] 동명 · 다른 약어 변경 두 건은 같은 이름 키를 잡는다 · 엔터티 용어는 용어와 이름 공간이 같다 · 빈 약어는 키 없음', () => {
    const a = it0({ kind: 'word', op: 'change', name: '가', abbr: 'A1', itemId: 'W-1', itemVer: 1, after: { name: '같은이름' } });
    const b = it0({ kind: 'word', op: 'change', name: '나', abbr: 'B1', itemId: 'W-2', itemVer: 1, after: { name: '같은이름' } });
    const ka = applyLockKeys([a]), kb = applyLockKeys([b]);
    expect(ka).toEqual(['dict.final:word:abbr:A1', 'dict.final:word:name:같은이름']);
    expect(ka.filter((k) => kb.includes(k))).toEqual(['dict.final:word:name:같은이름']);
    expect(applyLockKeys([it0({ kind: 'entity-term', op: 'add', name: '고객', abbr: 'CUST' })])).toContain('dict.final:term:name:고객');
    expect(applyLockKeys([it0({ kind: 'domain', op: 'add', name: '번호V10', abbr: '' })])).toEqual(['dict.final:domain:name:번호V10', 'dict.org_id:domain']);
  });
});

describe('[TP2203b-R1-03] 반영 입력은 명시적으로 비운 대상 시스템을 보존한다', () => {
  it('[TP2203b-R1-03][TP3007-01] 빈 scope + targetSystem null 변경 → 신청 검사 입력에 명시적 비움(null)을 그대로 남긴다 · 최종값 = 원본 범위 system · 대상 없음', () => {
    const c = it0({ kind: 'code', op: 'change', name: '범위코드', abbr: 'SCP_CD', itemId: 'C-2', itemVer: 1, after: { scope: '', targetSystem: null } });
    const f = facts({ current: new Map([[factKey('code', 'C-2'), { id: 'C-2', kind: 'code', ver: 1, status: 'active', name: '범위코드', abbr: 'SCP_CD', scope: 'system', targetSystem: 'ERP' }]]) });
    const fin = computeFinals([c], f);
    const [x] = itemCheckInputs([c], fin, f);
    expect(x!.after).toEqual({ scope: '', targetSystem: null });
    expect(fin.get(c.key)).toMatchObject({ scope: 'system', targetSystem: null });
  });
});
