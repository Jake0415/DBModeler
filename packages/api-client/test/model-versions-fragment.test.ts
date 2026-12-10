import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ERROR_CODES, MODEL_CHECK_GROUPS, MODEL_CHECK_LEVELS, MODEL_FREEZE_STATES, MODEL_SNAPSHOT_KINDS, MODEL_VERSION_STATES, SNAP_HASH_LABEL_RE, httpStatusOf,
} from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-601 model-versions 계약 조각(contract/fragments/model-versions.openapi.json) — 05 §1 조각 규칙.
 * 602(BE 고정 → 검증 → 커밋) · 603(FE PN-38) · 702(산출물 기준 사본)가 이어받으므로 예시가 스키마에 맞는지 · enum이 domain 상수와 같은지까지 본다.
 * api:check에는 조각 모드가 없어(F-285) 빈 허용 목록으로 C1 ~ C13을 돌린다.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/model-versions.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = {
  $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema;
  additionalProperties?: boolean | Schema; pattern?: string; minimum?: number; maximum?: number; minLength?: number; maxLength?: number;
  oneOf?: Schema[]; format?: string; const?: unknown;
};
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value?: unknown }> };
type Op = {
  operationId: string; description?: string; 'x-perm': string | string[]; 'x-errors': string[];
  parameters?: Array<{ $ref?: string; name?: string; in?: string; schema?: Schema }>;
  requestBody?: { required?: boolean; content: Record<string, Media> };
  responses: Record<string, { $ref?: string; content?: Record<string, Media> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, Schema>; parameters: Record<string, { name: string; schema: Schema }> };
};
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ ...op, method: method.toUpperCase(), path })));
const op = (id: string) => {
  const o = ops.find((x) => x.operationId === id);
  if (!o) throw new Error(`operation 없음: ${id}`);
  return o;
};
const S = doc.components.schemas;
const mvAjv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(mvAjv);
mvAjv.addSchema({ $id: 'mv', components: doc.components });
const mvValidator = (name: string) => mvAjv.getSchema(`mv#/components/schemas/${name}`)!;
const deref = (s: Schema): Schema => (s.$ref ? deref(S[s.$ref.replace('#/components/schemas/', '')]!) : s);

/** 예시가 스키마에 맞는지 — 조각이 쓰는 키워드만(type · enum · const · required · properties · additionalProperties · items · pattern · 범위 · 길이 · oneOf) */
function violations(value: unknown, schema: Schema, at = '$'): string[] {
  const s = deref(schema);
  if (s.oneOf) {
    const ok = s.oneOf.filter((x) => violations(value, x, at).length === 0).length;
    return ok === 1 ? [] : [`${at}: oneOf ${ok}개 맞음`];
  }
  const out: string[] = [];
  const types = s.type === undefined ? [] : Array.isArray(s.type) ? s.type : [s.type];
  const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (types.length && !types.some((t) => t === typeOf(value) || (t === 'number' && typeof value === 'number'))) return [`${at}: 타입 ${typeOf(value)} ∉ ${types.join('|')}`];
  if (s.const !== undefined && value !== s.const) out.push(`${at}: const`);
  if (s.enum && !s.enum.includes(value)) out.push(`${at}: enum ${String(value)}`);
  if (typeof value === 'string') {
    if (s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${at}: pattern`);
    if (s.minLength !== undefined && value.length < s.minLength) out.push(`${at}: minLength`);
    if (s.maxLength !== undefined && value.length > s.maxLength) out.push(`${at}: maxLength`);
    if (s.format === 'uuid' && !/^[0-9a-f-]{36}$/.test(value)) out.push(`${at}: uuid`);
  }
  if (typeof value === 'number') {
    if (s.minimum !== undefined && value < s.minimum) out.push(`${at}: minimum`);
    if (s.maximum !== undefined && value > s.maximum) out.push(`${at}: maximum`);
  }
  if (Array.isArray(value) && s.items) value.forEach((v, i) => out.push(...violations(v, s.items!, `${at}[${i}]`)));
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in o)) out.push(`${at}.${r}: 필수 칸 없음`);
    for (const [k, v] of Object.entries(o)) {
      const p = s.properties?.[k];
      if (p) out.push(...violations(v, p, `${at}.${k}`));
      else if (s.additionalProperties === false) out.push(`${at}.${k}: 정의에 없는 칸`);
      else if (typeof s.additionalProperties === 'object') out.push(...violations(v, s.additionalProperties, `${at}.${k}`));
    }
  }
  return out;
}


describe('model-versions 계약 조각 — operation · x-perm · x-errors', () => {
  it('[RP-R01] operation 목록(경로 · 메서드 · operationId · x-perm) — 권한 id는 PERMS에 있는 것만(model.confirm 같은 새 id 없음)', () => {
    expect(ops.map((o) => `${o.method} ${o.path} ${o.operationId} ${JSON.stringify(o['x-perm'])}`).sort()).toEqual([
      'GET /api/v1/approvals/{docId}/snapshot/items approvalsListSnapshotItems "model.view"',
      'GET /api/v1/areas/{areaId}/cc-candidates modelVersionsListCcCandidates "model.submit"',
      'GET /api/v1/areas/{areaId}/versions modelVersionsList "model.view"',
      'GET /api/v1/areas/{areaId}/versions/{ver}/snapshot modelVersionsGetSnapshot "model.view"',
      'POST /api/v1/areas/{areaId}/versions/{ver}/next modelVersionsStartNext "model.edit"',
      'POST /api/v1/areas/{areaId}/versions/{ver}/submit modelVersionsSubmit "model.submit"',
    ]);
    for (const o of ops) for (const p of [o['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
  });

  it('[RP-R01] 회수 경로는 만들지 않는다 — approvals approvalsWithdraw(x-perm에 model.submit)를 쓴다', () => {
    expect(ops.some((o) => o.path.endsWith('/withdraw'))).toBe(false);
    const appr = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments/approvals.openapi.json'), 'utf8')) as { paths: Record<string, Record<string, Op>> };
    expect(appr.paths['/api/v1/approvals/{id}/withdraw']!.post!['x-perm']).toContain('model.submit');
    expect(op('modelVersionsSubmit').description).toMatch(/approvalsWithdraw/);
  });

  it('[RP-R01] 확정 신청 오류 — 고정 중 409 CONFLICT_FROZEN · 결재 중 409 CONFLICT_STATE · 작업본 바뀜 409 CONFLICT_STALE_REVISION · 모델 검증 422 · collab 503 · 403', () => {
    for (const o of ops) for (const c of o['x-errors']) expect(ERROR_CODES as readonly string[], `${o.operationId} ${c}`).toContain(c);
    for (const o of ops) expect(o['x-errors'], o.operationId).toEqual(expect.arrayContaining(['FORBIDDEN', 'FORBIDDEN_SCOPE', 'NOT_FOUND']));
    const s = op('modelVersionsSubmit');
    expect(s['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_FROZEN', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE', 'VALIDATION_MODEL_CHECK', 'SERVER_UNAVAILABLE', 'FORBIDDEN_STALE_PERMISSION', 'SERVER_AUDIT_FAILED']));
    expect(httpStatusOf('VALIDATION_MODEL_CHECK')).toBe(422);
    expect(Object.keys(s.responses).sort()).toEqual(['201', '400', '401', '403', '404', '409', '422', '500', '503']);
    const blocked = s.responses['422']!.content!['application/json']!.examples!.VALIDATION_MODEL_CHECK!.value as { detail: { block: number; items: Array<{ grp: string; lvl: string }> } };
    expect(blocked.detail.block).toBeGreaterThan(0);
    for (const it2 of blocked.detail.items) {
      expect(MODEL_CHECK_GROUPS as readonly string[]).toContain(it2.grp);
      expect(MODEL_CHECK_LEVELS as readonly string[]).toContain(it2.lvl);
    }
  });

  it('[RP-R01] 확정 신청 — Idempotency-Key 필수 · expectedRev · expectedSeq · 사유 필수 · 201 { docId · snapshotId · snapshotHash · frozenSeq }', () => {
    const s = op('modelVersionsSubmit');
    expect((s.parameters ?? []).map((p) => p.$ref)).toContain('#/components/parameters/IdempotencyKey');
    expect(S.ModelSubmitRequest!.required).toEqual(['expectedRev', 'expectedSeq', 'title', 'why']);
    expect(S.ModelSubmitRequest!.properties!.why!.maxLength).toBe(1000);
    expect(S.ModelSubmitResult!.required).toEqual(['docId', 'snapshotId', 'snapshotHash', 'frozenSeq']);
    expect(s.requestBody?.required).toBe(true);
  });

  it('[RP-R01] 값 목록 · 해시 표기 — 버전 상태 · 고정 상태 · 사본 종류가 domain 상수와 같고, 해시는 sha256: + 64자', () => {
    expect(S.ModelVersionState!.enum).toEqual([...MODEL_VERSION_STATES]);
    expect(S.ModelFreezeState!.enum).toEqual([...MODEL_FREEZE_STATES]);
    expect(S.ModelSnapshotKind!.enum).toEqual([...MODEL_SNAPSHOT_KINDS]);
    expect(S.SnapHashLabel!.pattern).toBe(SNAP_HASH_LABEL_RE.source);
  });

  it('[RP-R01] 열람 범위(§13.2) — 결재 중 제출 사본은 신청자 · 결재선만이라는 설명이 목록 · 사본 · 항목 operation에 있다', () => {
    for (const id of ['modelVersionsList', 'modelVersionsGetSnapshot', 'approvalsListSnapshotItems']) expect(op(id).description, id).toMatch(/결재선/);
    expect(op('modelVersionsGetSnapshot').description).toMatch(/마지막 확정본/);
    expect(op('approvalsListSnapshotItems').parameters!.map((p) => p.name ?? p.$ref)).toEqual(expect.arrayContaining(['q', 'changed']));
  });

  it('[RP-R01][TP2601-03] 재신청마다 새 스냅샷 행 — 기존 스냅샷 재사용 문구 없음', () => {
    const d = op('modelVersionsSubmit').description!;
    expect(d).not.toMatch(/재사용/);
    expect(d).toMatch(/신청마다 새 model[.]snapshots 행/);
  });

  it('[RP-R01][TP2601-04] 비교 기준 = 제출 버전의 직전 확정본(신청 때 기록) — 영역의 최신 확정본이 아니다', () => {
    expect(S.ModelSnapshotMeta!.required).toEqual(expect.arrayContaining(['baseVer', 'baseHash', 'origin']));
    expect(S.SnapshotItemPage!.required).toEqual(expect.arrayContaining(['baseVer', 'baseHash']));
    const d = op('approvalsListSnapshotItems').description!;
    expect(d).toMatch(/신청 때 기록한/);
    expect(d).not.toMatch(/마지막 confirmed/);
    expect(JSON.stringify(S.SnapshotItemChange)).not.toMatch(/최신/);
  });

  it('[RP-R01][TP2601-05] 문서별 열람 거절은 404(존재를 숨김) — 403은 권한 없음 · 범위 밖 영역만', () => {
    for (const id of ['modelVersionsGetSnapshot', 'approvalsListSnapshotItems']) {
      const o = op(id);
      expect(o.description, id).toMatch(/404/);
      const ex403 = Object.values(o.responses['403']!.content!['application/json']!.examples!).map((e) => JSON.stringify(e.value));
      for (const e of ex403) expect(e, id).not.toMatch(/결재선|신청자|제출 사본/);
      expect(o.description, id).not.toMatch(/403 FORBIDDEN —|아니면 403 FORBIDDEN/);
    }
  });

  it('[RP-R01][TP2601-R1-02] 사본 고르기 — snapshotId 조회 인자 · hash만 올 때 선택 순서 · 열람 판정은 그 사본에 연결된 결재 문서', () => {
    const o = op('modelVersionsGetSnapshot');
    const p = o.parameters!.find((x) => x.name === 'snapshotId');
    expect(p?.in).toBe('query');
    expect(p?.schema?.format).toBe('uuid');
    const d = o.description!;
    expect(d).toMatch(/선택 순서/);
    expect(d).toMatch(/결재 중 > 확정 > 가장 최근/);
    expect(d).toMatch(/그 사본에 연결된 결재 문서/);
    expect(d).toMatch(/snapshotId와 hash가 둘 다/);
    const items = op('approvalsListSnapshotItems').description!;
    expect(items).toMatch(/문서의 snapshot_id 한 행/);
  });

  it('[RP-R01][F-449][TP2601-R2-01] 확정본 사본 = 모델 열람(model.view + 조회 범위)으로 허용 · docId는 호출자가 열람할 수 있는 문서 중 가장 최근일 때만', () => {
    const d = op('modelVersionsGetSnapshot').description!;
    expect(d).toMatch(/확정본\(kind confirmed\) 사본은 그 영역 모델 열람\(model\.view \+ 조회 범위\)으로 허용 — 연결 결재 문서 열람 여부와 무관/);
    expect(d).toMatch(/결재 중 · 반려 · 회수 사본은 연결 결재 문서 열람으로 판정/);
    expect(d).toMatch(/호출자가 열람할 수 있는 문서 중 가장 최근\(at · id 내림차순\)/);
    expect(d).toMatch(/없으면 확정본은 docId 없이\(null\) 허용 · 그 밖은 404/);
    expect(d).not.toMatch(/docId = 그 사본에 연결된 문서\(여럿이면 가장 최근\)/);
    const docId = S.ModelSnapshot!.properties!.docId!;
    expect(docId.type).toEqual(['string', 'null']);
    expect((docId as { description?: string }).description).toMatch(/열람할 수 있을 때만/);
    const items = op('approvalsListSnapshotItems').description!;
    expect(items).toMatch(/확정본 사본이어도 열람 판정은 경로의 그 결재 문서/);
  });

  it('[RP-R01][TP2601b-01] 열람자 문장 = rules canUserSeeDoc 그대로 — 결재 중은 신청자 · 결재선, 끝난 문서(반려 · 회수 · 완료)는 + 참조자 · appr.viewall', () => {
    for (const id of ['modelVersionsGetSnapshot', 'approvalsListSnapshotItems']) {
      const d = op(id).description!;
      expect(d, id).toMatch(/결재 중 문서 = 신청자 · 결재선/);
      expect(d, id).toMatch(/끝난 문서\(반려 · 회수 · 완료\) = 신청자 · 결재선 · 참조자\(cc\) · 조회 범위 안 appr\.viewall 권한자/);
      expect(d, id).not.toMatch(/반려 · 회수 사본\(ended\)은 그 결재 문서를 볼 수 있는 사람\(신청자 · 결재선/);
      expect(d, id).not.toMatch(/끝난 문서 = 조회 범위\)/);
      // [TP2601b-R1-01] 결재선 = rules onLine 그대로 — appr.da는 결재선과 무관, appr.final은 결재선에 final이 있거나 결재선 기록이 없을 때, appr.biz는 결재선에 biz가 있을 때
      expect(d, id).toMatch(/열람 판정은 rules canUserSeeDoc과 같다/);
      expect(d, id).toMatch(/appr\.da 권한자\(결재선 기록과 무관\)/);
      expect(d, id).toMatch(/appr\.final 권한자\(결재선에 final이 있거나 결재선 기록이 없을 때\)/);
      expect(d, id).toMatch(/appr\.biz 권한자\(결재선에 biz가 있을 때\)/);
      expect(d, id).not.toMatch(/그 문서 결재선 단계\(appr\.da · appr\.biz · appr\.final\)의 결재 권한자/);
    }
  });

  it('[RP-R01][TP2601b-02] 설명 · 오류 예시에 나오는 오류 코드는 모두 그 operation의 x-errors 안', () => {
    for (const o of ops) {
      const xs = new Set(o['x-errors']);
      const inText = [o.description ?? '', ...Object.values(o.responses).map((r) => (r as { description?: string }).description ?? '')].join(' ');
      for (const c of ERROR_CODES) if (new RegExp(`\\b${c}\\b`).test(inText)) expect(xs.has(c), `${o.operationId} 설명의 ${c}`).toBe(true);
      for (const [st, r] of Object.entries(o.responses)) {
        if (!/^[45]/.test(st)) continue;
        for (const m of Object.values(r.content ?? {})) for (const e of Object.values(m.examples ?? {})) {
          const c = (e.value as { code: string }).code;
          expect(xs.has(c), `${o.operationId} ${st} 예시 ${c}`).toBe(true);
        }
      }
    }
  });

  it('[RP-R01][TP2601-06] 422 예시에 논리/물리 미동기화(sync · syncPend) 항목', () => {
    const v = op('modelVersionsSubmit').responses['422']!.content!['application/json']!.examples!.VALIDATION_MODEL_CHECK!.value as { detail: { items: Array<{ grp: string; code: string }> } };
    expect(v.detail.items.some((i) => i.grp === 'sync' && i.code === 'syncPend')).toBe(true);
  });

  it('[RP-R01] 모든 예시(요청 · 응답)가 자기 스키마에 맞고 오류 예시 code가 그 상태와 맞는다', () => {
    let n = 0;
    for (const o of ops) {
      const medias: Array<[string, Media]> = [
        ...Object.entries(o.responses).flatMap(([st, r]) => Object.values(r.content ?? {}).map((m) => [st, m] as [string, Media])),
        ...Object.values(o.requestBody?.content ?? {}).map((m) => ['req', m] as [string, Media]),
      ];
      for (const [st, m] of medias) {
        const values = [m.example, ...Object.values(m.examples ?? {}).map((e) => e.value)].filter((v) => v !== undefined);
        for (const v of values) {
          n++;
          expect(violations(v, m.schema!), `${o.operationId} ${st}`).toEqual([]);
          if (/^[45]/.test(st)) expect(httpStatusOf((v as { code: string }).code), `${o.operationId} ${st}`).toBe(Number(st));
        }
      }
      const ok = Object.entries(o.responses).find(([st]) => st.startsWith('2'))![1];
      expect(ok.content?.['application/json']?.example, o.operationId).toBeDefined();
    }
    expect(n).toBeGreaterThan(30);
  });

  it('[RP-R01] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 6개');
    expect(code).toBe(0);
  });
});

describe('T-P2-602a 재검사 계약 칸', () => {
  it('[ARCH-13.3] 422 detail 스키마 — ModelCheckBlockedDetail(stdJudged · syncBasis) · ModelCheckItem(grp · lvl = domain 상수, rel · sync 선택)', () => {
    const D = S.ModelCheckBlockedDetail!;
    expect(D.required).toEqual(['block', 'warn', 'items']);
    expect(D.properties!.items!.items!.$ref).toBe('#/components/schemas/ModelCheckItem');
    expect(D.properties!.stdJudged!.type).toBe('boolean');
    expect(D.properties!.syncBasis!.enum).toEqual(['phys', 'none']);
    const I = S.ModelCheckItem!;
    expect(I.properties!.grp!.enum).toEqual([...MODEL_CHECK_GROUPS]);
    expect(I.properties!.lvl!.enum).toEqual([...MODEL_CHECK_LEVELS]);
    expect(I.required).not.toContain('rel');
    expect(Object.keys(I.properties!)).toEqual(expect.arrayContaining(['sync', 'rel']));
  });

  it('[ARCH-13.3] 422 예시 detail이 스키마 칸만 · stdJudged · syncBasis를 싣는다', () => {
    const v = op('modelVersionsSubmit').responses['422']!.content!['application/json']!.examples!.VALIDATION_MODEL_CHECK!.value as { detail: Record<string, unknown> & { items: Array<Record<string, unknown>> } };
    expect(Object.keys(v.detail).every((k) => k in S.ModelCheckBlockedDetail!.properties!)).toBe(true);
    expect(v.detail).toMatchObject({ stdJudged: true, syncBasis: 'phys' });
    for (const it2 of v.detail.items) expect(Object.keys(it2).every((k) => k in S.ModelCheckItem!.properties!)).toBe(true);
  });

  it('[ARCH-13.3] 신청 설명 — 재검사 = modelCheck(검수 기준 v{check_ver} · stdJudge · phys · editing false) · 스냅샷 메타 checkVer', () => {
    const d = op('modelVersionsSubmit').description!;
    for (const w of ['modelCheck', 'check_ver', 'stdJudge', 'editing: false', 'syncBasis', '/internal/v1/freeze']) expect(d).toContain(w);
    const c = S.ModelSnapshotMeta!.properties!.checkVer!;
    expect(c.type).toEqual(['integer', 'null']);
    expect(c.minimum).toBe(1);
    expect(S.ModelSnapshotMeta!.required).not.toContain('checkVer');
  });
});

describe('T-P2-602a2 603 계약 공백 — 다음 작업 버전 · 참조자 후보 · 422 detail', () => {
  it('[BH-model-060][BH-model-061][BH-model-062][CX9-04] 다음 작업 버전 시작 — model.edit · Idempotency-Key · 201 만듦 / 200 이미 열린 다음 버전(멱등) · 409 CONFLICT_STATE detail.ver · 403 역할 바뀜', () => {
    const s = op('modelVersionsStartNext');
    expect((s.parameters ?? []).map((p) => p.$ref)).toEqual(['#/components/parameters/AreaId', '#/components/parameters/Ver', '#/components/parameters/IdempotencyKey', '#/components/parameters/ActorId']); // F-721(T-P3-001)
    expect(s.requestBody).toBeUndefined();
    expect(Object.keys(s.responses).sort()).toEqual(['200', '201', '400', '401', '403', '404', '409', '500']);
    for (const st of ['200', '201']) expect(s.responses[st]!.content!['application/json']!.schema!.$ref).toBe('#/components/schemas/ModelNextVersionResult');
    const R = S.ModelNextVersionResult!;
    expect(R.required).toEqual(['ver', 'baseVer', 'state', 'rev', 'created']);
    expect(R.properties!.state!.enum).toEqual(['edit', 'review']);
    expect(R.additionalProperties).toBe(false);
    expect(s.responses['200']!.content!['application/json']!.example).toMatchObject({ created: false });
    expect(s.responses['201']!.content!['application/json']!.example).toMatchObject({ created: true });
    expect(s['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'CONFLICT_DUPLICATE', 'FORBIDDEN_STALE_PERMISSION', 'FORBIDDEN_SCOPE']));
    const ex = s.responses['409']!.content!['application/json']!.examples!;
    expect((ex.stale!.value as { detail: { ver: number; reason: string } }).detail).toMatchObject({ reason: 'stale' });
    expect((ex.not_confirmed!.value as { detail: { reason: string } }).detail.reason).toBe('not_confirmed');
    expect(s.responses['409']!.content!['application/json']!.schema!.$ref).toBe('#/components/schemas/ModelNextVersionConflict');
    const d = s.description!;
    for (const w of ['nextModelVersion', 'startNextModelVersion', '605', '602c', 'Y.Doc', '지운 항목']) expect(d).toContain(w);
  });

  it('[TP2602a2-04] 409 — 상태 충돌(CONFLICT_STATE: reason · ver · state 필수)과 키 충돌(CONFLICT_DUPLICATE: field Idempotency-Key · reason reused | in_progress)을 따로 검증', () => {
    const v = mvValidator('ModelNextVersionConflict');
    const ex = op('modelVersionsStartNext').responses['409']!.content!['application/json']!.examples!;
    for (const [k, e] of Object.entries(ex)) expect(v(e.value), `${k}: ${JSON.stringify(v.errors)}`).toBe(true);
    expect(Object.keys(ex)).toEqual(expect.arrayContaining(['stale', 'not_confirmed', 'CONFLICT_DUPLICATE', 'idempotency_in_progress']));
    const stale = ex.stale!.value as { code: string; message: string; detail: Record<string, unknown> };
    // 공용 멱등 인터셉터가 처리 중이면 이 꼴을 돌려준다(idempotency.interceptor duplicate('idempotency_in_progress'))
    const inProg = { code: 'CONFLICT_DUPLICATE', message: 'm', field: 'Idempotency-Key', detail: { reason: 'idempotency_in_progress' }, requestId: 'r1' };
    expect(v(inProg), JSON.stringify(v.errors)).toBe(true);
    // 상태 충돌에서 ver · state 누락은 거부
    expect(v({ ...stale, detail: { reason: 'stale', state: 'confirmed' } })).toBe(false);
    expect(v({ ...stale, detail: { reason: 'stale', ver: 5 } })).toBe(false);
    // 섞인 꼴 거부 — 상태 충돌에 멱등 이유 · 키 충돌에 상태 이유 · 키 충돌에 field 없음
    expect(v({ ...stale, detail: { reason: 'idempotency_in_progress', ver: 5, state: 'confirmed' } })).toBe(false);
    expect(v({ ...inProg, detail: { reason: 'stale' } })).toBe(false);
    const { field: _f, ...noField } = inProg;
    expect(v(noField)).toBe(false);
  });

  it('[BH-model-353][BH-model-354] 참조자 후보 — model.submit · 최소 칸(id · name · roles만) · defaultIds · 후보 밖 cc는 400(신청 설명)', () => {
    const s = op('modelVersionsListCcCandidates');
    expect(s.method).toBe('GET');
    const L = S.CcCandidateList!;
    expect(L.required).toEqual(['items', 'defaultIds']);
    const C = deref(L.properties!.items!.items!);
    expect(Object.keys(C.properties!).sort()).toEqual(['id', 'name', 'roles']);
    expect(C.additionalProperties).toBe(false);
    expect(L.properties!.defaultIds!.maxItems).toBe(1);
    expect(s.description).toMatch(/iamListUsers/);
    expect(s.description).toMatch(/ccCandidatesOf/);
    expect(S.ModelSubmitRequest!.properties!.cc!.description).toMatch(/modelVersionsListCcCandidates/);
    expect(S.ModelSubmitRequest!.properties!.cc!.description).toMatch(/400 VALIDATION_FORMAT/);
  });

  it('[TP2602a2-05] 참조자 후보 공개 범위 — 그 영역 시스템 담당(inScope)만 · 범위로 먼저 거른 뒤 이름순 500명 · 기본값', () => {
    const d = op('modelVersionsListCcCandidates').description!;
    for (const w of ['inScope', '다른 영역 전용', '먼저 거른 뒤', 'CC_CANDIDATES_MAX']) expect(d).toContain(w);
    expect(S.CcCandidateList!.description).toMatch(/담당/);
    expect(S.ModelSubmitRequest!.properties!.cc!.description).toMatch(/담당/);
  });

  it('[F-485] 422 detail 스키마 연결 — ModelCheckBlockedError.detail = ModelCheckBlockedDetail · 예시가 그 스키마에 맞는다', () => {
    const m = op('modelVersionsSubmit').responses['422']!.content!['application/json']!;
    expect(m.schema!.$ref).toBe('#/components/schemas/ModelCheckBlockedError');
    const E = S.ModelCheckBlockedError!;
    expect(E.required).toEqual(['code', 'message', 'detail']);
    expect(E.properties!.detail!.$ref).toBe('#/components/schemas/ModelCheckBlockedDetail');
    expect(E.properties!.code!.const).toBe('VALIDATION_MODEL_CHECK');
    expect(violations(m.examples!.VALIDATION_MODEL_CHECK!.value, m.schema!)).toEqual([]);
    expect(violations({ code: 'VALIDATION_MODEL_CHECK', message: 'x', detail: { block: 'x' } }, m.schema!)).not.toEqual([]);
  });

  it('[F-455] 비교 수 서버 operation은 두지 않는다(rules modelDiffCount — FE가 기준 사본 + 지금 문서로 계산)', () => {
    expect(ops.some((o) => /diff/i.test(o.path))).toBe(false);
    expect(op('modelVersionsGetSnapshot').description).toMatch(/modelDiffCount/);
  });
});
