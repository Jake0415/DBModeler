// 결재함(SC-20 · PN-21) 순수 함수 — 상자 · 기본 상자 · 주소 왕복 · 목록 거르기 · 정렬 · 건수 줄 · 빈 결과 · 결재선 문구 · 바닥 버튼 표 · 사유 경계 · 실패 문구.
import { describe, expect, it } from 'vitest';
import type { ApprovalDetail, ApprovalHistoryEntry, ApprovalItem, ApprovalSummary } from '@neodb/api-client';
import { meOf } from './fixtures';
import {
  BOX_HINT_ALL,
  SELF_NO_FINAL,
  allRejected,
  approveSummary,
  boxesFor,
  countLine,
  depsOf,
  docAge,
  emptyView,
  filterDocs,
  finalBlock,
  footView,
  groupMarks,
  hasQueue,
  lineView,
  newBanner,
  readUrl,
  reasonError,
  resolveBox,
  sortDocs,
  stepTag,
  transitionFailure,
  writeUrl,
} from '../src/pages/approvals/apprRules';

const TODAY = '2026-12-07';
/** 이력 시각(2026-12-06T02:03Z)의 이 기기 시간대 표시 — MM/DD HH:mm */
const p2 = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
/** 신청 시각(2026-12-05T01:00Z) */
const REQ_AT = fmt(new Date('2026-12-05T01:00:00.000Z'));
const AT = ((d) => `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`)(new Date('2026-12-06T02:03:00.000Z'));

export const sum = (o: Partial<ApprovalSummary> & { id: string }): ApprovalSummary => ({
  area: null,
  createdAt: '2026-12-05T01:00:00.000Z',
  doneAt: null,
  line: { policyVer: 1, steps: ['da', 'final'], systemCode: null },
  myTurn: false,
  req: 'tmod',
  reqName: '시험 모델러(외주)',
  rev: 1,
  step: 'da',
  title: `제목${o.id}`,
  type: 'dict',
  ...o,
});
const it1 = (o: Partial<ApprovalItem> & { key: string; name: string }): ApprovalItem => ({
  abbr: '',
  dep: [],
  itemId: null,
  itemVer: null,
  kind: 'word',
  op: 'add',
  rejectWhy: null,
  seq: 1,
  status: 'pending',
  ...o,
});
const h = (o: Partial<ApprovalHistoryEntry> & Pick<ApprovalHistoryEntry, 'act' | 'step'>): ApprovalHistoryEntry => ({ at: '2026-12-06T02:03:00.000Z', forId: null, items: [], label: '', self: false, who: 'tda', whoName: '시험 DA', why: '', ...o });
const detail = (o: Partial<ApprovalDetail> & { id: string }): ApprovalDetail => ({
  ...sum(o),
  actions: { approve: false, reject: false, rejectItems: false, withdraw: false },
  cc: [],
  history: [],
  items: [it1({ key: 'k1', name: '고객' }), it1({ key: 'k2', name: '고객번호', kind: 'term', dep: ['고객'] })],
  why: '신청 사유',
  ...o,
});

describe('상자 · 기본 상자', () => {
  it('[BH-approvals-002] 결재 역할이 없으면 대기함 버튼이 없고 box=queue 주소도 내 신청으로 열린다', () => {
    const me = meOf('tmod');
    expect(hasQueue(me, TODAY)).toBe(false);
    expect(boxesFor(false)).toEqual(['mine', 'cc']);
    expect(resolveBox('queue', false)).toBe('mine');
    expect(resolveBox(null, false)).toBe('mine');
  });
  it('[BH-approvals-001] 결재 역할(DA · 기관 담당자)이 있으면 대기함이 기본이다', () => {
    expect(hasQueue(meOf('tda'), TODAY)).toBe(true);
    expect(hasQueue(meOf('town'), TODAY)).toBe(true);
    expect(boxesFor(true)).toEqual(['queue', 'mine', 'cc']);
    expect(resolveBox(null, true)).toBe('queue');
  });
  it('[BH-approvals-005] 집계(stats) · 확인 요청(confirm) · 모르는 상자 주소는 이 작업에서 내 신청으로 연다', () => {
    expect(resolveBox('stats', true)).toBe('mine');
    expect(resolveBox('confirm', true)).toBe('mine');
    expect(resolveBox('zz', true)).toBe('queue');
  });
  it('[BH-approvals-007] box=all은 상자 버튼이 없고 안내 문구를 쓴다', () => {
    expect(resolveBox('all', false)).toBe('all');
    expect(boxesFor(true)).not.toContain('all');
    expect(BOX_HINT_ALL).toBe('볼 수 있는 전체 문서 — 대기함 · 내 신청 · 참조함에 없는 문서도 함께 보입니다');
  });
  it('[BH-approvals-034] 임시 비밀번호 · 기한 만료 계정은 결재 차례(대기함)가 없다', () => {
    expect(hasQueue(meOf('tdatmp'), TODAY)).toBe(false);
    expect(hasQueue(meOf('texp'), TODAY)).toBe(false);
  });
});

describe('주소 ↔ 상태', () => {
  it('[BH-approvals-008] box · q · type · step · sel을 읽고 같은 값으로 다시 쓴다(doc= 는 sel의 옛 이름)', () => {
    const s = readUrl('?box=mine&q=고객&type=dict&step=da&doc=REQ-1', true);
    expect(s).toEqual({ box: 'mine', q: '고객', type: 'dict', step: 'da', sel: 'REQ-1', ar: null, isNew: false, dup: false });
    const out = writeUrl('?doc=REQ-1&new=1&other=x', s, true);
    const p = new URLSearchParams(out);
    expect(p.get('box')).toBe('mine');
    expect(p.get('q')).toBe('고객');
    expect(p.get('sel')).toBe('REQ-1');
    expect(p.has('doc')).toBe(false);
    expect(p.has('new')).toBe(false);
    expect(p.get('other')).toBe('x');
    expect(readUrl(out, true)).toEqual({ ...s, isNew: false });
  });
  it('[BH-approvals-008] 기본 상자 · 빈 값은 주소에 쓰지 않는다', () => {
    expect(writeUrl('', { box: 'queue', q: '', type: '', step: '', sel: null, ar: null, isNew: false, dup: false }, true)).toBe('');
    expect(writeUrl('', { box: 'mine', q: ' ', type: '', step: '', sel: null, ar: null, isNew: false, dup: false }, false)).toBe('');
  });
  it('[BH-approvals-012] new=1 · dup=1을 읽는다 · 모르는 type · step은 버린다', () => {
    expect(readUrl('?new=1&dup=1&doc=A&type=zz&step=zz', false)).toMatchObject({ isNew: true, dup: true, sel: 'A', type: '', step: '' });
  });
});

describe('목록 거르기 · 정렬 · 건수 줄 · 빈 결과', () => {
  const list = [sum({ id: 'REQ-2026-0012', title: '고객 단어' }), sum({ id: 'REQ-2026-0003', title: '주문', type: 'model', step: 'done', reqName: '홍길동' }), sum({ id: 'REQ-2026-0020', title: '계좌', step: 'final', myTurn: true })];
  it('[BH-approvals-014] 신청번호 · 제목 · 요청자를 필드별로, 대소문자 없이 찾는다', () => {
    expect(filterDocs(list, { q: '12', type: '', step: '' }).map((d) => d.id)).toEqual(['REQ-2026-0012']);
    expect(filterDocs(list, { q: 'req-2026-0003', type: '', step: '' }).map((d) => d.id)).toEqual(['REQ-2026-0003']);
    expect(filterDocs(list, { q: '홍길', type: '', step: '' }).map((d) => d.id)).toEqual(['REQ-2026-0003']);
  });
  it('[BH-approvals-017][BH-approvals-018] 유형 · 단계로 거른다', () => {
    expect(filterDocs(list, { q: '', type: 'model', step: '' }).map((d) => d.id)).toEqual(['REQ-2026-0003']);
    expect(filterDocs(list, { q: '', type: '', step: 'final' }).map((d) => d.id)).toEqual(['REQ-2026-0020']);
  });
  it('[BH-approvals-022] 내 차례 먼저, 그다음 진행 중 문서의 머문 일이 많은 순', () => {
    const a = sum({ id: 'A', createdAt: '2026-12-06T00:00:00.000Z' });
    const b = sum({ id: 'B', createdAt: '2026-12-01T00:00:00.000Z' });
    const c = sum({ id: 'C', createdAt: '2026-12-06T00:00:00.000Z', myTurn: true });
    const d = sum({ id: 'D', createdAt: '2026-11-01T00:00:00.000Z', step: 'done' });
    expect(sortDocs([a, d, b, c], TODAY).map((x) => x.id)).toEqual(['C', 'B', 'A', 'D']);
  });
  it('[BH-approvals-024] 머문 일 — 신청일부터 오늘까지(끝난 문서는 null)', () => {
    expect(docAge(sum({ id: 'A', createdAt: '2026-12-03T05:00:00.000Z' }), TODAY)).toBe(4);
    expect(docAge(sum({ id: 'A', step: 'done' }), TODAY)).toBeNull();
  });
  it('[BH-approvals-021] 조건이 있으면 ‘전체 N건 중 M건’, 없으면 ‘M건’', () => {
    expect(countLine(10, 3, true)).toBe('10건 중 3건');
    expect(countLine(10, 10, false)).toBe('10건');
    expect(countLine('loading', 3, true)).toBe('3건 · 전체 건수 불러오는 중');
    expect(countLine('fail', 0, true)).toBe('0건 · 전체 건수를 불러오지 못했습니다');
    expect(countLine('fail', 4, false)).toBe('4건');
  });
  it('[BH-approvals-026][BH-approvals-028][BH-approvals-029] 빈 결과 문구', () => {
    expect(emptyView('queue', 3, true)).toEqual({ kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: '대기 3건이 필터에 가려져 있습니다.', clear: true });
    expect(emptyView('queue', 0, false)).toEqual({ kind: 'done', head: '지금 처리할 결재가 없습니다', rest: '새 신청이 들어오면 알림으로 알려 드립니다.', clear: false });
    // TP2205-R1-02 — 대기함 전체 건수를 아직 모르거나 0이어도 필터가 있으면 done이 아니라 필터 해제
    expect(emptyView('queue', null, true)).toEqual({ kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: '', clear: true });
    expect(emptyView('queue', 0, true)).toEqual({ kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: '', clear: true });
    expect(emptyView('mine', 0, true)).toEqual({ kind: 'none', head: '필터에 맞는 문서가 없습니다', rest: '', clear: true });
    expect(emptyView('cc', 0, false)).toEqual({ kind: 'none', head: '필터에 맞는 문서가 없습니다', rest: '', clear: false });
  });
  it('[BH-approvals-045] 상태 배지 — 완료 · 반려됨 · 회수됨 · 단계 · 내 차례', () => {
    expect(stepTag(sum({ id: 'A', step: 'done' }))).toEqual({ cls: 'b-success', label: '완료' });
    expect(stepTag(sum({ id: 'A', step: 'rejected' }))).toEqual({ cls: 'b-danger', label: '반려됨' });
    expect(stepTag(sum({ id: 'A', step: 'withdrawn' }))).toEqual({ cls: 'b-end', label: '회수됨' });
    expect(stepTag(sum({ id: 'A', step: 'da', myTurn: true }))).toEqual({ cls: 'b-info', label: 'DA 승인 · 내 차례' });
    expect(stepTag(sum({ id: 'A', step: 'final' }))).toEqual({ cls: '', label: '최종 승인' });
  });
});

describe('결재선 표시(PN-21)', () => {
  it('[BH-approvals-050] 진행 중 — 신청 완료 · DA 진행 중(내 차례) · 최종 대기', () => {
    const v = lineView(detail({ id: 'A', myTurn: true }));
    expect(v.steps.map((s) => [s.label, s.cls, s.sub])).toEqual([
      ['신청', 'done', `시험 모델러(외주) · ${REQ_AT}`],
      ['DA 승인', 'cur', '내 차례'],
      ['최종 승인', '', '기관 담당자'],
    ]);
    expect(v.note).toBe('결재선은 신청 당시 설정 기준 — 기관 설정: 사전 신청 최종 승인 사용');
  });
  it('[BH-approvals-050] 남의 차례면 ‘(역할) 처리 대기’, 처리한 단계는 이름 · 일시', () => {
    const v = lineView(detail({ id: 'A', step: 'final', history: [h({ act: 'approve', step: 'da' })] }));
    expect(v.steps[1]).toMatchObject({ cls: 'done', sub: '시험 DA · ' + AT });
    expect(v.steps[2]).toMatchObject({ cls: 'cur', sub: '기관 담당자 처리 대기' });
  });
  it('[BH-approvals-050] 반려 · 회수 — 반려 칸 · 진행 안 함 · 신청 칸의 회수 일시', () => {
    const r = lineView(detail({ id: 'A', step: 'rejected', history: [h({ act: 'reject', step: 'da' })] }));
    expect(r.steps[1]).toMatchObject({ cls: 'rej', sub: '반려 · 시험 DA · ' + AT, rej: true });
    expect(r.steps[2]).toMatchObject({ cls: 'skip', sub: '진행 안 함 · 반려로 종료' });
    const w = lineView(detail({ id: 'A', step: 'withdrawn', history: [h({ act: 'withdraw', step: 'da', who: 'tmod' })] }));
    expect(w.steps[0]!.sub).toBe(`시험 모델러(외주) · ${REQ_AT} · 회수 ${AT}`);
    expect(w.steps[1]).toMatchObject({ cls: 'skip', sub: '진행 안 함 · 회수' });
  });
  it('[BH-approvals-051] 자기 승인한 단계에 자기 승인 배지', () => {
    const v = lineView(detail({ id: 'A', step: 'final', history: [h({ act: 'approve', step: 'da', self: true, who: 'tmulti' })] }));
    expect(v.steps[1]!.self).toBe(true);
    expect(v.steps[2]!.self).toBe(false);
  });
  it('[BH-approvals-052] 최종 승인 없는(끈) 결재선 — 3번째 칸 ‘최종 승인 없음’ · 각주', () => {
    const v = lineView(detail({ id: 'A', line: { policyVer: 2, steps: ['da'], systemCode: null } }));
    expect(v.steps[2]).toMatchObject({ label: '최종 승인 없음', cls: 'skip', sub: 'DA 승인으로 완료' });
    expect(v.note).toBe('결재선은 신청 당시 설정 기준 — 최종 승인 없음, DA 승인으로 완료');
    const m = lineView(detail({ id: 'A', type: 'model', line: { policyVer: 2, steps: ['da', 'final'], systemCode: 'ERP' } }));
    expect(m.note).toBe('결재선은 신청 당시 설정 기준 — 시스템 설정: 모델 확정 최종 승인 사용');
  });
  it('[BH-approvals-050] 완료 문서 — 모든 단계 완료', () => {
    const v = lineView(detail({ id: 'A', step: 'done', history: [h({ act: 'approve', step: 'da' }), h({ act: 'approve', step: 'final', who: 'town', whoName: '시험 기관 담당자' })] }));
    expect(v.steps.map((s) => s.cls)).toEqual(['done', 'done', 'done']);
  });
});

describe('바닥 버튼 표 — 서버 actions × 역할(숨김 · 보임 · 이유 문구)', () => {
  const da = meOf('tda');
  it('[BH-approvals-092] 결재 역할이 없으면 버튼 숨김 + ‘· 내 역할로는 조회만 가능’', () => {
    const f = footView(detail({ id: 'A', req: 'tbiz' }), meOf('tmod'), TODAY, {});
    expect(f.right).toEqual({ kind: 'text', text: '지금은 DA 차례입니다 · 내 역할로는 조회만 가능' });
    expect(f.left).toBeNull();
  });
  it('[BH-approvals-092] 최종 단계 문서를 DA가 보면 그 단계 역할이 없어 ‘조회만’까지(목업 707줄)', () => {
    const f = footView(detail({ id: 'A', step: 'final' }), da, TODAY, {});
    expect(f.right).toEqual({ kind: 'text', text: '지금은 기관 담당자 차례입니다 · 내 역할로는 조회만 가능' });
  });
  it('[BH-approvals-032][TP2205-07] 신청자인 기관 담당자 — 최종 단계에서 버튼 없음(서버 actions) + 최종 승인 독립성 이유', () => {
    const f = footView(detail({ id: 'A', step: 'final', req: 'town' }), meOf('town'), TODAY, {});
    expect(f.right).toEqual({ kind: 'text', text: '조회 전용 · 신청자는 최종 승인할 수 없습니다(최종 승인 독립성)' });
  });
  it('[BH-approvals-032][TP2205-07] 1단계 승인자인 기관 담당자 — 최종 단계에서 조회 전용 이유', () => {
    const d = detail({ id: 'A', step: 'final', req: 'tmod', history: [h({ act: 'approve', step: 'da', who: 'town' })] });
    expect(footView(d, meOf('town'), TODAY, {}).right).toEqual({ kind: 'text', text: '조회 전용 · 1단계 승인자는 최종 승인할 수 없습니다(최종 승인 독립성)' });
    // 1단계를 다른 사람이 승인했으면 이유 없음 — 지금 차례 문구 그대로
    const o = detail({ id: 'A', step: 'final', req: 'tmod', history: [h({ act: 'approve', step: 'da', who: 'tda' })] });
    expect(footView(o, meOf('town'), TODAY, {}).right).toEqual({ kind: 'text', text: '지금은 기관 담당자 차례입니다' });
    expect(finalBlock(o, 'town')).toBeNull();
    // 최종 승인 권한이 없는 DA는 이유 대신 ‘조회만’
    expect(footView(d, da, TODAY, {}).right).toEqual({ kind: 'text', text: '지금은 기관 담당자 차례입니다 · 내 역할로는 조회만 가능' });
  });
  it('[BH-approvals-093] actions.approve · reject면 결재 버튼 — 신청자면 ‘자기 승인’', () => {
    const acts = { approve: true, reject: true, rejectItems: true, withdraw: false };
    const f = footView(detail({ id: 'A', actions: acts }), da, TODAY, {});
    expect(f.right).toMatchObject({ kind: 'decide', zone: 'DA로서', approve: '승인', reject: '반려' });
    expect(f.kbd).toBe(true);
    const s = footView(detail({ id: 'A', req: 'tmulti', actions: { ...acts, withdraw: true } }), meOf('tmulti'), TODAY, {});
    expect(s.right).toMatchObject({ approve: '자기 승인', self: true });
    expect(s.left).toEqual({ kind: 'withdraw' });
  });
  it('[BH-approvals-065] 반려 표시가 있으면 ‘문서 전체 반려’ · ‘N건 승인 · n건 반려’', () => {
    const acts = { approve: true, reject: true, rejectItems: true, withdraw: false };
    const f = footView(detail({ id: 'A', actions: acts }), da, TODAY, { k1: '이유' });
    expect(f.right).toMatchObject({ approve: '1건 승인 · 1건 반려', reject: '문서 전체 반려' });
    const s = footView(detail({ id: 'A', req: 'tmulti', actions: acts }), meOf('tmulti'), TODAY, { k1: '이유' });
    expect(s.right).toMatchObject({ approve: '자기 승인 1건 · 1건 반려' });
  });
  it('[BH-approvals-068] 반려 표시한 단어에 기대는 항목이 남아 있으면 의존 미처리 수', () => {
    const acts = { approve: true, reject: true, rejectItems: true, withdraw: false };
    const d = detail({ id: 'A', actions: acts });
    expect(depsOf(d, 'k1', { k1: 'x' }, {}).map((x) => x.key)).toEqual(['k2']);
    expect(depsOf(d, 'k1', { k1: 'x' }, { 'k1>k2': true })).toEqual([]);
    expect(footView(d, da, TODAY, { k1: 'x' }).right).toMatchObject({ depN: 1 });
  });
  it('[BH-approvals-096] 모든 항목이 반려(표시)되면 문서 반려로', () => {
    const acts = { approve: true, reject: true, rejectItems: true, withdraw: false };
    const d = detail({ id: 'A', actions: acts });
    expect(allRejected(d, { k1: 'a', k2: 'b' })).toBe(true);
    expect(footView(d, da, TODAY, { k1: 'a', k2: 'b' }).right).toEqual({ kind: 'rejall', text: '모든 항목을 반려해 문서 반려로 처리합니다', button: '문서 반려 (항목 2건)', prefill: '항목 전체 반려 — 고객: a · 고객번호: b' });
  });
  it('[BH-approvals-097][BH-approvals-098] 완료 · 끝난 문서 문구', () => {
    const done = detail({ id: 'A', step: 'done', history: [h({ act: 'approve', step: 'final', whoName: '시험 기관 담당자' })] });
    expect(footView(done, da, TODAY, {}).right).toEqual({ kind: 'text', text: '완료 · ' + AT + ' 시험 기관 담당자' });
    expect(footView(detail({ id: 'A', step: 'rejected', req: 'tbiz' }), da, TODAY, {}).right).toEqual({ kind: 'text', text: '반려됨. 더 처리할 일이 없습니다' });
  });
  it('[BH-approvals-099][BH-approvals-100] 신청자 — 진행 중이면 회수(actions.withdraw), 반려 · 회수면 보완해서 다시 신청', () => {
    const me = meOf('tmod');
    expect(footView(detail({ id: 'A', actions: { approve: false, reject: false, rejectItems: false, withdraw: true } }), me, TODAY, {}).left).toEqual({ kind: 'withdraw' });
    expect(footView(detail({ id: 'A' }), me, TODAY, {}).left).toBeNull();
    expect(footView(detail({ id: 'REQ-9', step: 'withdrawn' }), me, TODAY, {}).left).toEqual({ kind: 'redo', href: '/dictionary?redo=REQ-9' });
    expect(footView(detail({ id: 'REQ-9', step: 'withdrawn' }), da, TODAY, {}).left).toBeNull();
  });
});

describe('사유 · 창 문구', () => {
  it('[BH-approvals-106][BH-approvals-126][BH-approvals-128] 사유 경계 — 0 · 공백만 · 1 · 1,000 · 1,001자', () => {
    expect(reasonError('')).toBe('사유를 입력해야 합니다');
    expect(reasonError('   ')).toBe('사유를 입력해야 합니다');
    expect(reasonError('', '반려 의견을 입력해야 합니다')).toBe('반려 의견을 입력해야 합니다');
    expect(reasonError('a')).toBeNull();
    expect(reasonError('a'.repeat(1000))).toBeNull();
    expect(reasonError('a'.repeat(1001))).toBe('1,000자까지 입력할 수 있습니다');
  });
  it('[BH-approvals-101] 승인 창 요약 — 다음 단계 · 사전 반영 · 항목 반려', () => {
    expect(approveSummary(detail({ id: 'A' }), 0)).toBe('승인하면 다음 단계 ‘최종 승인’(기관 담당자)로 넘어갑니다.');
    expect(approveSummary(detail({ id: 'A', step: 'final' }), 0)).toBe('승인하면 사전에 반영되고 각 항목의 버전이 올라갑니다.');
    expect(approveSummary(detail({ id: 'A', line: { policyVer: 1, steps: ['da'], systemCode: null } }), 2)).toBe('승인하면 사전에 반영되고 각 항목의 버전이 올라갑니다. 항목 2건 반려 — 반영하지 않고 신청자(시험 모델러(외주)) 바구니로 돌려보냅니다.');
  });
  it('[BH-approvals-065] 항목 반려 표시를 사유별로 묶어 보낸다', () => {
    expect(groupMarks({ k1: 'a', k2: 'b', k3: 'a' })).toEqual([
      { why: 'a', items: ['k1', 'k3'] },
      { why: 'b', items: ['k2'] },
    ]);
  });
});

describe('새 신청 띠', () => {
  const mine = detail({ id: 'REQ-1', title: '고객 단어', myTurn: true, req: 'tmulti' });
  it('[BH-approvals-010] 내가 1단계를 처리할 수 있는 내 신청 → 대기함', () => {
    expect(newBanner({ id: 'REQ-1', dup: false, doc: mine, meId: 'tmulti' })).toEqual({
      tone: 'ok',
      text: 'REQ-1 신청됨. 고객 단어. 1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다. 직접 승인하면 ‘자기 승인’으로 남습니다.',
      box: 'queue',
    });
  });
  it('[BH-approvals-011] 내가 처리할 수 없으면 → 내 신청', () => {
    expect(newBanner({ id: 'REQ-1', dup: false, doc: { ...mine, myTurn: false }, meId: 'tmulti' })).toMatchObject({ tone: 'ok', box: 'mine', text: 'REQ-1 신청됨. 고객 단어. 1단계 담당에게 알렸습니다.' });
  });
  it('[BH-approvals-012] dup=1 → 이미 신청돼 있습니다', () => {
    expect(newBanner({ id: 'REQ-1', dup: true, doc: mine, meId: 'tmulti' })?.text).toBe('REQ-1 이미 신청돼 있습니다. 고객 단어. 같은 내용의 진행 중 신청이 있어 새로 만들지 않았습니다.');
  });
  it('[BH-approvals-013] 내 진행 중 신청이 아니면 상태 안내, 없으면 빨간 띠', () => {
    expect(newBanner({ id: 'REQ-1', dup: false, doc: { ...mine, step: 'done' }, meId: 'tmulti' })).toEqual({ tone: 'info', text: 'REQ-1는 지금 완료 상태입니다. 새 신청 결과 화면이 아닙니다.', box: null });
    expect(newBanner({ id: 'REQ-X', dup: false, doc: null, meId: 'tmulti' })).toEqual({ tone: 'danger', text: 'REQ-X 신청을 찾을 수 없거나 볼 수 없습니다. 신청이 만들어지지 않았을 수 있습니다. 내 신청에서 확인하세요.', box: null });
  });
});

describe('실행 실패 갈래', () => {
  const d = detail({ id: 'REQ-1' });
  const err = (status: number, code: string, message = 'x. y. z', detail?: unknown) => ({ status, error: { code, message, detail } as never });
  it('[BH-approvals-110] 409 rev · 상태 → 상태가 바뀌어 처리하지 않았습니다(지금 단계) + 다시 받기', () => {
    expect(transitionFailure(err(409, 'CONFLICT_STALE_REVISION'), { kind: 'approve', doc: d, me: meOf('tda'), nowStep: 'final' })).toEqual({ kind: 'toast', text: 'REQ-1의 상태가 바뀌어 처리하지 않았습니다(지금 최종 승인). 최신 상태를 다시 확인하세요', refetch: true });
    expect(transitionFailure(err(409, 'CONFLICT_STATE'), { kind: 'reject', doc: d, me: meOf('tda'), nowStep: null })).toMatchObject({ text: 'REQ-1의 상태가 바뀌어 처리하지 않았습니다(지금 없음). 최신 상태를 다시 확인하세요' });
  });
  it('[BH-approvals-115] 409 재검사 실패(detail.recheck) → 재검사 실패 n건', () => {
    expect(transitionFailure(err(409, 'CONFLICT_STATE', 'm', { recheck: [{}, {}] }), { kind: 'approve', doc: d, me: meOf('tda'), nowStep: 'da' })).toEqual({ kind: 'toast', text: '재검사 실패 2건. 사전에 반영하지 않았습니다. [검사 결과] 탭과 이력을 확인하고 반려하세요', refetch: true });
  });
  it('[BH-approvals-108] 자기 승인 403 → 서버 자기 승인 문구 그대로(없으면 목업 문구)', () => {
    const t = '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요';
    expect(transitionFailure(err(403, 'FORBIDDEN', t), { kind: 'approve', self: true, doc: d, me: meOf('tmulti'), nowStep: 'da' })).toMatchObject({ text: t });
    expect(transitionFailure(err(403, 'FORBIDDEN', '권한이 없습니다. a. b'), { kind: 'approve', self: true, doc: d, me: meOf('tmulti'), nowStep: 'da' })).toMatchObject({ text: SELF_NO_FINAL });
  });
  it('[BH-approvals-130] 403 — 회수는 신청자만, 결재는 지금 역할로는 처리할 수 없음, 권한 바뀜', () => {
    expect(transitionFailure(err(403, 'FORBIDDEN'), { kind: 'withdraw', doc: d, me: meOf('tda'), nowStep: 'da' })).toMatchObject({ text: '신청자만 회수할 수 있습니다' });
    expect(transitionFailure(err(403, 'FORBIDDEN'), { kind: 'approve', doc: d, me: meOf('town'), nowStep: 'da' })).toMatchObject({ text: '지금 역할(기관 담당자)로는 REQ-1의 DA 단계를 처리할 수 없습니다', refetch: true });
    expect(transitionFailure(err(403, 'FORBIDDEN_STALE_PERMISSION'), { kind: 'approve', doc: d, me: meOf('town'), nowStep: 'da' }).kind).toBe('toast');
  });
  it('[BH-approvals-110] 404 → 지금 없음, 401 → 세션, 네트워크 → 일시적 오류', () => {
    expect(transitionFailure(err(404, 'NOT_FOUND'), { kind: 'approve', doc: d, me: meOf('tda'), nowStep: null })).toMatchObject({ text: 'REQ-1의 상태가 바뀌어 처리하지 않았습니다(지금 없음). 최신 상태를 다시 확인하세요', refetch: true });
    expect(transitionFailure(err(401, 'AUTH_REQUIRED'), { kind: 'approve', doc: d, me: meOf('tda'), nowStep: null })).toEqual({ kind: 'session' });
    expect(transitionFailure(undefined, { kind: 'reject', doc: d, me: meOf('tda'), nowStep: null })).toMatchObject({ kind: 'toast', refetch: false });
    expect(transitionFailure(err(400, 'VALIDATION_REQUIRED_INPUT', '승인하지 않았습니다. 사유가 비었습니다. 사유를 적으세요'), { kind: 'approve', doc: d, me: meOf('tda'), nowStep: null })).toMatchObject({ text: '승인하지 않았습니다. 사유가 비었습니다. 사유를 적으세요' });
  });
});
