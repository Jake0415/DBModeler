// 검수 기준 화면의 순수 규칙(T-P3-304)
import { describe, expect, it } from 'vitest';
import { defaultPolicyBody } from '@neodb/domain';
import { policyChanges } from '@neodb/rules';
import * as R from '../../src/pages/rules/rulesView';
import { bodyWith } from './server';

describe('값 검사', () => {
  const b = defaultPolicyBody();
  it('[BH-rules-020] 허용 문자 · 특수문자 · 길이 · 숫자 시작 · 반복 · 예약어를 위반 수준으로', () => {
    const t = (k: 'word' | 'term' | 'entity', f: string, v: string, body = b) => R.tryResult(k, f, v, { ver: 4, body });
    expect(t('word', 'abbr', 'CUST')).toEqual({ cls: 'ok', text: '통과' });
    expect(t('word', 'abbr', '  ')).toEqual({ cls: 'ok', text: '—' });
    for (const v of ['custno', 'TOOLONGNAME', '1ST', 'A_B']) expect(t('word', 'abbr', v)).toMatchObject({ cls: 'no', text: expect.stringMatching(/^차단 · /) });
    expect(t('word', 'abbr', 'custno').text).not.toContain('검수 기준 v');
    for (const v of ['A__B', 'TABLE']) expect(t('term', 'abbr', v).cls).toBe('no');
    expect(t('word', 'abbr', 'cust', bodyWith((x) => (x.fields.word.abbr.lvl = 'warn'))).text).toMatch(/^경고 · /);
    expect(t('word', 'abbr', 'cust', bodyWith((x) => (x.fields.word.abbr.lvl = 'off'))).text).toBe('미적용');
    // 모델 이름 규칙도 같은 판정
    expect(t('entity', 'phys', '고객').cls).toBe('no');
    expect(t('entity', 'phys', 'CUST_M').cls).toBe('ok');
  });
});

describe('특수문자 직접 입력', () => {
  it('전각 → 반각, 문자 · 숫자 제외, 이미 있는 것 제외', () => {
    expect(R.addSymbols(['_'], '＃a1 _')).toEqual({ special: ['_', '#'], added: ['#'], notes: ['전각 문자를 반각으로 바꿨습니다', '문자 · 숫자(a 1)는 제외했습니다 — 허용 문자에서 선택하세요'] });
    expect(R.addSymbols(['_'], '_')).toEqual({ special: ['_'], added: [], notes: [] });
  });
});

describe('본문 정리 · 이어 붙이기', () => {
  it('분류어 빈 줄은 빼고 보낸다 — 한 칸만 빈 줄은 남겨 잘못으로 알린다', () => {
    const b = bodyWith((x) => x.model.entitySuffix.push({ w: '', a: '' }));
    expect(policyChanges(defaultPolicyBody(), R.cleanBody(b))).toEqual([]);
    expect(R.bodyError(R.cleanBody(b))).toBeNull();
    expect(R.bodyError(R.cleanBody(bodyWith((x) => x.model.entitySuffix.push({ w: '집계', a: '' }))))).toBe('분류어와 테이블 접미어를 모두 입력하고 같은 분류어는 한 번만 쓰세요');
    expect(R.bodyError(bodyWith((x) => (x.fields.word.abbr.max = 0)))).toContain('fields.word.abbr.max');
  });
  it('내가 고친 칸만 새 기준 위에 얹는다', () => {
    const base = defaultPolicyBody();
    const mine = bodyWith((x) => {
      x.fields.word.abbr.max = 8;
      x.naming.sep = '';
    });
    const next = bodyWith((x) => {
      x.fields.word.abbr.max = 7;
      x.fields.word.abbr.lvl = 'warn';
      x.dbms = 'postgresql';
    });
    const out = R.rebase(base, mine, next);
    expect(out.fields.word.abbr).toMatchObject({ max: 8, lvl: 'warn' });
    expect(out.naming.sep).toBe('');
    expect(out.dbms).toBe('postgresql');
    expect(R.bothChanged(base, mine, next)).toEqual(['단어 · 단어 영문약어명']);
    expect(base).toEqual(defaultPolicyBody());
  });
  it('분류어는 행별로 — 다른 사람이 고치거나 더하거나 지운 행을 되돌리지 않는다', () => {
    const base = defaultPolicyBody();
    const sfx = (fn: (rows: Array<{ w: string; a: string }>) => Array<{ w: string; a: string }>) => bodyWith((x) => (x.model.entitySuffix = fn(x.model.entitySuffix)));
    const mine = sfx((r) => [...r.map((x) => (x.w === '기본' ? { w: '기본', a: 'B' } : x)), { w: '집계', a: 'S' }]);
    const next = sfx((r) => [...r.filter((x) => x.w !== '관계').map((x) => (x.w === '이력' ? { w: '이력', a: 'HS' } : x)), { w: '로그', a: 'L' }]);
    expect(R.rebase(base, mine, next).model.entitySuffix).toEqual([
      { w: '기본', a: 'B' }, { w: '내역', a: 'D' }, { w: '이력', a: 'HS' }, { w: '정보', a: 'I' }, { w: '로그', a: 'L' }, { w: '집계', a: 'S' },
    ]);
    expect(R.bothChanged(base, mine, next)).toEqual([]);
    // 같은 행을 둘 다 바꿈 — 내 값을 남기고 그 행을 알린다
    const other = sfx((r) => r.map((x) => (x.w === '기본' ? { w: '기본', a: 'Z' } : x)));
    expect(R.rebase(base, mine, other).model.entitySuffix[0]).toEqual({ w: '기본', a: 'B' });
    expect(R.bothChanged(base, mine, other)).toEqual(['엔터티 분류어 ‘기본’']);
    // 내가 지운 행을 남이 고침 · 남이 지운 행을 내가 고침
    const gone = sfx((r) => r.filter((x) => x.w !== '기본'));
    expect(R.rebase(base, gone, other).model.entitySuffix.map((x) => x.w)).not.toContain('기본');
    expect(R.bothChanged(base, gone, other)).toEqual(['엔터티 분류어 ‘기본’']);
    expect(R.rebase(base, mine, gone).model.entitySuffix).toContainEqual({ w: '기본', a: 'B' });
    expect(R.bothChanged(base, mine, gone)).toEqual(['엔터티 분류어 ‘기본’']);
    // 둘이 똑같이 바꿨으면 충돌이 아니다 · 덜 쓴 줄은 남는다
    expect(R.bothChanged(base, mine, mine)).toEqual([]);
    expect(R.rebase(base, sfx((r) => [...r, { w: '', a: '' }]), next).model.entitySuffix.at(-1)).toEqual({ w: '', a: '' });
  });
  it('허용 문자 · 특수문자도 내가 켜고 끈 것만', () => {
    const base = defaultPolicyBody();
    const mine = bodyWith((x) => {
      x.fields.term.abbr.special = ['_', '#'];
      x.fields.word.abbr.chars = ['upper'];
    });
    const next = bodyWith((x) => {
      x.fields.term.abbr.special = ['_', '-'];
      x.fields.word.abbr.chars = ['upper', 'lower', 'digit'];
    });
    const out = R.rebase(base, mine, next);
    expect(out.fields.term.abbr.special).toEqual(['_', '-', '#']);
    expect(out.fields.word.abbr.chars).toEqual(['upper', 'lower']);
    expect(R.bothChanged(base, mine, next)).toEqual([]);
  });
  it('기본값에서 저장한 적이 없으면 시각 · 변경자 대신', () => {
    expect(R.whenText({ at: null, by: null })).toBe('적용 — · 공통표준 기본값');
    expect(R.whenText({ at: '2026-12-01T00:30:00Z', by: { id: 'x', name: '이데이터' } })).toMatch(/^적용 2026-\d\d-\d\d \d\d:\d\d · 이데이터$/);
  });
});
