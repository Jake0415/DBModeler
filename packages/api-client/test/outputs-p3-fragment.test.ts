import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ERD_NOTATIONS, ERD_ORIENTS, ERD_PAPERS, ERROR_CODES, EXPORT_AUDIT_OPS, EXPORT_FORMATS, ERD_RENDER_INPUT_PATH, ERD_RENDER_TOKEN_HEADER, ERD_RENDER_TOKEN_PARAM, ERD_RENDER_TOKEN_REJECTS, EXPORT_KINDS, EXPORT_KIND_SPECS, EXPORT_PICK_MAX,
  EXPORT_REASON_MAX, EXPORT_SCOPES, checkExportCreate, type ExportCreateInput,
} from '@neodb/domain';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P3-501 — outputs 계약 조각의 산출물 나머지 종류 · 테이블 선택(F-808) · 개인정보 사유 감사(R-14) · ERD 렌더 메타.
 * 값 목록은 @neodb/domain 한 곳(EXPORT_KIND_SPECS)과 같아야 한다. 예시 · 스키마 일반 규칙은 outputs-fragment.test.ts가 본다.
 */
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema;
  additionalProperties?: boolean | Schema; minItems?: number; maxItems?: number; uniqueItems?: boolean; minLength?: number; maxLength?: number;
  minimum?: number; oneOf?: Schema[]; description?: string;
};
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = { operationId: string; description?: string; 'x-errors': string[]; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
const doc = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments/outputs.openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> };
};
const S = doc.components.schemas;
const deref = (s: Schema): Schema => (s.$ref ? deref(S[s.$ref.replace('#/components/schemas/', '')]!) : s);
const op = (id: string) => Object.values(doc.paths).flatMap((p) => Object.values(p)).find((o) => o.operationId === id)!;
const examples = (id: string, st: string) => Object.entries(op(id).responses[st]!.content!['application/json']!.examples!).map(([k, e]) => [k, e.value as { code: string; field?: string; detail?: Record<string, unknown> }] as const);

describe('산출물 종류 · 형식 — domain EXPORT_KIND_SPECS와 같다', () => {
  it('[OUT-R04] ExportKind = EXPORT_KINDS · ExportCreate.kind = worker 종류(DDL 제외) · ExportFormat = EXPORT_FORMATS', () => {
    expect(S.ExportKind!.enum).toEqual([...EXPORT_KINDS]);
    expect(deref(S.ExportCreate!.properties!.kind!).enum).toEqual(EXPORT_KIND_SPECS.filter((s) => s.via === 'worker').map((s) => s.kind));
    expect(S.ExportFormat!.enum).toEqual([...EXPORT_FORMATS]);
    expect(deref(S.ExportCreate!.properties!.format!).enum).toEqual([...EXPORT_FORMATS]);
    expect(deref(S.Export!.properties!.format!).enum).toEqual([...EXPORT_FORMATS]);
  });

  it('[OUT-R04] 종류별 형식 표가 설명에 그대로 — 종류 · 형식 짝 밖이면 400 VALIDATION_FORMAT', () => {
    const d = S.ExportCreate!.properties!.format!.description ?? '';
    for (const s of EXPORT_KIND_SPECS.filter((x) => x.via === 'worker')) expect(d, s.kind).toContain(`${s.kind} = ${s.formats.join(' · ')}`);
    expect(d).toMatch(/VALIDATION_FORMAT/);
  });
});

describe('ExportCreate — 테이블 선택(F-808) · 사유(R-14) · ERD 옵션 · 비교 기준', () => {
  it('[OUT-R04][F-808][TP3501-04] scope(area · pick) · entityIds 1 ~ 2,000 · 중복 없음 · id 길이는 model-doc처럼 묶지 않음', () => {
    const p = S.ExportCreate!.properties!;
    expect(p.scope!.enum).toEqual([...EXPORT_SCOPES]);
    const ids = p.entityIds!;
    expect(ids.type).toBe('array');
    expect(ids.minItems).toBe(1);
    expect(ids.maxItems).toBe(EXPORT_PICK_MAX);
    expect(ids.uniqueItems).toBe(true);
    expect(ids.items).toEqual({ type: 'string', minLength: 1 });
    expect(ids.description).toMatch(/model-doc/);
    expect(ids.description).toMatch(/scope = pick/);
    expect(ids.description).toMatch(/unknownEntities/);
    expect(p.reason!.maxLength).toBe(EXPORT_REASON_MAX);
    expect(S.ExportCreate!.required).toEqual(['kind']);
  });

  it('[OUT-R04] ERD 옵션(용지 · 방향 · 표기) · 변경 이력 비교 기준 fromVer', () => {
    const erd = deref(S.ExportCreate!.properties!.erd!);
    expect(erd.additionalProperties).toBe(false);
    expect(erd.properties!.paper!.enum).toEqual([...ERD_PAPERS]);
    expect(erd.properties!.orient!.enum).toEqual([...ERD_ORIENTS]);
    expect(erd.properties!.notation!.enum).toEqual([...ERD_NOTATIONS]);
    expect(S.ExportCreate!.properties!.fromVer).toMatchObject({ type: 'integer', minimum: 1 });
  });

  it('[OUT-R04][F-808][R-14] 400 예시 — 선택 없음 · 전체 범위에 entityIds · 모델에 없는 id · 개인정보 사유 없음, x-errors에 있다', () => {
    const xs = op('exportsCreate')['x-errors'];
    for (const c of ['VALIDATION_REQUIRED_SELECT', 'VALIDATION_FORMAT', 'VALIDATION_REQUIRED_INPUT', 'FORBIDDEN']) { expect(xs).toContain(c); expect(ERROR_CODES as readonly string[]).toContain(c); }
    const ex = examples('exportsCreate', '400');
    const by = (r: string) => ex.find(([, v]) => v.detail?.reason === r)?.[1];
    expect(ex.some(([, v]) => v.code === 'VALIDATION_REQUIRED_SELECT' && v.detail?.field === 'entityIds')).toBe(true);
    expect(by('scopeArea')?.code).toBe('VALIDATION_FORMAT');
    expect(by('unknownEntities')).toMatchObject({ code: 'VALIDATION_FORMAT', detail: { field: 'entityIds', ids: expect.any(Array) } });
    expect(ex.some(([, v]) => v.code === 'VALIDATION_REQUIRED_INPUT' && v.field === 'reason')).toBe(true);
  });

  it('[OUT-R04][F-808] 요청 예시가 domain checkExportCreate를 통과한다(선택한 테이블 · 개인정보 · ERD)', () => {
    const m = op('exportsCreate').requestBody!.content['application/json']!;
    const vals = Object.values(m.examples ?? {}).map((e) => e.value as ExportCreateInput);
    expect(vals.map((v) => v.kind)).toEqual(expect.arrayContaining(['table_def', 'pii_cols', 'erd']));
    expect(vals.some((v) => v.scope === 'pick' && (v.entityIds?.length ?? 0) > 0)).toBe(true);
    for (const v of vals) expect(checkExportCreate(v), JSON.stringify(v)).toBeNull();
  });

  it('[OUT-R04][R-14] 개인정보 컬럼 목록 — 역할 제한 403 FORBIDDEN detail.reason piiRole(만들기 · 받기) · 감사 operation 이름 · 기록 칸', () => {
    for (const id of ['exportsCreate', 'exportsDownloadFile']) {
      expect(examples(id, '403').some(([, v]) => v.code === 'FORBIDDEN' && v.detail?.reason === 'piiRole'), id).toBe(true);
      expect(op(id).description, id).toMatch(/piiRole/);
    }
    const d = op('exportsCreate').description!;
    expect(d).toContain(`‘${EXPORT_AUDIT_OPS.create} — <산출물>’`);
    expect(d).toMatch(/after = kind · format · scope · entityCount · entityIds · piiCols · reason · basis · ver · docId · snapshotHash/);
    expect(op('exportsDownloadFile').description).toContain(`‘${EXPORT_AUDIT_OPS.download} — <산출물>’`);
  });
});

describe('[TP3501-02] 물리 ERD 개인정보 사유', () => {
  it('reason 설명 — 물리 ERD(erd.notation physical)에 개인정보 열이 들어가면 필수, 논리 ERD는 사유 없음', () => {
    const d = S.ExportCreate!.properties!.reason!.description ?? '';
    expect(d).toMatch(/물리 ERD/);
    expect(d).toMatch(/논리 ERD는 사유를 받지 않/);
  });
});

describe('[D-095 ③][TP3501-01] 렌더 입력 API — 세션 없이 일회 토큰으로', () => {
  type RIOp = Op & { 'x-perm': unknown; security?: unknown[]; parameters?: Array<{ name?: string; in?: string; required?: boolean; schema?: Schema; $ref?: string }> };
  const ri = () => doc.paths[ERD_RENDER_INPUT_PATH]?.get as RIOp | undefined;

  it('[F-1054] GET /api/v1/exports/{id}/render-input — operationId exportsRenderInput · @public(세션 없음) · security 비움 · 토큰은 요청 헤더(쿼리 rt 없음)', () => {
    const o = ri()!;
    expect(o.operationId).toBe('exportsRenderInput');
    expect(o['x-perm']).toBe('@public');
    expect(o.security).toEqual([]);
    expect(o.description).toMatch(/세션 쿠키를 보지 않/);
    expect(o.description).toMatch(/consumeErdRenderNonce/);
    // D-098 · F-1054 — 토큰은 접근 로그(요청 줄) · Referer에 남지 않게 헤더로만 받는다. 인쇄 주소는 #rt=(fragment)
    expect(ERD_RENDER_TOKEN_HEADER).toBe('X-NeoDB-Render-Token');
    const h = o.parameters!.find((p) => p.name === ERD_RENDER_TOKEN_HEADER)!;
    expect(h).toMatchObject({ in: 'header', required: true });
    expect(o.parameters!.some((p) => p.in === 'query')).toBe(false);
    expect(o.parameters!.some((p) => p.name === ERD_RENDER_TOKEN_PARAM)).toBe(false);
    expect(o.description).toMatch(/#rt=/);
    expect(o.description).not.toMatch(/\?rt=/);
    expect(o.parameters!.some((p) => p.$ref === '#/components/parameters/ExportId')).toBe(true);
  });

  it('[F-1054] 쿼리에 rt가 실려 오면 400 VALIDATION_MALFORMED detail.reason tokenInQuery(ERD_RENDER_TOKEN_REJECTS) — 예시가 있다', () => {
    expect(ERD_RENDER_TOKEN_REJECTS).toMatchObject({ tokenInQuery: { status: 400, code: 'VALIDATION_MALFORMED' } });
    const got = examples('exportsRenderInput', '400').filter(([, v]) => v.detail?.reason !== undefined).map(([, v]) => [v.code, v.detail!.reason]);
    expect(got).toEqual([['VALIDATION_MALFORMED', 'tokenInQuery']]);
  });

  it('200 = ErdRenderInput(domain 칸과 같다) · 오류 401 · 404 · 409, 예시 detail.reason = ERD_RENDER_TOKEN_REJECTS 키', () => {
    const o = ri()!;
    expect(o.responses['200']!.content!['application/json']!.schema).toEqual({ $ref: '#/components/schemas/ErdRenderInput' });
    const s = S.ErdRenderInput!;
    const fields = ['exportId', 'areaId', 'ver', 'basis', 'docId', 'snapshotHash', 'entityIds', 'format', 'options', 'titleBlock', 'model'];
    expect(s.required).toEqual(fields);
    expect(Object.keys(s.properties!)).toEqual(fields);
    expect(s.properties!.options).toEqual({ $ref: '#/components/schemas/ErdRenderOptions' });
    expect(s.properties!.format!.enum).toEqual(['pdf', 'png', 'svg']);
    // D-096 — 인쇄 화면은 세션이 없어 사본 본문을 이 응답으로 받는다(@neodb/domain ErdRenderModel 칸)
    expect((s.properties!.model as { required?: string[] }).required).toEqual(['entities', 'relations', 'views', 'extra']);
    expect(o['x-errors']).toEqual(expect.arrayContaining(['AUTH_REQUIRED', 'NOT_FOUND', 'CONFLICT_STATE']));
    expect(o['x-errors']).not.toContain('SESSION_EXPIRED');
    const reasons = Object.entries(ERD_RENDER_TOKEN_REJECTS);
    for (const st of ['401', '404', '409']) {
      const want = reasons.filter(([, r]) => String(r.status) === st).map(([k]) => k).sort();
      const got = examples('exportsRenderInput', st).map(([, v]) => v.detail?.reason as string).sort();
      expect(got, st).toEqual(want);
      for (const [, v] of examples('exportsRenderInput', st)) expect(ERROR_CODES as readonly string[]).toContain(v.code);
    }
  });
});

describe('Export 응답 — 형식 · 선택한 테이블 · ERD 렌더 메타', () => {
  it('[OUT-R04] Export.format · entityIds(null = 업무 영역 전체) · renderMeta(ERD만, 그 밖 null) 필수 칸', () => {
    expect(S.Export!.required).toEqual(expect.arrayContaining(['format', 'entityIds', 'renderMeta']));
    expect(S.Export!.properties!.entityIds!.type).toEqual(['array', 'null']);
    const rm = S.Export!.properties!.renderMeta!;
    expect(rm.oneOf!.map((x) => x.$ref ?? x.type)).toEqual(['#/components/schemas/ErdRenderMeta', 'null']);
    const m = S.ErdRenderMeta!;
    expect(m.required).toEqual(['pages', 'paper', 'orient', 'widthMm', 'heightMm', 'widthPx', 'heightPx', 'rendererVer']);
    expect(m.properties!.paper!.enum).toEqual([...ERD_PAPERS]);
    expect(m.properties!.orient!.enum).toEqual([...ERD_ORIENTS]);
    expect(m.properties!.pages!.minimum).toBe(1);
  });
});
