// collab 통합 시험 준비 — Testcontainers Postgres(마이그레이션 0000 ~ 0007, api 시험 도구 재사용 · 읽기만) + 시스템 · 영역 · 계정 · 세션.
// 세션은 api와 같은 모양(토큰 원문의 sha256 = sessions.id)으로 소유 계정이 직접 넣는다. 한 시험은 실제 api 로그인 쿠키로도 확인한다.
import { createHash, randomBytes } from 'node:crypto';
import { defaultCheckPolicy, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { addUser, appUrl } from '../../../api/test/integration/api.js';
import { startMigratedPg, type TestPg } from '../../../api/test/integration/pg.js';
import { loadConfig, type CollabConfig } from '../../src/config.js';

export interface Account { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud'; until?: string }
export const ACCOUNTS: Record<string, Account> = {
  mod: { roles: ['modeler'], systems: ['HR'] },
  mod2: { roles: ['modeler'], systems: ['HR'] },
  mod3: { roles: ['modeler'], systems: ['HR'] },
  bizin: { roles: ['biz'], systems: ['HR'] },
  bizout: { roles: ['biz'], systems: ['FIN'] },
  viewer: { roles: ['da'], systems: [] },
  ext: { roles: ['auditor'], systems: ['FIN'], kind: 'aud', until: '2099-12-31' },
  stopped: { roles: ['modeler'], systems: ['HR'] },
  temp: { roles: ['modeler'], systems: ['HR'] },
};

export interface World {
  pg: TestPg;
  appUrl: string;
  /** 계정 → 세션 토큰(쿠키 값) */
  tok: Record<string, string>;
  areas: { hr: string; hr2: string; fin: string; gone: string; review: string };
  cfg(extra?: Record<string, string>): CollabConfig;
  /** 소유 계정 SQL */
  sql<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  newSession(user: string, o?: { rev?: number; pwChangeOnly?: boolean; expiresInMs?: number; lastSeenAgoMs?: number }): Promise<string>;
  newArea(system: string, name: string): Promise<string>;
  stop(): Promise<void>;
}

export async function startWorld(): Promise<World> {
  const pg = await startMigratedPg();
  await seedCatalogDefaults(pg.owner.db);
  const sql = async <T,>(text: string, params: unknown[] = []): Promise<T[]> => (await pg.owner.pool.query(text, params)).rows as T[];
  await sql(`insert into catalog.systems (code, name, dbms, schema_name) values ('HR', '인사', 'Oracle', 'hr'), ('FIN', '재무', 'Oracle', 'fin')`);
  for (const [id, a] of Object.entries(ACCOUNTS)) {
    await addUser(pg.db, { id, roles: a.roles });
    await sql(`update iam.users set kind = $2, until = $3, name = $4 where id = $1`, [id, a.kind ?? 'in', a.until ?? null, `시험 ${id}`]);
    for (const s of a.systems) await sql(`insert into iam.user_systems (user_id, system_code) values ($1, $2)`, [id, s]);
  }
  await sql(`update iam.users set status = 'stopped' where id = 'stopped'`);
  const newArea = async (system: string, name: string) => (await sql<{ id: string }>(`insert into catalog.areas (system_code, name) values ($1, $2) returning id`, [system, name]))[0]!.id;
  const areas = {
    hr: await newArea('HR', '급여'), hr2: await newArea('HR', '근태'), fin: await newArea('FIN', '회계'),
    gone: await newArea('HR', '지운영역'), review: await newArea('HR', '검토중'),
  };
  await sql(`update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`, [areas.gone]);
  // 0009 model_versions_snapshot_ck(edit ⇔ snapshot_id 없음) · 0011(submit 사본 check_ver 필수) — review 버전은 신청 사본을 함께 가진다
  const reviewSnap = await insertSnapshot(pg.owner.pool, { areaId: areas.review, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
  await sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1`, [areas.review, reviewSnap.id]);
  // 결재 중 문서(신청자 mod) — review 버전은 신청자 · 결재선만 연다(§13.2 · T-P2-602c). 문서가 없으면 아무도 못 연다(fail closed)
  await sql(`insert into appr.documents (id, type, step, line, system_code, req, key, area, model_ver, why, snapshot_id, snapshot_hash)
    values ('M-REVIEW', 'model', 'da', array['da','final'], 'HR', 'mod', $1, $2, 1, '확정 신청', $3, $4)`, [`model:${areas.review}`, areas.review, reviewSnap.id, reviewSnap.hash]);

  const newSession: World['newSession'] = async (user, o = {}) => {
    const token = randomBytes(24).toString('base64url');
    const [u] = await sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [user]);
    await sql(
      `insert into iam.sessions (id, user_id, rev, pw_change_only, last_seen, expires_at) values ($1, $2, $3, $4, now() - ($5 || ' milliseconds')::interval, now() + ($6 || ' milliseconds')::interval)`,
      [createHash('sha256').update(token).digest('hex'), user, o.rev ?? Number(u!.sess_rev), o.pwChangeOnly ?? false, String(o.lastSeenAgoMs ?? 0), String(o.expiresInMs ?? 3_600_000)],
    );
    return token;
  };
  const tok: Record<string, string> = {};
  for (const id of Object.keys(ACCOUNTS)) tok[id] = await newSession(id, id === 'temp' ? { pwChangeOnly: true } : {});
  const url = appUrl(pg);
  return {
    pg, appUrl: url, tok, areas, sql, newSession, newArea,
    cfg: (extra = {}) => loadConfig({ DATABASE_URL: url, COLLAB_PORT: '0', COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_UNLOAD_IDLE_MS: '0', ...extra }),
    stop: () => pg.stop(),
  };
}
