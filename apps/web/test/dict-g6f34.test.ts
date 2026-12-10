// @vitest-environment jsdom
// T-P2-G6F34 표준 사전 목록 — G6 1회차 Playwright 실패(dictionary-g6b08 025 · 058 · 061): 계약(T-P2-G6F15)에 있는 검색 결과 칸을 목록이 쓰지 않던 것.
//   forbidHit(‘‘{금칙어}’ 대신 이 표준을 쓰세요’ 빨간 글씨) · pending / pendingDoc(‘신청 중’ 보조 · 체크 칸 흐림 + ‘{신청번호} 진행 중’)
//   · pendingMine(‘내 신청’ 배지) · updatedAt(‘변경일’ 열) · use(‘사용 여부’ 열) — 목업 dictionary.html 95 · 318줄
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { bulkDel, delBlock, forbidNote, pickWhy, pickable, termDelHint, useView } from '../src/pages/dictionary/rowView';
import { QueryClient } from '@tanstack/react-query';
import { ensureDictCtx, fromCheckContext, lineView, srcName, srcOfId } from '../src/pages/dictionary/request/ctx';
import { addBlockText, rulesCheckPort } from '../src/pages/dictionary/request/check';
import { delWarn, opRow, sameCurOf, sameFieldsOf } from '../src/pages/dictionary/request/change';
import { redoArchives, redoRows } from '../src/pages/dictionary/request/redo';
import type { DictCheckContext } from '@neodb/api-client';

configure({ asyncUtilTimeout: 4000 });
class FakeIO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('순수 함수', () => {
  it('[BH-dictionary-061] 고를 수 있음 = 기관 · 진행 중 신청 없음. 이유 — 공통 / ‘{신청번호} 진행 중’', () => {
    expect(pickable(searchItem({ id: 'a' }))).toBe(true);
    expect(pickable(searchItem({ id: 'b', src: 'common' }))).toBe(false);
    expect(pickable(searchItem({ id: 'c', pending: true, pendingDoc: 'REQ-2026-0007' }))).toBe(false);
    expect(pickWhy(searchItem({ id: 'b', src: 'common' }))).toBe('공통 표준은 신청할 수 없습니다');
    expect(pickWhy(searchItem({ id: 'c', pending: true, pendingDoc: 'REQ-2026-0007' }))).toBe('REQ-2026-0007 진행 중');
    // 볼 수 없는 문서(신청번호 null)는 번호 없이
    expect(pickWhy(searchItem({ id: 'd', pending: true, pendingDoc: null }))).toBe('다른 신청이 진행 중');
  });
  it('[BH-dictionary-025] 금칙어로 찾았으면 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’, 아니면 없음', () => {
    expect(forbidNote(searchItem({ id: 'a', forbidHit: '종업원' }))).toBe('‘종업원’ 대신 이 표준을 쓰세요');
    expect(forbidNote(searchItem({ id: 'a', forbidHit: null }))).toBeNull();
    expect(forbidNote(searchItem({ id: 'a' }))).toBeNull();
  });
  it('[BH-dictionary-097] 모델에서 쓰는 용어 — 상세 [삭제 담기] 풍선(흐리지 않음), 안 쓰는 용어 · 다른 종류는 없음', () => {
    expect(termDelHint({ kind: 'term', usageTotal: 2 })).toBe('모델에서 쓰는 용어 — 담기 전에 영향(작업본 · 결재 중 · 확정본)을 확인합니다');
    expect(termDelHint({ kind: 'term', usageTotal: 0 })).toBeNull();
    expect(termDelHint({ kind: 'term' })).toBeNull();
    expect(termDelHint({ kind: 'word', usageTotal: 3 })).toBeNull();
  });
  it('[BH-dictionary-076] 일괄 [삭제 담기] — 참조가 남은 단어 · 도메인 · 코드 n건이면 설명, 모두 그러면 흐림, 용어는 세지 않음(FB-4)', () => {
    const t = searchItem({ id: 'T-1', kind: 'term', use: 5 });
    const w = searchItem({ id: 'W-1', kind: 'word' });
    const w2 = searchItem({ id: 'W-2', kind: 'word' });
    const c = searchItem({ id: 'C-1', kind: 'code', use: 2 });
    const refs = new Map([['word/W-1', true], ['word/W-2', false]]);
    const has = (it: { kind: string; id: string }) => refs.get(`${it.kind}/${it.id}`);
    expect(bulkDel([t], has)).toEqual({ disabled: false, title: '' });
    expect(bulkDel([w], has)).toEqual({ disabled: true, title: '참조가 남은 단어 · 도메인 · 코드 1건은 삭제할 수 없어 빠집니다(사용 중지를 쓰세요)' });
    expect(bulkDel([w, w2], has)).toEqual({ disabled: false, title: '참조가 남은 단어 · 도메인 · 코드 1건은 삭제할 수 없어 빠집니다(사용 중지를 쓰세요)' });
    // 코드는 모델에서 쓰면(검색 use) 막힘 — 목업 app.js 677줄 delBlock
    expect(bulkDel([c, t], has).title).toContain('1건은');
    expect(bulkDel([], has)).toEqual({ disabled: false, title: '' });
  });
  it('[BH-dictionary-097] 상세 삭제 막음 문구 — 단어 · 도메인을 쓰는 용어 · 코드', () => {
    const d = detailOf('word', { id: 'W-1' });
    expect(delBlock({ ...d, relations: { ...d.relations, terms: { items: [], total: 1 }, codes: { items: [], total: 0 } } })).toBe('용어 1개가 이 단어를 써서 삭제할 수 없습니다(사용 중지를 쓰세요)');
    expect(delBlock({ ...d, relations: { ...d.relations, terms: { items: [], total: 0 }, codes: { items: [], total: 0 } } })).toBeNull();
    expect(delBlock(detailOf('term', { id: 'T-1' }))).toBeNull();
  });
  it('[BH-dictionary-058] 사용 여부 — 1 이상 ‘사용 중 n’, 0 ‘안 씀’, 칸 없음 ‘—’', () => {
    expect(useView(searchItem({ id: 'a', use: 3 }))).toEqual({ text: '사용 중 3', cls: 'badge b-info' });
    expect(useView(searchItem({ id: 'a', use: 0 }))).toEqual({ text: '안 씀', cls: 'caption muted' });
    expect(useView(searchItem({ id: 'a' }))).toEqual({ text: '—', cls: 'faint' });
  });
});

describe('사전 검사 문맥 = GET /dictionary/check-context(T-P2-G6F14)', () => {
  const CX = {
    dict: [
      { id: 'W-C0001', kind: 'word', name: '경로', abbr: 'PATH', ver: 1, status: 'active', syn: [], forbid: ['패스'] },
      { id: 'W-O0001', kind: 'word', name: '고객', abbr: 'CUST', ver: 2, status: 'active', syn: ['디폴트'], forbid: [] },
    ],
    open: [],
    classes: [],
    groups: [],
    types: [],
    sysName: {},
  } as unknown as DictCheckContext;
  it('[BH-dictionary-121] 출처는 항목 ID로(서버 규칙 — 공통 -C · 기관 -O, apply.sql.ts 13줄)', () => {
    expect(srcOfId('W-C0001')).toBe('common');
    expect(srcOfId('C-S001')).toBe('common');
    expect(srcOfId('W-O0001')).toBe('org');
    expect(srcOfId('T-O00001')).toBe('org');
    const ctx = fromCheckContext(CX);
    expect(ctx.dict.map((e) => [e.id, srcName(e)])).toEqual([
      ['W-C0001', '공통'],
      ['W-O0001', '기관'],
    ]);
  });
  it('[BH-dictionary-191] 결재선 미리보기(linePreview) — ‘DA 역할 n명 중 먼저 처리’ · 최종 승인 사용이면 ‘기관 담당자 역할 n명’, 끄면 최종 단계 없음', () => {
    const on = fromCheckContext({ ...CX, linePreview: { da: 3, final: true, finalN: 2 } } as DictCheckContext);
    expect(lineView(on.linePreview)).toEqual({ da: 'DA 역할 3명 중 먼저 처리', final: '기관 담당자 역할 2명' });
    const off = fromCheckContext({ ...CX, linePreview: { da: 1, final: false, finalN: 0 } } as DictCheckContext);
    expect(lineView(off.linePreview)).toEqual({ da: 'DA 역할 1명 중 먼저 처리', final: null });
    // 미리보기가 없으면(옛 응답 · 쪽 넘김 문맥) 신청 뒤 결재함 안내 그대로, 최종 단계는 보인다
    expect(lineView(undefined)).toBeNull();
  });
  it('[BH-dictionary-121] 문맥 API가 답하면 그것 하나로(검색 쪽 넘김을 하지 않음)', async () => {
    const ops: string[] = [];
    const api = { call: async (op: string) => (ops.push(op), op === 'dictionaryGetCheckContext' ? { ok: true, status: 200, data: CX } : { ok: false, status: 500, error: { code: 'X', message: 'x' } }) } as never;
    const c = await ensureDictCtx(new QueryClient({ defaultOptions: { queries: { retry: false } } }), api);
    expect(c!.dict.map((e) => e.name)).toEqual(['경로', '고객']);
    expect(ops).toEqual(['dictionaryGetCheckContext']);
  });
  it('[BH-dictionary-122] 분석 — 결재 중 추가 단어는 ‘승인 전 · {신청번호}’(문맥 open의 문서), 볼 수 없는 문서면 번호 없이', () => {
    const open = (doc: string | null) => ({ ...CX, open: [{ doc, item: { kind: 'word', op: 'add', name: '대기말', abbr: 'DGM' } }] }) as unknown as DictCheckContext;
    const a = rulesCheckPort(fromCheckContext(open('REQ-2026-0006'))).analyze('고객대기말', 'term', []);
    const p = a!.parts.find((x) => x.w === '대기말');
    expect(p).toMatchObject({ ok: false, doc: 'REQ-2026-0006' });
    const b = rulesCheckPort(fromCheckContext(open(null))).analyze('고객대기말', 'term', []);
    expect(b!.parts.find((x) => x.w === '대기말')!.doc).toBeUndefined();
  });
  it('[BH-dictionary-131] TPG6F34-03 동명 단어 · 용어가 다른 결재 중 문서에 있으면 같은 종류 문서의 신청번호만 안내(서버 openForKind와 같음)', () => {
    const W = { doc: 'REQ-2026-0101', item: { kind: 'word', op: 'add', name: '동명말', abbr: 'DMM' } };
    const T = { doc: 'REQ-2026-0102', item: { kind: 'term', op: 'add', name: '동명말', abbr: 'DMM' } };
    const msgs = (open: unknown[], kind: 'word' | 'term') =>
      rulesCheckPort(fromCheckContext({ ...CX, open } as unknown as DictCheckContext))
        .check({ key: 'n', kind, op: 'add', name: '동명말', abbr: 'DMMX', ...(kind === 'term' ? { dom: '명V100' } : {}) }, [])
        .map((p) => p.msg)
        .join(' / ');
    // 다른 종류 문서가 앞에 와도 그 번호를 고르지 않는다
    expect(msgs([T, W], 'word')).toContain('REQ-2026-0101');
    expect(msgs([T, W], 'word')).not.toContain('REQ-2026-0102');
    expect(msgs([W, T], 'term')).toContain('REQ-2026-0102');
    expect(msgs([W, T], 'term')).not.toContain('REQ-2026-0101');
  });
  it('[BH-dictionary-140][BH-dictionary-141] 문맥의 금칙어 · 이음동의어로 단어 폼이 막힌다', () => {
    const port = rulesCheckPort(fromCheckContext(CX));
    const msgs = (o: { name: string; abbr: string; vals?: Record<string, string> }) => port.check({ key: 'n', kind: 'word', op: 'add', ...o }, []).map((p) => p.msg);
    expect(msgs({ name: '패스', abbr: 'PSSQ' }).join(' / ')).toMatch(/금칙어 — .경로.을\(를\) 쓰세요/);
    expect(msgs({ name: '시험동말', abbr: 'ZQDN', vals: { syn: '디폴트' } }).join(' / ')).toMatch(/동의어 · 금칙어 .디폴트.가 다른 단어와 겹침/);
  });
});

describe('같은 값 일괄 변경 — 바꿀 칸(목업 app.js 1100줄 EDIT_FIELDS, 적용 범위 — F-801 · T-P3-009)', () => {
  const w = detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', description: '고객 설명' });
  const t = detailOf('term', { id: 'T-1', name: '고객명', abbr: 'CUST_NM', description: '용어 설명' });
  const dm = detailOf('domain', { id: 'D-1' });
  it('[BH-dictionary-069] 고른 항목 종류의 공통 편집 칸 — 단어만이면 단어 칸 전부, 섞이면 교집합', () => {
    expect([...sameFieldsOf([w, w])].sort()).toEqual(['금칙어', '단어명', '설명', '영문명', '영문약어명', '이음동의어', '적용 범위', '형식단어'].sort());
    expect([...sameFieldsOf([w, t])].sort()).toEqual(['설명', '영문명', '영문약어명', '적용 범위'].sort());
    expect(sameFieldsOf([w, t, dm])).toEqual(['적용 범위', '설명']);
    expect(sameFieldsOf([])).toEqual([]);
  });
  it('[BH-dictionary-069] 지금 값 = 상세의 그 칸 값', () => {
    expect(sameCurOf(w, '설명')).toBe('고객 설명');
    expect(sameCurOf(t, '영문약어명')).toBe('CUST_NM');
    expect(sameCurOf(w, '없는 칸')).toBe('');
  });
});

describe('바구니 삭제 행 — 모델에서 쓰는 용어(FB-4 · 목업 502줄, 나눔은 F-802 P3)', () => {
  it('[BH-dictionary-075] 삭제 행에 사용처 수를 싣고(검색 use · 상세 usageTotal), 용어면 ‘연결 끊김 경고 · 사용처 n곳’', () => {
    const a = opRow(searchItem({ id: 'T-1', kind: 'term', name: '고객명', use: 3 }), 'delete');
    expect(a.use).toBe(3);
    expect(delWarn(a)).toBe('연결 끊김 경고 · 사용처 3곳');
    const b = opRow({ ...detailOf('term', { id: 'T-2' }), usageTotal: 1 }, 'delete');
    expect(delWarn(b)).toBe('연결 끊김 경고 · 사용처 1곳');
    expect(delWarn(opRow(searchItem({ id: 'T-3', kind: 'term', use: 0 }), 'delete'))).toBeNull();
    expect(delWarn(opRow(searchItem({ id: 'T-4', kind: 'term', use: 3 }), 'retire'))).toBeNull();
    expect(delWarn(opRow(searchItem({ id: 'W-4', kind: 'word', use: 3 }), 'delete'))).toBeNull();
  });
});

describe('담기 막힘 문구(목업 add 593줄)', () => {
  it('[BH-dictionary-131] 진행 중 신청과 같은 이름 — 화면 검사 · 서버 검사 어느 쪽에서 막혀도 ‘‘{이름}’은 {신청번호}에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)’', () => {
    expect(addBlockText('지투진말', 'REQ-2026-0002에서 같은 이름을 신청 중')).toBe('‘지투진말’은 REQ-2026-0002에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)');
    expect(addBlockText('고객', '영문약어명이 비어 있음')).toBe('영문약어명이 비어 있음');
  });
});

describe('?redo — 그 문서에서 돌아온 항목뿐인 바구니는 초안으로 보관하지 않음(목업 dictionary.html 828 ~ 829줄)', () => {
  const item = { key: 'w1', kind: 'word', op: 'add', name: '지투항말', abbr: 'GTHG', seq: 1, dep: [], itemId: null, itemVer: null, rejectWhy: null, status: 'pending' } as never;
  it('[BH-dictionary-201] 돌아온 행에 문서 번호를 남기고, 바구니가 모두 그 문서 행이면 보관하지 않는다', () => {
    const rows = redoRows([item], '사유', 'REQ-2026-0009');
    const orig = { items: redoRows([item], '사유', 'REQ-2026-0009'), reason: '원래 사유' };
    const b = (items: typeof rows, reason = '원래 사유', dupWhy = '') => ({ items, reason, dupWhy });
    expect(rows[0]!.backDoc).toBe('REQ-2026-0009');
    expect(redoArchives(b(rows), 'REQ-2026-0009', orig)).toBe(false);
    expect(redoArchives(b(rows), 'REQ-2026-0010', orig)).toBe(true);
    expect(redoArchives(b([...rows, { key: 'x', kind: 'word', op: 'add', name: '다른말' }]), 'REQ-2026-0009', orig)).toBe(true);
    expect(redoArchives(b([]), 'REQ-2026-0009', orig)).toBe(false);
  });
  it('[BH-dictionary-201] TPG6F34-01 돌려받은 뒤 사유 · 행을 고쳤으면 다시 열 때 초안으로 보관한다(고친 내용을 덮어쓰지 않음)', () => {
    const rows = redoRows([item], '사유', 'REQ-2026-0009');
    const orig = { items: redoRows([item], '사유', 'REQ-2026-0009'), reason: '원래 사유' };
    // 그대로 — 행 키만 다르다(다시 만들 때 새 키) → 보관 안 함
    expect(redoArchives({ items: rows, reason: '원래 사유', dupWhy: '' }, 'REQ-2026-0009', orig)).toBe(false);
    // 신청 사유를 고침 → 보관
    expect(redoArchives({ items: rows, reason: '고친 사유', dupWhy: '' }, 'REQ-2026-0009', orig)).toBe(true);
    // 행 값(영문약어명)을 고침 → 보관
    expect(redoArchives({ items: [{ ...rows[0]!, abbr: 'GTHX' }], reason: '원래 사유', dupWhy: '' }, 'REQ-2026-0009', orig)).toBe(true);
    // 신규 값 칸을 채움 → 보관
    expect(redoArchives({ items: [{ ...rows[0]!, vals: { desc: '설명 추가' } }], reason: '원래 사유', dupWhy: '' }, 'REQ-2026-0009', orig)).toBe(true);
    // 행 하나를 뺌 → 보관
    const two = redoRows([item, { ...(item as object), key: 'w2', seq: 2, name: '지투둘말', abbr: 'GTDM' } as never], '사유', 'REQ-2026-0009');
    expect(redoArchives({ items: two.slice(0, 1), reason: '원래 사유', dupWhy: '' }, 'REQ-2026-0009', { items: two, reason: '원래 사유' })).toBe(true);
  });
});

describe('목록 행', () => {
  const ITEMS = [
    searchItem({ id: 'W-1', kind: 'word', name: '직원', abbr: 'EMP', forbidHit: '종업원', updatedAt: '2026-11-14T03:00:00.000Z', use: 2 }),
    searchItem({ id: 'W-2', kind: 'word', name: '지육팔나', abbr: 'JYPN', pending: true, pendingDoc: 'REQ-2026-0009', pendingMine: true, use: 0 }),
    searchItem({ id: 'C-1', kind: 'word', src: 'common', name: '고객', abbr: 'CUST' }),
  ];
  const open = async (who = 'tmod') => {
    const f = fakeDict(fakeAuth(meOf(who)), ITEMS, [detailOf('word', { id: 'W-1' })]);
    renderApp('/dictionary?all=1', f.responder);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(3));
  };
  // 행 키 = 종류/ID
  const row = (id: string) => document.querySelector<HTMLTableRowElement>(`#rows tr[data-id="word/${id}"]`)!;

  it('[BH-dictionary-058] 열 머리 — 목업 95줄 그대로(… 버전 · 변경일 · 사용 여부)', async () => {
    await open();
    const heads = [...document.querySelectorAll('main table thead th')].map((t) => t.textContent?.trim()).filter(Boolean);
    expect(heads).toEqual(['상태', '종류', '출처', '이름', '영문약어', '도메인 / 형식', '영문명·설명', '버전', '변경일', '사용 여부']);
  });
  it('[BH-dictionary-058] 행 — 변경일(YYYY-MM-DD) · 사용 중 n · 안 씀 · 진행 중이면 ‘신청 중’ 보조 + ‘내 신청’ 배지', async () => {
    await open();
    const a = [...row('W-1').cells].map((c) => c.textContent ?? '');
    expect(a.slice(-2)).toEqual(['2026-11-14', '사용 중 2']);
    const b = row('W-2');
    expect(b.cells[1]!.textContent).toContain('내 신청');
    expect(b.cells[1]!.querySelector('.caption.muted')?.textContent).toBe('신청 중');
    expect(b.cells[b.cells.length - 1]!.textContent).toBe('안 씀');
    expect(row('C-1').cells[row('C-1').cells.length - 1]!.textContent).toBe('—');
  });
  it('[BH-dictionary-025] 금칙어로 맞은 행 — 이름 칸에 빨간 ‘‘종업원’ 대신 이 표준을 쓰세요’', async () => {
    await open('tda');
    const n = row('W-1').querySelector('.u-danger');
    expect(n?.textContent).toBe('‘종업원’ 대신 이 표준을 쓰세요');
  });
  it('[BH-dictionary-061] 진행 중 신청 행 · 공통 행 체크 칸은 흐리게 + 이유', async () => {
    await open();
    const ck = (id: string) => row(id).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(ck('W-1').disabled).toBe(false);
    expect(ck('W-2').disabled).toBe(true);
    expect(ck('W-2').title).toBe('REQ-2026-0009 진행 중');
    expect(ck('C-1').disabled).toBe(true);
    expect(ck('C-1').title).toBe('공통 표준은 신청할 수 없습니다');
  });
});
