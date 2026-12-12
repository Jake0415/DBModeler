import { describe, expect, it } from 'vitest';
import { classifyDictRow } from '@neodb/rules';
import { NO_CODE, isHiddenRow, isIdHidden, shownOnly, shownRows } from '../../src/dict-batch/dict-batch-visible.js';
import type { RowRow } from '../../src/dict-batch/dict-batch.sql.js';

/** C-9 = 못 보는 전용 코드 · ‘전용’ = 못 보는 코드에만 맞는 이름 · ‘같은이름’ = 공개 코드도 있는 이름 */
const H = { ids: ['C-9'], grps: ['전용'] };
const row = (o: Partial<RowRow>): RowRow => ({ n: 1, r: 2, itemId: null, itemVer: 3, grp: null, v: '01', nm: '내 이름', st: 'chg', rule: 'X-ZERO', bad: 'v', why: "엑셀이 '01'를 숫자 1로 바꾼 흔적", old: { nm: '비밀' }, ...o } as RowRow);

describe('[R-28] 저장된 코드값 행의 가림(T-P3-902 수정 3 — 규칙 A)', () => {
  it('[R-28] 저장된 항목이 못 보는 코드면 이름이 무엇이든 가리고, 저장된 항목이 없을 때만 이름이 못 보는 코드에만 맞으면 가린다', () => {
    const cases: Array<[string | null, string | null, boolean]> = [
      ['C-9', '전용', true], ['C-9', '같은이름', true], ['C-9', '공개', true], ['C-9', null, true],
      [null, '전용', true],
      // 저장된 항목이 볼 수 있는 코드면 이름이 못 보는 코드에만 맞아도 가리지 않는다(TP3055 재리뷰 3 신규 02) — 그 판정은 공개 코드로 했고,
      // 이름으로 다시 찾으면 같은 이름의 전용 코드가 있느냐 없느냐로 보이는 행 · 신청 응답(404 · 409)이 갈려 숨긴 코드의 존재가 드러난다
      ['C-1', '전용', false],
      [null, '같은이름', false], ['C-1', '같은이름', false], [null, null, false], ['C-1', '공개', false],
    ];
    for (const [itemId, grp, want] of cases) {
      expect(isHiddenRow(H, { itemId, grp }), `${itemId} · ${grp}`).toBe(want);
      expect(isHiddenRow(null, { itemId, grp })).toBe(false);
      // 신청 판정(선행 검사 · 바뀐 행 · 409 rows)은 저장된 항목 ID로 가린 행만 따로 센다 — 이름으로 가린 행은 동명 전용 코드가 없을 때와 같게(TP3055 재리뷰 4 신규 04)
      expect(isIdHidden(H, { itemId }), `id ${itemId} · ${grp}`).toBe(want && itemId !== null);
      expect(isIdHidden(null, { itemId })).toBe(false);
      // 보여 주기 — 빠짐 행은 없는 행, 나머지는 없는 코드와 같은 모양(올린 사람의 파일 값은 그대로)
      expect(shownRows(H, [row({ itemId, grp, st: 'missing' })]).length).toBe(want ? 0 : 1);
      const [r] = shownRows(H, [row({ itemId, grp })]);
      expect(r).toMatchObject(want ? { st: 'err', ...NO_CODE, itemId: null, itemVer: null, old: null, grp, v: '01', nm: '내 이름' } : { st: 'chg', rule: 'X-ZERO', itemId, old: { nm: '비밀' } });
    }
    expect(shownOnly(null)).toBeUndefined();
  });

  it('[R-28] 가린 행의 판정 = rules가 없는 코드에 내는 판정', () => {
    const j = classifyDictRow({ kind: 'code', n: 1, r: 2, values: { grp: '없는', v: '01', nm: '가' } }, { dict: [], codes: {} } as never);
    expect({ rule: j.rule, bad: j.bad, why: j.why }).toEqual(NO_CODE);
    expect(j.st).toBe('err');
  });
});
