import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import { NOTIFY_APP_OFF_KINDS, NOTIFY_CHIPS, NOTIFY_KINDS, NOTIFY_LIMITS, NOTIFY_MAIL_OFF_KINDS, SSE_BYE, SSE_CHANGED, SSE_DICT_ID, SSE_EVENTS, SSE_LIMITS, SSE_REFETCH, checkNotifyPrefsBody, checkNotifyReadBody } from '@neodb/domain';
import { PERMS, apprStats } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { OPEN_OPERATIONS_FILE, PACKAGE_ROOT } from '../src/cli/shared.js';

// T-P3-701 알림 계약 조각 — 702(BE) · 703(FE)이 이것만 보고 시작하므로 예시가 스키마 · 도메인 함수와 맞는지까지 본다.
type Json = Record<string, unknown>;
type Op = { operationId: string; description: string; 'x-perm': unknown; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string; in?: string }>; requestBody?: { content: Record<string, { examples: Record<string, { value: unknown }> }> }; responses: Record<string, { content?: Record<string, { schema: Json; example?: unknown; examples?: Record<string, { value: Json }> }>; headers?: Json }> };
const FILE = resolve(PACKAGE_ROOT, 'contract/fragments/notify.openapi.json');
const doc = JSON.parse(readFileSync(FILE, 'utf8')) as { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Json & { enum?: unknown[]; properties: Record<string, Json> }> } };
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const op = (id: string) => ops.find((o) => o.operationId === id)!;
const open = (JSON.parse(readFileSync(OPEN_OPERATIONS_FILE, 'utf8')) as { operations: Array<{ operationId: string; method: string; path: string; perm: string }> }).operations;
const SESSION_OPS = ['eventsSubscribe', 'notifyGetPrefs', 'notifyList', 'notifyMarkRead', 'notifySetPrefs'];

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema({ $id: 'frag', components: doc.components });
const errs = (schema: string, v: unknown) => { const f = ajv.getSchema(`frag#/components/schemas/${schema}`)!; return f(v) ? [] : (f.errors ?? []).map((e) => `${e.instancePath} ${e.message}`); };

describe('계약 조각 notify', () => {
  it('[MD-27] operation 여섯 — 세션 다섯은 허용 목록과 넷 다 같고, 집계만 권한 id', () => {
    expect(ops.map((o) => `${o.operationId} ${o.method} ${o.path}`).sort()).toEqual([
      'approvalsGetStats GET /api/v1/approval-stats', 'eventsSubscribe GET /api/v1/events', 'notifyGetPrefs GET /api/v1/notify-prefs', 'notifyList GET /api/v1/notifications',
      'notifyMarkRead POST /api/v1/notifications/read', 'notifySetPrefs PUT /api/v1/notify-prefs']);
    for (const id of SESSION_OPS) {
      const o = op(id);
      expect(o['x-perm'], id).toBe('@session');
      expect(open.find((x) => x.operationId === id), id).toMatchObject({ method: o.method, path: o.path, perm: '@session' });
      expect(o.description, id).toContain('@session 근거');
      expect(o.path).not.toContain('{');
      for (const p of o.parameters ?? []) expect(`${p.$ref ?? p.name}`).not.toMatch(/user/i);
    }
  });

  it('[MD-37] 집계 권한 = 결재를 맡은 사람(DA · 기관 담당자) · Admin — 감리 · 모델러 · 업무 담당자는 아니다(목업 approvals.html 193줄)', () => {
    const ids = op('approvalsGetStats')['x-perm'] as string[];
    expect(ids).toEqual(['appr.da', 'appr.final', 'settings']);
    expect([...new Set(PERMS.filter((p) => ids.includes(p.id)).flatMap((p) => p.roles))].sort()).toEqual(['admin', 'da', 'owner']);
  });

  it('계약 검사(C1 ~ C13) 통과', async () => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((m: unknown) => void out.push(String(m)));
    const e = vi.spyOn(console, 'error').mockImplementation((m: unknown) => void out.push(String(m)));
    const code = await checkMain([FILE], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/notify.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.filter((x) => /위반|:/.test(x) && code !== 0)).toEqual([]);
    expect(code).toBe(0);
  });

  it('[MD-27] 값 목록 · 상한이 domain과 같다', () => {
    const S = doc.components.schemas;
    expect(S.NotifyKind!.enum).toEqual([...NOTIFY_KINDS]);
    expect((S.NotifyPrefsBody!.properties.appOff as { items: Json }).items.enum).toEqual([...NOTIFY_APP_OFF_KINDS]);
    expect((S.NotifyPrefsBody!.properties.mailOff as { items: Json }).items.enum).toEqual([...NOTIFY_MAIL_OFF_KINDS]);
    const chip = op('notifyList').parameters!.find((p) => p.name === 'chip') as unknown as { schema: Json };
    expect(chip.schema.enum).toEqual(NOTIFY_CHIPS.map((c) => c.chip));
    expect(JSON.stringify(S.NotifyReadBody)).toContain(`"maxItems":${NOTIFY_LIMITS.readIds}`);
  });

  it('[MD-27] 요청 예시가 도메인 본문 검사를 통과한다', () => {
    const ex = (id: string) => Object.values(op(id).requestBody!.content['application/json']!.examples).map((x) => x.value);
    for (const v of ex('notifyMarkRead')) { expect(checkNotifyReadBody(v).ok).toBe(true); expect(errs('NotifyReadBody', v)).toEqual([]); }
    for (const v of ex('notifySetPrefs')) { expect(checkNotifyPrefsBody(v).ok).toBe(true); expect(errs('NotifyPrefsBody', v)).toEqual([]); }
    expect(errs('NotifyReadBody', {})).not.toEqual([]);
    expect(errs('NotifyPrefsBody', { appOff: ['appr'], mailOff: [] })).not.toEqual([]);
  });

  it('[MD-27] 200 예시가 응답 스키마에 맞는다', () => {
    for (const o of ops.filter((x) => x.operationId !== 'eventsSubscribe')) {
      const m = o.responses['200']!.content!['application/json']!;
      expect(errs(String(m.schema.$ref).split('/').pop()!, m.example), o.operationId).toEqual([]);
    }
  });

  it('[MD-37] 집계 응답 스키마 = rules apprStats 결과 모양', () => {
    const s = apprStats([{ id: 'REQ-1', title: 't', type: 'dict', step: 'da', req: 'a', reqName: '가', line: ['da', 'final'], createdAt: '2026-12-01T00:00:00Z', doneAt: null, hist: [], n: 1, items: [{ status: 'rejected', why: '중복' }] }], { period: 'all', type: '', now: new Date('2026-12-11T00:00:00Z'), slaDays: 3 });
    expect(errs('ApprovalStats', s)).toEqual([]);
  });

  it('[ARCH-13.6] SSE — text/event-stream · Last-Event-ID · 이벤트마다 예시가 그 스키마에 맞고, 끊는 이유 · 하트비트 · 탭 수가 명세에 있다', () => {
    const o = op('eventsSubscribe');
    const media = o.responses['200']!.content!['text/event-stream']!;
    expect(media.schema.type).toBe('string');
    expect(o.parameters!.map((p) => p.name ?? p.$ref)).toEqual(['Last-Event-ID']);
    const x = (doc.paths['/api/v1/events']!.get as unknown as { 'x-sse': { events: Record<string, { schema: string; id: boolean; example: unknown }>; bye: unknown; limits: unknown } })['x-sse'];
    expect(Object.keys(x.events)).toEqual([...SSE_EVENTS]);
    for (const [k, e] of Object.entries(x.events)) expect(errs(e.schema.split('/').pop()!, e.example), k).toEqual([]);
    expect(Object.entries(x.events).filter(([, e]) => e.id).map(([k]) => k)).toEqual(['notification']);
    expect(x.bye).toEqual(SSE_BYE);
    expect(x.limits).toEqual(SSE_LIMITS);
    // [TP3701-05] changed는 다시 보내지 않으므로 ready를 받을 때마다(다시 붙음 · LISTEN 복구) 알림과 changed 대상을 모두 다시 읽는다
    expect((x as unknown as { refetchOnReady: unknown }).refetchOnReady).toEqual(SSE_REFETCH);
    // [F-1159] changed.what = domain SSE_CHANGED(사전 dict 포함) · 사전은 고정 id만(내용 없음)
    expect(((doc.components.schemas as Record<string, { properties: Record<string, { enum?: unknown; description?: string }> }>).SseChanged!.properties.what!.enum)).toEqual([...SSE_CHANGED]);
    expect(errs('SseChanged', { what: 'dict', id: SSE_DICT_ID })).toEqual([]);
    expect((doc.components.schemas as Record<string, { properties: Record<string, { description?: string }> }>).SseChanged!.properties.id!.description).toContain(`dict = '${SSE_DICT_ID}'`);
    expect(o.description.split('**재연결**')[1]!.split('**하트비트**')[0]).toContain('사전');
    for (const w of ['ready를 받을 때마다', 'changed는 다시 보내지 않', '결재함', '작성 상태', '모델 잠금', 'LISTEN']) expect(o.description.split('**재연결**')[1]!.split('**하트비트**')[0], w).toContain(w);
    for (const w of ['Last-Event-ID', 'bye', '하트비트', '여러 탭', 'iam_sess_rev', 'X-Accel-Buffering']) expect(o.description, w).toContain(w);
  });

  it('설정 저장은 If-Match · 409 · 행위자 확인, 읽음 처리는 행위자 확인', () => {
    expect(op('notifySetPrefs').parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
    expect(op('notifySetPrefs')['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'VALIDATION_FORMAT', 'SESSION_ACTOR_MISMATCH']));
    expect(op('notifyMarkRead').parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/ActorId']);
    expect(op('notifyGetPrefs').responses['200']!.headers).toHaveProperty('ETag');
  });
});
