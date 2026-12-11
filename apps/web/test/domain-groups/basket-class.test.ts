// 바구니 · 신청 본문 · 직접 등록의 분류(class) — 담기 · 정렬 · 신청 값 · 미리 검사 · 그룹 칸
import { describe, expect, it } from 'vitest';
import { checkApprovalClassItem } from '@neodb/domain';
import { addRows, basketBlock, EMPTY_BASKET, orderRows, readBasket, type BasketRow } from '../../src/pages/dictionary/request/basket';
import { checkBody, checkSig, rulesCheckPort, toCheckItem } from '../../src/pages/dictionary/request/check';
import { requestBody, requestTitle } from '../../src/pages/dictionary/request/submit';
import { colsOf, emptyRows, itemOf, rowFromItem, type Lookup } from '../../src/pages/dict-grid/grid';
import { defaultCheckPolicy } from '@neodb/domain';

const add: BasketRow = { key: 'c1', kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G4', group: '코드', desc: '비' } };
const chg: BasketRow = { key: 'c2', kind: 'class', op: 'change', id: 'K09', ver: 2, name: '여부', chg: { 분류명: ['여부', '유무'], 도메인그룹: ['코드', '번호'], 설명: ['', ''] }, vals: { gid: 'G2' } };
const rt: BasketRow = { key: 'c3', kind: 'class', op: 'retire', id: 'K10', ver: 1, name: '구분', why: ' 안 씀 ' };
const word: BasketRow = { key: 'w', kind: 'word', op: 'add', name: '율', abbr: 'RT', vals: { fmt: 'Y' } };
const dom: BasketRow = { key: 'd', kind: 'domain', op: 'add', name: '비율N5', abbr: '' };

describe('바구니의 분류', () => {
  it('저장본을 읽고, 단어 → 분류 → 도메인 → 변경 순서로 둔다', () => {
    const s = { getItem: () => JSON.stringify({ items: [chg, dom, add, word, rt], reason: 'r' }) } as unknown as Storage;
    expect(orderRows(readBasket(s, 'u').items).map((r) => r.key)).toEqual(['w', 'c1', 'd', 'c2', 'c3']);
    expect(basketBlock([{ ...rt, why: '' }])).toBe('사용 중지 · 삭제 사유를 입력하세요');
  });
  it('같은 이름 새 분류는 건너뛴다(같은 이름 단어는 다른 항목)', () => {
    expect(addRows({ ...EMPTY_BASKET, items: [add] }, [{ ...add, key: 'x' }]).skipped).toBe(1);
    expect(addRows({ ...EMPTY_BASKET, items: [{ ...word, name: '비율' }] }, [add]).added).toBe(1);
  });
});

describe('신청 · 검사', () => {
  it('신청 항목은 계약 ApprovalClassItem 모양 — 추가 네 칸 · 변경은 바뀐 칸만 · 사용 중지는 사유', () => {
    const items = requestBody([rt, chg, add], '사유', '', 'bk').items as unknown[];
    expect(items).toEqual([
      { kind: 'class', op: 'add', name: '비율', after: { name: '비율', fw: '율', groupId: 'G4', description: '비' } },
      { kind: 'class', op: 'retire', id: 'K10', ver: 1, name: '구분', why: '안 씀' },
      { kind: 'class', op: 'change', id: 'K09', ver: 2, name: '여부', after: { name: '유무', groupId: 'G2', description: '' } },
    ]);
    for (const it of items) expect(checkApprovalClassItem(it).ok).toBe(true);
    expect(requestTitle([add])).toBe('도메인분류 비율 등록');
  });
  it('미리 검사에는 새 분류만 보낸다(변경 · 사용 중지는 신청 때 서버가 다시 본다) — 서명에는 모두 든다', () => {
    expect(checkBody([word, add, chg, rt]).items.map((x) => x.key)).toEqual(['w', 'c1']);
    expect(toCheckItem(add)).toMatchObject({ kind: 'class', fw: '율', group: 'G4', desc: '비' });
    expect(checkSig([add, rt])).not.toBe(checkSig([add, { ...rt, why: '다름' }]));
    expect(checkSig([chg])).not.toBe(checkSig([{ ...chg, chg: {} }]));
  });
  it('같이 담은 새 분류를 쓰는 도메인은 ‘도메인분류가 없음’으로 막히지 않는다', () => {
    const ctx = { dict: [], classes: [], groups: [{ id: 'G4', name: '코드', active: true }], types: [{ ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' }] } as never;
    const msg = (batch: BasketRow[]) => rulesCheckPort(ctx).check(dom, batch).map((p) => p.msg).join();
    expect(msg([])).toContain("도메인분류 '비율'가 없음");
    expect(msg([add])).not.toContain('없음');
    expect(rulesCheckPort(ctx).check(chg, [])).toEqual([]);
    expect(rulesCheckPort(null).check(add, [])).toEqual([]);
  });
});

describe('직접 등록 표의 도메인그룹 칸', () => {
  const lk = (o: Partial<Lookup> = {}): Lookup => ({ pol: defaultCheckPolicy(), words: new Map(), wordCls: new Map(), fmtWords: new Set(), domains: ['번호C8'], domUse: new Map(), basket: [], scopes: [], ...o });
  const col = (l: Lookup, f: string) => colsOf('domain', { lk: l, rows: emptyRows() }).find((c) => c.f === f)!;
  const row = (c: string) => ({ rid: 'r', v: { cls: c } }) as never;
  const classes = [{ name: '코드', group: '코드그룹', gid: 'GC' }, { name: '여부', group: '코드그룹', gid: 'GC' }];
  it('담는 도메인 행에 그룹 이름 · id가 실려 신청 본문 after.groupId까지 간다', () => {
    const v = { cls: '여부', ty: 'C', len: '1', scope: '공통' };
    const put = (l: Lookup, o: object = {}) => itemOf('domain', { rid: 'r', v: { ...v, ...o } } as never, { lk: l, rows: emptyRows() });
    const r = put(lk({ classes }));
    expect(r.vals).toMatchObject({ group: '코드그룹', gid: 'GC' });
    expect(requestBody([r], '사유', '', 'bk').items[0]!.after).toMatchObject({ groupId: 'GC' });
    // 바구니의 새 분류는 그 행의 그룹
    expect(put(lk({ classes, basket: [add] }), { cls: '비율' }).vals).toMatchObject({ group: '코드', gid: 'G4' });
    // 모르는 분류면 싣지 않는다
    expect(put(lk({ classes }), { cls: '모름' }).vals).not.toHaveProperty('gid');
  });
  it('바구니 표에서 다시 담을 때 분류 목록을 못 읽었어도 담겨 있던 그룹을 잃지 않는다(분류를 바꾸면 버린다)', () => {
    const r = rowFromItem({ key: 'd', kind: 'domain', op: 'add', name: '여부C1', abbr: '', vals: { cls: '여부', dataType: 'C', len: '1', group: '코드그룹', gid: 'GC' } })!;
    const c = { lk: lk(), rows: emptyRows() };
    expect(itemOf('domain', r, c).vals).toMatchObject({ group: '코드그룹', gid: 'GC' });
    expect(itemOf('domain', { ...r, v: { ...r.v, cls: '다른' } }, c).vals).not.toHaveProperty('gid');
  });
  it('분류의 그룹 이름을 보인다 — 바구니의 새 분류는 그 그룹, 모르면 빈 칸', () => {
    const dg = col(lk({ classes, basket: [add] }), 'dg').calc!;
    expect([dg(row('여부')), dg(row('비율')), dg(row('없음')), dg(row(''))]).toEqual(['코드그룹', '코드', '', '']);
    expect(col(lk(), 'dg').calc!(row('번호'))).toBe('');
  });
  it('분류 고르기 = 사용 분류 + 바구니의 새 분류, 목록을 못 읽었으면 예전처럼 아는 도메인에서', () => {
    expect(col(lk({ classes, basket: [add] }), 'cls').opts!(null).map((o) => o[1])).toEqual(['선택', '코드', '여부', '비율 (바구니)']);
    expect(col(lk(), 'cls').opts!(null).map((o) => o[0])).toEqual(['', '번호']);
  });
});
