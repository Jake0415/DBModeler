// T-P2-503c — model-doc 남은 표준 칸(속성 cand · naReason · 엔터티 ex · exReason) 왕복 · 값 없음 = 칸 생략 · 해시 보존 ·
// 쓰기 함수 · toDdlExtra 대응표(dom → domain 포함) · 쓰기 검증 · 시점 되돌리기가 새 칸도 되돌림 · bulk 묶음 프로토콜(payloadOk · parseBatchRequest · parseBatchReply)
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { DdlExtra } from '../../rules/src/ddl.js';
import {
  BULK_ALIGN_ACTIONS, BULK_ALIGN_FIELDS, BULK_ALIGN_MAX_ITEMS, BULK_REQUEST_KEY_PREFIX, addEntity, canonicalize, checkStructure, checkpointApply, checkpointDiff, allPick,
  entitiesMap, fromSnapshot, parseBatchReply, parseBatchRequest, setAttrStd, setEntityStd, toDdlExtra, toSnapshot, validateUpdate,
} from '../src/index.js';
import { clone, sample } from './fixtures.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function marked() {
  const s = sample();
  setAttrStd(s.doc, s.cust, s.custNo, { s: 'na', naReason: '감사 열 — 표준 비대상' });
  setAttrStd(s.doc, s.ord, s.ordCust, { cand: true });
  setEntityStd(s.doc, s.ord, { ex: true, exReason: '레거시 테이블' });
  return s;
}

describe('[F-498][MD-52] 503c 표준 칸 왕복', () => {
  it('[MD-52] 쓰기 → toSnapshot → fromSnapshot 왕복에 새 칸이 그대로 남는다', () => {
    const s = marked();
    const snap = toSnapshot(s.doc);
    const cust = snap.entities.find((e) => e.id === s.cust)!;
    const ord = snap.entities.find((e) => e.id === s.ord)!;
    expect(cust.attrs.find((a) => a.id === s.custNo)).toMatchObject({ s: 'na', naReason: '감사 열 — 표준 비대상' });
    expect(ord.attrs.find((a) => a.id === s.ordCust)).toMatchObject({ cand: true });
    expect(ord).toMatchObject({ ex: true, exReason: '레거시 테이블' });
    const back = toSnapshot(fromSnapshot(snap));
    expect(canonicalize(back)).toBe(canonicalize(snap));
  });

  it('값이 없으면 칸이 빠진다 — 지우면(null · 빈 값 · false) 스냅샷에서 사라지고 해시가 칸 쓰기 전과 같다', () => {
    const s = sample();
    const h0 = sha(canonicalize(toSnapshot(s.doc)));
    for (const e of toSnapshot(s.doc).entities) {
      expect(e).not.toHaveProperty('ex');
      expect(e).not.toHaveProperty('exReason');
      for (const a of e.attrs) { expect(a).not.toHaveProperty('cand'); expect(a).not.toHaveProperty('naReason'); }
    }
    setAttrStd(s.doc, s.cust, s.custNo, { cand: true, naReason: 'x' });
    setEntityStd(s.doc, s.ord, { ex: true, exReason: 'y' });
    expect(sha(canonicalize(toSnapshot(s.doc)))).not.toBe(h0);
    setAttrStd(s.doc, s.cust, s.custNo, { cand: false, naReason: '' });
    setEntityStd(s.doc, s.ord, { ex: null, exReason: null });
    expect(sha(canonicalize(toSnapshot(s.doc)))).toBe(h0);
    const a = entitiesMap(s.doc).get(s.cust)!.get('attrs') as Y.Map<Y.Map<unknown>>;
    expect(a.get(s.custNo)!.has('cand')).toBe(false);
    expect(entitiesMap(s.doc).get(s.ord)!.has('ex')).toBe(false);
  });

  it('형식이 틀린 값은 던지고 문서는 그대로다', () => {
    const s = sample();
    const h0 = canonicalize(toSnapshot(s.doc));
    expect(() => setAttrStd(s.doc, s.cust, s.custNo, { cand: 'yes' as unknown as boolean })).toThrow();
    expect(() => setEntityStd(s.doc, s.ord, { ex: 1 as unknown as boolean })).toThrow();
    expect(() => setAttrStd(s.doc, s.cust, s.custNo, { naReason: 3 as unknown as string })).toThrow();
    expect(canonicalize(toSnapshot(s.doc))).toBe(h0);
  });

  it('addEntity · addAttr 입력으로도 새 칸을 쓴다(빈 값이면 칸 없음)', () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-x', name: '엑스', ex: true, exReason: '사유', attrs: [{ id: 'a-x1', name: '하나', cand: true, naReason: 'n' }, { id: 'a-x2', name: '둘', cand: null, naReason: '' }] });
    const e = toSnapshot(s.doc).entities.find((x) => x.id === 'e-x')!;
    expect(e).toMatchObject({ ex: true, exReason: '사유' });
    expect(e.attrs[0]).toMatchObject({ cand: true, naReason: 'n' });
    expect(e.attrs[1]).not.toHaveProperty('cand');
    expect(e.attrs[1]).not.toHaveProperty('naReason');
  });

  it('쓰기 검증 — 새 칸이 든 갱신은 통과, 형식이 틀린 칸(cand 문자열 · ex 숫자)만 거부', () => {
    const s = sample();
    const base = clone(s.doc);
    const sv = Y.encodeStateVector(base);
    setAttrStd(s.doc, s.cust, s.custNo, { cand: true, naReason: 'n' });
    setEntityStd(s.doc, s.ord, { ex: true, exReason: 'e' });
    expect(validateUpdate(base, Y.encodeStateAsUpdate(s.doc, sv)).ok).toBe(true);
    expect(checkStructure(s.doc)).toEqual([]);
    const bad = clone(base);
    const sv2 = Y.encodeStateVector(bad);
    bad.transact(() => {
      ((entitiesMap(bad).get(s.cust)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(s.custNo)!).set('cand', 'yes');
      entitiesMap(bad).get(s.ord)!.set('ex', 1);
    });
    const r = validateUpdate(base, Y.encodeStateAsUpdate(bad, sv2));
    expect(r.ok).toBe(false);
  });

  it('[MD-52] 시점 되돌리기(checkpointApply)가 새 칸도 그 시점 값으로 되돌린다', () => {
    const s = sample();
    const cp = toSnapshot(s.doc);
    setAttrStd(s.doc, s.cust, s.custNo, { cand: true, naReason: 'n' });
    setEntityStd(s.doc, s.ord, { ex: true, exReason: 'e' });
    const rows = checkpointDiff(cp, s.doc);
    expect(rows.length).toBeGreaterThan(0);
    checkpointApply(s.doc, cp, allPick(rows), { grp: 'g', by: 'u', at: '2026-12-08T00:00:00.000Z' });
    expect(canonicalize(toSnapshot(s.doc))).toBe(canonicalize(cp));
  });
});

describe('[F-498][MD-52] toDdlExtra 대응표 — rules DdlExtra 이름 그대로', () => {
  it('속성 dom → domain · cand · naReason · term, 엔터티 ex · exReason', () => {
    const s = marked();
    setAttrStd(s.doc, s.cust, s.custNo, { term: 't-1' });
    const x = toDdlExtra(toSnapshot(s.doc));
    expect(x.attrs![s.custNo]).toEqual({ domain: 'd-no', s: 'na', naReason: '감사 열 — 표준 비대상', term: 't-1' });
    expect(x.attrs![s.ordCust]).toEqual({ cand: true });
    expect(x.entities![s.ord]).toEqual({ ex: true, exReason: '레거시 테이블' });
    // 형 호환 — rules DdlExtra로 받는다
    const r: DdlExtra = x;
    expect(r).toBe(x);
  });

  it('엔터티 사이에 겹친 속성 id는 표준 표시(domain · cand · naReason 포함)를 넣지 않는다(D-057)', () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-dup', name: '복제', attrs: [{ id: s.custNo, name: '고객번호', dom: 'd-other', cand: true }] });
    const x = toDdlExtra(toSnapshot(s.doc));
    expect(x.attrs?.[s.custNo]).toBeUndefined();
  });
});

/* ---------- bulk 묶음 프로토콜 ---------- */

const item = (o: Record<string, unknown> = {}) => ({ itemId: 'a-1', kind: 'attr', entityId: 'e-1', action: 'apply_term', was: { name: '고객번호', s: null }, set: { phys: 'CUST_NO', len: 20, cand: null }, ...o });
const payload = (o: Record<string, unknown> = {}) => ({ label: '표준 맞추기 적용 직전 · 1건', basis: { srcSeq: 3, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [item()], ...o });
const req = (o: Record<string, unknown> = {}) => ({
  kind: 'bulk', requestKey: `${BULK_REQUEST_KEY_PREFIX}a:1:abc`, baseSeq: 3, expect: { importBatchId: null, importBatchRev: null },
  actor: { id: 'u1', name: '김', sessRev: 0 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '표준 맞추기 적용', kind: 'work', target: 't', why: 'w', sysCode: 'S' }, payload: payload(), ...o,
});

describe('[MD-52] bulk 묶음 프로토콜 — payloadOk · parseBatchRequest', () => {
  it('정상 요청을 받는다', () => {
    const r = parseBatchRequest(req());
    expect(r?.kind).toBe('bulk');
    expect(parseBatchRequest(req({ payload: payload({ items: [] }) }))).not.toBeNull();
    expect(parseBatchRequest(req({ payload: payload({ basis: { srcSeq: null, dictGen: 0, typeGen: 0, policyGen: 0, rulesVer: 0 } }) }))).not.toBeNull();
  });

  it.each([
    ['requestKey 접두사 없음', req({ requestKey: 'x:a:1' })],
    ['requestKey 300자 넘음', req({ requestKey: `bulk:${'a'.repeat(300)}` })],
    ['가져오기 묶음 id 형식', req({ expect: { importBatchId: 'x', importBatchRev: 1 } })],
    ['label 없음', req({ payload: payload({ label: '' }) })],
    ['basis 칸 음수', req({ payload: payload({ basis: { srcSeq: 1, dictGen: -1, typeGen: 1, policyGen: 1, rulesVer: 2 } }) })],
    ['basis 칸 빠짐', req({ payload: payload({ basis: { srcSeq: 1, dictGen: 1, typeGen: 1, policyGen: 1 } }) })],
    ['basis 소수', req({ payload: payload({ basis: { srcSeq: 1, dictGen: 1.5, typeGen: 1, policyGen: 1, rulesVer: 2 } }) })],
    ['items 배열 아님', req({ payload: payload({ items: {} }) })],
    ['모르는 action', req({ payload: payload({ items: [item({ action: 'request_term' })] }) })],
    ['모르는 kind', req({ payload: payload({ items: [item({ kind: 'relation' })] }) })],
    ['itemId 빈 문자열', req({ payload: payload({ items: [item({ itemId: '' })] }) })],
    ['entityId 없음', req({ payload: payload({ items: [item({ entityId: undefined })] }) })],
    ['모르는 필드(set)', req({ payload: payload({ items: [item({ set: { desc: 'x' } })] }) })],
    ['모르는 필드(was)', req({ payload: payload({ items: [item({ was: { dom: 'x' } })] }) })],
    ['값 형식(객체)', req({ payload: payload({ items: [item({ set: { name: { a: 1 } } })] }) })],
    ['값 형식(false)', req({ payload: payload({ items: [item({ set: { cand: false } })] }) })],
    ['was 배열', req({ payload: payload({ items: [item({ was: [] })] }) })],
    ['개수 초과', req({ payload: payload({ items: Array.from({ length: BULK_ALIGN_MAX_ITEMS + 1 }, () => item()) }) })],
  ])('거부 — %s', (_n, body) => {
    expect(parseBatchRequest(body)).toBeNull();
  });

  it('최대 개수까지는 받는다', () => {
    expect(parseBatchRequest(req({ payload: payload({ items: Array.from({ length: BULK_ALIGN_MAX_ITEMS }, () => item()) }) }))).not.toBeNull();
  });

  it('상수 — 처리 여섯 · 필드 열하나', () => {
    expect([...BULK_ALIGN_ACTIONS]).toEqual(['apply_term', 'wait_term', 'relink', 'keep_ex', 'mark_na', 'name_only']);
    expect([...BULK_ALIGN_FIELDS]).toEqual(['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand', 'why']);
  });
});

describe('[MD-52] parseBatchReply — review · applied 선택 칸', () => {
  const base = { seqFrom: 4, seqTo: 4, changeBatchId: '0b0e8f6e-1d5c-4c55-9a8e-0a7f1b2f9a11', createdIds: [], linkedRelIds: [], replayed: false };
  it('없으면 기존과 같다', () => {
    expect(parseBatchReply(base)).toEqual(base);
  });
  it('review · applied를 받는다', () => {
    const r = parseBatchReply({ ...base, applied: 3, review: [{ id: 'a-1', kind: 'attr', why: 'changed' }, { id: 'e-1', kind: 'entity', why: 'gone' }] });
    expect(r).toEqual({ ...base, applied: 3, review: [{ id: 'a-1', kind: 'attr', why: 'changed' }, { id: 'e-1', kind: 'entity', why: 'gone' }] });
  });
  it('review 형식이 틀리면 null', () => {
    expect(parseBatchReply({ ...base, review: [{ id: 'a-1', kind: 'attr', why: 'odd' }] })).toBeNull();
    expect(parseBatchReply({ ...base, review: {} })).toBeNull();
    expect(parseBatchReply({ ...base, applied: -1 })).toBeNull();
  });
});
