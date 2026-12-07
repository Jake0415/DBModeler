import { describe, expect, it } from 'vitest';
import type { DictBasketItem } from '@neodb/domain';
import { basketOrder, recheckTargets, reservationKeyText, reservationKeys, reserveNorm } from '@neodb/rules';

// T-P2-201 사전 항목 예약(설계 §13.4 · 30-metadata MD-01 ~ 05) · 의존 순서(MD-14 · DX-09) — 서버 재검사 · 예약 키 · 중복 막음 계약 쪽. 화면은 204.
const it_ = (o: Partial<DictBasketItem> & Pick<DictBasketItem, 'key' | 'kind' | 'name'>): DictBasketItem => ({ op: 'add', ...o });

describe('예약 키 — reservationKeys', () => {
  it('[MD-01][ARCH-13.4] 신규 단어 = 종류 + 정규화 이름 + 정규화 약어 — 공백 제거 · 대소문자 정규화', () => {
    expect(reservationKeys(it_({ key: 'a', kind: 'word', name: ' 고객 번호 ', abbr: 'cust_no' }))).toEqual({ res: 'new', kind: 'word', nameKey: '고객번호', abbrKey: 'CUST_NO' });
    expect(reserveNorm('ｃｕｓｔ　ｎｏ')).toBe('CUSTNO'); // 전각 · 전각 공백도 NFKC로 같게
  });

  it('[MD-01] 단어명 + 약어 둘 다 같으면 같은 키(DB 고유 제약이 막음), 한쪽만 같으면 다른 키(사유와 허용 — 검사가 판단)', () => {
    const k = (name: string, abbr: string) => reservationKeyText(reservationKeys(it_({ key: 'x', kind: 'word', name, abbr })));
    expect(k('고객', 'CUST')).toBe(k('고 객', 'cust'));
    expect(k('고객', 'CUST')).not.toBe(k('고객', 'CSTMR'));
    expect(k('고객', 'CUST')).not.toBe(k('손님', 'CUST'));
  });

  it('[MD-03][MD-04][MD-05] 도메인(약어 없음) · 용어 · 엔터티 용어 · 코드도 종류별 키 — 종류가 다르면 같은 이름도 따로', () => {
    expect(reservationKeys(it_({ key: 'd', kind: 'domain', name: '금액N15' }))).toEqual({ res: 'new', kind: 'domain', nameKey: '금액N15', abbrKey: '' });
    expect(reservationKeys(it_({ key: 't', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }))).toMatchObject({ res: 'new', kind: 'term' });
    expect(reservationKeys(it_({ key: 'e', kind: 'entity-term', name: '산출물기본', abbr: 'DLVRBL_M' }))).toMatchObject({ res: 'new', kind: 'entity-term', abbrKey: 'DLVRBL_M' });
    const w = reservationKeyText(reservationKeys(it_({ key: 'w', kind: 'word', name: '코드', abbr: 'CD' })));
    const c = reservationKeyText(reservationKeys(it_({ key: 'c', kind: 'code', name: '코드', abbr: 'CD' })));
    expect(w).not.toBe(c);
  });

  it('[MD-02] 형식단어 최초 등록도 단어 신규 키(분류 없이) — 형식 여부는 키에 들어가지 않는다', () => {
    expect(reservationKeys(it_({ key: 'f', kind: 'word', name: '번호', abbr: 'NO' }))).toEqual({ res: 'new', kind: 'word', nameKey: '번호', abbrKey: 'NO' });
  });

  it('[ARCH-13.4] 변경 · 미사용 · 삭제 = 항목 ID + 기대 버전, ID · 버전이 없거나 버전이 1 미만이면 오류', () => {
    for (const op of ['change', 'retire', 'delete'] as const) {
      expect(reservationKeys({ key: 'k', kind: 'term', op, id: 'T-9', ver: 3, name: '고객번호' })).toEqual({ res: 'edit', kind: 'term', itemId: 'T-9', expectedVer: 3 });
    }
    expect(() => reservationKeys({ key: 'k', kind: 'term', op: 'change', name: 'x' })).toThrow(/항목 ID/);
    expect(() => reservationKeys({ key: 'k', kind: 'term', op: 'change', id: 'T-9', name: 'x' })).toThrow(/기대 버전/);
    expect(() => reservationKeys({ key: 'k', kind: 'term', op: 'change', id: 'T-9', ver: 0, name: 'x' })).toThrow(/기대 버전/);
    expect(reservationKeyText({ res: 'edit', kind: 'term', itemId: 'T-9', expectedVer: 3 })).toBe('edit:T-9');
  });
});

/** 목업 assets/app.js 1261 ~ 1265줄 orderItems를 그대로 옮긴 기준(분해 = 새 단어 이름 포함) — 계약 함수와 같은 결과여야 한다 */
type MockIt = { key: string; k: string; act: string; name: string; dom?: string; dep?: string[] };
function mockOrder(items: MockIt[]): MockIt[] {
  const opOf = (it: MockIt) => it.act;
  const decompose = (name: string, words: MockIt[]) => ({ parts: words.filter((w) => name.includes(w.name)).map((w) => ({ w: w.name })) });
  const rank = (it: MockIt) => (opOf(it) !== '추가' ? 4 : (({ word: 0, class: 0.5, domain: 1, term: 2, entity: 2, code: 3 }) as Record<string, number>)[it.k] ?? 2);
  const out = items.map((x) => ({ ...x })).sort((a, b) => rank(a) - rank(b));
  out.forEach((it) => {
    delete it.dep;
    if (opOf(it) === '추가' && (it.k === 'term' || it.k === 'entity')) {
      const ws = decompose(it.name, out.filter((o) => o.k === 'word' && opOf(o) === '추가')).parts.map((p) => p.w);
      const dep = out.filter((o) => o !== it && o.k === 'word' && opOf(o) === '추가' && ws.includes(o.name)).map((o) => o.name);
      const dd = out.find((o) => o.k === 'domain' && opOf(o) === '추가' && o.name === it.dom);
      if (dd) dep.push(dd.name);
      if (dep.length) it.dep = dep;
    }
  });
  return out;
}
const OP_MOCK = { add: '추가', change: '변경', retire: '미사용', delete: '삭제' } as const;
const toMock = (x: DictBasketItem): MockIt => ({ key: x.key, k: x.kind === 'entity-term' ? 'entity' : x.kind, act: OP_MOCK[x.op], name: x.name, ...(x.dom ? { dom: x.dom } : {}) });

describe('의존 순서 — basketOrder(MD-14 · DX-09)', () => {
  const basket: DictBasketItem[] = [
    { key: 'b1', kind: 'term', op: 'add', name: '리스크완화일자', abbr: 'RISK_MTGT_YMD', dom: '연월일C8' },
    { key: 'b2', kind: 'code', op: 'add', name: '완화구분코드', abbr: 'MTGT_SE_CD' },
    { key: 'b3', kind: 'term', op: 'change', id: 'T-1', ver: 2, name: '고객번호' },
    { key: 'b4', kind: 'domain', op: 'add', name: '연월일C8' },
    { key: 'b5', kind: 'word', op: 'add', name: '완화', abbr: 'MTGT' },
    { key: 'b6', kind: 'entity-term', op: 'add', name: '리스크완화기본', abbr: 'RISK_MTGT_M' },
    { key: 'b7', kind: 'word', op: 'delete', id: 'W-3', ver: 1, name: '폐어' },
    { key: 'b8', kind: 'word', op: 'add', name: '리스크', abbr: 'RISK' },
  ];

  it('[MD-14] 단어 → 도메인 → 용어 · 엔터티 용어 → 코드 → 변경 · 미사용 · 삭제, 같은 순위는 넣은 순서', () => {
    expect(basketOrder(basket).map((x) => x.key)).toEqual(['b5', 'b8', 'b4', 'b1', 'b6', 'b2', 'b3', 'b7']);
  });

  it('[MD-14] 같은 신청의 새 단어 · 도메인을 쓰는 용어 · 엔터티 용어에 dep(‘함께 신청한 ○○ 다음에 판정’) — 목업 orderItems와 같은 결과', () => {
    const got = basketOrder(basket);
    expect(got.find((x) => x.key === 'b1')?.dep).toEqual(['완화', '리스크', '연월일C8']);
    expect(got.find((x) => x.key === 'b6')?.dep).toEqual(['완화', '리스크']);
    expect(got.find((x) => x.key === 'b2')?.dep).toBeUndefined();
    const mock = mockOrder(basket.map(toMock));
    expect(got.map((x) => ({ key: x.key, dep: x.dep }))).toEqual(mock.map((x) => ({ key: x.key, dep: x.dep })));
  });

  it('[MD-14] 분해 결과(parts)가 있으면 그것으로 — 이름 포함만으로 잇지 않는다 · 입력 배열을 바꾸지 않는다', () => {
    const items: DictBasketItem[] = [
      { key: 'w', kind: 'word', op: 'add', name: '완화', abbr: 'MTGT' },
      { key: 't', kind: 'term', op: 'add', name: '완화율', abbr: 'MTGT_RT', parts: ['완', '화율'] },
    ];
    const copy = JSON.parse(JSON.stringify(items)) as DictBasketItem[];
    expect(basketOrder(items).find((x) => x.key === 't')?.dep).toBeUndefined();
    expect(items).toEqual(copy);
  });

  it('[MD-14][ARCH-13.4] 부분 반려 — 반려한 항목에 기대던 항목(이어서 기대는 항목 포함)이 재검사 대상', () => {
    const ordered = basketOrder(basket);
    expect(recheckTargets(ordered, ['b5'])).toEqual(['b1', 'b6']);
    expect(recheckTargets(ordered, ['b4'])).toEqual(['b1']);
    expect(recheckTargets(ordered, ['b2', 'b3'])).toEqual([]);
    // 이어서 기대는 항목: 도메인이 반려되면 그 도메인을 쓰는 용어, 그 용어를 쓰는 항목까지
    const chain: DictBasketItem[] = [
      { key: 'w', kind: 'word', op: 'add', name: 'A', dep: [] },
      { key: 't', kind: 'term', op: 'add', name: 'AB', dep: ['A'] },
      { key: 'u', kind: 'term', op: 'add', name: 'ABC', dep: ['AB'] },
    ];
    expect(recheckTargets(chain, ['w'])).toEqual(['t', 'u']);
  });
});
