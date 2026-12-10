// 표준 사전 변경 내역(SC-16) 순수 규칙 — 주소 왕복 · act/기간 대응 · 결과 줄 · 빈 상태 · 다음 쪽 · 10,000 상한 · 행 보기 · F-367 어댑터.
import { describe, expect, it } from 'vitest';
import type { DictChange, DictChangePage } from '@neodb/api-client';
import {
  ACT_OF,
  CAP_TEXT,
  DEFAULT_HISTORY,
  countText,
  emptyKind,
  fromDetailHistory,
  fromListChange,
  isFiltered,
  listQuery,
  nextPageOf,
  readHistory,
  searchChip,
  toRow,
  writeHistory,
} from '../src/pages/dict-history/historyRules';

const change = (o: Partial<DictChange> = {}): DictChange => ({
  at: '2026-12-01T05:20:00.000Z',
  item: '고객번호',
  itemId: 'W-0001',
  kind: 'word',
  act: 'change',
  origin: 'approved',
  ver: 2,
  fields: [{ field: 'desc', label: '설명', before: '', after: '고객 식별 번호' }],
  docId: 'REQ-2026-0001',
  req: 'tmod',
  reqName: '모델러',
  by: 'town',
  byName: '오너',
  pub: null,
  ...o,
});
const pageOf = (n: number, total: number, base = total): DictChangePage => ({ items: Array.from({ length: n }, (_, i) => change({ docId: `REQ-${i}` })), total, base, since: null });

describe('[SC-16][BH-dict-history-016] 주소 ↔ 상태', () => {
  it('[BH-dict-history-016] 아무 값 없으면 기본(검색 없음 · 종류 전체 · 최근 30일)', () => {
    expect(readHistory('')).toEqual(DEFAULT_HISTORY);
    expect(DEFAULT_HISTORY).toEqual({ q: '', a: '', per: '30' });
  });
  it('[BH-dict-history-016] a는 목업 한글 값 그대로(추가 · 변경 · 미사용 · 공표), 모르는 값은 전체', () => {
    for (const a of ['추가', '변경', '미사용', '공표'] as const) expect(readHistory(`?a=${encodeURIComponent(a)}`).a).toBe(a);
    expect(readHistory('?a=retire').a).toBe('');
    expect(readHistory('?a=사용%20중지').a).toBe('');
  });
  it('[BH-dict-history-016] per는 7 · pub · all(전체), 30이나 모르는 값은 30 · ?unpub=1은 직전 공표 이후(per보다 먼저)', () => {
    expect(readHistory('?per=7').per).toBe('7');
    expect(readHistory('?per=pub').per).toBe('pub');
    expect(readHistory('?per=all').per).toBe('all');
    expect(readHistory('?per=365').per).toBe('30');
    expect(readHistory('?per=').per).toBe('30');
    expect(readHistory('?unpub=1&per=7').per).toBe('pub');
  });
  it('[BH-dict-history-016] 쓰기 — 30일 · 빈 검색 · 전체 종류는 생략, 전체 기간은 all, unpub은 지우고 다른 키는 남김', () => {
    expect(writeHistory('', DEFAULT_HISTORY)).toBe('');
    expect(writeHistory('?unpub=1&x=1', { q: '  고객 ', a: '미사용', per: 'all' })).toBe(`?x=1&q=${encodeURIComponent('고객')}&a=${encodeURIComponent('미사용')}&per=all`);
    expect(writeHistory('?per=7', { q: '', a: '', per: '30' })).toBe('');
  });
  it('[BH-dict-history-016] 왕복 — 쓴 주소를 다시 읽으면 같은 상태', () => {
    for (const f of [
      { q: '고객 번호', a: '추가', per: '7' },
      { q: 'a&b<c>"', a: '공표', per: 'pub' },
      { q: '', a: '변경', per: 'all' },
    ] as const)
      expect(readHistory(writeHistory('', f))).toEqual(f);
  });
});

describe('[SC-16] 목록 질의(dictionaryListChanges)', () => {
  it('[BH-dict-history-011][BH-dict-history-012] 한글 종류 → 계약 act, 기간 그대로, q는 trim만, 쪽 · 크기', () => {
    expect(ACT_OF).toEqual({ '': 'all', 추가: 'add', 변경: 'change', 미사용: 'retire', 공표: 'publish' });
    expect(listQuery({ q: '  고객 번호 ', a: '미사용', per: 'pub' }, 3)).toEqual({ q: '고객 번호', act: 'retire', per: 'pub', page: 3, limit: 50 });
    expect(listQuery(DEFAULT_HISTORY, 1)).toEqual({ act: 'all', per: '30', page: 1, limit: 50 });
  });
  it('[BH-dict-history-015] 조건 여부 — 검색(공백만은 아님) · 종류', () => {
    expect(isFiltered(DEFAULT_HISTORY)).toBe(false);
    expect(isFiltered({ q: '   ', a: '', per: '7' })).toBe(false);
    expect(isFiltered({ q: 'x', a: '', per: '30' })).toBe(true);
    expect(isFiltered({ q: '', a: '공표', per: '30' })).toBe(true);
  });
  it('[BH-dict-history-015] 검색 칩 글자 — 목업처럼 < > & " 를 뺀 검색어', () => {
    expect(searchChip('  a<b>&"c\' ')).toBe("검색: abc'");
  });
});

describe('[SC-16][BH-dict-history-014] 결과 줄 · 빈 상태', () => {
  it('[BH-dict-history-014] 조건 없으면 ‘{total}건’, 있으면 ‘{base}건 중 {total}건’', () => {
    expect(countText(pageOf(0, 12, 12), false)).toBe('12건');
    expect(countText(pageOf(0, 3, 12), true)).toBe('12건 중 3건');
  });
  it('[BH-dict-history-018][BH-dict-history-019][BH-dict-history-020] 빈 상태 판정', () => {
    expect(emptyKind(pageOf(1, 1), DEFAULT_HISTORY)).toBeNull();
    expect(emptyKind(pageOf(0, 0, 5), { q: 'x', a: '', per: 'all' })).toBe('none');
    expect(emptyKind(pageOf(0, 0, 0), { q: '', a: '추가', per: '30' })).toBe('none');
    expect(emptyKind(pageOf(0, 0, 0), { q: '', a: '', per: '30' })).toBe('period');
    expect(emptyKind(pageOf(0, 0, 0), { q: '', a: '', per: 'pub' })).toBe('period');
    expect(emptyKind(pageOf(0, 0, 0), { q: '', a: '', per: 'all' })).toBe('first');
  });
});

describe('[SC-16] 이어 받기(L-7) · 10,000건 상한', () => {
  it('다음 쪽 = 받은 쪽 수 + 1, 받은 행 수 ≥ total이면 끝', () => {
    expect(nextPageOf([pageOf(50, 120)], 50)).toEqual({ next: 2, capped: false });
    expect(nextPageOf([pageOf(50, 100), pageOf(50, 100)], 50)).toEqual({ next: undefined, capped: false });
    expect(nextPageOf([pageOf(3, 3)], 50)).toEqual({ next: undefined, capped: false });
  });
  it('다음 쪽이 (page−1)×limit+limit > 10,000이면 요청하지 않고 상한 표시(서버 400 문구와 같은 글)', () => {
    const pages = Array.from({ length: 200 }, () => pageOf(50, 20_000));
    expect(nextPageOf(pages, 50)).toEqual({ next: undefined, capped: true });
    expect(nextPageOf(pages.slice(0, 199), 50)).toEqual({ next: 200, capped: false });
    expect(CAP_TEXT).toBe('10,000건 뒤는 기간 · 검색으로 좁혀 보세요');
  });
  it('total이 쪽 사이에 줄어도(빈 쪽) 끝으로 본다', () => {
    expect(nextPageOf([pageOf(50, 120), pageOf(0, 120)], 50)).toEqual({ next: undefined, capped: false });
  });
});

describe('[SC-16][BH-dict-history-017][BH-dict-history-022] 행 보기', () => {
  it('[BH-dict-history-017] 칸 — 시각(한국 시간) · 이름 · ID · 종류 · 배지 · 반영 구분 · 버전 · 전후 · 신청 링크 · 처리 · 미공표', () => {
    const r = toRow(fromListChange(change()));
    expect(r).toMatchObject({
      at: '2026-12-01 14:20',
      item: '고객번호',
      itemId: 'W-0001',
      kind: '단어',
      badge: { text: '변경', cls: 'badge b-success' },
      origin: '사용자 변경 승인',
      ver: 'V2',
      fields: [{ label: '설명', before: '(빈 값)', after: '고객 식별 번호' }],
      doc: { text: 'REQ-2026-0001', href: '/approvals?doc=REQ-2026-0001' },
      by: '오너',
      pub: '미공표',
    });
  });
  it('[BH-dict-history-017] 배지 — 추가 초록 · 사용 중지 회색 · 삭제 위험(조정자 결정) · 반영 구분 direct = 데이터 보완', () => {
    expect(toRow(fromListChange(change({ act: 'add', fields: [] }))).badge).toEqual({ text: '추가', cls: 'badge b-success' });
    expect(toRow(fromListChange(change({ act: 'retire' }))).badge).toEqual({ text: '사용 중지', cls: 'badge' });
    expect(toRow(fromListChange(change({ act: 'delete' }))).badge).toEqual({ text: '삭제', cls: 'badge b-danger' });
    expect(toRow(fromListChange(change({ origin: 'direct' }))).origin).toBe('데이터 보완');
  });
  it('[BH-dict-history-017] 추가처럼 fields가 비면 내용 ‘—’ 한 줄 · 처리자 이름 없으면 ID · 버전 없으면 —', () => {
    const r = toRow(fromListChange(change({ act: 'add', fields: [], byName: null, ver: null as unknown as number })));
    expect(r.fields).toEqual([]);
    expect(r.empty).toBe('—');
    expect(r.by).toBe('town');
    expect(r.ver).toBe('—');
    expect(toRow(fromListChange(change({ by: null, byName: null }))).by).toBe('—');
  });
  it('[BH-dict-history-022] 기호(< > & 따옴표)는 바꾸지 않고 글자 그대로 넘긴다(그리는 쪽은 JSX 글자)', () => {
    const s = `<b>&"'`;
    const r = toRow(fromListChange(change({ item: s, byName: s, docId: 'REQ-1&x', fields: [{ field: 'name', label: '이름', before: s, after: `${s}2` }] })));
    expect(r.item).toBe(s);
    expect(r.by).toBe(s);
    expect(r.fields[0]).toEqual({ label: '이름', before: s, after: `${s}2` });
    expect(r.doc.href).toBe('/approvals?doc=REQ-1%26x');
  });
});

describe('[F-367] 상세 history ↔ 목록 DictChange 한 보기 모델', () => {
  it('[F-367] 목록 모양 — act · fields · item 그대로', () => {
    const v = fromListChange(change());
    expect(v).toMatchObject({ act: 'change', item: '고객번호', itemId: 'W-0001', docId: 'REQ-2026-0001', ver: 2, by: 'town', byName: '오너' });
    expect(v.fields).toHaveLength(1);
  });
  it('[F-367] 상세 모양 — op → act, before/after → fields(dictChangeFields), item = after.name(없으면 before.name), title은 문서 제목', () => {
    const v = fromDetailHistory(
      { docId: 'REQ-9', title: '고객 단어 변경', op: 'change', ver: 3, at: '2026-12-02T00:00:00.000Z', by: 'town', byName: '오너', why: null, before: { id: 'W-1', name: '고객', description: '' }, after: { id: 'W-1', name: '고객', description: '새 설명' } },
      'word',
    );
    expect(v).toMatchObject({ act: 'change', item: '고객', itemId: 'W-1', docId: 'REQ-9', title: '고객 단어 변경', ver: 3, by: 'town', byName: '오너', kind: 'word', origin: null });
    expect(v.fields).toEqual([{ field: 'description', label: '설명', before: '', after: '새 설명' }]);
    const add = fromDetailHistory({ docId: 'REQ-8', title: 't', op: 'add', ver: null, at: 'x', by: null, byName: null, why: null, before: null, after: { id: 'W-2', name: '신규' } }, 'word');
    expect(add).toMatchObject({ act: 'add', item: '신규', itemId: 'W-2', fields: [], ver: null });
    const ret = fromDetailHistory({ docId: 'REQ-7', title: '', ver: null, at: 'x', by: null, byName: null, why: null, op: 'retire', before: { id: 'W-3', name: '옛이름' }, after: null }, 'word');
    expect(ret).toMatchObject({ act: 'retire', item: '옛이름', itemId: 'W-3' });
  });
  // F-823: 상세 history는 생성 타입 DictHistoryEntry — op · docId · by는 계약이 정한 모양이라 typeof 확인을 뺐다. 스냅샷 안 칸만 글자인지 본다
  it('[F-367][F-823] 스냅샷이 없거나 이름이 글자가 아니면 안전한 기본값', () => {
    const v = fromDetailHistory({ op: 'retire', docId: 'REQ-9', by: null, byName: null, at: '2026-12-01T00:00:00.000Z', before: { name: 7 }, after: null, title: '', ver: null, why: null }, 'term');
    expect(v).toMatchObject({ act: 'retire', docId: 'REQ-9', by: null, item: '', itemId: null });
    expect(toRow(v).origin).toBe('—');
  });
});
