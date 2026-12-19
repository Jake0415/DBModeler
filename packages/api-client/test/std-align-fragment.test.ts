import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALIGN_BASIS_PARTS, ERROR_CODES, alignWatch, JUDGE_HEAD_STATES, JUDGE_NAMES_MAX, STD_ALIGN_ACTIONS, STD_ALIGN_FIELDS, STD_ALIGN_REVIEW_WHY, STD_ALIGN_SKIPS, STD_JUDGE_CODES,
  STD_JUDGE_STATES, STD_REASONS, STD_STATUSES, httpStatusOf,
} from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-501 std-align 계약 조각(contract/fragments/std-align.openapi.json) — 05 §1 조각 규칙.
 * 502(투영 worker) · 503(미리보기 · 적용) · 504(SC-34 · PN-33)가 조각과 응답 예시만 보고 시작하므로 예시가 스키마에 맞는지(ajv) · enum이 domain 상수와 같은지까지 본다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/std-align.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = { $ref?: string; enum?: unknown[]; const?: unknown; required?: string[]; properties?: Record<string, Schema>; items?: Schema; maxItems?: number; oneOf?: Schema[]; additionalProperties?: boolean | Schema };
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[];
  parameters?: Array<{ $ref?: string; name?: string; in?: string; schema?: Schema }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { content?: Record<string, Media> }>;
};
const doc = (existsSync(FRAGMENT) ? JSON.parse(readFileSync(FRAGMENT, 'utf8')) : { paths: {}, components: { schemas: {} } }) as {
  paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const S = doc.components.schemas;
const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'sa', components: doc.components });
const validate = (s: Schema) => (s.$ref ? ajv.getSchema(`sa${s.$ref}`)! : ajv.compile({ ...s, $id: undefined }));
/** 그 operation의 모든 요청 · 응답 예시를 스키마로 검사한다 */
function examplesOf(o: Op): Array<[string, Schema, unknown]> {
  const out: Array<[string, Schema, unknown]> = [];
  const push = (label: string, m: Media | undefined) => {
    if (!m?.schema) return;
    if (m.example !== undefined) out.push([label, m.schema, m.example]);
    for (const [k, e] of Object.entries(m.examples ?? {})) out.push([`${label}.${k}`, m.schema, e.value]);
  };
  push('requestBody', o.requestBody?.content['application/json']);
  for (const [st, r] of Object.entries(o.responses)) push(st, r.content?.['application/json']);
  return out;
}

describe('std-align 계약 조각 — operation · x-perm · x-errors', () => {
  it('[ARCH-13.3] operation 다섯(경로 · 메서드 · operationId · x-perm) — 권한 id는 PERMS에 있는 것만(권한표 변경 없음)', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/areas/{areaId}/versions/{ver}/std-align stdAlignList "model.view"',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/apply stdAlignApply "model.edit"',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/judge stdAlignJudgeNames "model.edit"',
      'POST /api/v1/areas/{areaId}/versions/{ver}/std-align/preview stdAlignPreview "model.edit"',
      'POST /api/v1/judge-projection/rebuild judgeProjectionRebuild "settings"',
    ]);
    for (const o of ops) for (const p of [o['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
  });

  it('[ARCH-13.3] x-errors는 domain 코드만 · 영역 operation은 FORBIDDEN · FORBIDDEN_SCOPE · NOT_FOUND, 쓰는 operation은 권한 바뀜 · 출처 · 412 없음', () => {
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${o.operationId} ${c}`).toContain(c);
    for (const o of ops.filter((x) => x.path.includes('{areaId}'))) expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'NOT_FOUND']));
    for (const o of ops.filter((x) => x.method === 'POST')) expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN_STALE_PERMISSION', 'SESSION_ORIGIN_MISMATCH']));
    for (const o of ops) expect(Object.keys(o.responses), o.operationId).not.toContain('412');
  });

  it('[ARCH-13.3] 적용 — Idempotency-Key 필수 · 본문 { basis, picks(was 필수) } · 기준 바뀜 409 ALIGN_BASIS_CHANGED(detail changed · basis) · 결재 중 LOCK_HELD · 확정본 CONFLICT_STATE', () => {
    const a = op('stdAlignApply');
    expect((a.parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IdempotencyKey');
    expect(a.requestBody?.required).toBe(true);
    expect(S.StdAlignApplyRequest!.required).toEqual(['basis', 'picks']);
    expect(S.StdAlignApplyPick!.required).toEqual(['itemId', 'kind', 'action', 'was']);
    expect(a['x-errors']).toEqual(expect.arrayContaining(['ALIGN_BASIS_CHANGED', 'LOCK_HELD', 'CONFLICT_STATE', 'CONFLICT_FROZEN', 'CONFLICT_DUPLICATE', 'SERVER_AUDIT_FAILED']));
    expect(httpStatusOf('ALIGN_BASIS_CHANGED')).toBe(409);
    const e = a.responses['409']!.content!['application/json']!.examples!.ALIGN_BASIS_CHANGED!.value as { detail: { changed: string[]; basis: object } };
    for (const c of e.detail.changed) expect(ALIGN_BASIS_PARTS as readonly string[]).toContain(c);
    expect(S.AlignBasisChangedError!.properties!.detail!.properties!.changed!.items!.enum).toEqual([...ALIGN_BASIS_PARTS]);
    // 적용 0건이어도 200 · 결과 { changeBatchId · seqFrom · seqTo · applied · review · counts }
    expect(S.StdAlignResult!.required).toEqual(['changeBatchId', 'seqFrom', 'seqTo', 'checkpointId', 'applied', 'review', 'counts']); // checkpointId = F-608
    expect(a.responses['200']!.content!['application/json']!.examples!.nothing!.value).toMatchObject({ changeBatchId: null, applied: 0 });
    for (const w of ['before_bulk', 'alignStale', "kind 'bulk'", 'approvalsCreate', '원본 seq가 달라도']) expect(a.description).toContain(w);
  });

  it('[ARCH-13.3] 미리보기 — 원본에서 다시 계산(투영으로 결정하지 않음) · 쓰기 없음 · 응답 { basis, changes, summary, review }', () => {
    const p = op('stdAlignPreview');
    expect(S.StdAlignPreview!.required).toEqual(['basis', 'changes', 'summary', 'review']);
    expect(S.StdAlignSummary!.required).toEqual(['modelChanges', 'dictRequests', 'candidates', 'left', 'physChanges']);
    expect(p.description).toMatch(/투영으로 결정하지 않는다/);
    expect(p.description).toMatch(/alignChanges/);
    expect(S.StdAlignPick!.required).toEqual(['itemId', 'kind', 'action']);
  });

  it('[F-1212] 고른 행 · 적용 행 · 재검토 항목에 entityId — 속성 id는 엔터티 안에서만 고유하므로 (entityId, itemId) 쌍으로 대상을 찾는다', () => {
    // 요청 쪽은 더하기(옛 web 요청은 entityId 없이도 받음 — 속성 id가 문서에 하나일 때만, 겹치면 409)
    for (const n of ['StdAlignPick', 'StdAlignApplyPick'] as const) {
      expect(S[n]!.properties!.entityId, n).toMatchObject({ type: 'string', minLength: 1, maxLength: 64 });
      expect(S[n]!.required, n).not.toContain('entityId');
    }
    expect(S.StdAlignPick!.description).toMatch(/entityId/);
    // 응답 재검토 항목은 늘 채운다
    expect(S.StdAlignReviewItem!.required).toEqual(['itemId', 'kind', 'entityId', 'why']);
    expect(S.StdAlignReviewItem!.properties!.entityId).toMatchObject({ type: 'string' });
    // 겹침 거절 — 미리보기 · 적용 모두 409 CONFLICT_STATE detail.reason ambiguousItem 예시
    for (const id of ['stdAlignPreview', 'stdAlignApply']) {
      const ex = Object.values(op(id).responses['409']!.content!['application/json']!.examples!).map((e) => e.value as { code: string; field?: string; detail?: { reason?: string } });
      expect(ex.filter((v) => v.detail?.reason === 'ambiguousItem').map((v) => [v.code, v.field]), id).toEqual([['CONFLICT_STATE', 'picks[0].entityId']]);
    }
  });

  it('[ARCH-13.3] 목록 — 투영 조회용 · building 빈 목록 예시 · 칩 st(+ todo) · importId 요약 · 행 = 투영 칸 + 처리 + 제안', () => {
    const l = op('stdAlignList');
    expect(l.parameters!.map((x) => x.name ?? x.$ref)).toEqual(expect.arrayContaining(['st', 'entityId', 'importId', 'q', '#/components/parameters/Cursor', '#/components/parameters/Limit']));
    expect(l.parameters!.find((x) => x.name === 'st')!.schema!.enum).toEqual([...STD_JUDGE_STATES, 'todo']);
    const ex = l.responses['200']!.content!['application/json']!.examples!;
    expect(ex.building!.value).toMatchObject({ head: { state: 'building', basis: null, stale: true }, items: [] });
    expect(S.StdAlignList!.required).toEqual(['head', 'items', 'nextCursor', 'import']);
    expect(Object.keys(S.StdAlignRow!.properties!)).toEqual(expect.arrayContaining(['itemId', 'kind', 'st', 'code', 'reason', 'actions', 'proposal', 'gone', 'xt']));
    expect(l.description).toMatch(/조회용/);
  });

  it('[F-608][F-610][F-635][ARCH-13.3] T-P2-CB1 칸 보강 — 적용 결과 checkpointId · 목록 행 doc(선택) · 가져오기 요약 warnings · importId = model_imports(가져오기) id', () => {
    const r = S.StdAlignResult!;
    expect(r.required).toEqual(['changeBatchId', 'seqFrom', 'seqTo', 'checkpointId', 'applied', 'review', 'counts']);
    expect(r.properties!.checkpointId).toMatchObject({ type: ['string', 'null'] });
    expect(String((r.properties!.checkpointId as { description?: string }).description)).toMatch(/before_bulk/);
    const row = S.StdAlignRow!;
    expect(row.properties!.doc).toMatchObject({ type: 'string' });
    expect(row.required).not.toContain('doc');
    const imp = S.StdAlignImport!;
    expect(imp.required).toEqual(['id', 'src', 'tables', 'cols', 'warnings', 'at']);
    expect(imp.properties!.warnings).toMatchObject({ type: 'integer', minimum: 0 });
    expect(String((imp as { description?: string }).description)).toMatch(/model_imports/);
    expect(String((imp as { description?: string }).description)).not.toMatch(/change_batches/);
    const p = op('stdAlignList').parameters!.find((x) => x.name === 'importId') as { description?: string };
    expect(p.description).toMatch(/model_imports/);
    // 적용 예시는 새 칸을 담는다
    const ex = op('stdAlignApply').responses['200']!.content!['application/json']!;
    const vals = ex.example !== undefined ? [ex.example] : Object.values(ex.examples ?? {}).map((x) => x.value);
    for (const v of vals) expect(v).toHaveProperty('checkpointId');
  });

  it('[ARCH-13.3] 입력 즉시 판정은 선택 operation · 이름 최대 50개, 재구축은 settings · 202', () => {
    const j = op('stdAlignJudgeNames');
    expect(j.description).toMatch(/선택 operation/);
    expect(S.StdAlignJudgeRequest!.properties!.items!.maxItems).toBe(JUDGE_NAMES_MAX);
    expect(JUDGE_NAMES_MAX).toBe(50);
    const r = op('judgeProjectionRebuild');
    expect(Object.keys(r.responses)).toContain('202');
    expect(r.description).toMatch(/502/);
  });

  it('[ARCH-13.3][MD-53][MD-54] 값 목록이 domain 상수와 같다 — 판정 상태 · 코드 · 사유 · 표준 상태 · 처리 · 필드 · 재검토 · 계산 못함 · 머리 상태', () => {
    expect(S.StdJudgeState!.enum).toEqual([...STD_JUDGE_STATES]);
    expect(S.StdJudgeCode!.enum).toEqual([...STD_JUDGE_CODES]);
    expect(S.StdReason!.enum).toEqual([...STD_REASONS]);
    expect(S.StdStatus!.enum).toEqual([...STD_STATUSES]);
    expect(S.StdAlignAction!.enum).toEqual([...STD_ALIGN_ACTIONS]);
    expect(Object.keys(S.StdAlignValues!.properties!)).toEqual([...STD_ALIGN_FIELDS]);
    expect(S.StdAlignReviewItem!.properties!.why!.enum).toEqual([...STD_ALIGN_REVIEW_WHY]);
    expect(S.StdAlignChange!.properties!.skip!.enum).toEqual([...STD_ALIGN_SKIPS]);
    expect(S.JudgeHeadState!.enum).toEqual([...JUDGE_HEAD_STATES]);
  });

  it('[ARCH-13.3] 모든 operation에 응답 예시가 있고, 요청 · 응답 예시가 스키마에 맞는다(ajv) — 틀린 값은 거부', () => {
    let n = 0;
    for (const o of ops) {
      const exs = examplesOf(o);
      expect(exs.some(([l]) => /^2/.test(l)), `${o.operationId} 성공 예시`).toBe(true);
      for (const [label, schema, value] of exs) {
        const v = validate(schema);
        expect(v(value), `${o.operationId} ${label}: ${JSON.stringify(v.errors)}`).toBe(true);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(40);
    const row = validate({ $ref: '#/components/schemas/StdAlignRow' });
    const good = (op('stdAlignList').responses['200']!.content!['application/json']!.examples!.fresh!.value as { items: Array<Record<string, unknown>> }).items[0]!;
    expect(row({ ...good, st: 'weird' })).toBe(false);
    expect(row({ ...good, actions: ['nope'] })).toBe(false);
    const pick = validate({ $ref: '#/components/schemas/StdAlignApplyPick' });
    expect(pick({ itemId: 'a1', kind: 'attr', action: 'apply_term' })).toBe(false); // was 없음
    // TP2501-07 — was는 항목 종류 · 처리 방법별 비교 필드(alignWatch) 전체를 담아야 한다(빈 객체 · 일부만 = 400)
    for (const kind of ['attr', 'entity'] as const) {
      for (const action of STD_ALIGN_ACTIONS) {
        const keys = alignWatch(kind, action);
        const was = Object.fromEntries(keys.map((k) => [k, null]));
        const base = { itemId: 'a1', kind, action, termId: 't1', docId: 'd1', why: '사유' };
        expect(pick({ ...base, was }), `${kind} ${action} 전체`).toBe(true);
        expect(pick({ ...base, was: {} }), `${kind} ${action} 빈 객체`).toBe(false);
        for (const k of keys) {
          const { [k]: _drop, ...rest } = was;
          expect(pick({ ...base, was: rest }), `${kind} ${action} ${k} 빠짐`).toBe(false);
        }
      }
    }
    const conflict = validate({ $ref: '#/components/schemas/AlignBasisChangedError' });
    expect(conflict({ code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['seq'], basis: {} } })).toBe(false);
  });

  it('[ARCH-13.3] 조각이 계약 검사(api:check 규칙)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 5개');
    expect(code).toBe(0);
  });
});
