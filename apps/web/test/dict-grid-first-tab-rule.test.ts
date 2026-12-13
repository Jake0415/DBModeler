// T-P4-003c 수정 3 — 첫 탭 규칙 순수 함수 firstTabOf 조합 표(F-1343 · F-1325 · TP4003c-R11 · R12)
// 기대값은 목업 dict-grid.html 975 ~ 992를 차례대로 따라 손으로 적었다(함수로 만들지 않는다):
//   ① ?ids= → 고치기 · 첫 넣은 행(없으면 고칠 행 끝) 종류 탭, 둘 다 없고 도메인분류면 단어(979 ~ 982)
//   ② 주소 mode(985) ③ 바구니 열기 — 변경 보기에서 도메인분류면 단어(986 · enterBasket 864)
//   ④ 주소 tab(987) ⑤ 고치기 표(고치기 · 바구니 변경 보기)에서 도메인분류면 첫 고칠 행 종류, 없으면 단어(988 ~ 989)
//   ⑥ 고치기 표면 찾기 종류 = 탭(990)
import { describe, expect, it } from 'vitest';
import { firstTabOf, freshState, tabOfParam, type BkSet, type EditRow, type GridKind, type Mode } from '../src/pages/dict-grid/grid';

const er = (k: GridKind, id = `${k}-x`) => ({ rid: `r-${id}`, id, k, oname: id }) as unknown as EditRow;
type ModeP = 'new' | 'edit' | 'basket' | '';
type TabP = 'class' | 'word' | 'domain' | '';
/** 행: D = ?ids=<도메인> · W = ?ids=<단어> · N = 없음 · B = 바구니에 도메인 변경 행(주소 ids 없음) */
type RowsP = 'D' | 'W' | 'N' | 'B';

/** 주소 → 입력(새 저장본 · 바구니는 B면 도메인 변경 행만 = 변경 보기, 아니면 빈 바구니 = 추가 보기) */
function inputOf(mode: ModeP, tab: TabP, rows: RowsP) {
  const s = freshState();
  const added = rows === 'D' ? [er('domain')] : rows === 'W' ? [er('word')] : [];
  const ids = rows === 'D' || rows === 'W';
  const fin: Mode = mode || (ids ? 'edit' : s.mode);
  const bk: Pick<BkSet, 'view' | 'edit'> | null = fin !== 'basket' ? null : rows === 'B' ? { view: 'edit', edit: [er('domain', 'D-1')] } : { view: 'new', edit: [] };
  return { mode: fin, saved: s.tab, urlTab: tabOfParam(tab || null), ids, added, edit: [...s.edit, ...added], bk, picked: null };
}

// [작성 방식, 주소 tab, 행, 기대 탭, 기대 찾기 종류(null = 바꾸지 않음)]
const TABLE: ReadonlyArray<[ModeP, TabP, RowsP, GridKind, string | null]> = [
  // 신규 작성 — 주소 tab 그대로, 없으면 ?ids= 첫 행 종류 · 저장본 탭. 찾기 종류는 바꾸지 않는다(R11)
  ['new', 'class', 'D', 'class', null],
  ['new', 'word', 'D', 'word', null],
  ['new', 'domain', 'D', 'domain', null],
  ['new', '', 'D', 'domain', null],
  ['new', 'class', 'W', 'class', null],
  ['new', 'word', 'W', 'word', null],
  ['new', 'domain', 'W', 'domain', null],
  ['new', '', 'W', 'word', null],
  ['new', 'class', 'N', 'class', null],
  ['new', 'word', 'N', 'word', null],
  ['new', 'domain', 'N', 'domain', null],
  ['new', '', 'N', 'class', null],
  ['new', 'class', 'B', 'class', null],
  ['new', 'word', 'B', 'word', null],
  ['new', 'domain', 'B', 'domain', null],
  ['new', '', 'B', 'class', null],
  // 고치기 — 도메인분류면 첫 고칠 행 종류, 없으면 단어 · 찾기 종류 = 탭
  ['edit', 'class', 'D', 'domain', 'domain'],
  ['edit', 'word', 'D', 'word', 'word'],
  ['edit', 'domain', 'D', 'domain', 'domain'],
  ['edit', '', 'D', 'domain', 'domain'],
  ['edit', 'class', 'W', 'word', 'word'],
  ['edit', 'word', 'W', 'word', 'word'],
  ['edit', 'domain', 'W', 'domain', 'domain'],
  ['edit', '', 'W', 'word', 'word'],
  ['edit', 'class', 'N', 'word', 'word'],
  ['edit', 'word', 'N', 'word', 'word'],
  ['edit', 'domain', 'N', 'domain', 'domain'],
  ['edit', '', 'N', 'word', 'word'],
  ['edit', 'class', 'B', 'word', 'word'],
  ['edit', 'word', 'B', 'word', 'word'],
  ['edit', 'domain', 'B', 'domain', 'domain'],
  ['edit', '', 'B', 'word', 'word'],
  // 바구니 열기 — 빈 바구니(추가 보기)는 신규 작성과 같은 탭 규칙 · 변경 보기는 고치기 표 규칙(첫 변경 행 = 도메인)
  ['basket', 'class', 'D', 'class', null],
  ['basket', 'word', 'D', 'word', null],
  ['basket', 'domain', 'D', 'domain', null],
  ['basket', '', 'D', 'domain', null],
  ['basket', 'class', 'W', 'class', null],
  ['basket', 'word', 'W', 'word', null],
  ['basket', 'domain', 'W', 'domain', null],
  ['basket', '', 'W', 'word', null],
  ['basket', 'class', 'N', 'class', null],
  ['basket', 'word', 'N', 'word', null],
  ['basket', 'domain', 'N', 'domain', null],
  ['basket', '', 'N', 'class', null],
  ['basket', 'class', 'B', 'domain', 'domain'],
  ['basket', 'word', 'B', 'word', 'word'],
  ['basket', 'domain', 'B', 'domain', 'domain'],
  ['basket', '', 'B', 'word', 'word'],
  // 주소 mode 없음 — ?ids= 가 있으면 고치기, 없으면 저장본 방식(새 저장본 = 신규 작성)
  ['', 'class', 'D', 'domain', 'domain'],
  ['', 'word', 'D', 'word', 'word'],
  ['', 'domain', 'D', 'domain', 'domain'],
  ['', '', 'D', 'domain', 'domain'],
  ['', 'class', 'W', 'word', 'word'],
  ['', 'word', 'W', 'word', 'word'],
  ['', 'domain', 'W', 'domain', 'domain'],
  ['', '', 'W', 'word', 'word'],
  ['', 'class', 'N', 'class', null],
  ['', 'word', 'N', 'word', null],
  ['', 'domain', 'N', 'domain', null],
  ['', '', 'N', 'class', null],
  ['', 'class', 'B', 'class', null],
  ['', 'word', 'B', 'word', null],
  ['', 'domain', 'B', 'domain', null],
  ['', '', 'B', 'class', null],
];

describe('[F-1343][F-1325] 첫 탭 규칙 firstTabOf — 작성 방식 × 주소 tab × 행 조합 표(목업 975 ~ 992)', () => {
  it('표는 4 × 4 × 4 = 64 조합을 빠짐없이 적었다', () => {
    expect(new Set(TABLE.map(([m, t, r]) => `${m}|${t}|${r}`)).size).toBe(64);
  });
  it.each(TABLE)('mode=%s tab=%s 행=%s → 탭 %s · 찾기 종류 %s', (mode, tab, rows, wantTab, wantQk) => {
    expect(firstTabOf(inputOf(mode, tab, rows))).toEqual({ tab: wantTab, qk: wantQk });
  });
});

// T-P4-003c 수정 4 — ‘사용자가 고른 탭’ 축(TP4003c-03 · TP4003c-R14). 읽는 사이 고른 탭은 주소 tab · ?ids= 첫 행보다 우선이라
// 기대값은 (작성 방식, 행, 고른 탭)으로 정해지고 주소 tab 4가지 모두에 같다. 고른 탭이 도메인분류인데 바구니 변경 보기면
// 변경 보기에 도메인분류 표가 없으므로 진입 보정(목업 864 · 989)대로 첫 변경 행 종류(도메인 · 바구니 B), 그 밖은 고른 탭 그대로.
// [작성 방식, 행, 고른 탭, 기대 탭, 기대 찾기 종류(null = 바꾸지 않음)]
const PICKED: ReadonlyArray<[ModeP, RowsP, GridKind, GridKind, string | null]> = [
  ['new', 'D', 'word', 'word', null],
  ['new', 'W', 'word', 'word', null],
  ['new', 'N', 'word', 'word', null],
  ['new', 'B', 'word', 'word', null],
  ['new', 'D', 'class', 'class', null],
  ['new', 'W', 'class', 'class', null],
  ['new', 'N', 'class', 'class', null],
  ['new', 'B', 'class', 'class', null],
  ['edit', 'D', 'word', 'word', 'word'],
  ['edit', 'W', 'word', 'word', 'word'],
  ['edit', 'N', 'word', 'word', 'word'],
  ['edit', 'B', 'word', 'word', 'word'],
  ['edit', 'D', 'class', 'class', null],
  ['edit', 'W', 'class', 'class', null],
  ['edit', 'N', 'class', 'class', null],
  ['edit', 'B', 'class', 'class', null],
  ['basket', 'D', 'word', 'word', null],
  ['basket', 'W', 'word', 'word', null],
  ['basket', 'N', 'word', 'word', null],
  ['basket', 'B', 'word', 'word', 'word'],
  ['basket', 'D', 'class', 'class', null],
  ['basket', 'W', 'class', 'class', null],
  ['basket', 'N', 'class', 'class', null],
  ['basket', 'B', 'class', 'domain', 'domain'],
  ['', 'D', 'word', 'word', 'word'],
  ['', 'W', 'word', 'word', 'word'],
  ['', 'N', 'word', 'word', null],
  ['', 'B', 'word', 'word', null],
  ['', 'D', 'class', 'class', null],
  ['', 'W', 'class', 'class', null],
  ['', 'N', 'class', 'class', null],
  ['', 'B', 'class', 'class', null],
];

describe('[TP4003c-R14][TP4003c-03] 첫 탭 규칙 firstTabOf — 사용자가 고른 탭 축(작성 방식 × 행 × 고른 탭 × 주소 tab)', () => {
  it('표는 4 × 4 × 2 = 32 조합을 빠짐없이 적었다(주소 tab 4가지는 각 줄에서 모두 본다 — 128 조합)', () => {
    expect(new Set(PICKED.map(([m, r, p]) => `${m}|${r}|${p}`)).size).toBe(32);
  });
  it.each(PICKED)('mode=%s 행=%s 고른 탭=%s → 탭 %s · 찾기 종류 %s', (mode, rows, picked, wantTab, wantQk) => {
    for (const tab of ['class', 'word', 'domain', ''] as const) {
      expect(firstTabOf({ ...inputOf(mode, tab, rows), picked }), `주소 tab=${tab}`).toEqual({ tab: wantTab, qk: wantQk });
    }
  });
  it('[TP4003c-R14] 단어 변경 행 바구니(?mode=basket&tab=word) · 읽는 사이 도메인분류를 고름 → 첫 변경 행 종류(단어) · 찾기 종류 단어', () => {
    const W = er('word', 'W-1');
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: 'word', ids: false, added: [], edit: [], bk: { view: 'edit', edit: [W] }, picked: 'class' })).toEqual({ tab: 'word', qk: 'word' });
  });
  it('[TP4003c-R14] 변경 보기에 변경 행이 없으면(빈 변경 목록) 도메인분류 대신 단어(목업 864)', () => {
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: null, ids: false, added: [], edit: [], bk: { view: 'edit', edit: [] }, picked: 'class' })).toEqual({ tab: 'word', qk: 'word' });
  });
});

describe('[F-1343] 첫 탭 규칙 firstTabOf — 함께 오는 경우', () => {
  const bkD = { view: 'edit' as const, edit: [er('domain', 'D-1')] };
  it('[TP4003c-R12] ?ids=<용어>&mode=basket&tab=class · 바구니 변경 보기 → 첫 변경 행 종류(도메인) — 고칠 행(용어)이 아니다', () => {
    const T = er('term', 'T-1');
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: 'class', ids: true, added: [T], edit: [T], bk: bkD, picked: null })).toEqual({ tab: 'domain', qk: 'domain' });
  });
  it('?ids=<용어>&mode=basket(주소 tab 없음) · 변경 보기 → ?ids= 첫 행 종류(용어 · 목업 981 뒤 바구니 진입은 도메인분류만 옮긴다)', () => {
    const T = er('term', 'T-1');
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: null, ids: true, added: [T], edit: [T], bk: bkD, picked: null })).toEqual({ tab: 'term', qk: 'term' });
  });
  it('?ids= 가 모두 고칠 수 없으면 저장본의 마지막 고칠 행 종류, 그것도 없고 도메인분류면 단어(목업 981)', () => {
    const C = er('code', 'C-9');
    expect(firstTabOf({ mode: 'edit', saved: 'class', urlTab: null, ids: true, added: [], edit: [er('word'), C], bk: null, picked: null })).toEqual({ tab: 'code', qk: 'code' });
    expect(firstTabOf({ mode: 'new', saved: 'class', urlTab: null, ids: true, added: [], edit: [], bk: null, picked: null })).toEqual({ tab: 'word', qk: null });
  });
  it('바구니를 못 읽었으면(bk 없음) 고치기 표가 아니다 — 주소 탭 그대로', () => {
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: 'class', ids: false, added: [], edit: [], bk: null, picked: null })).toEqual({ tab: 'class', qk: null });
  });
  it('[TP4003c-03] 읽는 사이 사용자가 탭을 골랐으면 그 탭을 둔다 — 고치기 표면 찾기 종류만 그 탭으로', () => {
    expect(firstTabOf({ mode: 'basket', saved: 'class', urlTab: 'class', ids: false, added: [], edit: [], bk: bkD, picked: 'word' })).toEqual({ tab: 'word', qk: 'word' });
    expect(firstTabOf({ mode: 'new', saved: 'class', urlTab: 'class', ids: true, added: [er('domain')], edit: [er('domain')], bk: null, picked: 'term' })).toEqual({ tab: 'term', qk: null });
    expect(firstTabOf({ mode: 'edit', saved: 'class', urlTab: null, ids: true, added: [er('domain')], edit: [er('domain')], bk: null, picked: 'class' })).toEqual({ tab: 'class', qk: null });
  });
});
