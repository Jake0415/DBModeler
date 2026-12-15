// T-P5-406 시스템 컬럼 세트(PH-R05 · BH-settings-051 · 159 ~ 162) — 화면 판정 · 문구(목업 settings.html 112 ~ 117 · 398 ~ 416)
import { describe, expect, it } from 'vitest';
import { SYSCOL_TEXT } from '@neodb/domain';
import { ADD_TITLE, EXCL_HELP, SYSCOL_EMPTY, SYSCOL_FULL, addWhy, candType, exclKey, exclOf, exclOptions } from '../src/pages/settings/system/sysColsW2';
import { colChanges } from '../src/pages/settings/system/sysLifeRules';
import { SysDrafts } from '../src/pages/settings/system/sysDrafts';

describe('[PH-R05][BH-settings-159] 제외할 테이블 유형 칸', () => {
  it('선택지는 목업 넷(없음 · 외부 · 외부 · 가상 · 외부 · 가상 · 폐기) — 값은 정규화한 저장 값', () => {
    expect(exclOptions('')).toEqual([
      { v: '', label: '없음' },
      { v: 'external', label: '외부' },
      { v: 'external,virtual', label: '외부 · 가상' },
      { v: 'external,virtual,retired', label: '외부 · 가상 · 폐기' },
    ]);
    expect(EXCL_HELP).toContain('유형별 세트는 두지 않습니다(기관 공통 세트 하나)');
  });
  it('프리셋에 없는 저장 값(서버는 부분집합을 받음)은 한 줄 더해 그대로 보인다', () => {
    expect(exclOptions('virtual').at(-1)).toEqual({ v: 'virtual', label: '가상' });
  });
  it('exclKey는 순서 · 겹침 · 모르는 값을 정리한다', () => {
    expect(exclKey(['virtual', 'external', 'external', 'bogus'])).toBe('external,virtual');
    expect(exclKey(undefined)).toBe('');
    expect(exclOf('retired,external')).toEqual(['external', 'retired']);
    expect(exclOf('')).toEqual([]);
  });
  it('빈 세트 문구 · 창 제목(목업 그대로)', () => {
    expect(SYSCOL_EMPTY).toBe('시스템 컬럼이 없습니다 — [용어로 추가]로 사전 표준 용어를 고르세요');
    expect(ADD_TITLE).toBe('시스템 컬럼 추가 — 사전 표준 용어에서 고르기');
  });
});

describe('[BH-settings-051] 추가 창', () => {
  it('고르기 전에는 [추가]를 막는 이유 ‘추가할 용어를 고르세요’, 고르면 없음', () => {
    expect(addWhy(null)).toBe(SYSCOL_TEXT.pick);
    expect(addWhy({ dup: false })).toBeNull();
    expect(addWhy({ dup: true })).toBe('이미 시스템 컬럼에 있습니다');
    expect(candType({ domain: '일시', type: 'DATE' })).toBe('일시 · DATE');
  });
  it('[BH-settings-160] 이미 30개면 고르기 전 · 고른 뒤 모두 [추가]를 막는 이유 — rules syscolsUpdateErrors tooMany(TP5406-04)', () => {
    const col = (i: number) => ({ termId: `t${i}`, term: `용어${i}`, name: `COL_${i}`, type: 'VARCHAR(10)', req: false });
    const full = { cols: Array.from({ length: 30 }, (_, i) => col(i)), excl: [] as string[] };
    const pick = { dup: false, termId: 'tn', term: '새 용어', name: 'NEW_COL', type: 'DATE' };
    expect(addWhy(null, full)).toBe(SYSCOL_FULL);
    expect(addWhy(pick, full)).toBe(SYSCOL_FULL);
    expect(SYSCOL_FULL).toBe('시스템 컬럼은 30개까지입니다 — 다른 컬럼을 빼고 추가하세요');
    const n29 = { cols: full.cols.slice(0, 29), excl: [] as string[] };
    expect(addWhy(pick, n29)).toBeNull();
    expect(addWhy(null, n29)).toBe(SYSCOL_TEXT.pick);
    // 고른 용어가 이미 있으면(dup) ‘이미 있음’
    expect(addWhy({ ...pick, dup: true }, n29)).toBe('이미 시스템 컬럼에 있습니다');
    // 규칙(컬럼명)에 어긋나는 후보 — 서버와 같은 판정으로 막는다
    expect(addWhy({ ...pick, name: 'bad name' }, n29)).toBe('‘bad name’은(는) 시스템 컬럼 규칙(컬럼명 · 타입 · 겹침)에 맞지 않아 더할 수 없습니다');
  });
});

describe('[BH-settings-162] 제외 유형은 저장 바 변경 1건', () => {
  const b = { hideInLogical: true, codeTableRegOnly: true, excl: [] as string[] };
  it('제외 유형만 바뀌면 1건, 두 체크와 함께면 더한다', () => {
    expect(colChanges(b, { hideInLogical: true, codeTableRegOnly: true, excl: 'external' })).toBe(1);
    expect(colChanges(b, { hideInLogical: false, codeTableRegOnly: true, excl: 'external' })).toBe(2);
    expect(colChanges(b, { hideInLogical: true, codeTableRegOnly: true, excl: '' })).toBe(0);
    expect(colChanges(b, { hideInLogical: true, codeTableRegOnly: true })).toBe(0);
  });
  it('초안: 같은 값으로 되돌리면 지우고, 다른 제외 유형은 남긴다', () => {
    const d = new SysDrafts();
    const base = { hideInLogical: true, codeTableRegOnly: true, excl: '' };
    d.editCols(base, { ...base, excl: 'external' });
    expect(d.cols?.excl).toBe('external');
    d.editCols(base, { ...base });
    expect(d.cols).toBeNull();
  });
});
