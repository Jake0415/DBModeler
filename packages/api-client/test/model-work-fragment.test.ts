import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ERROR_CODES, MODEL_VERSION_STATES, WORK_AUDIT_ACTS, WORK_LABEL_STS, WORK_REVIEW_STEP_NAME, WORK_SET_DENY_REASONS, WORK_SET_STS, WORK_STALE_CODE, WORK_STS,
  checkWorkSetBody, httpStatusOf, type WorkState,
} from '@neodb/domain';
import { PERM_IDS, nextWork, planWorkSet, workLabel } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P2-G6F12 작성 상태(FB-3) 계약 조각(contract/fragments/model-work.openapi.json).
 * BE(G6F12b) · FE(G6F12c)가 이어받는다 — ① 조각 규칙(api:check C1 ~ C13) ② 값 목록 = domain 상수 ③ 요청 스키마 = checkWorkSetBody
 * ④ 응답 스키마 = rules planWorkSet · nextWork가 만드는 모양 ⑤ 오류 예시 = 코드 · 상태 ⑥ 읽기 칸(버전 · 영역)과 workLabel 입력.
 */
const FRAGMENT = resolve(PACKAGE_ROOT, 'contract/fragments/model-work.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');
type Schema = { $ref?: string; type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: unknown; oneOf?: Schema[]; description?: string; 'x-adds-to'?: string[] };
type Media = { schema?: Schema; example?: unknown; examples?: Record<string, { value: Record<string, unknown> }> };
type Op = {
  operationId: string; description: string; 'x-perm': string; 'x-errors': string[]; parameters: Array<{ $ref?: string; name?: string }>;
  requestBody: { required: boolean; content: Record<string, Media> }; responses: Record<string, { description: string; content: Record<string, Media> }>;
};
const doc = JSON.parse(readFileSync(FRAGMENT, 'utf8')) as { info: { description: string }; paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters: Record<string, unknown> } };
const S = doc.components.schemas;
const PATH = '/api/v1/areas/{areaId}/versions/{ver}/work';
const op = doc.paths[PATH]!.put!;
const media = (status: string): Media => op.responses[status]!.content['application/json']!;
const examples = (status: string) => Object.entries(media(status).examples ?? {}).map(([name, e]) => ({ name, value: e.value }));

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'mw', components: doc.components });
const valid = (name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`mw#/components/schemas/${name}`)!;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};
const schemaName = (s: Schema | undefined): string => String(s?.$ref).split('/').pop()!;

const T1 = '2026-12-01T00:10:00.000Z';
const T2 = '2026-12-09T03:00:00.000Z';
const ctx = { ver: 3, now: T2, by: 'tmod' };
const live = { state: 'edit', archived: false, deleted: false } as const;
const doing: WorkState = { ver: 3, st: 'doing', rev: 1, startAt: T1 };

describe('model-work 계약 조각 — operation · 권한 · 오류', () => {
  it('[BH-model-530][BH-model-531] operation 하나 — PUT …/versions/{ver}/work modelVersionsSetWork, 권한은 이미 있는 model.edit(PERMS 변경 없음)', () => {
    const ops = Object.entries(doc.paths).flatMap(([p, item]) => Object.entries(item).map(([m, o]) => `${m.toUpperCase()} ${p} ${o.operationId} ${o['x-perm']}`));
    expect(ops).toEqual([`PUT ${PATH} modelVersionsSetWork model.edit`]);
    expect(PERM_IDS as readonly string[]).toContain(op['x-perm']);
    expect(op.parameters.map((p) => schemaName({ $ref: p.$ref }))).toEqual(['AreaId', 'Ver', 'ActorId']); // F-721 행위자 헤더(T-P3-001)
    expect(Object.keys(doc.components.parameters)).toEqual(['AreaId', 'Ver', 'ActorId']);
  });

  it('[BH-model-532][BH-model-533] x-errors — rev 다름 409 CONFLICT_STALE_REVISION · 결재 중 409 LOCK_HELD · 확정 · 보관 409 CONFLICT_STATE · 범위 밖 403 · 감사 실패 500', () => {
    for (const c of op['x-errors']) expect(ERROR_CODES as readonly string[], c).toContain(c);
    expect(op['x-errors']).toEqual(expect.arrayContaining([WORK_STALE_CODE, 'LOCK_HELD', 'CONFLICT_STATE', 'FORBIDDEN', 'FORBIDDEN_SCOPE', 'FORBIDDEN_STALE_PERMISSION', 'NOT_FOUND', 'VALIDATION_FORMAT', 'SERVER_AUDIT_FAILED']));
    expect(new Set(op['x-errors']).size).toBe(op['x-errors'].length);
    expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '401', '403', '404', '409', '500']);
  });

  it('[BH-model-532] 응답 예시의 오류 코드는 모두 x-errors 안이고 그 상태와 맞는다 — x-errors의 코드는 모두 예시가 있다', () => {
    const seen = new Set<string>();
    for (const st of Object.keys(op.responses).filter((s) => /^[45]/.test(s))) {
      for (const e of examples(st)) {
        const code = e.value.code as (typeof ERROR_CODES)[number];
        seen.add(code);
        expect(op['x-errors'], `${st} ${e.name}`).toContain(code);
        expect(httpStatusOf(code), `${st} ${e.name}`).toBe(Number(st));
        expect(typeof e.value.message, `${st} ${e.name}`).toBe('string');
      }
    }
    // SESSION_ACTOR_MISMATCH(F-721)도 409 WorkSetConflict의 oneOf 분기(SessionActorMismatchError)라 예시를 가진다(T-P3-001 수정 1 · TP3001-01)
    expect([...seen].sort()).toEqual([...op['x-errors']].sort());
    expect(op['x-errors']).toContain('SESSION_ACTOR_MISMATCH');
    expect(op.responses['409']!.description).toContain('SESSION_ACTOR_MISMATCH');
  });

  it('[BH-model-534] 설명 — 판정 함수 · 감사 act 두 개 · 알림 · 화면 몫이 적혀 있다', () => {
    for (const w of ['planWorkSet', 'nextWork', 'workTouch', WORK_AUDIT_ACTS.done, WORK_AUDIT_ACTS.doing, 'FORBIDDEN_SCOPE', 'LOCK_HELD', 'CONFLICT_STATE', WORK_STALE_CODE, '영역 담당', 'G6F12b']) {
      expect(op.description, w).toContain(w);
    }
    for (const c of op.description.match(/\b[A-Z]+(?:_[A-Z]+)+\b/g) ?? []) if ((ERROR_CODES as readonly string[]).includes(c)) expect(op['x-errors'], c).toContain(c);
  });

  it('[BH-model-530] 조각이 계약 검사(api:check 규칙 C1 ~ C13)를 통과한다', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([FRAGMENT], { openOperationsFile: EMPTY_OPEN });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain('계약 검사 통과 — operation 1개');
    expect(code).toBe(0);
  });
});

describe('model-work 계약 조각 — 값 목록 · 요청 · 응답 모양', () => {
  it('[BH-model-528][BH-system-077] 값 목록이 domain 상수와 같다', () => {
    expect(S.WorkSt!.enum).toEqual([...WORK_STS]);
    expect(S.WorkSetSt!.enum).toEqual([...WORK_SET_STS]);
    expect(S.WorkLabelSt!.enum).toEqual([...WORK_LABEL_STS]);
    expect(S.WorkReviewStep!.enum).toEqual(Object.keys(WORK_REVIEW_STEP_NAME));
    expect(S.WorkSetDenyReason!.enum).toEqual(WORK_SET_DENY_REASONS.filter((r) => r !== 'deleted'));
    expect(S.WorkLockedConflict!.properties!.detail!.properties!.state!.enum).toEqual([...MODEL_VERSION_STATES]);
  });

  it('[BH-model-530][BH-model-533] 요청 본문 — 스키마가 받는 것과 checkWorkSetBody가 받는 것이 같다', () => {
    expect(schemaName(op.requestBody.content['application/json']!.schema)).toBe('WorkSetRequest');
    expect(op.requestBody.required).toBe(true);
    const cases: unknown[] = [
      { st: 'done', expectRev: 0 }, { st: 'doing', expectRev: 7 },
      { st: 'todo', expectRev: 0 }, { st: 'review', expectRev: 0 }, { expectRev: 0 }, { st: 'done' }, { st: 'done', expectRev: -1 }, { st: 'done', expectRev: 1.5 },
      { st: 'done', expectRev: '1' }, { st: 'done', expectRev: 0, by: 'x' }, null, 'done', [],
    ];
    for (const c of cases) expect(valid('WorkSetRequest', c) === true, JSON.stringify(c)).toBe(checkWorkSetBody(c).ok);
    const reqEx = Object.values(op.requestBody.content['application/json']!.examples ?? {}).map((e) => e.value);
    expect(reqEx.length).toBeGreaterThanOrEqual(2);
    for (const v of reqEx) expect(checkWorkSetBody(v).ok, JSON.stringify(v)).toBe(true);
  });

  it('[BH-model-530][BH-model-531] 200 = WorkState — rules가 만드는 기록(작업 완료 표시 · 풀기 · 첫 기록 · 그대로)이 모두 스키마에 맞는다', () => {
    expect(schemaName(media('200').schema)).toBe('WorkState');
    expect(valid('WorkState', media('200').example)).toBe(true);
    const made = [
      planWorkSet(doing, live, { st: 'done', expectRev: 1 }, ctx),
      planWorkSet(nextWork(doing, 'done', ctx), live, { st: 'doing', expectRev: 2 }, ctx),
      planWorkSet(null, live, { st: 'done', expectRev: 0 }, ctx),
      planWorkSet(doing, live, { st: 'doing', expectRev: 1 }, ctx),
    ];
    expect(made.map((p) => p.kind)).toEqual(['set', 'set', 'set', 'same']);
    for (const p of made) expect(valid('WorkState', (p as { work: WorkState }).work), JSON.stringify(p)).toBe(true);
    expect(valid('WorkState', { ...doing, extra: 1 })).not.toBe(true);
    expect(valid('WorkState', { ver: 3, st: 'doing', rev: 0, startAt: T1 })).not.toBe(true);
    expect(valid('WorkState', { ver: 3, st: 'doing', rev: 1 })).not.toBe(true);
    expect(valid('WorkState', { ...doing, startAt: '2026-12-01' })).not.toBe(true);
  });

  it('[BH-model-532][BH-model-533] 409 = WorkSetConflict — rev 다름은 지금 기록(또는 null), 잠김은 이유 · 상태. 예시가 모두 스키마에 맞는다', () => {
    expect(schemaName(media('409').schema)).toBe('WorkSetConflict');
    expect(S.WorkSetConflict!.oneOf!.map(schemaName)).toEqual(['WorkStaleConflict', 'WorkLockedConflict', 'SessionActorMismatchError']); // F-721 행위자 거절 분기(TP3001-01)
    const ex = examples('409');
    expect(ex.map((e) => `${e.name}:${String(e.value.code)}`)).toEqual([
      'stale:CONFLICT_STALE_REVISION',
      'staleNone:CONFLICT_STALE_REVISION',
      'review:LOCK_HELD',
      'confirmed:CONFLICT_STATE',
      'archived:CONFLICT_STATE',
      'SESSION_ACTOR_MISMATCH:SESSION_ACTOR_MISMATCH',
      'SESSION_ACTOR_MISMATCH_missing:SESSION_ACTOR_MISMATCH',
    ]);
    for (const e of ex) expect(valid('WorkSetConflict', e.value), e.name).toBe(true);
    const stale = planWorkSet(doing, live, { st: 'done', expectRev: 9 }, ctx) as { kind: 'stale'; work: WorkState | null };
    expect(valid('WorkStaleConflict', { code: WORK_STALE_CODE, message: 'm', detail: { work: stale.work } })).toBe(true);
    expect(valid('WorkStaleConflict', { code: WORK_STALE_CODE, message: 'm', detail: {} })).not.toBe(true);
    expect(valid('WorkLockedConflict', { code: 'LOCK_HELD', message: 'm', detail: { reason: 'deleted', state: 'edit' } })).not.toBe(true);
    expect(valid('WorkLockedConflict', { code: 'NOT_FOUND', message: 'm', detail: { reason: 'review', state: 'review' } })).not.toBe(true);
  });

  it('[BH-model-532] 잠김 예시의 이유 ↔ 코드 — review는 LOCK_HELD, confirmed · archived는 CONFLICT_STATE(rules planWorkSet deny 이유와 같은 값)', () => {
    const byReason = Object.fromEntries(examples('409').filter((e) => e.value.code !== WORK_STALE_CODE && e.value.code !== 'SESSION_ACTOR_MISMATCH').map((e) => [(e.value.detail as { reason: string }).reason, e.value.code]));
    expect(byReason).toEqual({ review: 'LOCK_HELD', confirmed: 'CONFLICT_STATE', archived: 'CONFLICT_STATE' });
    expect(planWorkSet(doing, { ...live, state: 'review' }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'review' });
    expect(planWorkSet(doing, { ...live, state: 'confirmed' }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'confirmed' });
    expect(planWorkSet(doing, { ...live, archived: true }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'archived' });
  });
});

describe('model-work 계약 조각 — 읽기 칸(버전 · 영역)', () => {
  it('[BH-model-528] 버전 읽기 칸 — work(WorkState | null) 필수, 더할 곳 = model-versions ModelVersionSummary · catalog ModelVersion', () => {
    const f = S.WorkVersionFields!;
    expect(f.required).toEqual(['work']);
    expect(f['x-adds-to']).toEqual(['model-versions.openapi.json#/components/schemas/ModelVersionSummary', 'catalog.openapi.json#/components/schemas/ModelVersion']);
    expect(valid('WorkVersionFields', { work: null })).toBe(true);
    expect(valid('WorkVersionFields', { work: doing })).toBe(true);
    expect(valid('WorkVersionFields', {})).not.toBe(true);
    for (const target of f['x-adds-to']!) {
      const [file, ptr] = target.split('#/components/schemas/');
      const other = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments', file!), 'utf8')) as { components: { schemas: Record<string, Schema> } };
      expect(other.components.schemas[ptr!], target).toBeDefined();
    }
  });

  it('[BH-system-019][BH-system-076][BH-system-077] 영역 읽기 칸 — 테이블 수 · 담당 이름 · 결재 단계 · 신청 시각(시스템 홈 영역 표 · 상태 칩)', () => {
    const f = S.WorkAreaFields!;
    expect(f.required).toEqual(['tables', 'ownerName', 'reviewStep', 'submittedAt']);
    expect(f['x-adds-to']).toEqual(['catalog.openapi.json#/components/schemas/Area']);
    expect(valid('WorkAreaFields', { tables: 0, ownerName: null, reviewStep: null, submittedAt: null })).toBe(true);
    expect(valid('WorkAreaFields', { tables: 12, ownerName: '김모델', reviewStep: 'da', submittedAt: T2 })).toBe(true);
    expect(valid('WorkAreaFields', { tables: -1, ownerName: null, reviewStep: null, submittedAt: null })).not.toBe(true);
    expect(valid('WorkAreaFields', { tables: 1, ownerName: null, reviewStep: 'done', submittedAt: null })).not.toBe(true);
    expect(valid('WorkAreaFields', { tables: 1, ownerName: null, reviewStep: null })).not.toBe(true);
  });

  it('[BH-system-076][TP2G6F12-01] 테이블 수 = 호출자가 열람할 수 있는 모델 기준 — 결재 중 제출 사본을 볼 수 없으면 마지막 확정본(없으면 0), 설계 §13.2 집계 필터', () => {
    const f = S.WorkAreaFields!;
    const d = f.properties!.tables!.description!;
    for (const w of ['호출자가 열람할 수 있는 모델', '결재 중', '신청자 · 결재선', '마지막 확정본', '없으면 0', '§13.2', 'areaView', 'canUserSeeDoc']) expect(d, w).toContain(w);
    expect(d.startsWith('지금 버전(version.ver)의 살아 있는 엔터티 수')).toBe(false);
    expect(f.description, '영역 칸 설명').toContain('열람');
    // 단계 이름 · 시각은 열람 제한 대상이 아니다(그대로)
    for (const k of ['reviewStep', 'submittedAt']) expect(f.properties![k]!.description, k).not.toContain('열람할 수 있는');
  });

  // D-071 G6F12 행 — 읽기 칸을 catalog Area로 옮겼다(T-P2-G6F12b, 조정자 허용 예외). 옮기기 전 ‘겹치지 않는다’ 기대를 ‘옮긴 뒤’ 기대로 바꿈
  it('[BH-system-019] 영역 읽기 칸이 catalog Area에 옮겨져 있다(D-071) — 네 칸은 같은 이름 · 같은 형 · 필수, 기존 칸의 이름 · 형 · 필수 여부는 그대로', () => {
    const f = S.WorkAreaFields!;
    const catalog = JSON.parse(readFileSync(resolve(PACKAGE_ROOT, 'contract/fragments/catalog.openapi.json'), 'utf8')) as { components: { schemas: Record<string, Schema> } };
    const area = catalog.components.schemas.Area!;
    // 옮긴 네 칸 — 조각 WorkAreaFields의 칸 정의와 글자까지 같고 모두 필수
    expect(Object.keys(f.properties!)).toEqual(['tables', 'ownerName', 'reviewStep', 'submittedAt']);
    for (const k of Object.keys(f.properties!)) {
      expect(area.properties![k], k).toEqual(f.properties![k]);
      expect(area.required, `${k} 필수`).toContain(k);
    }
    // 기존 칸 — 이름 · 형 · 필수 여부 그대로
    const OLD = {
      id: { type: 'string' }, systemCode: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
      owner: { type: ['string', 'null'], description: '담당 사용자 id' }, off: { type: 'boolean' }, rev: { type: 'integer', minimum: 1 },
      version: { $ref: '#/components/schemas/ModelVersion' },
    };
    for (const [k, v] of Object.entries(OLD)) expect(area.properties![k], k).toEqual(v);
    // 칸은 기존 여덟 + 옮긴 넷 + 선택 칸 다섯(T-P2-G6F18 noEditor · reviewDocId, T-P3-052 bad, T-P6-405 lifeState · purgeDate — 필수 아님), 필수는 기존 여덟 + 옮긴 넷(순서 포함)
    expect(Object.keys(area.properties!)).toEqual([...Object.keys(OLD), ...Object.keys(f.properties!), 'noEditor', 'reviewDocId', 'bad', 'lifeState', 'purgeDate']);
    expect(area.required).toEqual([...Object.keys(OLD), ...f.required!]);
    // 옮긴 칸이 가리키는 스키마도 catalog 조각에 같은 모양으로 있다
    expect(catalog.components.schemas.WorkReviewStep).toEqual(S.WorkReviewStep);
  });

  it('[BH-system-019][BH-system-076] 읽기 칸만으로 합친 이름이 나온다 — 확정 영역은 ‘확정 v<n>’, 빈 영역은 ‘작업 전’, 결재 중은 ‘검토 중(단계)’', () => {
    type Row = { version: { ver: number; state: (typeof MODEL_VERSION_STATES)[number]; work: WorkState | null }; tables: number; ownerName: string | null; reviewStep: 'da' | 'biz' | 'final' | null; submittedAt: string | null };
    const label = (r: Row) => workLabel(r.version.work, { state: r.version.state, ver: r.version.ver, step: r.reviewStep }, r.tables);
    const rows: Array<[Row, string, string]> = [
      [{ version: { ver: 5, state: 'confirmed', work: null }, tables: 12, ownerName: '김모델', reviewStep: null, submittedAt: T1 }, 'confirmed', '확정 v5'],
      [{ version: { ver: 1, state: 'edit', work: null }, tables: 0, ownerName: null, reviewStep: null, submittedAt: null }, 'todo', '작업 전'],
      [{ version: { ver: 1, state: 'edit', work: null }, tables: 4, ownerName: null, reviewStep: null, submittedAt: null }, 'doing', '작업 중'],
      [{ version: { ver: 3, state: 'edit', work: nextWork(doing, 'done', ctx) }, tables: 4, ownerName: '박설계', reviewStep: null, submittedAt: null }, 'done', '작업 완료 · 결재 전'],
      [{ version: { ver: 3, state: 'review', work: doing }, tables: 4, ownerName: '박설계', reviewStep: 'biz', submittedAt: T2 }, 'review', '검토 중(업무 검토)'],
    ];
    for (const [r, st, text] of rows) {
      const { version, ...area } = r;
      expect(valid('WorkAreaFields', area), text).toBe(true);
      expect(valid('WorkVersionFields', { work: version.work }), text).toBe(true);
      expect(label(r)).toMatchObject({ st, text });
    }
  });
});

describe('[F-723] WorkSetDenyReason 설명 — 지운 영역은 403 FORBIDDEN_SCOPE(D-071 허용 예외는 modelVersionsSetWork 하나)', () => {
  it('[F-723] 설명에 ‘404 NOT_FOUND’가 남아 있지 않고 deleted는 403 FORBIDDEN_SCOPE로 적혀 있다 — 연산 응답 · x-errors와 같다', () => {
    const d = S.WorkSetDenyReason!.description!;
    expect(d).not.toMatch(/404|NOT_FOUND/);
    expect(d).toMatch(/deleted\(지운 영역\)는 403 FORBIDDEN_SCOPE/);
    expect(d).toContain('modelVersionsSetWork');
    expect(op['x-errors']).toContain('FORBIDDEN_SCOPE');
    expect(op.responses['404']!.description).toContain('지운 · 없는 영역은 403 FORBIDDEN_SCOPE');
  });
});
