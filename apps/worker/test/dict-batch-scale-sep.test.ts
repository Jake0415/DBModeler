import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { DictIndex, pairNameOf, pairWithIndex } from '../src/jobs/dict-batch-judge.js';

// T-P3-302 — 엑셀 도메인 행의 이름(소수점 기호)은 저장된 검수 기준대로, 쉼표로 만든 이미 있는 이름은 그대로 짝짓는다.
const policy = defaultCheckPolicy();
policy.naming = { ...policy.naming, scaleSep: '_' };
const dom = (id: string, name: string): CheckDictEntry => ({ id, kind: 'domain', name, abbr: '', ver: 1, status: 'active' });
const row = { dg: '금액', type: 'N', len: '15', scale: '2' };

describe('[T-P3-302] 엑셀 도메인 이름 — 소수점 기호', () => {
  it('기준이 없으면 쉼표, 밑줄로 바꾸면 밑줄', () => {
    expect(pairNameOf('domain', row)).toBe('금액N15,2');
    expect(pairNameOf('domain', row, policy)).toBe('금액N15_2');
  });

  it('밑줄 기준에서도 — 새 이름 · 쉼표로 만든 옛 이름 모두 그 항목과 짝, 없으면 신규', () => {
    const at = (entries: CheckDictEntry[]) => pairWithIndex(new DictIndex(entries, policy), 'domain', null, row)?.id ?? null;
    expect(at([dom('D-new', '금액N15_2')])).toBe('D-new');
    expect(at([dom('D-old', '금액N15,2')])).toBe('D-old');
    expect(at([dom('D-x', '금액N15')])).toBeNull();
  });
});
