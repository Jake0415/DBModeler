import { describe, expect, it } from 'vitest';
import type { SystemColumnDef } from '@neodb/domain';
import { AppError } from '../../src/common/errors.js';
import { planRestore, removedFrom, syscolWriteGate } from '../../src/catalog/system-columns.js';

// T-P5-407 F-1690 — 시스템 컬럼 빼기 [되돌리기]: 빼기 감사 기록(before.removed · before.cols)에서 원래 값 · 원래 위치를 읽어 되살린다
const code = (f: () => unknown): string | null => {
  try { f(); return null; } catch (e) {
    if (!(e instanceof AppError)) return String(e);
    const r = e.getResponse() as { code: string; field?: string };
    return `${e.getStatus()} ${r.code}${r.field ? ` ${r.field}` : ''}`;
  }
};
const C = (name: string, termId: string | null = `T-${name}`): SystemColumnDef => ({ termId, term: `용어${name}`, name, type: 'VARCHAR2(20)', req: false });
const SET = [C('REG_DT', null), C('REG_ID', null), C('UPD_DT', null), C('UPD_ID', null)];

describe('빼기 감사 → 되살릴 행', () => {
  it('[BH-settings-161] removedFrom — 원래 값(옛 기본 줄 termId null 그대로) · 원래 위치(뺄 때 순번), 모양이 틀린 기록은 null', () => {
    const before = { cols: ['REG_DT', 'REG_ID', 'UPD_DT', 'UPD_ID'], removed: { ...SET[1]! } };
    expect(removedFrom(before, 'reg_id')).toEqual({ col: SET[1], at: 1 });
    expect(removedFrom(before, 'UPD_DT')).toBeNull(); // 다른 컬럼을 뺀 기록
    expect(removedFrom({ cols: ['A'], removed: { name: 'A' } }, 'A')).toBeNull(); // 칸이 빠진 기록
    expect(removedFrom(null, 'A')).toBeNull();
    // 순번이 기록에 없으면(옛 기록) 끝
    expect(removedFrom({ cols: [], removed: { ...SET[0]! } }, 'REG_DT')).toEqual({ col: SET[0], at: Number.MAX_SAFE_INTEGER });
  });
});

describe('되살리기 계획', () => {
  it('[BH-settings-161] 원래 자리로 — 그 뒤 다른 행이 빠져 더 짧으면 끝, 같은 컬럼명이 이미 있으면 쓰지 않음(무변경 먼저)', () => {
    const now = SET.filter((c) => c.name !== 'REG_ID');
    const p = planRestore(now, { col: SET[1]!, at: 1 }, []);
    expect(p).toMatchObject({ write: true, col: SET[1] });
    expect(p.write && p.next.map((c) => c.name)).toEqual(['REG_DT', 'REG_ID', 'UPD_DT', 'UPD_ID']);
    expect(p.write && p.next[1]).toEqual(SET[1]); // termId null 그대로
    const short = planRestore([C('REG_DT', null)], { col: SET[3]!, at: 3 }, []);
    expect(short.write && short.next.map((c) => c.name)).toEqual(['REG_DT', 'UPD_ID']);
    expect(planRestore(SET, { col: { ...SET[1]!, name: 'reg_id' }, at: 1 }, [])).toEqual({ write: false });
    // 무변경이면 옛 rev여도 200(F-1658과 같은 순서)
    expect(code(() => syscolWriteGate(planRestore(SET, { col: SET[1]!, at: 1 }, []), 5, 4))).toBeNull();
    expect(code(() => syscolWriteGate(planRestore(now, { col: SET[1]!, at: 1 }, []), 5, 4))).toBe('409 CONFLICT_STALE_REVISION');
  });

  it('[BH-settings-161] 되살린 세트가 규칙에 어긋나면(30줄 넘음) 400 field cols', () => {
    const full = Array.from({ length: 30 }, (_, i) => C(`COL_${i}`));
    expect(code(() => syscolWriteGate(planRestore(full, { col: C('X_COL'), at: 0 }, []), 1, 1))).toBe('400 VALIDATION_FORMAT cols');
  });
});
