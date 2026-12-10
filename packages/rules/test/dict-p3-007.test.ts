import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type CheckItem } from '@neodb/domain';
import {
  DICT_AFTER_FIELDS,
  DICT_SCOPE_KINDS,
  PG_INT_MAX,
  SEARCH_SPACE_CHARS,
  checkItem,
  checkItems,
  compactSpaces,
  decompSummary,
  dictAfterProblems,
  dictDataTypeOfAb,
  dictLogicalAbOf,
  dictScopeProblems,
  enactRoundNo,
  finalDictScope,
  identProblem,
  isStorableInt,
  parseSearchConditions,
  parseSearchFilters,
  scopeFilterMatches,
  type CheckCtxInput,
} from '@neodb/rules';

/** T-P3-007 사전 계약 보강 — 적용 범위 · 저장 가능 정수 · 식별자 · 검색 조건 · 공백 정규화 · 분해 요약 규칙 */
const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT: CheckDictEntry[] = [W('W-1', '고객', 'CUST'), W('W-2', '번호', 'NO', { isFormat: true }), { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' }];
const CTX: CheckCtxInput = { dict: DICT, classes: [{ name: '번호', fw: '번호', group: 'G-1', active: true }], policy: defaultCheckPolicy() };

describe('적용 범위(F-693 · F-801 · F-414)', () => {
  it('[F-693] 적용 범위 칸을 갖는 종류는 단어 · 도메인 · 용어 · 엔터티 용어 · 코드 다섯', () => {
    expect([...DICT_SCOPE_KINDS]).toEqual(['word', 'domain', 'term', 'entity-term', 'code']);
  });

  it('[F-414] 최종 값 — 신규는 빈 값 → common, 변경은 원본, scope를 common으로 바꾸면 대상 시스템은 비운다', () => {
    expect(finalDictScope({})).toEqual({ scope: 'common', targetSystem: null });
    expect(finalDictScope({ scope: '  ', targetSystem: ' FIN ' })).toEqual({ scope: 'common', targetSystem: 'FIN' });
    expect(finalDictScope({}, { scope: 'system', targetSystem: 'HR' })).toEqual({ scope: 'system', targetSystem: 'HR' });
    expect(finalDictScope({ targetSystem: 'FIN' }, { scope: 'system', targetSystem: 'HR' })).toEqual({ scope: 'system', targetSystem: 'FIN' });
    expect(finalDictScope({ scope: 'common' }, { scope: 'system', targetSystem: 'HR' })).toEqual({ scope: 'common', targetSystem: null });
    expect(finalDictScope({ scope: 'system', targetSystem: null }, { scope: 'system', targetSystem: 'HR' })).toEqual({ scope: 'system', targetSystem: null });
    expect(finalDictScope({ scope: 'weird' })).toEqual({ scope: 'weird', targetSystem: null });
  });

  it('[F-414] 최종 값 판정 — 공통 + 대상 시스템 · 시스템 + 대상 없음 · 모르는 값 · 모르는 시스템은 막음', () => {
    expect(dictScopeProblems({ scope: 'common', targetSystem: null })).toEqual([]);
    expect(dictScopeProblems({ scope: 'system', targetSystem: 'HR' })).toEqual([]);
    expect(dictScopeProblems({ scope: 'common', targetSystem: 'FIN' })).toEqual([{ f: 'scope', lvl: 'block', msg: '기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요' }]);
    expect(dictScopeProblems({ scope: 'system', targetSystem: null })).toEqual([{ f: 'scope', lvl: 'block', msg: '시스템 전용인데 대상 시스템이 없음' }]);
    expect(dictScopeProblems({ scope: 'system', targetSystem: null }, { kind: 'code' })[0]!.msg).toBe('시스템 코드인데 대상 시스템이 없음');
    expect(dictScopeProblems({ scope: 'x', targetSystem: null })[0]!.msg).toBe('적용 범위는 기관 공통(common) · 시스템 전용(system) 중 하나');
    expect(dictScopeProblems({ scope: 'system', targetSystem: 'ZZ' }, { sysName: { HR: '인사' } })[0]!.msg).toBe("대상 시스템 'ZZ'이 없음");
  });

  it('[F-414] 신청 검사(checkItem)도 같은 판정 — 신규 코드에서 scope를 비우고 대상 시스템만 주면 막는다(반영 재검사와 같음)', () => {
    const code: CheckItem = { kind: 'code', name: '성별코드', abbr: 'SEX_CD', dom: '번호V20', vals: [{ v: '1', nm: '남' }], sys: 'FIN' };
    expect(checkItem(code, CTX).filter((p) => p.f === 'scope').map((p) => p.msg)).toEqual(['기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요']);
    expect(checkItem({ ...code, codeScope: 'system' }, CTX).filter((p) => p.f === 'scope')).toEqual([]);
    expect(checkItem({ ...code, codeScope: 'system', sys: undefined }, CTX).filter((p) => p.f === 'scope').map((p) => p.msg)).toEqual(['시스템 코드인데 대상 시스템이 없음']);
    // 변경에서 scope를 주지 않으면 원본을 몰라 판정하지 않는다(반영 쪽이 원본으로 finalDictScope → dictScopeProblems)
    expect(checkItem({ ...code, op: 'change', id: 'C-1' }, CTX).filter((p) => p.f === 'scope')).toEqual([]);
  });

  it('[F-414 · TP3007-01] 변경 신청 — 신청 검사(checkItem + ctx.orig)와 반영 재검사(finalDictScope(after, 원본))가 다섯 종류의 부분 변경에서 같은 결과', () => {
    const base: CheckItem = { kind: 'code', op: 'change', id: 'C-1', name: '성별코드', abbr: 'SEX_CD', dom: '번호V20', vals: [{ v: '1', nm: '남' }] };
    const HR = { scope: 'system' as const, targetSystem: 'HR' };
    const COMMON = { scope: 'common' as const, targetSystem: null };
    // [변경 칸(신청 값) · 원본] — after는 신청에 실린 칸만(반영 쪽 입력과 같은 모양)
    const cases: Array<[Partial<CheckItem>, Record<string, unknown>, typeof HR | typeof COMMON]> = [
      [{ codeScope: 'system' }, { scope: 'system' }, HR], // ① 범위만(기존 system 다시 보냄 · 대상 생략) — 원본 대상 유지 → 통과
      [{ codeScope: 'system' }, { scope: 'system' }, COMMON], // ① 범위만(common → system · 대상 없음) → 막음
      [{ sys: 'FIN' }, { targetSystem: 'FIN' }, HR], // ② 대상만 → 통과
      [{ sys: 'FIN' }, { targetSystem: 'FIN' }, COMMON], // ② 대상만(원본 common) → 막음
      [{ codeScope: 'common', sys: 'FIN' }, { scope: 'common', targetSystem: 'FIN' }, HR], // ③ 둘 다 → 막음
      [{ codeScope: 'system', sys: 'FIN' }, { scope: 'system', targetSystem: 'FIN' }, COMMON], // ③ 둘 다 → 통과
      [{}, {}, HR], // ④ 둘 다 생략 → 원본 그대로 통과
      [{}, {}, COMMON],
      [{ codeScope: 'common' }, { scope: 'common' }, HR], // ⑤ system → common(대상 생략) → 대상 비움, 통과
    ];
    for (const [chg, after, orig] of cases) {
      const viaApply = dictScopeProblems(finalDictScope(after, orig), { kind: 'code' });
      const viaCheck = checkItem({ ...base, ...chg }, { ...CTX, orig }).filter((p) => p.f === 'scope');
      expect(viaCheck, JSON.stringify({ chg, orig })).toEqual(viaApply);
    }
    // 단어도 같은 경로(코드 밖 종류)
    const w: CheckItem = { kind: 'word', op: 'change', id: 'W-9', name: '계좌', abbr: 'ACCT', codeScope: 'system' };
    expect(checkItem(w, { ...CTX, orig: HR }).filter((p) => p.f === 'scope')).toEqual([]);
    // 원본을 모르면(ctx.orig 없음) 수정 전 판정 그대로(TP3007-R1-01) — 항목 값(서버는 원본을 합친 최종값)으로 본다
    expect(checkItem({ ...base, codeScope: 'system' }, CTX).filter((p) => p.f === 'scope').map((p) => p.msg)).toEqual(['시스템 코드인데 대상 시스템이 없음']);
    expect(checkItem({ ...base, codeScope: 'common', sys: 'FIN' }, CTX).filter((p) => p.f === 'scope').length).toBe(1);
  });

  // 명시적 비움 = 빈 문자열 · (JSON 입력의) null — 생략(undefined)과 구분한다
  it.each([['빈 문자열', ''], ['null', null as unknown as string]])('[TP3007-R1-01] 변경 — 원본 없음 · 있음 × 대상 생략 · 명시적 비움(%s) · 값: 원본 없으면 수정 전 판정 유지, 비움은 system에서 늘 막음', (_n, CLR) => {
    const base: CheckItem = { kind: 'code', op: 'change', id: 'C-1', name: '성별코드', abbr: 'SEX_CD', dom: '번호V20', vals: [{ v: '1', nm: '남' }] };
    const HR = { scope: 'system' as const, targetSystem: 'HR' };
    const NO_SYS = ['시스템 코드인데 대상 시스템이 없음'];
    const scopeMsgs = (it: CheckItem, orig?: typeof HR) => checkItem(it, orig ? { ...CTX, orig } : CTX).filter((p) => p.f === 'scope').map((p) => p.msg);
    // 원본 없음(지금 서버 · 클라이언트 — 원본을 합친 최종값을 넘김): 수정 전처럼 codeScope가 있으면 항목 값으로 판정
    expect(scopeMsgs({ ...base, codeScope: 'system' })).toEqual(NO_SYS); // 생략
    expect(scopeMsgs({ ...base, codeScope: 'system', sys: CLR })).toEqual(NO_SYS); // 명시적 비움(통합 시험 approvals-apply 610)
    expect(scopeMsgs({ ...base, codeScope: 'system', sys: 'HR' })).toEqual([]); // 값
    expect(scopeMsgs({ ...base, sys: CLR })).toEqual([]); // 범위를 모르면(원본 없음 · 범위 생략) 판정 안 함 — 수정 전과 같음
    // 원본 있음(system · HR): 생략 = 원본 대상 유지, 명시적 비움 = 막음, 값 = 그 값
    expect(scopeMsgs({ ...base, codeScope: 'system' }, HR)).toEqual([]);
    expect(scopeMsgs({ ...base, codeScope: 'system', sys: CLR }, HR)).toEqual(NO_SYS);
    expect(scopeMsgs({ ...base, sys: CLR }, HR)).toEqual(NO_SYS);
    expect(scopeMsgs({ ...base }, HR)).toEqual([]);
    expect(scopeMsgs({ ...base, sys: 'FIN' }, HR)).toEqual([]);
    // 반영 재검사와 같은 결과(명시적 비움 = after에 targetSystem: null 칸이 있음)
    expect(scopeMsgs({ ...base, sys: CLR }, HR)).toEqual(dictScopeProblems(finalDictScope({ targetSystem: null }, HR), { kind: 'code' }).map((p) => p.msg));
  });

  it('[F-802 · TP3007-02] 삭제 영향 나눔 — work는 작업본의 사용 컬럼 수(같은 영역 두 컬럼 = 2) · review · confirmed는 그대로 받은 수', async () => {
    const { dictUsageSplit } = await import('@neodb/rules');
    const U = (state: 'edit' | 'review' | 'confirmed', areaId: string, itemId: string) => ({ kind: 'attr' as const, state, areaId, itemId });
    expect(dictUsageSplit([U('edit', 'A-1', 'AT-1'), U('edit', 'A-1', 'AT-2')], { review: 0, confirmed: 0 })).toEqual({ work: 2, review: 0, confirmed: 0 });
    expect(dictUsageSplit([U('edit', 'A-1', 'AT-1'), U('edit', 'A-2', 'AT-9'), U('review', 'A-3', 'AT-3'), U('confirmed', 'A-4', 'AT-4')], { review: 1, confirmed: 2 })).toEqual({ work: 2, review: 1, confirmed: 2 });
    expect(dictUsageSplit([], { review: 0, confirmed: 0 })).toEqual({ work: 0, review: 0, confirmed: 0 });
  });

  it('[F-801] 단어 · 용어 · 엔터티 용어 · 도메인도 적용 범위를 검사한다(코드 밖 종류)', () => {
    const w: CheckItem = { kind: 'word', name: '계좌', abbr: 'ACCT', codeScope: 'system' };
    expect(checkItem(w, CTX).filter((p) => p.f === 'scope').map((p) => p.msg)).toEqual(['시스템 전용인데 대상 시스템이 없음']);
    expect(checkItem({ ...w, sys: 'HR' }, CTX).filter((p) => p.f === 'scope')).toEqual([]);
    const t: CheckItem = { kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', sys: 'HR' };
    expect(checkItem(t, CTX).some((p) => p.f === 'scope')).toBe(true);
    expect(checkItem({ kind: 'entity-term', name: '고객', abbr: 'CUST', codeScope: 'system' }, CTX).some((p) => p.f === 'scope')).toBe(true);
  });

  it('[F-305] 필터 적용 범위 — 빈 값 = 전체, 시스템 코드 = 그 시스템 전용 + 기관 공통, only-sys = 시스템 전용만(목업 scopeOk)', () => {
    const c = { scope: 'common' as const, targetSystem: null };
    const hr = { scope: 'system' as const, targetSystem: 'HR' };
    expect([scopeFilterMatches(c, ''), scopeFilterMatches(hr, '')]).toEqual([true, true]);
    expect([scopeFilterMatches(c, 'HR'), scopeFilterMatches(hr, 'HR'), scopeFilterMatches(hr, 'FIN')]).toEqual([true, true, false]);
    expect([scopeFilterMatches(c, 'only-sys'), scopeFilterMatches(hr, 'only-sys')]).toEqual([false, true]);
  });
});

describe('신청 값 칸 — 신청 검사와 반영이 같은 표(F-402 · F-398)', () => {
  it('[F-402] 저장 가능한 정수 = 0 ~ PostgreSQL integer 상한', () => {
    expect(PG_INT_MAX).toBe(2147483647);
    expect([isStorableInt(0), isStorableInt(2147483647), isStorableInt(2147483648), isStorableInt(-1), isStorableInt(1.5), isStorableInt('3')]).toEqual([true, true, false, false, false, false]);
  });

  it('[F-402] 길이 · 소수가 integer 범위를 넘으면 신청 값 칸 오류(반영 전에)', () => {
    expect(dictAfterProblems('domain', { length: 2147483648, scale: 2 })).toEqual([{ field: 'length', reason: '0 ~ 2147483647 정수(또는 null)' }]);
    expect(dictAfterProblems('domain', { length: null, scale: 0 })).toEqual([]);
  });

  it('[F-398] 도메인 그룹 · 분류(groupId · classId)는 반영 칸이다 — 문자열 또는 null', () => {
    expect(DICT_AFTER_FIELDS.domain.groupId).toBe('strN');
    expect(DICT_AFTER_FIELDS.domain.classId).toBe('strN');
    expect(dictAfterProblems('domain', { groupId: 'G-1', classId: null })).toEqual([]);
    expect(dictAfterProblems('domain', { groupId: 3 })).toEqual([{ field: 'groupId', reason: '문자열 또는 null' }]);
  });

  it('[F-801] 적용 범위 · 대상 시스템은 다섯 종류 모두 반영 칸(scope는 빈 값 · null 허용 — 최종 값으로 정규화)', () => {
    for (const k of DICT_SCOPE_KINDS) {
      expect(DICT_AFTER_FIELDS[k].scope, k).toBe('scope');
      expect(DICT_AFTER_FIELDS[k].targetSystem, k).toBe('strN');
    }
    expect(dictAfterProblems('word', { scope: ' system ', targetSystem: 'HR' })).toEqual([]);
    expect(dictAfterProblems('term', { scope: 'global' })).toEqual([{ field: 'scope', reason: "'common' · 'system' · 빈 값 · null" }]);
    expect(dictAfterProblems('code', { structure: 'list' })).toEqual([{ field: 'structure', reason: "'flat' · 'tree'" }]);
  });

  it('[F-398] 논리 타입 약어 ↔ 도메인 데이터 타입 표준 이름(C · V · N · D · T · L · B)', () => {
    expect(['C', 'V', 'N', 'D', 'T', 'L', 'B'].map(dictDataTypeOfAb)).toEqual(['CHAR', 'VARCHAR', 'NUMERIC', 'DATETIME', 'TIMESTAMP', 'CLOB', 'BLOB']);
    expect(dictDataTypeOfAb('XML')).toBeNull();
    expect(['char', 'VARCHAR', 'NUMERIC', 'DATETIME', 'TIMESTAMP', 'CLOB', 'BLOB', 'JSON'].map(dictLogicalAbOf)).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B', null]);
  });
});

describe('식별자(F-415)', () => {
  it('[F-415] 스키마 식별자 — 따옴표 없는 식별자 규칙 · 바이트(글자) 상한 · 예약어를 DDL 판정과 같은 규칙으로', () => {
    expect(identProblem('NEODB_APP', 'Oracle')).toBeNull();
    expect(identProblem('1ABC', 'Oracle')).toBe('ident');
    expect(identProblem('A-B', 'PostgreSQL')).toBe('ident');
    expect(identProblem('', 'MySQL')).toBe('ident');
    expect(identProblem('123', 'MySQL')).toBe('ident');
    expect(identProblem('가'.repeat(11), 'Oracle')).toBe('length'); // 33바이트 > 30
    expect(identProblem('가'.repeat(10), 'Oracle')).toBeNull();
    expect(identProblem('a'.repeat(64), 'PostgreSQL')).toBe('length');
    expect(identProblem('가'.repeat(64), 'MySQL')).toBeNull(); // MySQL은 글자 수
    expect(identProblem('SELECT', 'PostgreSQL')).toBe('reserved');
  });
});

describe('검색 조건(F-766 · F-819 · F-305 · 최근 변경 정렬)', () => {
  it('[F-766] match= 빈 값은 400(생략만 기본값 auto)', () => {
    expect(parseSearchFilters({ match: '' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'match' });
    expect(parseSearchFilters({})).toMatchObject({ ok: true, match: 'auto' });
  });

  it('[F-819] 제정 차수 fcha = 1 이상 정수(목업 chaN) — 틀리면 VALIDATION_FORMAT field fcha', () => {
    expect(parseSearchConditions({ fcha: '8' })).toMatchObject({ ok: true, fcha: 8 });
    for (const v of ['0', '-1', '1.5', 'x', '']) expect(parseSearchConditions({ fcha: v }), v).toMatchObject({ ok: false, field: 'fcha' });
    expect(enactRoundNo('8차(2025.11)')).toBe(8);
    expect(enactRoundNo('12')).toBe(12);
    expect([enactRoundNo('(폐기)'), enactRoundNo(''), enactRoundNo(null)]).toEqual([null, null, null]);
  });

  it('[F-305] 필터 팝오버 칸 — st · dg · fscope · since · flen · fdom · disc · sort 해석과 거절', () => {
    const r = parseSearchConditions({ st: 'pending', dg: 'G-1', fscope: 'only-sys', since: '7', flen: '11-100', fdom: 'n', disc: '1', sort: 'recent' });
    expect(r).toMatchObject({ ok: true, st: 'pending', dg: 'G-1', fscope: 'only-sys', since: 7, flen: { lo: 11, hi: 100 }, fdom: 'n', disc: true, sort: 'recent' });
    expect(parseSearchConditions({})).toMatchObject({ ok: true, st: null, dg: null, fscope: null, fcha: null, since: null, flen: null, fdom: null, disc: false, sort: 'rank' });
    for (const [k, v] of [['st', 'x'], ['since', '14'], ['flen', '10'], ['flen', '9-3'], ['fdom', 'yes'], ['disc', 'true'], ['sort', 'name'], ['fscope', 'a b'], ['dg', 'x'.repeat(65)]] as const)
      expect(parseSearchConditions({ [k]: v }), `${k}=${v}`).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: k });
  });
});

describe('공백 정규화(F-371 · F-400)', () => {
  it('[F-371] 공백 글자 목록은 목업(JS \\s)과 같다 — NBSP · 전각 공백 · BOM 포함', () => {
    const js: number[] = [];
    for (let c = 0; c <= 0xffff; c++) if (/\s/u.test(String.fromCharCode(c))) js.push(c);
    expect([...SEARCH_SPACE_CHARS].map((c) => c.codePointAt(0))).toEqual(js);
  });

  it('[F-400] 붙여 찾기 — NBSP가 든 이름도 공백을 지운 값이 같다', () => {
    expect(compactSpaces('고객 번호')).toBe('고객번호');
    expect(compactSpaces('고객　번호 \t')).toBe('고객번호');
  });
});

describe('분해 결과(F-373)', () => {
  it('[F-373] 용어 분해 요약 — 단어 · 약어 · 결합 약어가 신청 검사(naming.compose)와 같은 값', () => {
    const t: CheckItem = { kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' };
    const d = decompSummary(t, CTX);
    expect(d).toEqual({ parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '번호', abbr: 'NO', ok: true }], abbr: 'CUST_NO', unknown: [], sus: false });
    expect(checkItem(t, CTX).some((p) => p.rule === 'naming.compose')).toBe(false);
    const wrong = checkItem({ ...t, abbr: 'CNO' }, CTX).find((p) => p.rule === 'naming.compose');
    expect(wrong?.msg).toContain(d!.abbr);
    expect(decompSummary({ kind: 'term', name: '고객주소', dom: '번호V20' }, CTX)).toMatchObject({ unknown: ['주소'], abbr: 'CUST_?' });
    expect(decompSummary({ kind: 'word', name: '고객', abbr: 'CUST' }, CTX)).toBeNull();
  });

  it('[F-373] 같은 묶음의 단어로도 분해한다(checkItems batch와 같음)', () => {
    const items: CheckItem[] = [{ key: 'a', kind: 'word', name: '주소', abbr: 'ADDR' }, { key: 'b', kind: 'term', name: '고객주소', abbr: 'CUST_ADDR', dom: '번호V20' }];
    expect(decompSummary(items[1]!, { ...CTX, batch: items })).toMatchObject({ unknown: [], abbr: 'CUST_ADDR' });
    expect(checkItems(items, CTX)[1]!.problems.some((p) => p.rule === 'naming.compose')).toBe(false);
  });
});
