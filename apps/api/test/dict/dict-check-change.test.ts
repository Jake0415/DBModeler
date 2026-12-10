import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type CheckItem } from '@neodb/domain';
import { checkDecomps, COMMON_LOCKED_MSG, finalItems, runChecks, toCheckItem, type CheckEnv } from '../../src/dict/dict-check.ctx.js';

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

describe('[TP3112-04] 묶음 색인으로 좁혀도 서버 판정(runChecks)이 그대로다', () => {
  it('[TP3112-04] 같은 묶음에서 이름을 바꾼 단어 — 옛 이름은 분해에서 빠져 그 이름을 쓰는 용어가 미등록 단어로 막힌다', () => {
    const dict = [W('W-1', '고객', 'CUST'), W('W-2', '번호', 'NO'), { id: 'D-1', kind: 'domain' as const, name: '번호V10', abbr: '', ver: 1, status: 'active' as const }];
    const term = toCheckItem({ key: 't', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V10' });
    const ren = toCheckItem({ key: 'w', kind: 'word', op: 'change', itemId: 'W-1', name: '고객', abbr: 'CUST', after: { name: '수요자' } });
    const e = env(dict, [['word:W-1', { kind: 'word', id: 'W-1', name: '고객', abbr: 'CUST' }]]);
    const msg = '미등록 단어: 고객 — 단어를 같이 작성하세요';
    const of = (items: Parameters<typeof runChecks>[0]) => runChecks(items, e).find((x) => x.key === 't')!.problems.map((p) => p.msg);
    expect(of([term])).not.toContain(msg);
    expect(of([ren, term])).toContain(msg);
    expect(of([term, ren])).toContain(msg);
  });

  it('[TP3112-04] 열람할 수 없는 같은 이름 신청 — 번호 없는 문구, 볼 수 있으면 번호 · 다른 종류의 같은 이름 문서 번호는 새지 않는다', () => {
    const item = toCheckItem({ key: 'w', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' });
    const open = (doc: string | null) => [{ doc: 'REQ-2026-0009', item: { kind: 'term' as const, name: '고객' } }, { doc, item: { kind: 'word' as const, op: 'add' as const, name: '고객', abbr: 'CST' } }];
    const run = (doc: string | null) => blocks(runChecks([item], { ...env([]), ctx: { ...env([]).ctx, open: open(doc) } }))[0];
    expect(run(null)).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']);
    expect(run('REQ-2026-0001')).toEqual(['REQ-2026-0001에서 같은 이름을 신청 중']);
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

describe('[T-P3-008] 적용 범위(다섯 종류) · 신청 값 형식 — 신청 검사 = 반영과 같은 함수(finalDictScope · dictScopeProblems · dictAfterProblems)', () => {
  const origW: CheckItem = { kind: 'word', id: 'W-1', name: '단어', abbr: 'WD', codeScope: 'system', sys: 'ERP' };
  const chg = (after: Record<string, unknown>, kind: 'word' | 'code' = 'word', id = 'W-1') => toCheckItem({ key: 'c', kind, op: 'change', itemId: id, name: '단어', abbr: 'WD', after });
  const run = (it: ReturnType<typeof toCheckItem>, orig: CheckItem = origW, sysName?: Record<string, string>) =>
    blocks(runChecks([it], { ...env([W('W-1', '단어', 'WD')], [[`${orig.kind}:${orig.id}`, orig]]), ctx: { dict: [W('W-1', '단어', 'WD')], open: [], policy: defaultCheckPolicy(), ...(sysName ? { sysName } : {}) } }))[0]!;

  it('[TP3007-01] 시스템 전용 단어의 대상만 명시적으로 비우면(null · 빈 값) 신청에서 막는다 — 대상 생략은 원본 유지(통과)', () => {
    expect(chg({ targetSystem: null }).sys).toBe('');
    expect(run(chg({ targetSystem: null }))).toContain('시스템 전용인데 대상 시스템이 없음');
    expect(run(chg({ targetSystem: '  ' }))).toContain('시스템 전용인데 대상 시스템이 없음');
    expect(run(chg({ description: '설명만' }))).toEqual([]);
    expect(run(chg({ scope: 'system' }))).toEqual([]);
  });

  it('[F-952 · F-414] common으로 바꾸며 대상 생략 = 대상 없음(통과) · common + 대상 = 막음 · 신규 scope 비우고 대상만 = 막음', () => {
    expect(run(chg({ scope: 'common' }))).toEqual([]);
    expect(run(chg({ scope: 'common', targetSystem: 'ERP' }))).toContain('기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요');
    const add = toCheckItem({ key: 'a', kind: 'term', op: 'add', name: '새용어', abbr: 'NEW', after: { targetSystem: 'ERP' } });
    expect(blocks(runChecks([add], env([])))[0]).toContain('기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요');
  });

  it('[F-414] 모르는 대상 시스템은 막는다(검사 문맥 sysName — 지운 시스템 제외)', () => {
    expect(run(chg({ targetSystem: 'NOPE' }), origW, { ERP: 'ERP 시스템' })).toContain("대상 시스템 'NOPE'이 없음");
    expect(run(chg({ targetSystem: 'ERP' }), origW, { ERP: 'ERP 시스템' })).toEqual([]);
  });

  it('[F-398] 도메인 그룹 · 분류 id(groupId · classId)가 사전에 없으면 막는다(검사 문맥 refs — 있는 id만)', () => {
    const d = toCheckItem({ key: 'd', kind: 'domain', op: 'add', name: '번호V10', abbr: '', after: { dataType: 'VARCHAR', groupId: 'G-X', classId: 'C-1' } });
    expect(d.refIds).toEqual({ groupId: 'G-X', classId: 'C-1' });
    const e: CheckEnv = { ...env([]), refs: { groupIds: new Set(['G-1']), classIds: new Set(['C-1']) } };
    const msgs = blocks(runChecks([d], e))[0]!;
    expect(msgs).toContain("도메인 그룹 'G-X'이 없음");
    expect(msgs.some((m) => m.includes('도메인분류'))).toBe(false);
  });

  it('[F-409] 미리 검사도 바뀐 칸(chg)을 주면 원본 대비 새 위반만 — 분류(class)도 원본으로', () => {
    const origK: CheckItem = { kind: 'class', id: 'K-1', name: '번호', group: 'G-1', fw: '번호' };
    const k = { key: 'k', kind: 'class' as const, op: 'change' as const, id: 'K-1', name: '번호', group: 'G-2', chg: ['group'] };
    const e: CheckEnv = { ctx: { dict: [], open: [], policy: defaultCheckPolicy(), classes: [{ name: '번호', fw: '번호', group: 'G-1', active: true }], groups: [{ id: 'G-1', name: '그룹1', active: true }, { id: 'G-2', name: '그룹2', active: true }] }, common: new Set(), orig: new Map([['class:K-1', origK]]) };
    // 같은 이름 분류(자기 자신)는 원본에도 있던 막음이라 그룹만 바꾸는 변경을 막지 않는다
    expect(blocks(runChecks([k], e))).toEqual([[]]);
    // 바뀐 칸 정보가 없으면 전체 검사(같은 이름의 분류가 있음)
    expect(blocks(runChecks([{ ...k, chg: undefined }], e))[0]).toContain('같은 이름의 분류가 있음');
  });
});

describe('[TP3008-02] 분해 결과(checkDecomps)는 검사와 같은 최종 행(finalItems) · 같은 묶음', () => {
  it('[TP3008-02] 같은 묶음에서 단어 이름만 바꾸고 약어를 생략 — 원본 약어로 분해 · 원본 없으면 요청 행 그대로', () => {
    const origW: CheckItem = { kind: 'word', id: 'W-9', name: '옛구성', abbr: 'RNWD' };
    const e = env([W('W-9', '옛구성', 'RNWD'), W('W-2', '번호', 'NO')], [['word:W-9', origW]]);
    const w: CheckItem = { key: 'w', kind: 'word', op: 'change', id: 'W-9', name: '새구성', chg: ['name'] };
    const t: CheckItem = { key: 't', kind: 'term', op: 'add', name: '새구성번호', abbr: 'RNWD_NO' };
    expect(finalItems([w, t], e)[0]).toMatchObject({ name: '새구성', abbr: 'RNWD' });
    const d = checkDecomps([w, t], e);
    expect(d[0]).toBeNull();
    expect(d[1]).toMatchObject({ abbr: 'RNWD_NO', unknown: [] });
    // 원본이 없으면(바뀐 칸 없음) 요청 행 그대로 — 약어 없는 단어는 분해에 쓰지 못한다
    expect(checkDecomps([{ ...w, chg: undefined }, t], e)[1]).toMatchObject({ abbr: '?_NO', unknown: ['새구성'] });
  });
});
