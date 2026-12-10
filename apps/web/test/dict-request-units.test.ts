// 사전 신청 순수 함수(T-P2-204) — 바구니 저장 · 사용자별 분리 · 순서(목업 orderItems = rules basketOrder) · 배지 · 초안 · 사유 경계 ·
// Idempotency-Key 재사용(F-318) · 신청 본문 · 실패 해석(400 · 403 · 409 세 가지 · 네트워크) · 폼 입력 형식 · 같은 값 일괄 변경.
import { describe, expect, it } from 'vitest';
import { APPR_REASON_MAX } from '@neodb/domain';
import { idemKeyFor, idemOutcome, idemSettle, type IdemState } from '../src/lib/idempotency';
import { addRows, basketBlock, basketStorageKey, EMPTY_BASKET, orderRows, readBasket, removeRow, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { addDraft, readDrafts, removeDraft, writeDrafts } from '../src/pages/dictionary/request/drafts';
import { checkReason, requestBody, requestTitle, submitFailure } from '../src/pages/dictionary/request/submit';
import { denyTextOf } from './fixtures';
import { domainName, domainRow, entityRow, termRow, wordRow } from '../src/pages/dictionary/request/forms';
import { applySame, samePreview } from '../src/pages/dictionary/request/same';
import { pendingDoc } from '../src/pages/dictionary/request/sel';

class Mem implements Storage {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

let n = 0;
const nk = () => `k${++n}`;
const word = (name: string, abbr: string): BasketRow => ({ key: nk(), kind: 'word', op: 'add', name, abbr });
const term = (name: string, abbr: string, dom?: string): BasketRow => ({ key: nk(), kind: 'term', op: 'add', name, abbr, ...(dom ? { dom } : {}) });

describe('바구니 저장 — 사용자별 브라우저 저장(MD-13 · 목업 app.js 1126 ~ 1127줄)', () => {
  it('[MD-13][BH-dictionary-173] 키에 사용자 id — 다른 사용자의 바구니는 보이지 않는다', () => {
    const s = new Mem();
    writeBasket(s, 'tmod', { ...EMPTY_BASKET, items: [word('제출', 'SBMT')] }, new Date('2026-12-07T01:02:03Z'));
    expect(basketStorageKey('tmod')).not.toBe(basketStorageKey('tda'));
    expect(readBasket(s, 'tmod').items.map((x) => x.name)).toEqual(['제출']);
    expect(readBasket(s, 'tda').items).toEqual([]);
  });

  it('[MD-13] 저장 시각을 남기고 · 깨진 저장 값은 빈 바구니로 읽는다', () => {
    const s = new Mem();
    const b = writeBasket(s, 'u', { ...EMPTY_BASKET, reason: '사유' }, new Date('2026-12-07T01:02:03Z'));
    expect(b.at).toBe('2026-12-07T01:02:03.000Z');
    expect(readBasket(s, 'u').reason).toBe('사유');
    s.setItem(basketStorageKey('x'), '{망가짐');
    expect(readBasket(s, 'x')).toEqual(EMPTY_BASKET);
    s.setItem(basketStorageKey('y'), JSON.stringify({ items: [{ key: 1 }, { key: 'a', kind: 'word', op: 'add', name: '고객' }] }));
    expect(readBasket(s, 'y').items.map((x) => x.name)).toEqual(['고객']);
  });

  it('[MD-13][MD-16][BH-dictionary-067] 담기 — 같은 항목(같은 id · 신규는 종류 + 이름)은 건너뛰고, 같은 항목 변경 두 번은 칸별로 합친다', () => {
    let b = { ...EMPTY_BASKET, items: [word('제출', 'SBMT')] };
    const r1 = addRows(b, [word('제출', 'SBMT2'), word('일자', 'DT')]);
    expect([r1.added, r1.skipped]).toEqual([1, 1]);
    b = r1.basket;
    const c1: BasketRow = { key: nk(), kind: 'term', op: 'change', id: 'T-1', ver: 2, name: '고객명', chg: { 설명: ['a', 'b'] } };
    const c2: BasketRow = { key: nk(), kind: 'term', op: 'change', id: 'T-1', ver: 2, name: '고객명', chg: { 영문명: ['x', 'y'] } };
    const r2 = addRows(addRows(b, [c1]).basket, [c2]);
    expect(r2.merged).toBe(1);
    expect(r2.basket.items.find((x) => x.id === 'T-1')!.chg).toEqual({ 설명: ['a', 'b'], 영문명: ['x', 'y'] });
    // 같은 항목의 다른 동작(변경 뒤 삭제)은 건너뛴다
    const r3 = addRows(r2.basket, [{ key: nk(), kind: 'term', op: 'delete', id: 'T-1', ver: 2, name: '고객명' }]);
    expect(r3.skipped).toBe(1);
    expect(removeRow(r3.basket, c1.key).items.some((x) => x.id === 'T-1')).toBe(false);
  });

  it('[MD-14][BH-dictionary-174] 순서 — 단어 → 도메인 → 용어 → 변경 · 미사용 · 삭제, 같은 신청의 새 단어 · 도메인에 기대면 dep(목업 orderItems)', () => {
    const t = term('제출일자', 'SBMT_DT', '연월일C8');
    const ch: BasketRow = { key: nk(), kind: 'word', op: 'change', id: 'W-9', ver: 1, name: '고객', chg: { 설명: ['', '사람'] } };
    const d: BasketRow = { key: nk(), kind: 'domain', op: 'add', name: '연월일C8', abbr: '' };
    const w = word('제출', 'SBMT');
    const out = orderRows([ch, t, d, w]);
    expect(out.map((x) => x.name)).toEqual(['제출', '연월일C8', '제출일자', '고객']);
    expect(out[2]!.dep).toEqual(['제출', '연월일C8']);
    // 담을 때 쓴 다른 칸은 그대로 남는다
    expect(out[3]!.chg).toEqual({ 설명: ['', '사람'] });
  });

  it('[MD-15][MD-17][BH-dictionary-184] 신청 막음 이유 — 비었음 · 바꾼 칸 없음 · 사용 중지 · 삭제 사유 없음', () => {
    expect(basketBlock([])).toBe('바구니가 비어 있습니다');
    expect(basketBlock([{ key: 'a', kind: 'word', op: 'change', id: 'W', ver: 1, name: 'x', chg: {} }])).toBe('변경 행에 바꾼 칸이 없습니다 — [고치기]로 값을 바꾸세요');
    expect(basketBlock([{ key: 'a', kind: 'word', op: 'retire', id: 'W', ver: 1, name: 'x', why: '  ' }])).toBe('사용 중지 · 삭제 사유를 입력하세요');
    expect(basketBlock([{ key: 'a', kind: 'word', op: 'delete', id: 'W', ver: 1, name: 'x', why: '안 씀' }])).toBeNull();
  });
});

describe('초안 — 사용자별 브라우저 저장(MD-18 · 목업 app.js 1258 ~ 1260줄)', () => {
  it('[MD-18][BH-dictionary-203][BH-dictionary-205] 보관 · 불러오기 · 지우기 · 사용자별', () => {
    const s = new Mem();
    const b = { ...EMPTY_BASKET, items: [word('제출', 'SBMT')], reason: '사유' };
    const L = addDraft(readDrafts(s, 'u'), '산출물', b, new Date('2026-12-07T00:00:00Z'), 'd1');
    writeDrafts(s, 'u', L);
    expect(readDrafts(s, 'u')).toEqual([{ id: 'd1', name: '산출물', at: '2026-12-07T00:00:00.000Z', items: b.items, reason: '사유', dupWhy: '' }]);
    expect(readDrafts(s, 'v')).toEqual([]);
    // 이름이 비면 ‘초안 n’
    expect(addDraft(L, '  ', b, new Date(), 'd2')[0]!.name).toBe('초안 2');
    expect(removeDraft(L, 'd1')).toEqual([]);
  });
});

describe('사유 경계 — 1 ~ 1,000자(APPR_REASON_MIN · MAX, 앞뒤 공백 제외)', () => {
  it('[MD-13][BH-dictionary-186] 0자 · 공백만은 막고 1자 · 1,000자는 통과, 1,001자는 막는다', () => {
    expect(checkReason('')).toBe('신청 사유·중복 사유를 입력해야 올릴 수 있습니다');
    expect(checkReason('   ')).toBe('신청 사유·중복 사유를 입력해야 올릴 수 있습니다');
    expect(checkReason('가')).toBeNull();
    expect(checkReason('가'.repeat(APPR_REASON_MAX))).toBeNull();
    expect(checkReason(` ${'가'.repeat(APPR_REASON_MAX)} `)).toBeNull();
    expect(checkReason('가'.repeat(APPR_REASON_MAX + 1))).toBe('신청 사유는 1,000자까지 입력할 수 있습니다');
  });
});

describe('Idempotency-Key 재사용 — F-318(05-api-contract 31줄)', () => {
  const gen = (() => {
    let i = 0;
    return () => `key-${++i}`;
  })();
  it('[F-318] 네트워크 오류 · 5xx 뒤 같은 본문 재시도는 같은 키, 본문이 바뀌면 새 키', () => {
    let st: IdemState = null;
    const a = idemKeyFor(st, 'body-1', gen);
    st = idemSettle(a.state, idemOutcome({ ok: false, status: 0 }));
    const b = idemKeyFor(st, 'body-1', gen);
    expect(b.key).toBe(a.key);
    st = idemSettle(b.state, idemOutcome({ ok: false, status: 503 }));
    expect(idemKeyFor(st, 'body-1', gen).key).toBe(a.key);
    const c = idemKeyFor(st, 'body-2', gen);
    expect(c.key).not.toBe(a.key);
  });
  it('[F-318] 성공 · 4xx 확정 뒤에는 새 키', () => {
    const a = idemKeyFor(null, 's', gen);
    expect(idemOutcome({ ok: true, status: 201 })).toBe('done');
    expect(idemKeyFor(idemSettle(a.state, 'done'), 's', gen).key).not.toBe(a.key);
    expect(idemOutcome({ ok: false, status: 409 })).toBe('done');
    expect(idemOutcome({ ok: false, status: 400 })).toBe('done');
    expect(idemOutcome({ ok: false, status: 500 })).toBe('unclear');
  });
});

describe('신청 본문 · 제목(목업 686 ~ 710줄)', () => {
  it('[PN-12][BH-dictionary-193] 제목 — 종류 먼저 · 첫 이름 외 n건 · 등록/변경', () => {
    expect(requestTitle([word('제출', 'SBMT')])).toBe('단어 제출 등록');
    expect(requestTitle([word('제출', 'SBMT'), term('제출일자', 'SBMT_DT')])).toBe('단어·용어 제출 외 1건 등록');
    expect(requestTitle([{ key: 'a', kind: 'term', op: 'change', id: 'T', ver: 1, name: '고객명', chg: { 설명: ['', 'a'] } }])).toBe('용어 고객명 변경');
    expect(requestTitle([word('제출', 'SBMT'), { key: 'a', kind: 'term', op: 'delete', id: 'T', ver: 1, name: '고객명', why: 'x' }])).toBe('단어·용어 제출 외 1건 등록 · 변경');
  });

  it('[MD-13][MD-15][MD-17][BH-dictionary-193] 본문 — 의존 순서 · 변경은 바뀐 칸만 after · 사유는 앞뒤 공백 제외', () => {
    const rows: BasketRow[] = [
      { key: 'c', kind: 'term', op: 'change', id: 'T-1', ver: 4, name: '고객명', chg: { 설명: ['옛', '새'], 영문명: ['A', 'B'] } },
      { key: 'r', kind: 'word', op: 'retire', id: 'W-1', ver: 2, name: '구분', why: ' 안 씀 ' },
      { key: 'w', kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', vals: { eng: 'Submit', desc: '' } },
    ];
    const b = requestBody(rows, '  산출물 관리  ', '', 'bk-1');
    expect(b).toMatchObject({ type: 'dict', basket: 'bk-1', title: '단어·용어 제출 외 2건 등록 · 변경', why: '산출물 관리' });
    expect(b.items.map((x) => x.key)).toEqual(['w', 'c', 'r']);
    expect(b.items[0]).toEqual({ key: 'w', kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', after: { eng: 'Submit', scope: 'common', targetSystem: null } });
    expect(b.items[1]).toEqual({ key: 'c', kind: 'term', op: 'change', itemId: 'T-1', itemVer: 4, name: '고객명', after: { description: '새', eng: 'B' } });
    expect(b.items[2]).toEqual({ key: 'r', kind: 'word', op: 'retire', itemId: 'W-1', itemVer: 2, name: '구분', after: { why: '안 씀' } });
  });

  it('[MD-01][F-374][BH-dictionary-182] 중복 사유는 비슷한 약어 경고가 있는 행에만(dupKeys)', () => {
    const rows = [word('제출', 'SBMT'), word('일자', 'DT')];
    const b = requestBody(rows, '사유', '다른 뜻', 'bk', new Set([rows[1]!.key]));
    expect(b.items.map((x) => x.dupReason)).toEqual([undefined, '약어 중복 허용 — 다른 뜻']);
  });
  it('[MD-01] 약어 중복 사유가 있으면 신규 항목에 dupReason', () => {
    const b = requestBody([word('제출', 'SBMT')], '사유', ' 비슷하지만 다른 뜻 ', 'bk');
    expect(b.items[0]!.dupReason).toBe('약어 중복 허용 — 비슷하지만 다른 뜻');
  });
});

describe('신청 실패 해석 — 400 · 401 · 403 · 409 세 가지 · 네트워크', () => {
  const rows: BasketRow[] = [word('제출', 'SBMT'), { ...term('제출일자', 'SBMT_DT'), key: 'b2' }];
  const err = (code: string, message: string, more: Record<string, unknown> = {}) => ({ code, message, ...more }) as never;

  it('[MD-10] 409 CONFLICT_DUPLICATE detail.items → 그 항목에 ‘다른 신청이 진행 중’ · 목업 토스트', () => {
    const f = submitFailure(409, err('CONFLICT_DUPLICATE', 'x', { detail: { items: ['b2'] } }), rows);
    expect(f.marks).toEqual({ b2: '다른 신청이 진행 중' });
    expect(f.text).toBe('다른 신청이 먼저 들어왔습니다 — 제출일자. 그 항목을 바구니에서 빼고 다시 신청하세요');
    expect(f.retry).toBe(false);
  });
  it('[MD-10] 409 CONFLICT_DUPLICATE field basket(같은 바구니 진행 중) → 서버 문구', () => {
    const f = submitFailure(409, err('CONFLICT_DUPLICATE', '신청하지 않았습니다. 같은 바구니가 결재 중입니다. 결재함에서 확인하세요', { field: 'basket' }), rows);
    expect(f.marks).toEqual({});
    expect(f.text).toBe('신청하지 않았습니다. 같은 바구니가 결재 중입니다. 결재함에서 확인하세요');
  });
  it('[MD-10][BH-dictionary-196] 409 CONFLICT_STALE_REVISION detail.items → ‘사전이 바뀌었습니다 — 다시 불러오기’', () => {
    const f = submitFailure(409, err('CONFLICT_STALE_REVISION', 'x', { detail: { items: ['b2'] } }), rows);
    expect(f.marks).toEqual({ b2: '사전이 바뀌었습니다 — 다시 불러오기' });
    expect(f.text).toBe('신청하지 않았습니다. 그사이 사전 항목이 바뀌었습니다. 표시한 항목을 빼고 다시 담으세요');
  });
  it('[PN-12][BH-dictionary-197] 409 CONFLICT_STATE detail.gaps → ‘다른 DA가 없어 결재가 멈춥니다’(R-06)', () => {
    const f = submitFailure(409, err('CONFLICT_STATE', 'x', { detail: { gaps: ['da'] } }), rows);
    expect(f.text).toBe('신청하지 않았습니다. 다른 DA가 없어 결재가 멈춥니다. 기관 담당자에게 DA 지정을 요청하세요');
  });
  it('[PN-12] 400 — 서버 문구 그대로, field why · detail.items 칸별', () => {
    const f = submitFailure(400, err('VALIDATION_REQUIRED_INPUT', '신청하지 않았습니다. 사유가 없습니다. 사유를 1 ~ 1,000자로 입력하세요', { field: 'why' }), rows);
    expect(f).toMatchObject({ field: 'why', text: '신청하지 않았습니다. 사유가 없습니다. 사유를 1 ~ 1,000자로 입력하세요' });
    const g = submitFailure(400, err('VALIDATION_FORMAT', '신청하지 않았습니다. 단어명과 약어가 모두 기존 단어와 같습니다. 다른 이름이나 약어를 입력하세요', { field: 'items', detail: { items: [rows[0]!.key] } }), rows);
    expect(g.marks).toEqual({ [rows[0]!.key]: '단어명과 약어가 모두 기존 단어와 같습니다' });
  });
  it('[PN-12][BH-dictionary-198] 403 — 목업 문구(신청 권한 없음)', () => {
    expect(submitFailure(403, err('FORBIDDEN', 'x'), rows).text).toBe(denyTextOf('dict.request'));
  });
  it('[F-318][BH-dictionary-199] 네트워크 · 5xx — 같은 키로 다시 시도(retry)', () => {
    const f = submitFailure(0, err('SERVER_INTERNAL', 'x', { detail: { reason: 'network' } }), rows);
    expect(f.retry).toBe(true);
    expect(f.text).toMatch(/^신청하지 않았습니다\. /);
    expect(submitFailure(502, err('SERVER_INTERNAL', 'x'), rows).retry).toBe(true);
  });
});

describe('폼 입력 형식 — 필수 · 길이(규칙 검사는 checkItem 포트 — D-036)', () => {
  it('[PN-12][BH-dictionary-135][BH-dictionary-137] 단어 — 단어명 · 영문약어명 필수, 값은 앞뒤 공백 제외', () => {
    expect(wordRow({ name: ' ', abbr: 'A', eng: '', fmt: 'N', syn: '', forbid: '', desc: '' })).toEqual({ error: '단어명을 입력하세요', field: 'wd-name' });
    expect(wordRow({ name: '제출', abbr: '', eng: '', fmt: 'N', syn: '', forbid: '', desc: '' })).toEqual({ error: '영문약어명을 입력하세요', field: 'wd-abbr' });
    const r = wordRow({ name: ' 제출 ', abbr: ' SBMT ', eng: 'Submit', fmt: 'Y', syn: '내다, 제출하기', forbid: '', desc: '' });
    expect(r).toMatchObject({ row: { kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', vals: { eng: 'Submit', fmt: 'Y', syn: '내다, 제출하기' } } });
  });
  it('[PN-12][BH-dictionary-144][BH-dictionary-151] 도메인 — 이름 = 분류 + 타입 축약 + 길이(,소수), 길이는 1 이상 정수', () => {
    expect(domainName({ cls: '금액', type: 'N', len: '15', scale: '2' })).toBe('금액N15,2');
    expect(domainName({ cls: '코드', type: 'C', len: '3', scale: '' })).toBe('코드C3');
    expect(domainName({ cls: '연월일시분초', type: 'D', len: '', scale: '' })).toBe('연월일시분초D');
    expect(domainName({ cls: '코드', type: 'C', len: '0', scale: '' })).toBe('—');
    expect(domainRow({ group: '코드', cls: '코드', type: 'C', len: 'x', scale: '', allow: '', sec: '없음', desc: '' })).toEqual({ error: '도메인 규격이 올바르지 않습니다 — 길이는 1 이상 정수', field: 'dm-len' });
    expect(domainRow({ group: '', cls: '코드', type: 'C', len: '3', scale: '', allow: '', sec: '없음', desc: '' })).toEqual({ error: '도메인 그룹을 입력하세요', field: 'dm-grp' });
    expect(domainRow({ group: '코드', cls: '코드', type: 'C', len: '3', scale: '', allow: '[A-Z]{3}', sec: '없음', desc: '세 자리' })).toMatchObject({ row: { kind: 'domain', name: '코드C3', abbr: '', vals: { group: '코드', dataType: 'C', len: '3', allow: '[A-Z]{3}', desc: '세 자리' } } });
  });
  it('[PN-12][ST-R06][BH-dictionary-121][BH-dictionary-124] 용어 — 용어명 · 영문약어명 · 도메인 필수, parts는 분석 결과', () => {
    expect(termRow({ name: '', abbr: '', dom: '', desc: '' })).toEqual({ error: '용어명을 입력하세요', field: 'tm-name' });
    expect(termRow({ name: '제출일자', abbr: '', dom: '연월일C8', desc: '' })).toEqual({ error: '영문약어명을 입력하세요', field: 'tm-abbr' });
    expect(termRow({ name: '제출일자', abbr: 'SBMT_DT', dom: '', desc: '' })).toEqual({ error: '도메인을 고르세요', field: 'tm-dom' });
    expect(termRow({ name: '제출일자', abbr: 'SBMT_DT', dom: '연월일C8', desc: '', parts: ['제출', '일자'] })).toMatchObject({ row: { kind: 'term', name: '제출일자', abbr: 'SBMT_DT', dom: '연월일C8', parts: ['제출', '일자'] } });
  });
  it('[MD-34][ST-R06][BH-dictionary-160] 엔터티 용어 — 엔터티명 · 영문약어명 필수, 종류 entity-term', () => {
    expect(entityRow({ name: '', abbr: '', desc: '' })).toEqual({ error: '엔터티명을 입력하세요', field: 'en-name' });
    expect(entityRow({ name: '산출물기본', abbr: 'DLVRBL_M', desc: '' })).toMatchObject({ row: { kind: 'entity-term', op: 'add', name: '산출물기본', abbr: 'DLVRBL_M' } });
  });
});

describe('같은 값 일괄 변경(목업 #mo-same — DX-18)', () => {
  it('[MD-16][BH-dictionary-069][BH-dictionary-070] 방식 — 바꾸기 · 앞에 · 뒤에 · 찾아 바꾸기', () => {
    expect(applySame('고객 번호', 'set', '', '새 값')).toBe('새 값');
    expect(applySame('번호', 'pre', '', '고객')).toBe('고객번호');
    expect(applySame('번호', 'suf', '', '(구)')).toBe('번호(구)');
    expect(applySame('고객 번호 고객', 'rep', '고객', '손님')).toBe('손님 번호 손님');
    expect(applySame('abc', 'rep', '', 'x')).toBe('abc');
  });
  it('[MD-16][BH-dictionary-071] 미리보기 — 바뀌는 항목만', () => {
    const p = samePreview([{ id: 'a', name: 'A', cur: '설명' }, { id: 'b', name: 'B', cur: '새 값' }], 'set', '', '새 값');
    expect(p).toEqual([{ id: 'a', name: 'A', cur: '설명', next: '새 값' }]);
  });
});

describe('진행 중 신청 칸(202 pendingForItem)', () => {
  it('[MD-10][BH-dictionary-092] 볼 수 있는 문서는 docId, 못 보는 문서는 null(R-07)', () => {
    expect(pendingDoc({ visible: true, docId: 'REQ-2026-0009' })).toBe('REQ-2026-0009');
    expect(pendingDoc({ visible: false, docId: null })).toBeNull();
  });
});
