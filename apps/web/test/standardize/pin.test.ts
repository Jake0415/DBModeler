// 흐름 행 고정 규칙(T-P2-504r · D-064) — 흐름이 시작될 때 행 전체를 깊은 사본으로 잡고, 보내기 직전마다 최신 목록 · 지금 입력과 깊은 비교.
// 행의 아무 칸 · 입력의 아무 칸이 바뀌면 멈춤(stale) · 사라진 행은 재검토(gone) · 판정 생성 중(building)이면 보류(hold) · 본문은 사본에서.
import { describe, expect, it } from 'vitest';
import { newFlowState } from '../../src/pages/standardize/flow';
import { checkPin, pinExWhy, pinGate, pinPicks, pinRows, type Pin, type PinInput, type PinNow } from '../../src/pages/standardize/pin';
import { rowKey, type StdAlignRow } from '../../src/pages/standardize/port';
import { row } from './stdServer';

const W = row({ itemId: 'w1', name: '주문일자', phys: 'ORD_DT', st: 'req', code: 'T-WAIT', s: 'req', actions: ['wait_term', 'keep_ex'], proposal: { termId: null, name: '주문일자', phys: 'ORD_DT', domainId: 'D-0002' } });
const X = row({ itemId: 'x1', st: 'rule', code: 'P-RULE', s: 'ok', actions: ['keep_ex'] });
const inp = (o: Partial<PinInput> & Pick<PinInput, 'action'>): PinInput => ({ why: null, link: null, typed: null, ...o });

function setup(rows: StdAlignRow[], inputs: Record<string, PinInput>, exWhy = '') {
  const pin = pinRows(
    rows.map((r) => [r.itemId, { row: r, input: inputs[r.itemId]! }] as const),
    exWhy,
  );
  const cur = { rows: new Map(rows.map((r) => [r.itemId, structuredClone(r)])), inputs: structuredClone(inputs) as Record<string, PinInput | null>, building: false, picked: rows.map((r) => r.itemId) as string[] | null, exWhy };
  const now = (): PinNow => ({ building: cur.building, rows: cur.rows, input: (id) => cur.inputs[id] ?? null, picked: cur.picked, exWhy: cur.exWhy });
  return { pin, cur, now };
}

/** 행의 모든 칸 — 칸마다 다른 값 하나(표에서 빠진 칸이 없게 키 목록과 맞춘다) */
const ROW_CHANGES: { [K in keyof StdAlignRow]: StdAlignRow[K] } = {
  itemId: 'w1',
  kind: 'entity',
  entityId: 'E9',
  entityName: '주문내역',
  name: '주문일시',
  phys: 'ORD_DTM',
  t: 'D',
  len: 8,
  scale: 2,
  domainId: 'D-0009',
  termId: 'T-9',
  st: 'okapply',
  code: 'T-HAVE',
  reason: 'term_unset',
  cand: '주문',
  s: 'comb',
  gone: true,
  xt: 'ext',
  actions: ['wait_term'],
  proposal: { termId: null, name: '주문일시', phys: 'ORD_DTM', domainId: 'D-0002' },
};
const ROW_KEYS = (Object.keys(ROW_CHANGES) as Array<keyof StdAlignRow>).filter((k) => k !== 'itemId');

describe('흐름 행 고정 규칙(T-P2-504r)', () => {
  it('[TP2504-R5-01][TP2504-R5-02][TP2504-R5-03] 표의 칸 목록 = 목록 행 객체의 칸 전부(빠진 칸 없음)', () => {
    expect(Object.keys(ROW_CHANGES).sort()).toEqual(Object.keys(W).sort());
  });

  it.each(ROW_KEYS)('[TP2504-R5-01][TP2504-R5-02][TP2504-R5-03] 흐름 중 목록 행의 %s 칸만 바뀌어도 멈춤(stale)', (k) => {
    const { pin, cur, now } = setup([W, X], { w1: inp({ action: 'wait_term' }), x1: inp({ action: 'keep_ex', why: '외부 연계' }) });
    expect(sigOfVal(W[k])).not.toBe(sigOfVal(ROW_CHANGES[k]));
    cur.rows.set('w1', { ...cur.rows.get('w1')!, [k]: ROW_CHANGES[k] });
    expect(checkPin(pin, now())).toEqual({ kind: 'stale', ids: ['w1'] });
  });

  it.each([
    ['proposal.name', (r: StdAlignRow): void => { r.proposal!.name = '주문일시'; }],
    ['proposal.phys', (r: StdAlignRow): void => { r.proposal!.phys = 'ORD_DTM'; }],
    ['proposal.domainId', (r: StdAlignRow): void => { r.proposal!.domainId = 'D-0009'; }],
    ['proposal.termId', (r: StdAlignRow): void => { r.proposal!.termId = 'T-NEW'; }],
    ['actions[] 추가', (r: StdAlignRow): void => { r.actions.push('mark_na'); }],
  ] as const)('[TP2504-R5-02] 깊은 비교 — 안쪽 칸 %s만 바뀌어도 멈춤', (_n, mutate) => {
    const { pin, cur, now } = setup([W], { w1: inp({ action: 'wait_term' }) });
    mutate(cur.rows.get('w1')!);
    expect(checkPin(pin, now())).toEqual({ kind: 'stale', ids: ['w1'] });
  });

  it.each([
    ['처리 방법', { action: 'keep_ex' }],
    ['행 사유', { why: '다른 사유' }],
    ['고른 용어', { link: { id: 'T-2', name: '고객아이디' } }],
    ['입력 글', { typed: '고객아' }],
  ] as const)('[TP2504-R5-01] 흐름 중 입력의 %s만 바뀌어도 멈춤', (_n, ch) => {
    const g = row({ itemId: 'g1', actions: ['relink', 'keep_ex'] });
    const { pin, cur, now } = setup([g], { g1: inp({ action: 'relink', link: { id: 'T-1', name: '고객번호' }, typed: '고객번호' }) });
    cur.inputs.g1 = { ...cur.inputs.g1!, ...ch };
    expect(checkPin(pin, now())).toEqual({ kind: 'stale', ids: ['g1'] });
  });

  it('[TP2504-R5-01] 그대로면 통과(사라진 행 없음) · 키 순서가 달라도 같은 값이면 같음', () => {
    const { pin, cur, now } = setup([W, X], { w1: inp({ action: 'wait_term' }), x1: inp({ action: 'keep_ex', why: '외부 연계' }) });
    const r = cur.rows.get('w1')!;
    cur.rows.set('w1', Object.fromEntries(Object.entries(r).reverse()) as unknown as StdAlignRow);
    expect(checkPin(pin, now())).toEqual({ kind: 'ok', gone: [] });
  });

  it('[TP2504-R5-01] 고른 행 모임 — 새로 고른 행 · 고르기를 푼 행은 멈춤, 승인 띠(picked null)는 행 모임을 보지 않음', () => {
    const a = setup([W], { w1: inp({ action: 'wait_term' }) });
    a.cur.picked = ['w1', 'x9'];
    expect(checkPin(a.pin, a.now())).toEqual({ kind: 'stale', ids: ['x9'] });
    a.cur.picked = null;
    expect(checkPin(a.pin, a.now())).toEqual({ kind: 'ok', gone: [] });
    const b = setup([W], { w1: inp({ action: 'wait_term' }) });
    b.cur.inputs.w1 = null;
    expect(checkPin(b.pin, b.now())).toEqual({ kind: 'stale', ids: ['w1'] });
  });

  it('[TP2504-01] ‘예외로 유지’ 공통 사유 — 창을 연 사본(고정 전)은 보지 않고, [적용]에서 고정한 뒤로는 바뀌면 멈춤 · 본문에 그 사유', () => {
    const { pin, cur, now } = setup([X], { x1: inp({ action: 'keep_ex' }) });
    cur.exWhy = '창에서 적음';
    expect(checkPin(pin, now())).toEqual({ kind: 'ok', gone: [] });
    const fixed = pinExWhy(pin, '창에서 적음');
    expect(pinPicks(fixed)[0]).toMatchObject({ itemId: 'x1', action: 'keep_ex', why: '창에서 적음' });
    expect(checkPin(fixed, now())).toEqual({ kind: 'ok', gone: [] });
    cur.exWhy = '또 바꿈';
    expect(checkPin(fixed, now())).toEqual({ kind: 'stale', ids: ['x1'] });
  });

  it('[TP2504-R2-01][TP2504-R5-04] 최신 목록에서 사라진 행은 gone(멈추지 않음) — pinGate가 재검토(gone)로 올림', () => {
    const { pin, cur, now } = setup([W, X], { w1: inp({ action: 'wait_term' }), x1: inp({ action: 'keep_ex', why: '외부 연계' }) });
    cur.rows.delete('w1');
    cur.picked = ['x1'];
    expect(checkPin(pin, now())).toEqual({ kind: 'ok', gone: [{ itemId: 'w1', kind: 'attr', entityId: 'E1' }] });
    const st = newFlowState();
    expect(pinGate(st, pin, now())).toBeNull();
    // F-1212 — 재검토 열쇠는 rowKey(종류, 엔터티, 항목)
    expect(st.review.get(rowKey({ kind: 'attr', entityId: 'E1', itemId: 'w1' }))?.why).toBe('gone');
  });

  it('[TP2504-R5-04] 판정 생성 중(building — 빈 목록)이면 hold — 삭제 판정을 하지 않고 재검토(gone)에 올리지 않음', () => {
    const { pin, cur, now } = setup([W], { w1: inp({ action: 'wait_term' }) });
    cur.building = true;
    cur.rows.clear();
    cur.picked = [];
    expect(checkPin(pin, now())).toEqual({ kind: 'hold' });
    const st = newFlowState();
    expect(pinGate(st, pin, now())).toEqual({ kind: 'hold' });
    expect(st.review.size).toBe(0);
  });

  it('[TP2504-R5-01][TP2504-R5-03] 본문은 사본에서 — 원본 행을 나중에 고쳐도 사본 · 본문은 그대로 · 문서는 사본 행의 doc(F-610 · F-601)', () => {
    const src = { ...structuredClone(W), doc: 'REQ-7' };
    const input = inp({ action: 'wait_term' });
    const pin: Pin = pinRows([['w1', { row: src, input }]], '');
    src.doc = 'REQ-8';
    src.proposal!.name = '주문일시';
    input.action = 'keep_ex';
    expect(pinPicks(pin)).toEqual([{ itemId: 'w1', kind: 'attr', entityId: 'E1', action: 'wait_term', docId: 'REQ-7', proposal: { name: '주문일자', phys: 'ORD_DT', domainId: 'D-0002' } }]);
  });

  it('[TP2504-01] 본문 — apply_term은 사본 제안의 termId, relink는 고른 용어, 신청은 제안(도메인 없으면 뺌), 행 사유 우선', () => {
    const a = row({ itemId: 'a1', actions: ['apply_term'], proposal: { termId: 'T-1', name: '고객번호', phys: 'CUST_NO', domainId: null } });
    const g = row({ itemId: 'g1', actions: ['relink'] });
    const e = row({ itemId: 'e1', kind: 'entity', actions: ['request_term'], proposal: { termId: null, name: '배송기본', phys: 'DLV_M', domainId: null } });
    const x = row({ itemId: 'x1', actions: ['keep_ex'] });
    const pin = pinExWhy(
      pinRows(
        [
          ['a1', { row: a, input: inp({ action: 'apply_term' }) }],
          ['g1', { row: g, input: inp({ action: 'relink', link: { id: 'T-500', name: '고객아이디' } }) }],
          ['e1', { row: e, input: inp({ action: 'request_term' }) }],
          ['x1', { row: x, input: inp({ action: 'keep_ex', why: '행 사유' }) }],
        ],
        '',
      ),
      '공통',
    );
    expect(pinPicks(pin)).toEqual([
      { itemId: 'a1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-1' },
      { itemId: 'g1', kind: 'attr', entityId: 'E1', action: 'relink', termId: 'T-500' },
      { itemId: 'e1', kind: 'entity', entityId: 'e1', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'x1', kind: 'attr', entityId: 'E1', action: 'keep_ex', why: '행 사유' },
    ]);
  });

  it('[F-1212] 본문에 행의 entityId — 같은 속성 id가 다른 엔터티에 있어도 서버가 (entityId, itemId)로 대상을 찾는다(엔터티 행은 자기 id)', () => {
    const a = row({ itemId: 'a1', entityId: 'E7', actions: ['keep_ex'] });
    const e = row({ itemId: 'E3', kind: 'entity', entityId: 'E3', actions: ['keep_ex'] });
    const pin = pinRows([['a1', { row: a, input: inp({ action: 'keep_ex', why: '사유' }) }], ['E3', { row: e, input: inp({ action: 'keep_ex', why: '사유' }) }]], '');
    expect(pinPicks(pin).map((p) => [p.itemId, p.entityId])).toEqual([['a1', 'E7'], ['E3', 'E3']]);
  });
});

function sigOfVal(v: unknown): string {
  return JSON.stringify(v);
}
