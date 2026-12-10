import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { IMPORT_STD_EST_LOW, IMPORT_STD_EST_WORDS_MAX, MODEL_CHECK_GROUPS } from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F18 계약 묶음 2(D-071 · F-436 · F-723 · F-728 · F-729) — 칸이 없어 G6F06 · G6F07 · G6F10 · G6F16이 못 한 행의 모양.
 * 모두 선택 칸: 옛 기록 · 옛 응답(칸 없음)은 그대로 스키마를 지킨다. 새 권한 id · 새 오류 코드 없음.
 */
type Schema = {
  $ref?: string; type?: string | string[]; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: unknown; items?: Schema;
  description?: string; maxItems?: number; format?: string; dependentRequired?: Record<string, string[]>;
};
type Op = { operationId: string; description?: string; 'x-errors': string[] };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const load = (name: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, `contract/fragments/${name}.openapi.json`), 'utf8')) as Doc;
const appr = load('approvals');
const cat = load('catalog');
const imp = load('model-imports');
const out = load('outputs');
const work = load('model-work');
const addFormats = addFormatsMod as unknown as (a: Ajv2020) => void;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'appr', components: appr.components });
ajv.addSchema({ $id: 'cat', components: cat.components });
ajv.addSchema({ $id: 'imp', components: imp.components });
const valid = (id: string, name: string, v: unknown): boolean => {
  const f = ajv.getSchema(`${id}#/components/schemas/${name}`);
  if (!f) throw new Error(`스키마 없음: ${name}`);
  return f(v) as boolean;
};
const opOf = (d: Doc, id: string): Op => {
  for (const m of Object.values(d.paths)) for (const o of Object.values(m)) if (o.operationId === id) return o;
  throw new Error(`operation 없음: ${id}`);
};
const optional = (s: Schema, k: string) => Object.keys(s.properties ?? {}).includes(k) && !(s.required ?? []).includes(k);

describe('T-P2-G6F18 1 — 신청 시점 모델 검증 묶음별 수(ApprovalModelCheckAt)', () => {
  const S = appr.components.schemas.ApprovalModelCheckAt!;
  it('[BH-model-535] 묶음 이름 = rules modelCheck items grp(MODEL_CHECK_GROUPS) — 각각 선택 칸 { block, warn } 닫힌 객체', () => {
    expect([...MODEL_CHECK_GROUPS].sort()).toEqual(['name', 'std', 'struct', 'sync']);
    for (const g of MODEL_CHECK_GROUPS) expect(optional(S, g), g).toBe(true);
    expect(S.description).toContain('model.html 1524');
    const ok = { block: 1, warn: 2, rulesVer: 3, struct: { block: 1, warn: 0 }, std: { block: 0, warn: 1 }, name: { block: 0, warn: 1 }, sync: { block: 0, warn: 0 } };
    expect(valid('appr', 'ApprovalModelCheckAt', ok)).toBe(true);
    expect(valid('appr', 'ApprovalModelCheckAt', { block: 0, warn: 0, rulesVer: 1 })).toBe(true); // 옛 기록 — 칸 없음
    expect(valid('appr', 'ApprovalModelCheckAt', { ...ok, struct: { block: 1 } })).toBe(false);
    expect(valid('appr', 'ApprovalModelCheckAt', { ...ok, struct: { block: 1, warn: 0, x: 1 } })).toBe(false);
    expect(valid('appr', 'ApprovalModelCheckAt', { ...ok, std: { block: -1, warn: 0 } })).toBe(false);
    const { sync: _s, ...three } = ok;
    expect(valid('appr', 'ApprovalModelCheckAt', three)).toBe(false); // 넷 다 있거나 다 없다
  });
});

describe('T-P2-G6F18 2 — 사본 스키마 이름(DDL 기준)', () => {
  it('[BH-ddl-027] DdlBasis 설명 — 사본 기준이면 사본의 스키마 이름(model.snapshots.schema_name), null이면 지금 시스템 스키마', () => {
    const d = out.components.schemas.DdlBasis!.description ?? '';
    expect(d).toContain('schema_name');
    expect(d).toContain('지금 시스템 스키마');
  });
});

describe('T-P2-G6F18 3 — 가져오기 표준 예상(plan.summary.stdEst)', () => {
  const sum = imp.components.schemas.ModelDefPlanView!.properties!.summary!;
  const est = { cols: 10, term: 6, comb: 2, unreg: 7, unregWords: ['가', '나', '다', '라', '마'], pend: 1 };
  const base = { ok: 1, excluded: 0, dup: 0, skipped: 0, revived: 0, columns: 10, relations: 0, blocking: 0, errors: 0, warns: 0 };
  const view = (s: Record<string, unknown>) => ({ tables: [], relations: [], hiddenRelations: 0, summary: s });
  it('[BH-import-excel-090] 선택 칸 stdEst { cols, term, comb, unreg, unregWords(최대 5 — import-excel.html 493 slice(0, 5)), pend } · 띠 문구 뜻을 설명에', () => {
    expect(optional(sum, 'stdEst')).toBe(true);
    const S = imp.components.schemas.ImportStdEst!;
    expect(S.required).toEqual(['cols', 'term', 'comb', 'unreg', 'unregWords', 'pend']);
    expect(S.additionalProperties).toBe(false);
    expect(S.properties!.unregWords!.maxItems).toBe(IMPORT_STD_EST_WORDS_MAX);
    expect(IMPORT_STD_EST_WORDS_MAX).toBe(5);
    expect(IMPORT_STD_EST_LOW).toBe(50);
    expect(S.description).toContain('import-excel.html 486 ~ 493');
    // TPG6F18-01 — pend는 호출자가 볼 수 있는 신청만(§13.2 집계에도 열람 필터)
    for (const d of [S.description!, S.properties!.pend!.description!]) {
      expect(d).toContain('호출자가 볼 수 있는');
      expect(d).toContain('canUserSeeDoc');
      expect(d).toContain('docMatchesVisibility');
      expect(d).toContain('§13.2');
    }
    const f = ajv.compile({ $id: 'sum-only', ...JSON.parse(JSON.stringify(sum).replaceAll('"#/components', '"imp#/components')) });
    expect(f(base)).toBe(true); // 옛 계획 — 칸 없음
    expect(f({ ...base, stdEst: est })).toBe(true);
    expect(f({ ...base, stdEst: { ...est, unregWords: ['1', '2', '3', '4', '5', '6'] } })).toBe(false);
    expect(f({ ...base, stdEst: { ...est, pend: undefined } })).toBe(false);
    expect(valid('imp', 'ImportStdEst', { ...est, x: 1 })).toBe(false);
    expect(view(base).summary).toBe(base);
  });
});

describe('T-P2-G6F18 4 — 사전 신청 영역(ApprovalCreate.area)', () => {
  const S = appr.components.schemas.ApprovalCreate!;
  const body = { type: 'dict', basket: 'b1', title: '용어 신청', why: '표준 맞추기', items: [{ key: 'k1', kind: 'term', op: 'add', name: '고객번호' }] };
  it('[BH-approvals-163] 선택 칸 area(uuid) — 범위 밖 · 없는 영역은 같은 400 VALIDATION_FORMAT(field area, 새 오류 코드 없음)', () => {
    expect(optional(S, 'area')).toBe(true);
    expect(S.properties!.area!.format).toBe('uuid');
    expect(S.properties!.area!.description).toContain('VALIDATION_FORMAT');
    expect(opOf(appr, 'approvalsCreate')['x-errors']).toContain('VALIDATION_FORMAT');
    const p = ajv.compile({ $id: 'area-only', type: 'object', properties: { area: S.properties!.area } });
    expect(p({ area: '7d1f0c2e-8a0b-4c3e-9f5a-1b2c3d4e5f60' })).toBe(true);
    expect(p({ area: 'RQ' })).toBe(false);
  });
  it('[BH-approvals-163][F-734] 옛 요청(area 칸 없음)은 ApprovalCreate 전체 스키마를 그대로 통과한다 — area를 넣어도 통과 · 모르는 칸은 거부', () => {
    expect(Object.keys(body)).not.toContain('area');
    expect(valid('appr', 'ApprovalCreate', body)).toBe(true); // 칸 없음 = 지금까지와 같음(영역 없는 사전 신청)
    expect(valid('appr', 'ApprovalCreate', { ...body, area: '7d1f0c2e-8a0b-4c3e-9f5a-1b2c3d4e5f60' })).toBe(true);
    expect(valid('appr', 'ApprovalCreate', { ...body, area: 'RQ' })).toBe(false);
    expect(valid('appr', 'ApprovalCreate', { ...body, areaId: 'x' })).toBe(false);
  });
});

describe('T-P2-G6F18 5 — 편집자 없는 시스템에 영역 만들기(Area.noEditor)', () => {
  const S = cat.components.schemas.Area!;
  it('[BH-system-014] 선택 칸 noEditor(boolean) — areasCreate 응답에만 · 설명에 목업 근거(system.html 141)와 노출 범위', () => {
    expect(optional(S, 'noEditor')).toBe(true);
    expect(S.properties!.noEditor!.type).toBe('boolean');
    const d = S.properties!.noEditor!.description ?? '';
    expect(d).toContain('system.html 141');
    expect(d).toContain('areasCreate');
    // T-P3-011 · 014a — 시스템 응답에는 수만 싣는다(필수 칸 — 사람 이름 · id 없음)
    expect(cat.components.schemas.System!.properties!.editorCount!.type).toBe('integer');
    expect(optional(cat.components.schemas.System!, 'editorCount')).toBe(false);
  });
});

describe('T-P2-G6F18 6 — WorkSetDenyReason 설명(F-723)', () => {
  it('[F-723] deleted(지운 영역)는 403 FORBIDDEN_SCOPE — 404 문장 없음', () => {
    const d = work.components.schemas.WorkSetDenyReason!.description ?? '';
    expect(d).toContain('deleted(지운 영역)는 403 FORBIDDEN_SCOPE');
    expect(d).not.toContain('404');
  });
});

describe('T-P2-G6F18 7 — 제출 중복 신청 409 · 다음 버전 명시 시작 설명(TPG6F10-04)', () => {
  const mv = load('model-versions') as Doc & { paths: Record<string, Record<string, Op & { responses: Record<string, { description?: string; content?: Record<string, { examples?: Record<string, { value: Record<string, unknown> }> }> }> }>> };
  const find = (id: string) => { for (const m of Object.values(mv.paths)) for (const o of Object.values(m)) if (o.operationId === id) return o; throw new Error(id); };
  it('[BH-model-358] 제출 409 — CONFLICT_DUPLICATE detail { reason: in_review, docId?, state } 예제 · docId는 그 문서를 볼 수 있을 때만', () => {
    const r = find('modelVersionsSubmit').responses['409']!;
    expect(r.description).toContain('in_review');
    expect(r.description).toContain('볼 수 있을 때만');
    const ex = r.content!['application/json']!.examples!;
    expect(ex.CONFLICT_DUPLICATE_IN_REVIEW!.value).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'in_review', docId: expect.any(String), state: 'review' } });
    expect(ex.CONFLICT_DUPLICATE!.value).toMatchObject({ detail: { reason: 'idempotency_key_reused' } });
  });
  it('[BH-model-060] 다음 버전 시작 — 확정(최종 승인)은 다음 버전을 만들지 않는다(D-070 1), 이 API로 명시 시작', () => {
    const d = find('modelVersionsStartNext').description ?? '';
    expect(d).toContain('D-070');
    expect(d).not.toContain('확정 때 다음 버전 행을 이미 만들므로');
  });
});

describe('T-P2-G6F18 8 — 영역의 진행 중 확정 신청 문서(Area.reviewDocId)', () => {
  it('[BH-system-076] 선택 칸 reviewDocId(신청번호 문자열) — 볼 수 있을 때만 · 목업 system.html 146', () => {
    const S = cat.components.schemas.Area!;
    expect(optional(S, 'reviewDocId')).toBe(true);
    expect(S.properties!.reviewDocId!.type).toBe('string');
    const d = S.properties!.reviewDocId!.description ?? '';
    expect(d).toContain('system.html 146');
    expect(d).toContain('canUserSeeDoc');
    expect(d).toContain('칸 없음');
  });
});
