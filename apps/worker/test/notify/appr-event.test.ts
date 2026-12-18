import { describe, expect, it } from 'vitest';
import { apprEventOf, type NotifyHistRow } from '../../src/notify/appr-event.js';
import { chainHandlers } from '../../src/notify/handlers.js';
import { createNotifyPurgeJob, NOTIFY_PURGE, NOTIFY_PURGE_CRON } from '../../src/notify/purge.js';
import { EVENTS_CHANNEL, encodeChanged } from '../../src/notify/signal.js';

// T-P3-702 — appr.notify 본문에는 실행자 · 사유 · 항목이 없다(701 약속): 그 rev의 이력 행에서 읽는다. DB 동작은 integration/notify.test.ts.
let seq = 0;
const h = (act: string, who: string, o: Partial<NotifyHistRow> = {}): NotifyHistRow => ({ id: ++seq, act, who, step: 'da', why: '', items: [], ...o });
const names = new Map([['tmod', '박설계'], ['tda', '김디에이'], ['town', '최담당']]);
const items = [
  { key: 'a', name: '고객번호', op: 'add', status: 'applied' }, { key: 'b', name: '주문일자', op: 'change', status: 'applied' },
  { key: 'c', name: '상품명', op: 'retire', status: 'rejected' },
];
const doc = { req: 'tmod', batchId: null as string | null };
const payload = (o: Record<string, unknown>) => ({ docId: 'REQ-1', act: 'approve', from: 'da', to: 'final', rev: 2, req: 'tmod', ...o }) as never;

describe('[MD-27] appr.notify → 결재 사건 — 그 rev의 이력 행', () => {
  it('승인(rev 2) — rev를 올리지 않는 행(의견 · attach_final)을 세지 않고 실행자를 찾는다', () => {
    const hist = [h('submit', 'tmod'), h('comment', 'town'), h('approve', 'tda'), h('attach_final', 'tda'), h('approve', 'town', { step: 'final' })];
    expect(apprEventOf(payload({}), 'appr:REQ-1:2:notify', doc, hist, items, names)).toMatchObject({ act: 'approve', from: 'da', to: 'final', actor: { id: 'tda', name: '김디에이' }, reqName: '박설계' });
    expect(apprEventOf(payload({ rev: 3, from: 'final', to: 'done' }), 'appr:REQ-1:3:notify', doc, hist, items, names).actor.id).toBe('town');
  });

  it('신청(rev 1) — 실행자 = 신청 이력의 사람', () => {
    expect(apprEventOf(payload({ act: 'submit', from: null, to: 'da', rev: 1 }), 'appr:REQ-1:1:notify', doc, [h('submit', 'tmod')], items, names).actor).toEqual({ id: 'tmod', name: '박설계' });
  });

  it('반려 — 사유, 항목 반려 — 항목 이름과 그때의 사유(되돌려 지워진 지금 값이 아니라 이력)', () => {
    const r = apprEventOf(payload({ act: 'reject', to: 'rejected' }), 'k', doc, [h('submit', 'tmod'), h('reject', 'tda', { why: '약어 중복' })], items, names);
    expect(r.why).toBe('약어 중복');
    const ri = apprEventOf(payload({ act: 'reject_items', to: 'da' }), 'k', doc, [h('submit', 'tmod'), h('reject_items', 'tda', { why: '뜻 불명', items: ['c', '없는키'] })], items, names);
    expect(ri.items).toEqual([{ name: '상품명', why: '뜻 불명' }, { name: '없는키', why: '뜻 불명' }]);
  });

  it('의견 — 업무 키에 적힌 이력 행 id로 찾는다(같은 rev에 의견이 여럿이어도)', () => {
    const c1 = h('comment', 'town', { why: '첫 의견' }), c2 = h('comment', 'tda', { why: '둘째 의견' });
    const ev = apprEventOf(payload({ act: 'comment', from: 'da', to: 'da', rev: 1 }), `appr:REQ-1:comment:${c1.id}`, doc, [h('submit', 'tmod'), c1, c2], items, names);
    expect([ev.actor.id, ev.text]).toEqual(['town', '첫 의견']);
  });

  it('사전 마지막 승인 — 반영 · 반려 수, 쓰던 항목(추가가 아닌 반영 항목) 이름, 엑셀 묶음 여부', () => {
    const hist = [h('submit', 'tmod'), h('approve', 'tda')];
    expect(apprEventOf(payload({ to: 'done' }), 'k', { ...doc, batchId: 'b1' }, hist, items, names)).toMatchObject({ applied: 2, rejected: 1, changed: ['주문일자'], batch: true });
    expect(apprEventOf(payload({}), 'k', doc, hist, items, names).changed).toBeUndefined();
  });

  it('그 rev의 이력이 없거나 행위가 다르면 던진다(실패 목록) — 다른 사람 이름으로 알리지 않는다', () => {
    expect(() => apprEventOf(payload({ rev: 5 }), 'k', doc, [h('submit', 'tmod')], items, names)).toThrow(/이력/);
    expect(() => apprEventOf(payload({ act: 'reject' }), 'k', doc, [h('submit', 'tmod'), h('approve', 'tda')], items, names)).toThrow(/이력/);
    expect(() => apprEventOf(payload({ act: 'comment' }), 'k', doc, [h('submit', 'tmod')], items, names)).toThrow(/이력/);
  });
});

describe('[ARCH-13.5] 처리기 묶기 · 정리 작업 · 화면 갱신 신호', () => {
  const ev = { id: 1, bizKey: 'k', topic: 'appr.notify', payload: {}, attempt: 1 };
  it('앞 처리기가 실패해도 뒤 처리기를 부르고, 끝에 첫 오류를 던진다(재시도) — 판정 깨우기 실패가 알림을 막지 않는다', async () => {
    const calls: string[] = [];
    const c = chainHandlers(async () => { calls.push('a'); throw new Error('판정 실패'); }, async () => { calls.push('b'); });
    await expect(c(ev, {})).rejects.toThrow('판정 실패');
    expect(calls).toEqual(['a', 'b']);
    await expect(chainHandlers(async () => {}, async () => {})(ev, {})).resolves.toBeUndefined();
  });

  it('보관 정리 — notify.purge 하루 한 번', () => {
    const j = createNotifyPurgeJob(() => { throw new Error('부르지 않음'); });
    expect([j.name, j.cron]).toEqual([NOTIFY_PURGE, NOTIFY_PURGE_CRON]);
    expect(NOTIFY_PURGE).toBe('notify.purge');
  });

  it('화면 갱신 신호 채널 · 모양(apps/api notify/signal.ts와 같은 문자열)', () => {
    expect(EVENTS_CHANNEL).toBe('neodb_events');
    expect(JSON.parse(encodeChanged('work', 'A'))).toEqual({ t: 'changed', what: 'work', id: 'A' });
    // [F-1159] 공통표준 worker 반영이 쓰는 사전 바뀜 신호 — api sendEventsSignal과 같은 모양
    expect(JSON.parse(encodeChanged('dict', '*'))).toEqual({ t: 'changed', what: 'dict', id: '*' });
  });
});
