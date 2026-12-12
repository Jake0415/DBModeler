import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { canUser, checkBaseFrom, rulesCtxFrom } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { seedCatalogDefaults } from '../../src/catalog-seed.js';
import { loadJudgeActors, loadJudgeBaseRows, loadJudgeOrgRows } from '../../src/judge-ctx.js';
import type { Pool } from 'pg';

// T-P4-001 · F-999 — 판정 문맥 읽기 공용화(apps/api approvals.sql · dict-check.ctx와 apps/worker dict-batch-ctx가 두 벌 두던 SQL)
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

describe('T-P4-001 판정 문맥 읽기(F-999)', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    const q = (s: string) => owner.pool.query(s);
    await seedCatalogDefaults(owner.db); // 시스템의 명명 템플릿 FK · 기본 논리 타입
    await q("insert into catalog.systems (code, name, dbms, schema_name, final_model) values ('RQMS', '요구사항관리', 'Oracle', 'RQ', true), ('ERP', '전사자원', 'Oracle', 'ERP', false)");
    await q("update catalog.systems set deleted_at = now() where code = 'ERP'");
    await q("insert into catalog.systems (code, name, dbms, schema_name) values ('ACC', '회계', 'Oracle', 'AC')");
    await q("insert into catalog.areas (id, system_code, name) values ('00000000-0000-0000-0000-0000000000a1', 'RQMS', '요구')");
    await q("insert into iam.users (id, name, mail, kind, sess_rev) values ('zmod', '모델러', 'zmod@example.test', 'out', 5), ('adm', '관리자', 'adm@example.test', 'in', 0)");
    await q("insert into iam.user_roles (user_id, role) values ('zmod', 'modeler'), ('adm', 'admin'), ('adm', 'da')");
    await q("insert into iam.user_systems (user_id, system_code) values ('zmod', 'RQMS')");
    await q("insert into appr.org_policies (ver, final_dict, self_appr) values (1, true, true), (2, false, true)");
    await q("insert into dict.domain_groups (id, src, name, description) values ('G1', 'org', '식별', ''), ('G0', 'org', '중지', '')");
    await q("update dict.domain_groups set status = 'retired' where id = 'G0'");
    await q("insert into dict.domain_classes (id, src, group_id, name, status) values ('C1', 'org', 'G1', '번호', 'active')");
    await q("insert into dict.words (id, src, name, abbr, chosung, eng, synonyms, forbidden, is_format, domain_class_id) values ('W-2', 'org', '번호', 'NO', 'ㅂㅎ', 'number', '{}', '{}', true, 'C1'), ('W-1', 'org', '고객', 'CUST', 'ㄱㄱ', 'customer', '{손님}', '{}', false, null)");
    await q("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-1', 'org', '번호V10', 'ㅂㅎ', 'VARCHAR', 10)");
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('loadJudgeActors — 사용자 전체(id 순) · 역할 · 담당 시스템 · 영역 · 세션 판(숫자)', async () => {
    const us = await loadJudgeActors(app.db);
    expect(us.map((u) => u.id)).toEqual(['adm', 'zmod']);
    expect(us[0]).toMatchObject({ id: 'adm', roles: ['admin', 'da'], systems: [], areas: [], kind: 'in', status: 'active', sessRev: 0 });
    expect(us[1]).toMatchObject({ id: 'zmod', roles: ['modeler'], systems: ['RQMS'], kind: 'out', sessRev: 5 });
    expect(typeof us[1]!.sessRev).toBe('number');
  });
  it('loadJudgeOrgRows + rulesCtxFrom — 최신 정책 · 지운 시스템 제외 · 영역 → 시스템, 범위 판정이 그대로 된다', async () => {
    const org = await loadJudgeOrgRows(app.db);
    expect(org.policy).toEqual({ ver: 2, finalDict: false, selfAppr: true });
    expect(org.systems).toEqual([{ code: 'ACC', finalModel: true }, { code: 'RQMS', finalModel: true }]);
    expect(org.areas).toEqual([{ id: '00000000-0000-0000-0000-0000000000a1', systemCode: 'RQMS' }]);
    const { ctx, users } = rulesCtxFrom('2026-12-13', org, await loadJudgeActors(app.db));
    expect(ctx.org).toEqual({ finalDict: false, selfAppr: true, finalModel: {} });
    expect(ctx.systemOfArea('00000000-0000-0000-0000-0000000000a1')).toBe('RQMS');
    expect(canUser(ctx, users.get('zmod'), 'model.view', { area: '00000000-0000-0000-0000-0000000000a1' })).toBe(true);
  });
  it('loadJudgeBaseRows + checkBaseFrom — 단어(id 순) · 도메인 · 분류(연결 형식단어) · 그룹 · 타입 · 시스템 이름', async () => {
    const rows = await loadJudgeBaseRows(app.db);
    expect(rows.words.map((w) => w.id)).toEqual(['W-1', 'W-2']);
    expect(rows.words[0]).toMatchObject({ name: '고객', syn: ['손님'], isFormat: false, cls: null, eng: 'customer', description: '' });
    expect(rows.classes).toEqual([{ id: 'C1', name: '번호', fw: '번호', group: 'G1', active: true }]);
    expect(rows.groups).toEqual([{ id: 'G0', name: '중지', active: false }, { id: 'G1', name: '식별', active: true }]);
    const abs = rows.types.map((t) => t.ab);
    expect(abs.length).toBeGreaterThan(0);
    expect(abs).toEqual([...abs].sort());
    for (const t of rows.types) expect(Object.keys(t).sort(), t.ab).toEqual(['ab', 'active', 'arg', 'n', 'scope']);
    const b = checkBaseFrom(rows);
    expect(b.dict.map((e) => [e.kind, e.id])).toEqual([['word', 'W-1'], ['word', 'W-2'], ['domain', 'D-1']]);
    expect(b.dict[1]).toMatchObject({ isFormat: true, cls: '번호' });
    expect(b.dict[2]).toMatchObject({ dataType: 'VARCHAR', length: 10 });
    expect(b.sysName).toEqual({ ACC: '회계', RQMS: '요구사항관리' });
  });
});
