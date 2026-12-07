import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type CheckItem } from '@neodb/domain';
import { COMMON_LOCKED_MSG, runChecks, toCheckItem, type CheckEnv } from '../../src/dict/dict-check.ctx.js';

// T-P2-203b 수정 1 단위 — 신청 검사 · 반영 재검사가 같이 쓰는 판정 조립(dict-check.ctx runChecks)
// 목업 app.js 1315 ~ 1338줄: 사용 중지 · 삭제는 이름 · 약어 규칙을 보지 않고, 변경은 원본과 최종값을 비교해 바뀐 칸 · 연동 칸에서 새로 생긴 위반만 막는다

const W = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' });
const env = (dict: CheckDictEntry[], orig: Array<[string, CheckItem]> = [], common: string[] = []): CheckEnv => ({
  ctx: { dict, open: [], policy: defaultCheckPolicy() }, common: new Set(common), orig: new Map(orig),
});
const blocks = (r: ReturnType<typeof runChecks>) => r.map((x) => x.problems.filter((p) => p.lvl === 'block').map((p) => p.msg));

describe('[TP2203b-01] 사용 중지 · 삭제는 이름 · 약어 중복 규칙을 보지 않는다', () => {
  it('[TP2203b-01] 같은 이름 도메인이 있어도 사용 중지 · 삭제 신청은 막지 않는다 · 공통 표준 제한은 그대로', () => {
    const dict: CheckDictEntry[] = [{ id: 'D-1', kind: 'domain', name: '시험C41', abbr: '', ver: 1, status: 'active' }, { id: 'D-2', kind: 'domain', name: '시험C41', abbr: '', ver: 1, status: 'active' }];
    const retire = toCheckItem({ key: 'r', kind: 'domain', op: 'retire', itemId: 'D-2', name: '시험C41' });
    const del = toCheckItem({ key: 'd', kind: 'word', op: 'delete', itemId: 'W-9', name: '잘못_된', abbr: 'BAD_X' });
    expect(blocks(runChecks([retire, del], env(dict)))).toEqual([[], []]);
    expect(blocks(runChecks([retire], env(dict, [], ['domain:D-2'])))).toEqual([[COMMON_LOCKED_MSG]]);
  });
});

describe('[TP2203b-02] 변경은 원본 대비 바뀐 칸 · 연동 칸의 새 위반만 막는다', () => {
  const origW: CheckItem = { kind: 'word', id: 'W-1', name: '옛단어', abbr: 'BAD_AB', desc: '옛 설명' };

  it('[TP2203b-02] 기준에 안 맞는 기존 약어(밑줄)를 둔 채 설명만 바꾸면 통과', () => {
    const c = toCheckItem({ key: 'c', kind: 'word', op: 'change', itemId: 'W-1', name: '옛단어', abbr: 'BAD_AB', after: { description: '새 설명' } });
    expect(c.chg).toEqual(['description']);
    expect(blocks(runChecks([c], env([W('W-1', '옛단어', 'BAD_AB')], [['word:W-1', origW]])))).toEqual([[]]);
  });

  it('[TP2203b-02] 이름을 기준 밖(전각)으로 바꾸면 막는다 — 이름에 끌려가는 약어 칸도 본다', () => {
    const c = toCheckItem({ key: 'c', kind: 'word', op: 'change', itemId: 'W-1', name: '옛단어', abbr: 'BAD_AB', after: { name: 'Ｒ２단어' } });
    const msgs = blocks(runChecks([c], env([W('W-1', '옛단어', 'BAD_AB')], [['word:W-1', origW]])))[0]!;
    expect(msgs).toEqual(expect.arrayContaining([expect.stringContaining('단어명에 허용되지 않은 문자')]));
    // 원본이 이미 어긴 약어 규칙(밑줄)은 이번 변경 탓이 아니다
    expect(msgs.some((m) => m.includes('영문약어명에 허용되지 않은 문자'))).toBe(false);
  });

  it('[TP2203b-02] 용어 설명만 바꾸면(도메인 그대로) 도메인 누락으로 막지 않는다 — 원본 도메인이 최종값', () => {
    const origT: CheckItem = { kind: 'term', id: 'T-1', name: '고객번호', abbr: 'CUST_NO', dom: '번호V10', desc: '' };
    const c = toCheckItem({ key: 't', kind: 'term', op: 'change', itemId: 'T-1', name: '고객번호', abbr: 'CUST_NO', after: { description: '고객 식별 번호' } });
    const dict = [W('W-1', '고객', 'CUST'), W('W-2', '번호', 'NO'), { id: 'D-1', kind: 'domain' as const, name: '번호V10', abbr: '', ver: 1, status: 'active' as const }];
    const r = runChecks([c], env(dict, [['term:T-1', origT]]));
    expect(r[0]!.problems.filter((p) => p.f === 'dom')).toEqual([]);
    expect(blocks(r)).toEqual([[]]);
  });

  it('[TP2203b-02] 원본이 없거나(미리 검사 입력) 바뀐 칸 정보가 없으면 지금처럼 전체를 검사한다', () => {
    const item: CheckItem = { key: 'p', kind: 'word', op: 'change', id: 'W-1', name: '옛단어', abbr: 'BAD_AB' };
    expect(blocks(runChecks([item], env([W('W-1', '옛단어', 'BAD_AB')], [['word:W-1', origW]])))[0]).toEqual(expect.arrayContaining([expect.stringContaining('영문약어명에 허용되지 않은 문자')]));
  });
});

describe('[TP2203b-04] 코드값은 저장과 같은 정규화 값(앞뒤 공백 정리)으로 검사', () => {
  it('[TP2203b-04] 앞뒤 공백이 붙은 코드값 → 정리된 값으로 도메인 길이 판정(막지 않음)', () => {
    const c = toCheckItem({ key: 'c', kind: 'code', op: 'add', name: '상태코드', abbr: 'STAT_CD', dom: '시험C2', after: { values: [{ value: ' 01 ', meaning: ' 접수 ' }] } });
    expect(c.vals).toEqual([{ v: '01', nm: '접수' }]);
    expect(runChecks([c], env([])).flatMap((x) => x.problems).filter((p) => p.f === 'vals' && p.lvl === 'block')).toEqual([]);
  });
});

describe('[T-P2-203b 수정 2] 재리뷰 1 회귀', () => {
  it('[TP2203b-R1-01] 이미 동명이 있는 단어를 또 다른 동명으로 바꾸면 새 이름 충돌을 막는다(원본 충돌과 문구 모양이 같아도)', () => {
    const origW: CheckItem = { kind: 'word', id: 'W-1', name: '옛이름', abbr: 'OLDA' };
    const dict = [W('W-1', '옛이름', 'OLDA'), W('W-2', '옛이름', 'OLDB'), W('W-3', '새이름', 'NEWC')];
    const c = toCheckItem({ key: 'c', kind: 'word', op: 'change', itemId: 'W-1', name: '옛이름', abbr: 'OLDA', after: { name: '새이름' } });
    expect(blocks(runChecks([c], env(dict, [['word:W-1', origW]])))[0]).toEqual(expect.arrayContaining(['같은 이름이 사전에 있음(W-3) — 변경으로']));
    // 이름을 바꾸지 않는 변경은 원본에 있던 동명 충돌을 탓하지 않는다
    const d = toCheckItem({ key: 'd', kind: 'word', op: 'change', itemId: 'W-1', name: '옛이름', abbr: 'OLDA', after: { description: '설명' } });
    expect(blocks(runChecks([d], env(dict, [['word:W-1', origW]])))).toEqual([[]]);
  });

  it('[TP2203b-R1-02] 활성 코드값이 있는 코드(원본 vals)를 빈 목록으로 바꾸면 막는다', () => {
    const origC: CheckItem = { kind: 'code', id: 'C-1', name: '값코드', abbr: 'VAL_CD', vals: [{ v: '1', nm: '하나' }] };
    const c = toCheckItem({ key: 'c', kind: 'code', op: 'change', itemId: 'C-1', name: '값코드', abbr: 'VAL_CD', after: { values: [] } });
    expect(blocks(runChecks([c], env([], [['code:C-1', origC]])))[0]).toContain('코드값이 없음');
  });

  it('[TP2203b-R1-03] 기존 system 코드에 빈 scope + targetSystem null → 반영과 같은 최종값(범위 = 원본 system, 대상 없음)으로 막는다', () => {
    const origC: CheckItem = { kind: 'code', id: 'C-2', name: '범위코드', abbr: 'SCP_CD', codeScope: 'system', sys: 'ERP', vals: [{ v: '1', nm: '하나' }] };
    const c = toCheckItem({ key: 'c', kind: 'code', op: 'change', itemId: 'C-2', name: '범위코드', abbr: 'SCP_CD', after: { scope: '', targetSystem: null } });
    expect(blocks(runChecks([c], env([], [['code:C-2', origC]])))[0]).toContain('시스템 코드인데 대상 시스템이 없음');
    // 빈 scope만(대상 시스템 그대로) → 원본 범위 · 원본 대상 시스템 → 통과
    const ok = toCheckItem({ key: 'k', kind: 'code', op: 'change', itemId: 'C-2', name: '범위코드', abbr: 'SCP_CD', after: { scope: '  ' } });
    expect(blocks(runChecks([ok], env([], [['code:C-2', origC]])))).toEqual([[]]);
  });
});
