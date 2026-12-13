import { describe, expect, it } from 'vitest';
import { apprStats, apprStatsFrom, stepEnteredAt, type ApprStatDoc } from '@neodb/rules';

// T-P3-701 결재함 집계(MD-37 · DX-21) — 목업 approvals.html 275 ~ 336 drawStats · app.js 2703 ~ 2705 docAge · docLate.
const NOW = new Date('2026-12-11T03:00:00Z'); // 금요일 12:00 KST
let n = 0;
const doc = (o: Partial<ApprStatDoc> = {}): ApprStatDoc => ({ id: `REQ-${++n}`, title: '제목', type: 'dict', step: 'da', req: 'a', reqName: '가', line: ['da', 'final'], n: o.items?.length ?? 0, createdAt: '2026-12-10T01:00:00Z', doneAt: null, hist: [], items: [], ...o });
const run = (docs: ApprStatDoc[], o: Partial<Parameters<typeof apprStats>[1]> = {}) => apprStats(docs, { period: 'all', type: '', now: NOW, slaDays: 3, ...o });

describe('[MD-37] 신청 · 결재 집계', () => {
  it('[MD-37] 기간 — 이번 주는 월요일 0시, 이번 달은 1일 0시(기관 시각 KST) · 신청일 기준', () => {
    expect(apprStatsFrom('week', NOW)?.toISOString()).toBe('2026-12-06T15:00:00.000Z');
    expect(apprStatsFrom('month', NOW)?.toISOString()).toBe('2026-11-30T15:00:00.000Z');
    expect(apprStatsFrom('all', NOW)).toBeNull();
    expect(apprStatsFrom('week', new Date('2026-12-06T14:59:59Z'))?.toISOString()).toBe('2026-11-29T15:00:00.000Z'); // 일요일은 앞 주
    const docs = [doc({ createdAt: '2026-12-06T15:00:00Z' }), doc({ createdAt: '2026-12-06T14:59:59Z' }), doc({ createdAt: '2026-11-01T00:00:00Z' })];
    expect(run(docs, { period: 'week' })).toMatchObject({ total: 1, totalAll: 3 });
    expect(run(docs, { period: 'month' })).toMatchObject({ total: 2, totalAll: 3 });
  });

  it('[MD-37][BH-approvals-138] 카드 다섯 — 진행 중(기한 넘김) · 완료(승인율) · 반려 · 회수(항목 반려) · 평균 처리 시간 · 처리 항목', () => {
    const s = run([
      doc({ createdAt: '2026-12-08T00:00:00Z' }), // 3일째 = 기한 넘김
      doc(),
      doc({ step: 'done', createdAt: '2026-12-01T00:00:00Z', doneAt: '2026-12-01T10:00:00Z', items: [{ status: 'applied', why: null }, { status: 'rejected', why: '중복' }] }),
      doc({ step: 'rejected', createdAt: '2026-12-01T00:00:00Z', doneAt: '2026-12-01T20:00:00Z', items: [{ status: 'pending', why: null }] }),
      doc({ step: 'withdrawn', createdAt: '2026-12-01T00:00:00Z', doneAt: '2026-12-01T00:00:00Z' }),
    ]);
    expect(s).toMatchObject({ total: 5, live: 2, late: 1, done: 1, rejected: 1, withdrawn: 1, approvePct: 50, itemRejected: 1, ended: 3, avgMs: 10 * 36e5, items: 3 });
    expect(run([doc()])).toMatchObject({ approvePct: null, avgMs: null, ended: 0 });
  });

  it('[MD-37] 문서 유형으로 거르면 전체 기간 건수도 그 유형만', () => {
    expect(run([doc(), doc({ type: 'model' })], { type: 'model' })).toMatchObject({ total: 1, totalAll: 1 });
  });

  it('[MD-37] 처리 항목 — 사전은 항목 수, 모델은 제출 사본 엔터티 수(문서별 건수 n)를 더한다(TP3701-04)', () => {
    const docs = [doc({ n: 2, items: [{ status: 'pending', why: null }, { status: 'rejected', why: '중복' }] }), doc({ type: 'model', n: 37, req: 'b', reqName: '나' }), doc({ type: 'model', n: 5 })];
    const s = run(docs);
    expect(s.items).toBe(44);
    expect(s.itemRejected).toBe(1);
    expect(Object.fromEntries(s.requesters.map((r) => [r.id, r.items]))).toEqual({ a: 7, b: 37 });
    expect(run(docs, { type: 'model' }).items).toBe(42);
  });

  it('[MD-37] 어디서 기다리나 — 단계별 건수 · 기한 넘김, 앞 단계 승인부터 센다. 업무 검토 줄은 결재선에 있을 때만', () => {
    const s = run([doc({ createdAt: '2026-12-01T00:00:00Z' }), doc({ step: 'final', createdAt: '2026-12-01T00:00:00Z', hist: [{ step: 'da', act: 'approve', at: '2026-12-10T00:00:00Z', why: '' }] })]);
    expect(s.waiting).toEqual([{ step: 'da', n: 1, late: 1 }, { step: 'final', n: 1, late: 0 }]);
    expect(s.oldest.map((x) => [x.days, x.late])).toEqual([[10, true], [1, false]]);
    expect(run([doc({ type: 'model', line: ['da', 'biz', 'final'] })]).waiting.map((w) => w.step)).toEqual(['da', 'biz', 'final']);
    expect(run(Array.from({ length: 6 }, () => doc())).oldest).toHaveLength(5); // 홈 ‘오래 머무는 결재’ 상위 5(목업 home.html 201줄, TP4107-02) — 결재함 집계 화면은 앞 4건만 쓴다
  });

  it('[MD-37][TP4107-01] 단계 진입 시각 — 앞 단계의 마지막 승인, 첫 단계면 신청 시각', () => {
    const created = '2026-11-01T00:00:00Z';
    expect(stepEnteredAt(doc({ createdAt: created }))).toBe(created);
    const fin = doc({ step: 'final', createdAt: created, hist: [{ step: 'da', act: 'approve', at: '2026-11-02T00:00:00Z', why: '' }, { step: 'final', act: 'reject', at: '2026-11-05T00:00:00Z', why: '' }, { step: 'da', act: 'approve', at: '2026-12-11T01:00:00Z', why: '' }] });
    expect(stepEnteredAt(fin)).toBe('2026-12-11T01:00:00Z');
    expect(stepEnteredAt(doc({ step: 'biz', line: ['da', 'biz', 'final'], createdAt: created, hist: [{ step: 'da', act: 'approve', at: '2026-11-03T00:00:00Z', why: '' }] }))).toBe('2026-11-03T00:00:00Z');
    // 오래전 신청 + 오늘 최종 승인 단계 진입 → 0일 · 기한 넘김 아님
    expect(run([fin])).toMatchObject({ late: 0, oldest: [{ days: 0, late: false }] });
  });

  it('[MD-37] 반려 사유 상위 5 — 문서 반려 · 항목 반려를 합치고 태그는 글자에서 빼며 빈 사유는 ‘(사유 없음)’', () => {
    const rej = (why: string) => doc({ step: 'rejected', hist: [{ step: 'da', act: 'reject', at: '2026-12-10T02:00:00Z', why }] });
    const s = run([rej('중복'), doc({ items: [{ status: 'rejected', why: '중복' }] }), rej('<b>약어</b>'), rej(''), rej('r1'), rej('r2'), rej('r3')]);
    expect(s.reasons).toHaveLength(5);
    expect(s.reasons[0]).toEqual({ text: '중복', kinds: ['doc', 'item'], n: 2 });
    expect(s.reasons.map((r) => r.text)).toEqual(expect.arrayContaining(['약어', '(사유 없음)']));
  });

  it('[MD-37] 요청자별 — 많은 순, 상태마다 건수 · 기한 넘김 · 항목', () => {
    const s = run([doc({ req: 'b', reqName: '나', createdAt: '2026-12-01T00:00:00Z' }), doc(), doc({ step: 'done', doneAt: '2026-12-11T00:00:00Z', items: [{ status: 'applied', why: null }] })]);
    expect(s.requesters).toEqual([
      { id: 'a', name: '가', n: 2, live: 1, late: 0, done: 1, rejected: 0, withdrawn: 0, items: 1 },
      { id: 'b', name: '나', n: 1, live: 1, late: 1, done: 0, rejected: 0, withdrawn: 0, items: 0 },
    ]);
  });

  it('[MD-37] 문서가 없으면 모두 0(화면 ‘(기간)에 들어온 문서가 없습니다’)', () => {
    expect(run([])).toMatchObject({ total: 0, totalAll: 0, live: 0, requesters: [], reasons: [], oldest: [] });
  });
});
