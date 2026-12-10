import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DICT_SCOPE_KINDS, SEARCH_SINCE_DAYS, SEARCH_SORT, SEARCH_ST } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P3-007 사전 계약 보강(D-091 · D-073) — dict · dict-changes 조각에 더한 칸. 모두 선택 칸(이미 내보내는 응답은 그대로 스키마를 지킨다) · 새 권한 id 없음.
 * BE(T-P3-008)가 채우고 FE(T-P3-009)가 읽는다. 값 규칙은 @neodb/rules(parseSearchConditions · finalDictScope · dictScopeProblems · decompSummary)와 같은 값인지 대조한다.
 */
type Schema = { $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; description?: string; minimum?: number; maxLength?: number; pattern?: string; oneOf?: Schema[]; additionalProperties?: unknown };
type Param = { name: string; in: string; required?: boolean; schema: Schema; description?: string };
type Doc = { paths: Record<string, { get?: { parameters: Array<Param | { $ref: string }> } }>; components: { schemas: Record<string, Schema> } };
const read = (f: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments', f), 'utf8')) as Doc;
const dict = read('dict.openapi.json');
const chg = read('dict-changes.openapi.json');
const S = dict.components.schemas;
const C = chg.components.schemas;
const searchParam = (n: string) => (dict.paths['/api/v1/dictionary/search']!.get!.parameters as Param[]).find((p) => p.name === n);
const optional = (s: Schema, k: string) => expect(s.required ?? [], k).not.toContain(k);

describe('검색 계약(F-814 · F-819 · F-305 · F-766)', () => {
  it('[F-814] 검색 결과 항목에 영문명 eng(선택 칸 · 문자열)', () => {
    expect(S.DictSearchItem!.properties!.eng).toMatchObject({ type: 'string' });
    optional(S.DictSearchItem!, 'eng');
  });

  it('[F-819] 차수 질의 fcha — 1 이상 정수 · 선택 · 결과 항목에 제정차수 원문 enactRound', () => {
    expect(searchParam('fcha')).toMatchObject({ in: 'query', required: false, schema: { type: 'integer', minimum: 1 } });
    expect(S.DictSearchItem!.properties!.enactRound).toMatchObject({ type: 'string' });
    optional(S.DictSearchItem!, 'enactRound');
  });

  it('[F-305] 필터 팝오버 질의 칸 — 목업 condState 키 그대로, 값 목록은 rules와 같다', () => {
    expect(searchParam('st')!.schema.enum).toEqual([...SEARCH_ST]);
    expect(searchParam('sort')!.schema).toMatchObject({ enum: [...SEARCH_SORT], default: 'rank' });
    expect(searchParam('since')!.schema.enum).toEqual(SEARCH_SINCE_DAYS.map(String));
    expect(searchParam('fdom')!.schema.enum).toEqual(['y', 'n']);
    expect(searchParam('disc')!.schema.enum).toEqual(['0', '1']);
    expect(searchParam('flen')!.schema.pattern).toBe('^(0|[1-9][0-9]{0,8})-(0|[1-9][0-9]{0,8})$');
    for (const n of ['dg', 'fscope']) expect(searchParam(n)!.schema, n).toMatchObject({ type: 'string', maxLength: 64 });
    for (const n of ['st', 'dg', 'fscope', 'fcha', 'since', 'flen', 'fdom', 'disc', 'sort']) expect(searchParam(n)!.required, n).toBe(false);
  });

  it('[F-766] match 빈 값은 400 — 설명에 적는다(생략만 기본값)', () => {
    expect(searchParam('match')!.description).toContain('빈 값(match=)');
  });
});

describe('적용 범위 · 상세(F-693 · F-801 · F-802 · F-823 · F-401 · F-306)', () => {
  it('[F-693] 검색 결과 · 상세에 적용 범위 칸(다섯 종류 모두 — 선택 칸)', () => {
    expect(DICT_SCOPE_KINDS).toHaveLength(5);
    for (const s of [S.DictSearchItem!, S.DictItemDetail!]) {
      expect(s.properties!.scope).toMatchObject({ type: 'string', enum: ['common', 'system'] });
      expect(s.properties!.targetSystem).toMatchObject({ type: ['string', 'null'] });
      optional(s, 'scope');
      optional(s, 'targetSystem');
      expect(s.properties!.scope!.description).not.toContain('설계 확인 필요');
    }
  });

  it('[F-801] 미리 검사 항목의 적용 범위 입력(codeScope · sys)은 다섯 종류 모두', () => {
    expect(C.DictCheckItem!.properties!.codeScope!.description).toContain('다섯 종류');
    expect(C.DictCheckItem!.properties!.sys!.description).toContain('다섯 종류');
  });

  it('[F-802] 삭제 영향 나눔 — 작업본 n곳 · 결재 중 n건 · 확정본 n버전(선택 칸, 0 이상 정수 셋)', () => {
    const u = S.DictItemDetail!.properties!.usageSplit!;
    expect(u.required).toEqual(['work', 'review', 'confirmed']);
    for (const k of ['work', 'review', 'confirmed']) expect(u.properties![k], k).toMatchObject({ type: 'integer', minimum: 0 });
    // TP3007-02: work 단위 = 사용 컬럼 수(같은 영역 두 컬럼 = 2 — 영역 수 아님, F-802 · 목업 termImpact)
    expect(u.properties!.work!.description).toMatch(/사용 컬럼 수/);
    expect(u.properties!.work!.description).not.toMatch(/업무 영역 수/);
    optional(S.DictItemDetail!, 'usageSplit');
  });

  it('[F-823] [F-401] 이력 항목 타입 — DictHistoryEntry(why · 전후 값의 빈 문자열/NULL 구분)', () => {
    expect(S.DictItemDetail!.properties!.history!.items).toEqual({ $ref: '#/components/schemas/DictHistoryEntry' });
    const h = S.DictHistoryEntry!;
    expect(h.required).toEqual(['docId', 'title', 'op', 'ver', 'at', 'by', 'byName', 'why', 'before', 'after']);
    expect(h.properties!.why).toMatchObject({ type: ['string', 'null'] });
    expect(h.properties!.op!.enum).toEqual(['add', 'change', 'retire', 'delete']);
    for (const k of ['before', 'after']) {
      expect(h.properties![k]!.type, k).toEqual(['object', 'null']);
      expect(h.properties![k]!.description, k).toContain('빈 문자열');
    }
    expect(h.properties!.origin).toMatchObject({ enum: ['approved', 'direct'] });
    expect(h.properties!.pub).toMatchObject({ type: ['integer', 'null'] });
    optional(h, 'origin');
    optional(h, 'pub');
  });

  it('[F-306] 형식단어의 같은 분류 도메인 여럿 — relations.domains 목록(선택 칸)', () => {
    expect(S.DictRelations!.properties!.domains).toEqual({ $ref: '#/components/schemas/DictRelationList' });
    optional(S.DictRelations!, 'domains');
  });
});

describe('미리 검사(F-409 · F-373)', () => {
  it('[F-409] 바뀐 칸 chg — 변경 항목의 바뀐 칸 이름(선택 · 신청 검사와 같은 기준)', () => {
    expect(C.DictCheckItem!.properties!.chg).toMatchObject({ type: 'array', items: { type: 'string' } });
    expect(C.DictCheckItem!.required).not.toContain('chg');
  });

  it('[F-373] 결과에 분해 결과 decomp(용어 · 엔터티 용어만, 그 밖은 null) — rules decompSummary 모양', () => {
    const r = C.DictCheckResult!.properties!.results!.items!;
    expect(r.properties!.decomp).toEqual({ oneOf: [{ $ref: '#/components/schemas/DictDecomp' }, { type: 'null' }], description: expect.any(String) });
    expect(r.required).toEqual(['key', 'problems']);
    const d = C.DictDecomp!;
    expect(d.required).toEqual(['parts', 'abbr', 'unknown', 'sus']);
    expect(d.properties!.parts!.items!.required).toEqual(['w', 'abbr', 'ok']);
  });
});
