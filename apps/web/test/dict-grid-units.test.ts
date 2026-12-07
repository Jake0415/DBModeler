// 직접 등록 표 순수 함수(SC-11) — 행 상태 · 붙여넣기 · 정상 행 → 바구니 행(의존 순서) · 바구니 → 표 · 고치기 행
import { describe, expect, it } from 'vitest';
import { blankRow, editChg, editRowOf, isBlank, okRows, pasteInto, rowStates, rowsFromBasket, type GridRow } from '../src/pages/dict-grid/grid';
import { detailOf } from './dictServer';

const row = (v: Record<string, string>): GridRow => ({ rid: Math.random().toString(36), v });

describe('직접 등록 표', () => {
  it('[SC-11][BH-dict-grid-037] 행 상태 — 빈 행 · 정상 · 오류(칸) · 같은 이름 두 번 · 담김', () => {
    const st = rowStates('word', [blankRow('word'), row({ name: '제출', abbr: 'SBMT' }), row({ name: '제출', abbr: 'X' }), row({ name: '일자' }), { ...row({ name: 'a', abbr: 'b' }), sent: true }]);
    expect(st.map((s) => s.s)).toEqual(['blank', 'ok', 'err', 'err', 'sent']);
    expect(st[2]).toEqual({ s: 'err', f: 'name', msg: '‘제출’이(가) 이 표에 두 번 있습니다' });
    expect(st[3]).toEqual({ s: 'err', f: 'abbr', msg: '영문약어명을 입력하세요' });
    expect(isBlank(row({ fmt: 'N', name: ' ' }))).toBe(true);
  });
  it('[SC-11][BH-dict-grid-049][BH-dict-grid-051] 붙여넣기 — 고른 칸부터 오른쪽 · 아래, 모자란 행 추가, 마지막 열 넘침은 버림', () => {
    const r = pasteInto('term', [blankRow('term')], 0, 1, 'A_B\t연월일C8\t설명\t넘침\r\nC_D\t명V100\n\n');
    expect(r.lines).toBe(2);
    expect(r.filled).toBe(5);
    expect(r.rows.map((x) => [x.v.abbr, x.v.dom, x.v.desc])).toEqual([
      ['A_B', '연월일C8', '설명'],
      ['C_D', '명V100', undefined],
    ]);
  });
  it('[SC-11][MD-14][BH-dict-grid-078] 정상 행만 바구니 행으로 — 도메인 탭은 이름을 만든다 · 바구니 키 유지', () => {
    const L = okRows('domain', [row({ group: '코드', cls: '코드', type: 'C', len: '3' }), row({ group: '코드' })]);
    expect(L.map((x) => x.row.name)).toEqual(['코드C3']);
    const k = okRows('word', [{ ...row({ name: '제출', abbr: 'SBMT' }), bkey: 'k9' }]);
    expect(k[0]!.row.key).toBe('k9');
    expect(okRows('entity-term', [row({ name: '산출물기본', abbr: 'DLVRBL_M' })])[0]!.row.kind).toBe('entity-term');
    expect(okRows('term', [row({ name: '제출일자', abbr: 'SBMT_DT', dom: '연월일C8' })])[0]!.row.from).toBe('직접 등록');
  });
  it('[SC-11][BH-dict-grid-081] 바구니 → 표(그 종류의 추가 행만, 도메인은 타입 칸)', () => {
    const rows = rowsFromBasket('domain', [
      { key: 'a', kind: 'domain', op: 'add', name: '코드C3', abbr: '', vals: { group: '코드', cls: '코드', dataType: 'C', len: '3' } },
      { key: 'b', kind: 'word', op: 'add', name: 'x', abbr: 'X' },
      { key: 'c', kind: 'domain', op: 'change', id: 'D', ver: 1, name: 'y', chg: {} },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.v).toMatchObject({ type: 'C', len: '3', group: '코드' });
    expect(rows[0]!.bkey).toBe('a');
  });
  it('[SC-11][MD-15][BH-dict-grid-070] 고치기 행 — 바뀐 칸만', () => {
    const r = editRowOf(detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST' }));
    expect(editChg(r)).toEqual({});
    r.v = { 설명: '바뀐 설명', 단어명: '고객' };
    expect(editChg(r)).toEqual({ 설명: ['고객을 구별하는 번호', '바뀐 설명'] });
  });
});
