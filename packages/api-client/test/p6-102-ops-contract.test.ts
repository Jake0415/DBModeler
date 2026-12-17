import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ERROR_CODES, OPS_ALERT_LEVELS, OPS_ALERT_STATES, OPS_CARD_KEYS, OPS_FRESHNESS, OPS_LEVELS, OPS_LIMITS, OPS_MAINTENANCE, OPS_RECOVER_WHYS, httpStatusOf,
  type OpsAlert, type OpsStatus,
} from '@neodb/domain';
import { OPS_ACK_DENY, OPS_PERM, PERM_IDS, opsRecoverPoint } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P6-102 계약② — SC-OPS 시스템 상태 조각(contract/fragments/ops.openapi.json). 201(api · worker) · 401(화면)이 이어받는다:
 * operation · 권한 · 오류 코드가 rules 판정(opsAckGate)과 맞는지, 스키마가 domain 형식(OpsStatus · OpsAlert)의 실제 값을 받아들이는지 본다.
 */
const FILE = resolve(PACKAGE_ROOT, 'contract/fragments/ops.openapi.json');
const EMPTY_OPEN = resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json');

type Media = { schema?: { $ref?: string } };
type Op = {
  operationId: string; description: string; summary: string; 'x-perm': string; 'x-errors': string[]; parameters?: Array<{ $ref?: string; name?: string; in?: string }>;
  requestBody?: unknown; responses: Record<string, { description: string; content?: Record<string, Media>; headers?: Record<string, unknown> }>;
};
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, { enum?: unknown[]; properties?: Record<string, { enum?: unknown[] }>; required?: string[] }>; parameters: Record<string, { name: string; in: string; schema: Record<string, unknown> }> } };
const doc = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { paths: {}, components: { schemas: {}, parameters: {} } }) as Doc;
const ops = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item).map(([m, o]) => ({ ...o, method: m.toUpperCase(), path })));
const opOf = (id: string) => ops.find((o) => o.operationId === id)!;
const paramsOf = (o: Op) => (o.parameters ?? []).map((p) => (p.$ref ? p.$ref.split('/').pop()! : `${p.in}:${p.name}`));

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
if (existsSync(FILE)) ajv.addSchema({ $id: 'ops', components: doc.components });
const valid = (name: string, v: unknown): true | string => {
  const f = ajv.getSchema(`ops#/components/schemas/${name}`);
  if (!f) return `스키마 없음 ${name}`;
  return (f(v) as boolean) ? true : JSON.stringify(f.errors);
};

async function apiCheck(): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([FILE], { openOperationsFile: EMPTY_OPEN });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

const READ_GUARD = ['AUTH_REQUIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'SESSION_PASSWORD_CHANGE_REQUIRED', 'SESSION_PASSWORD_EXPIRED', 'FORBIDDEN'];
const WRITE_GUARD = [...READ_GUARD, 'SESSION_ORIGIN_MISMATCH', 'SESSION_ACTOR_MISMATCH', 'FORBIDDEN_STALE_PERMISSION'];
const OPS: Array<{ id: string; route: string; params: string[]; errors: string[] }> = [
  { id: 'opsGetStatus', route: 'GET /api/v1/ops/status', params: [], errors: [...READ_GUARD, 'VALIDATION_MALFORMED', 'SERVER_INTERNAL', 'SERVER_UNAVAILABLE'] },
  { id: 'opsListAlerts', route: 'GET /api/v1/ops/alerts', params: ['AlertsState', 'AlertsCursor', 'AlertsLimit'], errors: [...READ_GUARD, 'VALIDATION_MALFORMED', 'SERVER_INTERNAL'] },
  {
    id: 'opsAckAlert', route: 'POST /api/v1/ops/alerts/{alertId}/ack', params: ['AlertId', 'IfMatch', 'ActorId'],
    errors: [...WRITE_GUARD, 'VALIDATION_MALFORMED', 'NOT_FOUND', 'CONFLICT_STALE_REVISION', 'CONFLICT_STATE', 'SERVER_INTERNAL', 'SERVER_AUDIT_FAILED'],
  },
];

const NOW = '2026-11-25T05:35:00Z';
const ALERT: OpsAlert = {
  id: '7a4c3a52-77e2-4c58-9a40-1c1c1d1e2f30', key: 'disk.data', level: 'warn', state: 'open', what: '데이터 저장 공간 74% — 80%를 넘으면 장애로 바뀝니다. 오래된 업로드 정리 또는 저장 공간 증설이 필요합니다.',
  since: '2026-11-25T00:05:00Z', last: NOW, to: ['admin'], count: 66, ack: null, resolvedAt: null, rev: 1,
};
function status(): OpsStatus {
  return {
    at: NOW, fresh: 'fresh', nextCheckAt: '2026-11-25T05:40:00Z',
    services: [{ name: 'neodb-api-1', role: '업무 API', level: 'ok', uptimeSec: 796_800, restarts1h: 0, version: '1.0.0-b20261125' }, { name: 'neodb-job-worker', role: '뒤에서 도는 작업', level: 'unk', uptimeSec: null, restarts1h: 0, version: null }],
    db: { connUsed: 18, connMax: 200, sizeBytes: 45_740_000_000 },
    backup: {
      lastOkAt: '2026-11-24T17:10:00Z', lastOkKind: 'diff', level: 'ok', walLastAt: '2026-11-25T05:34:00Z', walLevel: 'ok', recoverPoint: null, recoverWhy: 'not-tested', restoreTestAt: null,
      repoFreeBytes: 1_319_413_953_331, repoFreePct: 61,
    },
    runs: [{ id: 'run-20261125-0210', at: '2026-11-24T17:10:00Z', kind: 'diff', ok: true, durationSec: 840, sizeBytes: 3_328_599_654 }],
    disk: [{ key: 'data', name: '데이터 (DB · 파일)', usedBytes: 2_023_073_048_576, totalBytes: 4_398_046_511_104, pct: 46 }],
    queue: { wait: 2, run: 1, fail24: 0 },
    cards: Object.fromEntries(OPS_CARD_KEYS.map((k) => [k, { at: NOW, fresh: 'fresh' as const }])) as OpsStatus['cards'],
    jobs: [{ key: 'backup', name: '백업 (전체 · 차등)', cycle: '매일 02:10', level: 'ok', at: '2026-11-24T17:10:00Z', note: null }],
    cert: { level: 'ok', until: '2027-08-31', daysLeft: 279 }, clock: { level: 'ok', driftMs: 200, ntpSynced: true }, version: { level: 'ok', version: '1.0.0-b20261125', same: true },
    bundle: { name: 'neodb-bundle-1.0.0-b20261125', signed: true }, alerts: [ALERT],
  };
}

describe('T-P6-102 SC-OPS 조각 — 계약 검사 · operation · 권한', () => {
  it('조각이 있고 계약 검사(05 §3)를 통과한다', async () => {
    expect(existsSync(FILE)).toBe(true);
    const r = await apiCheck();
    expect(r.out).toContain('계약 검사 통과');
    expect(r.code).toBe(0);
  });

  it('[BH-ops-status-001][BH-ops-status-004][BH-ops-status-019] operation 3개 — 경로 · 권한 settings(이미 있는 권한 — PERMS 변경 없음) · 매개변수 · 오류', () => {
    expect(ops.map((o) => o.operationId).sort()).toEqual(OPS.map((o) => o.id).sort());
    expect(PERM_IDS).toContain(OPS_PERM);
    for (const x of OPS) {
      const o = opOf(x.id);
      expect(`${o.method} ${o.path}`, x.id).toBe(x.route);
      expect(o['x-perm'], x.id).toBe(OPS_PERM);
      expect(paramsOf(o), x.id).toEqual(x.params);
      expect([...o['x-errors']].sort(), x.id).toEqual([...x.errors].sort());
      for (const c of o['x-errors']) expect(ERROR_CODES, c).toContain(c);
      // 오류 상태마다 응답 칸이 있다
      for (const c of o['x-errors']) expect(Object.keys(o.responses), `${x.id} ${c}`).toContain(String(httpStatusOf(c)));
    }
  });

  it('[BH-ops-status-018] 확인 막는 이유(rules opsAckGate)의 오류 코드가 모두 x-errors에 있다 · 본문 없음', () => {
    const ack = opOf('opsAckAlert');
    for (const d of Object.values(OPS_ACK_DENY)) expect(ack['x-errors'], d.reason).toContain(d.code);
    expect(ack.requestBody).toBeUndefined();
    expect(ack.description).toContain('운영 알림 확인');
    expect(ack.description).toContain('detail.reason');
    expect(doc.components.schemas.OpsAckDenyReason!.enum).toEqual(Object.keys(OPS_ACK_DENY));
  });

  it('[BH-ops-status-004] 상태 조회는 마지막 확인 결과를 읽기만 한다(점검을 새로 돌리지 않음) · 2초 제한 · 부분 응답', () => {
    const d = opOf('opsGetStatus').description;
    expect(d).toContain('점검을 새로 돌리지 않는다');
    expect(d).toContain(`${OPS_LIMITS.statusTimeoutMs / 1000}초`);
    expect(d).toContain('확인 안 됨');
    expect(d).toContain('checks.stale');
    expect(opOf('opsGetStatus').responses['200']!.headers).toHaveProperty('Cache-Control');
  });

  it('[BH-ops-status-034] 점검 페이지는 정적 파일 — 조각에 점검 모드 operation이 없고 설명에 503 JSON 모양이 있다', () => {
    expect(ops.some((o) => /maintenance/i.test(o.path))).toBe(false);
    expect(JSON.stringify(doc)).toContain(OPS_MAINTENANCE.file);
    expect((doc as unknown as { info: { description: string } }).info.description).toContain(`retryAfter`);
  });
});

describe('T-P6-102 SC-OPS 조각 — 스키마가 domain 형식을 받아들인다', () => {
  it('값 목록이 domain과 같다', () => {
    const S = doc.components.schemas;
    expect(S.OpsLevel!.enum).toEqual([...OPS_LEVELS]);
    expect(S.OpsFreshness!.enum).toEqual([...OPS_FRESHNESS]);
    expect(S.OpsAlertLevel!.enum).toEqual([...OPS_ALERT_LEVELS]);
    expect(S.OpsAlertState!.enum).toEqual([...OPS_ALERT_STATES]);
    expect(doc.components.parameters.AlertsState!.schema.enum).toEqual([...OPS_ALERT_STATES]);
    expect(doc.components.parameters.AlertsLimit!.schema).toMatchObject({ maximum: OPS_LIMITS.alertsList });
  });

  it('[BH-ops-status-006 ~ 031] OpsStatus — 정상 · 오래됨(값 없음) 모두 통과, 모르는 칸 · 틀린 값은 거절', () => {
    expect(valid('OpsStatus', status())).toBe(true);
    const stale: OpsStatus = { ...status(), at: null, fresh: 'none', nextCheckAt: null, disk: null, queue: null, bundle: null, alerts: [] };
    stale.cards = { ...stale.cards, disk: { at: null, fresh: 'none' }, queue: { at: '2026-11-25T05:20:00Z', fresh: 'error' }, svc: { at: '2026-11-25T05:00:00Z', fresh: 'stale' } };
    stale.backup = { ...stale.backup, lastOkAt: null, lastOkKind: null, level: 'unk', walLastAt: null, walLevel: 'unk', recoverWhy: 'wal-unk', repoFreeBytes: null, repoFreePct: null };
    stale.cert = { level: 'unk', until: null, daysLeft: null };
    stale.clock = { level: 'unk', driftMs: null, ntpSynced: null };
    stale.version = { level: 'unk', version: null, same: null };
    expect(valid('OpsStatus', stale)).toBe(true);
    expect(valid('OpsStatus', { ...status(), extra: 1 })).not.toBe(true);
    expect(valid('OpsStatus', { ...status(), fresh: 'old' })).not.toBe(true);
    const bad = status();
    (bad.services[0] as { level: string }).level = 'warn';
    expect(valid('OpsStatus', bad)).not.toBe(true);
  });

  it('[BH-ops-status-022][BH-ops-status-027][BH-ops-status-029] 카드마다 측정 시각 · 신선도 — 6카드 모두 필수, 옛 diskFresh · queueFresh는 없다, 측정 안 됨이면 시각 없음', () => {
    const S = doc.components.schemas as Record<string, { required?: string[]; properties?: Record<string, unknown>; enum?: unknown[] }>;
    expect(S.OpsStatus!.required).toContain('cards');
    expect(S.OpsStatus!.required).not.toContain('diskFresh');
    expect(S.OpsStatus!.required).not.toContain('queueFresh');
    expect(S.OpsCards!.required).toEqual([...OPS_CARD_KEYS]);
    const s = status();
    const { disk: _d, ...noDisk } = s.cards;
    expect(valid('OpsStatus', { ...s, cards: noDisk })).not.toBe(true);
    expect(valid('OpsStatus', { ...s, diskFresh: 'fresh' })).not.toBe(true);
    expect(valid('OpsCard', { at: NOW, fresh: 'stale' })).toBe(true);
    expect(valid('OpsCard', { at: NOW, fresh: 'error' })).toBe(true);
    expect(valid('OpsCard', { at: null, fresh: 'error' })).toBe(true);
    expect(valid('OpsCard', { at: null, fresh: 'none' })).toBe(true);
    // 측정 안 됨인데 시각이 있음 · 신선 · 오래됨인데 시각이 없음 → 거절
    expect(valid('OpsCard', { at: NOW, fresh: 'none' })).not.toBe(true);
    expect(valid('OpsCard', { at: null, fresh: 'fresh' })).not.toBe(true);
    expect(valid('OpsCard', { at: null, fresh: 'stale' })).not.toBe(true);
    expect(JSON.stringify(S.OpsStatus)).toContain('opsTiles');
  });

  it('[BH-ops-status-024] 복구 가능 시점 — 과거 복구 시험 성공 + WAL 보관 끊김이면 recoverPoint null + recoverWhy wal-fail(§8.10 T-06), 시각은 verified일 때만', () => {
    const S = doc.components.schemas;
    expect(S.OpsRecoverWhy!.enum).toEqual([...OPS_RECOVER_WHYS]);
    expect(S.OpsBackup!.required).toContain('recoverWhy');
    const ok = status().backup;
    const tested = { ...ok, recoverPoint: '2026-11-25T05:00:00Z', recoverWhy: 'verified', restoreTestAt: '2026-11-24T18:00:00Z' };
    expect(valid('OpsBackup', tested)).toBe(true);
    // 리뷰 TP6102-04 재현: 복구 시험은 성공했는데 WAL 보관이 끊김 → 시각을 그대로 내보내면 거절
    const walBroken = { ...tested, walLevel: 'fail', walLastAt: '2026-11-25T05:10:00Z' };
    expect(valid('OpsBackup', walBroken)).not.toBe(true);
    expect(valid('OpsBackup', { ...walBroken, recoverWhy: 'wal-fail' })).not.toBe(true);
    expect(valid('OpsBackup', { ...walBroken, recoverPoint: null, recoverWhy: 'wal-fail' })).toBe(true);
    expect(valid('OpsBackup', { ...walBroken, recoverPoint: null, recoverWhy: 'verified' })).not.toBe(true);
    expect(valid('OpsBackup', { ...tested, walLevel: 'unk', recoverPoint: null, recoverWhy: 'wal-unk' })).toBe(true);
    expect(valid('OpsBackup', { ...tested, walLevel: 'unk' })).not.toBe(true);
    expect(valid('OpsBackup', { ...tested, recoverPoint: null, recoverWhy: 'not-tested' })).toBe(true);
    // rules opsRecoverPoint가 만든 값은 모두 스키마를 지난다
    for (const walLevel of OPS_LEVELS) {
      for (const testedPoint of [null, '2026-11-25T05:00:00Z']) {
        const r = opsRecoverPoint({ testedPoint, walLevel });
        expect(valid('OpsBackup', { ...ok, walLevel, ...r }), `${walLevel} ${testedPoint}`).toBe(true);
      }
    }
    expect(JSON.stringify(S.OpsBackup)).toContain('opsRecoverPoint');
  });

  it('[BH-ops-status-017][BH-ops-status-019] OpsAlert — 확인 전 · 확인 뒤 · 해결 모두 통과, 받는 사람은 admin · owner만', () => {
    expect(valid('OpsAlert', ALERT)).toBe(true);
    expect(valid('OpsAlert', { ...ALERT, ack: { byId: 'tadm', byName: '김관리', at: NOW }, rev: 2 })).toBe(true);
    expect(valid('OpsAlert', { ...ALERT, state: 'resolved', resolvedAt: NOW })).toBe(true);
    expect(valid('OpsAlert', { ...ALERT, to: ['modeler'] })).not.toBe(true);
    expect(valid('OpsAlert', { ...ALERT, level: 'unk' })).not.toBe(true);
    expect(valid('OpsAlertPage', { items: [ALERT], nextCursor: null })).toBe(true);
  });
});
