import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import type { Pool, PoolClient } from 'pg';
import { JUDGE_RULES_VER, judgeNameKey } from '@neodb/domain';
import { INITDB_SQL, startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { affectedItems, dirtySince, markJudgeHead, readJudgeGens, writeJudgeRows, type JudgeAttrRow, type JudgeHeadInput } from '../../src/judge-store.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P2-501 마이그레이션 0013 — 판정 투영(설계 §13.3): 세대 트리거(트랜잭션당 한 번 · 정의자 함수) · 바뀐 참조 키 · 신선도 쓰기 도우미 · 역참조 · 권한.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('판정 투영(0013)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let area: string;
  let area2: string;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    area = await ensureArea(app.pool, { system: 'JG' });
    area2 = await ensureArea(app.pool, { system: 'JH' });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end(), ro?.pool.end()]);
    await pg?.container.stop();
  });

  const gens = () => readJudgeGens(app.db);
  const dirty = async (kind: string, gen: number) =>
    (await app.pool.query<{ k: string }>('select ref_kind || \' \' || ref_key k from model.judge_dirty where kind = $1 and gen = $2 ', [kind, gen])).rows.map((r) => r.k).sort();
  const word = (id: string, name: string) => app.pool.query(`insert into dict.words (id, src, name, abbr, chosung) values ($1, 'org', $2, 'X', 'ㄱ')`, [id, name]);

  it('[ARCH-13.3] 0000 ~ 0013 적용 — 여섯 표 · 세대 세 행(gen 1) · pg_trgm(0002)이 켜져 있어 trigram 색인을 만들었다', async () => {
    const t = await owner.pool.query<{ t: string }>(
      "select string_agg(table_name, ',' order by table_name) t from information_schema.tables where table_schema = 'model' and table_name in ('judge_gens','judge_dirty','judge_heads','attr_idx','entity_idx','judge_refs')",
    );
    expect(t.rows[0]!.t).toBe('attr_idx,entity_idx,judge_dirty,judge_gens,judge_heads,judge_refs');
    expect(await readJudgeGens(owner.db)).toEqual({ dict: 1, type: 1, policy: 1 });
    const ext = await owner.pool.query("select 1 from pg_extension where extname = 'pg_trgm'");
    expect(ext.rowCount).toBe(1);
    const ix = await owner.pool.query("select indexname from pg_indexes where schemaname = 'model' and indexname in ('attr_idx_name_trgm','attr_idx_phys_trgm')");
    expect(ix.rowCount).toBe(2);
  });

  it('[ARCH-13.3] 사전 — 한 트랜잭션에 여러 행을 바꿔도 dict 세대 +1 한 번, 두 트랜잭션이면 +2(앱 계정 쓰기도 정의자 트리거가 올림)', async () => {
    const g0 = (await gens()).dict;
    const c = await app.pool.connect();
    const t0 = Date.now();
    try {
      await c.query('begin');
      for (let i = 0; i < 200; i += 1) await c.query(`insert into dict.words (id, src, name, abbr, chosung) values ($1, 'org', $2, 'X', 'ㄱ')`, [`W-B${i}`, `묶음단어${i}`]);
      await c.query("update dict.words set abbr = 'Y' where id = 'W-B0'");
      await c.query('commit');
    } finally { c.release(); }
    const ms = Date.now() - t0;
    expect((await gens()).dict).toBe(g0 + 1);
    await word('W-S1', '따로하나');
    await word('W-S2', '따로둘');
    expect((await gens()).dict).toBe(g0 + 3);
    // 걸린 시간(확인 필요 ① — 세대 행 잠금 비용): 200행 + 고침 1행 한 트랜잭션
    console.log(`[judge] 사전 200행 한 트랜잭션 ${ms}ms`);
    expect(ms).toBeLessThan(10_000);
  });

  it('[ARCH-13.3] 바뀐 참조 — 넣기 = id · 이름 키, 이름 바꾸기 = 옛 이름 · 새 이름 · id(NFC · 라틴 소문자 — domain judgeNameKey와 같음)', async () => {
    await word('W-K1', ' Cust Name ');
    const g1 = (await gens()).dict;
    expect(await dirty('dict', g1)).toEqual(['word id:W-K1', `word ${judgeNameKey(' Cust Name ')}`].sort());
    expect(judgeNameKey(' Cust Name ')).toBe('name:cust name');
    await app.pool.query("update dict.words set name = '고객 이름' where id = 'W-K1'");
    const g2 = (await gens()).dict;
    expect(await dirty('dict', g2)).toEqual(['word id:W-K1', 'word name:cust name', 'word name:고객 이름'].sort());
    await app.pool.query("delete from dict.words where id = 'W-K1'");
    expect(await dirty('dict', (await gens()).dict)).toEqual(['word id:W-K1', 'word name:고객 이름'].sort());
  });

  it('[ARCH-13.3] 이름 키 DB 함수 = domain judgeNameKey(NFD · 탭 · 줄바꿈 · 라틴 대문자 · 그리스 문자)', async () => {
    const samples = ['고객'.normalize('NFD'), '\t Cust_NO\r\n', 'ΑBc', '가 나', 'ABCXYZ'];
    for (const s of samples) {
      const r = await app.pool.query<{ k: string }>('select model.judge_name_key($1) k', [s]);
      expect(r.rows[0]!.k, JSON.stringify(s)).toBe(judgeNameKey(s));
    }
  });

  it('[ARCH-13.3] 도메인 · 용어 · 코드 · 코드값 → dict, 타입 매핑 → type sys:<시스템> · 논리 타입 → type *, 정책 → policy *', async () => {
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type) values ('D-T1', 'org', '번호N10', 'ㅂ', 'NUMERIC')");
    expect(await dirty('dict', (await gens()).dict)).toEqual(['domain id:D-T1', 'domain name:번호n10']);
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-T1', 'org', '고객번호', 'CUST_NO', 'ㄱ', 'D-T1')");
    expect(await dirty('dict', (await gens()).dict)).toEqual(['term id:T-T1', 'term name:고객번호']);
    await app.pool.query("insert into dict.codes (id, src, name, abbr, chosung) values ('C-T1', 'org', '성별코드', 'SEX_CD', 'ㅅ')");
    await app.pool.query("insert into dict.code_values (code_id, value, meaning) values ('C-T1', '1', '남')");
    expect(await dirty('dict', (await gens()).dict)).toEqual(['code id:C-T1']);

    const t0 = (await gens()).type;
    await app.pool.query("insert into types.type_maps (system_code, rules) values ('JG', '{}') on conflict (system_code) do update set rules = '{}'");
    expect((await gens()).type).toBe(t0 + 1);
    expect(await dirty('type', t0 + 1)).toEqual(['type_map sys:JG']);
    await owner.pool.query("insert into types.logical_types (ab, name, arg, kind) values ('ZQ', '시험 타입', '', 'add')");
    expect(await dirty('type', t0 + 2)).toEqual(['type_map *']);

    const p0 = (await gens()).policy;
    await app.pool.query("insert into appr.org_policies (ver, final_dict, self_appr) values (9001, true, false)");
    expect((await gens()).policy).toBe(p0 + 1);
    expect(await dirty('policy', p0 + 1)).toEqual(['policy *']);
    // dirtySince — 그 세대 뒤의 바뀐 참조만
    const since = await dirtySince(app.db, { dict: 1_000_000, type: t0, policy: p0 });
    expect(since.map((d) => `${d.kind} ${d.refKind} ${d.refKey}`)).toEqual(['policy policy *', 'type type_map sys:JG', 'type type_map *']);
  });

  it('[ARCH-13.3] 권한 — 앱 계정은 세대 표 UPDATE · 세대 함수 직접 호출 거부, 바뀐 참조는 넣기 거부 · 지우기 허용, 읽기 전용은 쓰기 거부', async () => {
    expect(await pgErr(app.pool.query("update model.judge_gens set gen = gen + 1 where kind = 'dict'"))).toBe('42501');
    expect(await pgErr(app.pool.query("select model.judge_bump('dict')"))).toBe('42501');
    expect(await pgErr(app.pool.query("insert into model.judge_dirty (kind, gen, ref_kind, ref_key) values ('dict', 1, 'word', 'x')"))).toBe('42501');
    expect(await pgErr(app.pool.query("delete from model.judge_dirty where kind = 'dict' and gen < 0"))).toBe('ok');
    for (const t of ['judge_heads', 'attr_idx', 'entity_idx', 'judge_refs', 'judge_gone', 'judge_dirty', 'judge_gens']) {
      expect(await pgErr(ro.pool.query(`select 1 from model.${t} limit 1`)), t).toBe('ok');
      // 읽기 전용 계정은 읽기 전용 트랜잭션(25006)이 먼저 막고, 권한(42501)도 없다 — 권한은 아래 has_table_privilege로
      expect(['42501', '25006'], t).toContain(await pgErr(ro.pool.query(`delete from model.${t}`)));
      expect((await owner.pool.query(`select has_table_privilege('neodb_ro', 'model.${t}', 'DELETE') d, has_table_privilege('neodb_ro', 'model.${t}', 'INSERT') i`)).rows[0], t).toEqual({ d: false, i: false });
    }
    const q = (role: string, t: string, p: string) => `has_table_privilege('${role}', 'model.${t}', '${p}')`;
    const r = await owner.pool.query(`select ${q('neodb_app', 'attr_idx', 'INSERT')} a, ${q('neodb_app', 'judge_heads', 'UPDATE')} b, ${q('neodb_app', 'judge_gens', 'INSERT')} c,
      ${q('neodb_app', 'judge_dirty', 'UPDATE')} d, ${q('neodb_app', 'judge_gone', 'INSERT')} g, ${q('neodb_backup', 'attr_idx', 'SELECT')} e, has_function_privilege('neodb_app', 'model.judge_name_key(text)', 'EXECUTE') f`);
    expect(r.rows[0]).toEqual({ a: true, b: true, c: false, d: false, g: true, e: false, f: true });
  });

  const H = (o: Partial<JudgeHeadInput> = {}): JudgeHeadInput => ({
    areaId: area, ver: 1, srcKind: 'work', srcSeq: 10, snapHash: null, gens: { dict: 5, type: 3, policy: 2 }, rulesVer: JUDGE_RULES_VER, counts: { total: 2 }, ...o,
  });
  const attr = (itemId: string, o: Partial<JudgeAttrRow> = {}): JudgeAttrRow => ({ itemId, entId: 'e1', name: `이름${itemId}`, phys: itemId.toUpperCase(), st: 'comb', code: 'T-COMB', s: 'comb', ...o });
  const tx = <T>(f: (t: Parameters<Parameters<Db['transaction']>[0]>[0]) => Promise<T>) => app.db.transaction(f);
  const head = async () => (await app.pool.query('select src_seq::int, dict_gen::int, type_gen::int, policy_gen::int, state, counts from model.judge_heads where area_id = $1 and ver = 1', [area])).rows[0];
  const names = async () => (await app.pool.query<{ item_id: string; name: string }>('select item_id, name from model.attr_idx where area_id = $1 order by item_id', [area])).rows.map((r) => `${r.item_id}=${r.name}`);

  it('[ARCH-13.3] writeJudgeRows full — 처음 쓰기는 머리 fresh · 행 · 색인, 오래된 결과(낮은 세대 · 낮은 seq · 섞임)는 덮지 못함(skipped), 같은 값은 쓰지 않음', async () => {
    const r1 = await tx((t) => writeJudgeRows(t, H(), { attrs: [attr('a1'), attr('a2')] }, [{ itemId: 'a1', refKind: 'word', refKey: 'name:고객' }], 'full'));
    expect(r1).toEqual({ written: 2, skipped: 0, headMoved: true });
    expect(await head()).toMatchObject({ src_seq: 10, dict_gen: 5, state: 'fresh', counts: { total: 2 } });
    // 사례 1: 낮은 사전 세대 결과(늦게 끝난 재판정)
    expect(await tx((t) => writeJudgeRows(t, H({ gens: { dict: 4, type: 3, policy: 2 } }), { attrs: [attr('a1', { name: '옛값' })] }, [], 'full'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    // 사례 2: 낮은 원본 seq
    expect(await tx((t) => writeJudgeRows(t, H({ srcSeq: 9 }), { attrs: [attr('a1', { name: '옛값' })] }, [], 'full'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    // 사례 3: 하나는 크고 하나는 작음(섞임)
    expect(await tx((t) => writeJudgeRows(t, H({ srcSeq: 11, gens: { dict: 5, type: 2, policy: 2 } }), { attrs: [attr('a1', { name: '옛값' })] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    // 사례 4: 같은 값은 쓰지 않음
    expect(await tx((t) => writeJudgeRows(t, H(), { attrs: [attr('a1', { name: '옛값' })] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    expect(await names()).toEqual(['a1=이름a1', 'a2=이름a2']);
    // 세대 하나만 올라도 쓴다 — 행 · 색인을 갈아 끼움
    expect(await tx((t) => writeJudgeRows(t, H({ gens: { dict: 5, type: 3, policy: 3 } }), { attrs: [attr('a1', { name: '새값' })] }, [], 'full'))).toEqual({ written: 1, skipped: 0, headMoved: true });
    expect(await names()).toEqual(['a1=새값']);
    expect(await head()).toMatchObject({ policy_gen: 3 });
    expect((await app.pool.query('select count(*)::int n from model.judge_refs where area_id = $1', [area])).rows[0].n).toBe(0);
  });

  it('[ARCH-13.3] writeJudgeRows items — 항목마다 행 기준과 비교(늦은 결과는 그 항목만 skipped) · 머리 기준은 그대로 · 머리 없으면 쓰지 않음', async () => {
    await tx((t) => writeJudgeRows(t, H({ srcSeq: 20, gens: { dict: 6, type: 3, policy: 3 } }), { attrs: [attr('a1'), attr('a2'), attr('a3')] }, [], 'full'));
    // a1만 새 사전 세대로 다시 판정(영향 범위) — a1 씀, 머리 세대는 그대로
    const r = await tx((t) => writeJudgeRows(t, H({ srcSeq: 20, gens: { dict: 7, type: 3, policy: 3 } }), { attrs: [attr('a1', { name: 'a1새' })] }, [{ itemId: 'a1', refKind: 'term', refKey: 'id:T-1' }], 'items'));
    expect(r).toEqual({ written: 1, skipped: 0, headMoved: false });
    expect(await head()).toMatchObject({ dict_gen: 6 });
    // 늦게 끝난 옛 작업(dict 6)이 a1을 되돌리려 함 → skipped, 새 항목 a4는 행이 없어 씀, 지운 항목 a3도 같은 비교로 지움
    const r2 = await tx((t) => writeJudgeRows(t, H({ srcSeq: 20, gens: { dict: 6, type: 3, policy: 4 } }), { attrs: [attr('a1', { name: '옛값' }), attr('a4')] }, [], 'items', { removeItemIds: ['a3'] }));
    expect(r2).toEqual({ written: 2, skipped: 1, headMoved: false });
    expect(await names()).toEqual(['a1=a1새', 'a2=이름a2', 'a4=이름a4']);
    expect((await app.pool.query("select ref_key from model.judge_refs where area_id = $1 and item_id = 'a1'", [area])).rows).toEqual([{ ref_key: 'id:T-1' }]);
    // 머리 올리기는 markJudgeHead — 올리기만(늦은 호출이 되돌리지 못함)
    const b7 = H({ srcSeq: 20, gens: { dict: 7, type: 3, policy: 3 } });
    expect(await markJudgeHead(app.db, area, 1, { basis: b7, counts: { total: 3 }, state: 'fresh', built: true })).toBe(true);
    // 늦게 온 옛 작업(낮은 세대 · 낮은 seq)의 머리 고침은 통째로 거부 — 상태 · 집계도 그대로(TP2501-04)
    expect(await markJudgeHead(app.db, area, 1, { basis: H({ srcSeq: 3, gens: { dict: 5, type: 1, policy: 1 } }), state: 'stale', counts: { total: 0 } })).toBe(false);
    expect(await head()).toMatchObject({ src_seq: 20, dict_gen: 7, type_gen: 3, policy_gen: 3, state: 'fresh', counts: { total: 3 } });
    expect(await markJudgeHead(app.db, area, 1, { basis: b7, state: 'failed', errorCode: 'SERVER_INTERNAL' })).toBe(true);
    expect(await head()).toMatchObject({ state: 'failed' });
    expect(await markJudgeHead(app.db, randomUUID(), 1, { basis: b7, state: 'stale' })).toBe(false);
    // 머리 없는 (영역, 버전) items → 전부 skipped
    expect(await tx((t) => writeJudgeRows(t, H({ areaId: area2 }), { attrs: [attr('x1')] }, [], 'items'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    // 규칙 판이 다르면 items는 쓰지 않는다(전체 재구축 몫)
    expect(await tx((t) => writeJudgeRows(t, H({ srcSeq: 30, gens: { dict: 9, type: 9, policy: 9 }, rulesVer: JUDGE_RULES_VER + 1 }), { attrs: [attr('a2', { name: 'x' })] }, [], 'items'))).toMatchObject({ written: 0 });
  });

  // ── 수정 1(TP2501-01 ~ 06 · 08): 역순 도착 · 원본 순서 · 머리 조건부 갱신 · TRUNCATE · 분해 바뀜 · 첫 구축 동시성 ──
  const rowsOf = async (a: string) =>
    (await app.pool.query<{ item_id: string; name: string; dict_gen: string }>('select item_id, name, dict_gen from model.attr_idx where area_id = $1 order by item_id', [a])).rows.map((r) => `${r.item_id}=${r.name}@${r.dict_gen}`);
  const g = (dict: number, type = 3, policy = 2) => ({ dict, type, policy });
  /** F-545 — 그 세션(c)이 막고 있는 잠금 대기가 생길 때까지(pg_locks · pg_blocking_pids). 시간 대기에 기대지 않는다 */
  const waitBlockedBy = async (c: PoolClient) => waitBlockedByPid((await c.query<{ p: number }>('select pg_backend_pid() p')).rows[0]!.p);
  const waitBlockedByPid = async (pid: number) => {
    for (let i = 0; i < 400; i += 1) {
      if ((await ro.pool.query('select 1 from pg_locks where not granted and $1 = any(pg_blocking_pids(pid))', [pid])).rowCount) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('잠금 대기를 10초 안에 보지 못함');
  };

  it('[ARCH-13.3] TP2501-01 full은 items가 먼저 올린 행을 되돌리지 못함 — 행 기준이 더 새것이면 통째로 skipped', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    await tx((t) => writeJudgeRows(t, Ha({ gens: g(5) }), { attrs: [attr('r1'), attr('r2')] }, [{ itemId: 'r1', refKind: 'word', refKey: 'name:가' }], 'full'));
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(7) }), { attrs: [attr('r1', { name: '칠' })] }, [{ itemId: 'r1', refKind: 'word', refKey: 'name:칠' }], 'items'))).toMatchObject({ written: 1 });
    // 사전 세대 6 full(늦게 끝난 전체 재구축) — 머리(5)보다는 새것이지만 r1 행(7)보다 오래됨 → 통째로 skipped
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(6) }), { attrs: [attr('r1', { name: '육' }), attr('r2', { name: '육' })] }, [], 'full'))).toEqual({ written: 0, skipped: 2, headMoved: false });
    expect(await rowsOf(a)).toEqual(['r1=칠@7', 'r2=이름r2@5']);
    expect((await app.pool.query("select ref_key from model.judge_refs where area_id = $1 and item_id = 'r1'", [a])).rows).toEqual([{ ref_key: 'name:칠' }]);
    // 행보다 새 full은 쓴다
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(8) }), { attrs: [attr('r1', { name: '팔' })] }, [], 'full'))).toMatchObject({ written: 1, headMoved: true });
    expect(await rowsOf(a)).toEqual(['r1=팔@8']);
  });

  it('[ARCH-13.3] TP2501-02 items가 지운 항목은 묘비로 남아 늦은 재삽입을 막음 · 머리가 최신이면 행 없는 자리도 옛 작업이 못 씀 · full이 묘비를 비움', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    await tx((t) => writeJudgeRows(t, Ha({ gens: g(5) }), { attrs: [attr('d1'), attr('d2')] }, [{ itemId: 'd2', refKind: 'word', refKey: 'name:둘' }], 'full'));
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(7) }), {}, [], 'items', { removeItemIds: ['d2'] }))).toEqual({ written: 1, skipped: 0, headMoved: false });
    // 늦게 끝난 세대 6 작업이 d2를 새 행처럼 다시 넣으려 함 → 묘비(7)보다 오래됨 → skipped, 역참조도 되살아나지 않음
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(6) }), { attrs: [attr('d2', { name: '부활' })] }, [{ itemId: 'd2', refKind: 'word', refKey: 'name:둘' }], 'items'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    expect(await rowsOf(a)).toEqual(['d1=이름d1@5']);
    expect((await app.pool.query("select count(*)::int n from model.judge_refs where area_id = $1 and item_id = 'd2'", [a])).rows[0].n).toBe(0);
    // 세대 6 full도 묘비보다 오래됨 → skipped
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(6) }), { attrs: [attr('d1'), attr('d2')] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    // 머리가 최신(7)이면 처음 보는 항목 자리도 옛 작업(6)이 쓰지 못함
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(7) }), state: 'fresh' })).toBe(true);
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(6) }), { attrs: [attr('n1')] }, [], 'items'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    // 묘비보다 새 작업은 다시 넣고 묘비를 지운다 — full은 묘비를 모두 비운다
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(8) }), { attrs: [attr('d2', { name: '다시' })] }, [], 'items'))).toMatchObject({ written: 1 });
    await tx((t) => writeJudgeRows(t, Ha({ gens: g(8) }), {}, [], 'items', { removeItemIds: ['d1'] }));
    expect((await app.pool.query('select item_id from model.judge_gone where area_id = $1', [a])).rows).toEqual([{ item_id: 'd1' }]);
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(9) }), { attrs: [attr('d2')] }, [], 'full'))).toMatchObject({ written: 1, headMoved: true });
    expect((await app.pool.query('select count(*)::int n from model.judge_gone where area_id = $1', [a])).rows[0].n).toBe(0);
  });

  it('[ARCH-13.3] TP2501-03 원본 순서 — 제출 뒤 늦은 작업본 · 이전 제출본 결과는 거부(버전 상태가 유효 원본), 반려 뒤 작업본은 스냅샷 순번 이상만', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    const st = async () => (await app.pool.query('select src_kind, src_seq::int, snap_hash from model.judge_heads where area_id = $1', [a])).rows[0];
    await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 10, gens: g(5) }), { attrs: [attr('w1')] }, [], 'full'));
    // 제출(1차) — 스냅샷 H1(seq 12) · 버전 review
    const s1 = await insertSnapshot(app.pool, { areaId: a, seq: 12 });
    await owner.pool.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [a, s1.id]);
    const snap1 = Ha({ srcKind: 'snap', srcSeq: null, snapHash: s1.hash, gens: g(5) });
    expect(await tx((t) => writeJudgeRows(t, snap1, { attrs: [attr('w1', { name: '제출1' })] }, [], 'full'))).toMatchObject({ written: 1, headMoved: true });
    // 늦게 끝난 작업본 결과(seq 11 · 세대 더 큼) — 지금 유효 원본이 아님 → full · items · 머리 고침 모두 거부
    const late = Ha({ srcSeq: 11, gens: g(9) });
    expect(await tx((t) => writeJudgeRows(t, late, { attrs: [attr('w1', { name: '늦은작업본' })] }, [], 'full'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    expect(await tx((t) => writeJudgeRows(t, late, { attrs: [attr('w1', { name: '늦은작업본' })] }, [], 'items'))).toMatchObject({ written: 0 });
    expect(await markJudgeHead(app.db, a, 1, { basis: late, state: 'stale' })).toBe(false);
    expect(await st()).toEqual({ src_kind: 'snap', src_seq: null, snap_hash: s1.hash });
    // 반려 → 재신청(2차 H2) 뒤 1차 제출본 결과가 늦게 도착 → 거부
    const s2 = await insertSnapshot(app.pool, { areaId: a, seq: 15 });
    await owner.pool.query('update model.model_versions set snapshot_id = $2 where area_id = $1 and ver = 1', [a, s2.id]);
    expect(await tx((t) => writeJudgeRows(t, Ha({ ...snap1, gens: g(9) }), { attrs: [attr('w1', { name: '옛제출' })] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    expect(await tx((t) => writeJudgeRows(t, Ha({ srcKind: 'snap', srcSeq: null, snapHash: s2.hash, gens: g(6) }), { attrs: [attr('w1', { name: '제출2' })] }, [], 'full'))).toMatchObject({ written: 1 });
    // 반려로 edit에 돌아감 — 제출 전에 시작한 작업본 결과(seq 14 < 스냅샷 15)는 거부, 그 뒤 작업본(seq 16)은 씀
    await owner.pool.query("update model.model_versions set state = 'edit', snapshot_id = null where area_id = $1 and ver = 1", [a]);
    expect(await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 14, gens: g(6) }), { attrs: [attr('w1', { name: '반려전' })] }, [], 'full'))).toMatchObject({ written: 0 });
    expect(await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 16, gens: g(6) }), { attrs: [attr('w1', { name: '반려뒤' })] }, [], 'full'))).toMatchObject({ written: 1 });
    expect(await st()).toEqual({ src_kind: 'work', src_seq: 16, snap_hash: null });
    expect(await rowsOf(a)).toEqual(['w1=반려뒤@6']);
  });

  it('[ARCH-13.3] TP2501-04 markJudgeHead — 세대 · seq · 상태 · 집계를 한 번에 조건부로: 섞인 기준 · 다른 원본 · 다른 규칙 판은 아무것도 바꾸지 않음', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    const hd = async () => (await app.pool.query('select src_seq::int, dict_gen::int, type_gen::int, policy_gen::int, state, counts from model.judge_heads where area_id = $1', [a])).rows[0];
    await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 10, gens: g(5), counts: { total: 1 } }), { attrs: [attr('m1')] }, [], 'full'));
    // 섞임(사전은 크고 타입은 작음) — 일부만 앞선 머리를 만들지 않는다
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ srcSeq: 10, gens: g(9, 1) }), state: 'stale', counts: { total: 9 } })).toBe(false);
    // 낮은 seq
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ srcSeq: 9, gens: g(9) }), state: 'stale' })).toBe(false);
    // 규칙 판 다름 · 원본 다름(스냅샷)
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ srcSeq: 10, gens: g(9), rulesVer: JUDGE_RULES_VER + 1 }), state: 'stale' })).toBe(false);
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ srcKind: 'snap', srcSeq: null, snapHash: hashOf('x'), gens: g(9) }), state: 'stale' })).toBe(false);
    expect(await hd()).toEqual({ src_seq: 10, dict_gen: 5, type_gen: 3, policy_gen: 2, state: 'fresh', counts: { total: 1 } });
    // 모두 같거나 큼 → 세대 · seq · 상태 · 집계가 함께 바뀜
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ srcSeq: 12, gens: g(6, 3, 4) }), state: 'fresh', counts: { total: 2 }, built: true })).toBe(true);
    expect(await hd()).toEqual({ src_seq: 12, dict_gen: 6, type_gen: 3, policy_gen: 4, state: 'fresh', counts: { total: 2 } });
  });

  it('[ARCH-13.3] TP2501-05 사전 표 TRUNCATE → 바뀐 참조 * → 그 종류 키를 건 모든 항목(트리거부터 affectedItems까지)', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    await tx((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), { attrs: [attr('c1'), attr('c2'), attr('c3')] }, [
      { itemId: 'c1', refKind: 'code', refKey: 'id:C-1' }, { itemId: 'c2', refKind: 'code', refKey: 'id:C-2' }, { itemId: 'c3', refKind: 'word', refKey: 'name:셋' },
    ], 'full'));
    const before = await readJudgeGens(app.db);
    await owner.pool.query('truncate dict.code_values');
    const since = await dirtySince(app.db, before);
    expect(since.map((d) => `${d.refKind} ${d.refKey}`)).toEqual(['code *']);
    const hit = (await affectedItems(app.db, since)).filter((x) => x.areaId === a).map((x) => x.itemId);
    expect(hit).toEqual(['c1', 'c2']);
    expect((await affectedItems(app.db, [{ refKind: 'word', refKey: '*' }])).filter((x) => x.areaId === a).map((x) => x.itemId)).toEqual(['c3']);
  });

  it('[ARCH-13.3] TP2501-06 단어 추가 · 이름 바꿈 — 그 단어를 부분 문자열로 품은 이름도 영향 범위(미등록 조각 고객번호 + 새 단어 고객) · 사전 200행 기준 시간', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    await tx((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), {
      attrs: [attr('u1', { name: '고객번호', st: 'unreg', code: 'W-UNREG', s: 'unreg' }), attr('u2', { name: '주문일자' }), attr('u3', { name: '고객명', st: 'ok', code: 'OK', s: 'ok' })],
      entities: [{ itemId: 'ue', systemCode: 'JG', name: '고객기본', phys: '', st: 'unreg', code: 'W-UNREG' }, { itemId: 'uf', systemCode: 'JG', name: '고객원장', phys: 'TB_CUST' }],
    }, [{ itemId: 'u1', refKind: 'word', refKey: 'name:고객번호' }, { itemId: 'u2', refKind: 'word', refKey: 'name:주문' }], 'full'));
    await word('W-NEW-고객', '고객');
    const since = await dirtySince(app.db, { dict: (await readJudgeGens(app.db)).dict - 1, type: 1_000_000, policy: 1_000_000 });
    expect(since.map((d) => d.refKey)).toEqual(expect.arrayContaining(['name:고객']));
    expect((await affectedItems(app.db, since)).filter((x) => x.areaId === a).map((x) => x.itemId)).toEqual(['u1', 'ue']);
    // 정규식 특수문자는 글자 그대로 · 용어로 판정한 행(u3 ok) · 테이블명 판정 행 없는 엔터티(uf)는 단어 바뀜과 무관
    expect((await affectedItems(app.db, [{ refKind: 'word', refKey: 'name:.*' }])).filter((x) => x.areaId === a)).toEqual([]);
    // 성능 근거 — 속성 투영 20,000행에서 단어 200개(사전 200행 한 번 반영) 영향 범위
    const big = await ensureArea(app.pool, { system: 'JG' });
    const many = Array.from({ length: 20_000 }, (_, i) => attr(`p${i}`, { name: `항목${i % 997}이름${i}` }));
    await tx(async (t) => {
      await writeJudgeRows(t, H({ areaId: big, gens: g(5) }), { attrs: many.slice(0, 1) }, [], 'full');
      for (let i = 1; i < many.length; i += 2000) await t.execute(sql`insert into model.attr_idx (area_id, ver, item_id, ent_id, name, phys, st, code, s, src_seq, dict_gen, type_gen, policy_gen)
        select ${big}, 1, x->>'itemId', 'e1', x->>'name', '', 'comb', 'T-COMB', 'comb', 10, 5, 3, 2 from jsonb_array_elements(${JSON.stringify(many.slice(i, i + 2000))}::jsonb) x`);
    });
    const keys = Array.from({ length: 200 }, (_, i) => ({ refKind: 'word', refKey: `name:단어${i}` }));
    keys[0] = { refKind: 'word', refKey: 'name:항목5' };
    const t0 = Date.now();
    const hits = await affectedItems(app.db, keys);
    const ms = Date.now() - t0;
    console.log(`[judge] 단어 200개 영향 범위(속성 20,000행) ${ms}ms · ${hits.length}건`);
    expect(hits.filter((x) => x.areaId === big).length).toBeGreaterThan(100);
    expect(ms).toBeLessThan(10_000);
  }, 120_000);

  it('[T-P3-114][F-704] 큰 사전 신청(이름 6만 개) — 영향 항목이 오류 없이 나오고, 단어 200개씩 정규식으로 찾은 결과와 같다', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const N = 60_000;
    // 섞인 이름: 단어를 앞 · 가운데 · 끝에 품음 · 대소문자 다름 · 정규식 특수문자 · 안 품음 · 판정이 저장 표시로 정해진 행(OK)
    const names = ['단어30150번호', '앞단어777뒤', '고객단어59999', 'BigWord명', 'ID번호', 'a.b값', 'aXb값', '아무것도', 'ＡＢ전각', '단어12'];
    await tx((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), {
      attrs: [...names.map((name, i) => attr(`L${i}`, { name })), attr('Lok', { name: '단어30150번호', st: 'ok', code: 'OK', s: 'ok' })],
      entities: [{ itemId: 'LE1', systemCode: 'JG', name: '단어500기본', phys: '', st: 'unreg', code: 'W-UNREG' }, { itemId: 'LE2', systemCode: 'JG', name: '단어500원장', phys: '' }],
    }, [{ itemId: 'Lok', refKind: 'term', refKey: 'name:용어9' }, { itemId: 'L7', refKind: 'domain', refKey: 'id:D-L' }], 'full'));
    const words = [...Array.from({ length: N }, (_, i) => `단어${i}`), 'bigword', 'id', 'a.b', 'ａｂ', '(', '객단'];
    const refs = words.map((w) => ({ refKind: 'word', refKey: judgeNameKey(w) }));
    const mine = (xs: Array<{ areaId: string; itemId: string }>) => xs.filter((x) => x.areaId === a).map((x) => x.itemId).sort();
    const t0 = Date.now();
    const hits = mine(await affectedItems(app.db, refs));
    console.log(`[judge] 이름 ${words.length}개 영향 범위 ${Date.now() - t0}ms · ${hits.length}건`);
    const small = new Set<string>();
    // 옛 방식(200개 이하 = 정규식 하나) — 이 자료에 걸릴 수 있는 단어만 나눠서
    const near = refs.filter((r) => names.concat('단어500').some((n) => n.normalize('NFKC').toLowerCase().includes(r.refKey.slice(5).normalize('NFKC').toLowerCase())) || r.refKey.length < 10);
    for (let i = 0; i < near.length; i += 200) for (const x of mine(await affectedItems(app.db, near.slice(i, i + 200)))) small.add(x);
    expect(hits).toEqual([...small].sort());
    expect(hits).toEqual(expect.arrayContaining(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L9', 'LE1']));
    for (const no of ['L6', 'L7', 'Lok', 'LE2']) expect(hits).not.toContain(no);
    // 단어가 아닌 참조도 6만 개 + 역참조 키 그대로
    const other = [...Array.from({ length: N }, (_, i) => ({ refKind: 'term', refKey: `name:용어${i}` })), { refKind: 'domain', refKey: 'id:D-L' }];
    expect(mine(await affectedItems(app.db, other))).toEqual(['L7', 'Lok']);
  }, 180_000);

  /** F-1125 결과 집합 — 큰 사전(단어 200개 넘음)과 작은 사전(정규식 하나) 모두 ΟΔΟΣ · οδος · οδοσ를 이름 앞 · 가운데 · 끝 어디서나 같은 묶음으로 */
  async function sigmaSets(c: Conn) {
    const a = await ensureArea(c.pool, { system: 'JG' });
    const names = ['ΟΔΟΣΑΒ', 'οδοσαβ', 'οδοςαβ', 'ΑΒΟΔΟΣ', 'αβοδος', 'αβοδοσ', 'αβΟΔΟΣγδ', 'αβγδ'];
    await c.db.transaction((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), { attrs: names.map((name, i) => attr(`G${i}`, { name })) }, [], 'full'));
    const mine = (xs: Array<{ areaId: string; itemId: string }>) => xs.filter((x) => x.areaId === a).map((x) => x.itemId).sort();
    const filler = Array.from({ length: 201 }, (_, i) => ({ refKind: 'word', refKey: `name:없는단어${i}` }));
    const all = ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'];
    for (const w of ['ΟΔΟΣ', 'οδος', 'οδοσ']) {
      expect(mine(await affectedItems(c.db, [...filler, { refKind: 'word', refKey: `name:${w}` }])), `큰 사전 ${w}`).toEqual(all);
      expect(mine(await affectedItems(c.db, [{ refKind: 'word', refKey: `name:${w}` }])), `작은 사전 ${w}`).toEqual(all);
    }
  }

  it('[T-P3-114][F-1125] 그리스 끝 시그마 — 큰 사전(단어 200개 넘음)과 작은 사전(정규식 하나) 모두 ΟΔΟΣ · οδος · οδοσ를 이름 앞 · 가운데 · 끝 어디서나 같은 묶음으로 찾는다(실제 DB ~* · 시험 컨테이너 기본 로캘)', async () => {
    const lc = (await app.pool.query<{ lc_ctype: string }>('select datctype lc_ctype from pg_database where datname = current_database()')).rows[0]!.lc_ctype;
    console.log(`[judge] 시험 DB lc_ctype = ${lc}`);
    await sigmaSets(app);
  }, 60_000);

  it('[T-P3-114][F-1125] TP6G6B8-01 개발 DB와 같은 로캘 C(--locale=C — ~*가 ASCII 밖 대소문자를 접지 않음)에서도 같은 결과 집합', async () => {
    const name = 'neodb_it_c';
    const su = createDb(pg.superUri(), 1);
    let c: Conn | undefined;
    try {
      await su.pool.query(`create database ${name} owner neodb_owner template template0 encoding 'UTF8' locale 'C'`);
      const r = await pg.psqlFile(INITDB_SQL[1], name);
      expect(r.exitCode, r.output).toBe(0);
      const o = createDb(pg.uri('neodb_owner', name), 1);
      try { await migrate(o.db, { migrationsFolder: migrations }); } finally { await o.pool.end(); }
      c = createDb(pg.uri('neodb_app', name), 2);
      // 이 DB가 정말 로캘 C인지 — ASCII 밖 대소문자를 접지 않는다(F-1125 처음 수정의 ΟΔΟ[σςΣ]가 οδοσ를 놓친 까닭)
      const q = (await c.pool.query<{ lc_ctype: string; greek: boolean; ascii: boolean }>("select (select datctype from pg_database where datname = current_database()) lc_ctype, 'οδοσαβ' ~* 'ΟΔΟΣ' greek, 'abc' ~* 'ABC' ascii")).rows[0]!;
      expect(q).toEqual({ lc_ctype: 'C', greek: false, ascii: true });
      await sigmaSets(c);
    } finally {
      await c?.pool.end();
      await su.pool.query(`drop database if exists ${name} with (force)`).catch(() => undefined);
      await su.pool.end();
    }
  }, 120_000);

  // ── 수정 2(재리뷰 1 — TP2501-04 잠금 · TP2501-06 상태 필터 · TP2501-R1-01 표시가 기준을 올림) ──
  it('[ARCH-13.3][F-563] TP2501-04 markJudgeHead도 버전 행을 FOR SHARE로 잡는다 — 제출이 동시에 커밋되면 작업본 기준 머리 고침은 거부', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 10, gens: g(5) }), { attrs: [attr('k1')] }, [], 'full'));
    const s1 = await insertSnapshot(app.pool, { areaId: a, seq: 11 });
    const c = await owner.pool.connect();
    let p: Promise<boolean> | undefined;
    let done = false;
    try {
      await c.query('begin');
      await c.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [a, s1.id]);
      // 제출 트랜잭션이 아직 커밋 전 — 머리 고침은 버전 행 잠금을 기다린다
      p = markJudgeHead(app.db, a, 1, { basis: Ha({ srcSeq: 12, gens: g(6) }), state: 'fresh', counts: { total: 9 } });
      // F-545 — 시간 대기 대신 버전 행 잠금 대기(제출 트랜잭션이 막는 세션)를 pg_locks로 확인한 뒤 커밋
      await waitBlockedBy(c);
      await c.query('commit');
      done = true;
      expect(await p).toBe(false);
    } finally {
      // F-563 — 대기 확인 실패 등 실패 경로: 열린 트랜잭션을 되돌리고 기다리던 머리 고침이 끝난 뒤에 연결을 돌려준다
      if (!done) await c.query('rollback').catch(() => undefined);
      await p?.catch(() => undefined);
      c.release();
    }
    const hd = (await app.pool.query('select src_seq::int, dict_gen::int, counts from model.judge_heads where area_id = $1', [a])).rows[0];
    expect(hd).toEqual({ src_seq: 10, dict_gen: 5, counts: { total: 2 } });
  });

  it('[ARCH-13.3] TP2501-06 분해로 판정한 행(T-HAVE okapply · req)도 영향 범위 — 고객+번호였던 고객번호에 새 단어 고객번 · 저장 표시로 정한 행(OK · X-EX)만 제외', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    await tx((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), {
      attrs: [
        attr('v1', { name: '고객번호', st: 'okapply', code: 'T-HAVE', s: 'comb' }), attr('v2', { name: '고객번호명', st: 'req', code: 'T-WAIT', s: 'req' }),
        attr('v3', { name: '고객번호', st: 'ok', code: 'OK', s: 'ok' }), attr('v4', { name: '고객번호', st: 'ex', code: 'X-EX', s: 'ex' }),
      ],
    }, [{ itemId: 'v1', refKind: 'word', refKey: 'name:고객' }, { itemId: 'v1', refKind: 'word', refKey: 'name:번호' }], 'full'));
    await word('W-NEW-고객번', '고객번');
    const since = await dirtySince(app.db, { dict: (await readJudgeGens(app.db)).dict - 1, type: 1_000_000, policy: 1_000_000 });
    expect((await affectedItems(app.db, since)).filter((x) => x.areaId === a).map((x) => x.itemId)).toEqual(['v1', 'v2']);
  });

  it('[ARCH-13.3] TP2501-R1-01 stale · failed 표시는 반영 기준을 올리지 않는다 — 같은 기준의 full 재구축이 그대로 쓰인다', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    const hd = async () => (await app.pool.query('select dict_gen::int, state from model.judge_heads where area_id = $1', [a])).rows[0];
    await tx((t) => writeJudgeRows(t, Ha({ gens: g(5) }), { attrs: [attr('s1')] }, [], 'full'));
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(6) }), state: 'stale' })).toBe(true);
    expect(await hd()).toEqual({ dict_gen: 5, state: 'stale' });
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(6) }), state: 'failed', errorCode: 'SERVER_INTERNAL' })).toBe(true);
    expect(await hd()).toEqual({ dict_gen: 5, state: 'failed' });
    // 같은 세대 6으로 재구축 다시 시도 → 쓴다
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(6) }), { attrs: [attr('s1', { name: '재구축' })] }, [], 'full'))).toMatchObject({ written: 1, headMoved: true });
    expect(await hd()).toEqual({ dict_gen: 6, state: 'fresh' });
    // 오래된 작업의 표시는 여전히 거부
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(4) }), state: 'stale' })).toBe(false);
  });

  it('[ARCH-13.3] TP2501-R1-01 stale · failed · building 표시에 counts · built를 넘겨도 무시 — 집계 · 구축 시각은 반영 기준을 올리는 표시(fresh · 상태 생략)만 바꾼다', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, ...o });
    const hd = async () => (await app.pool.query<{ dict_gen: number; state: string; counts: unknown; built_at: string | null }>(
      "select dict_gen::int, state, counts, to_char(built_at, 'YYYY-MM-DD\"T\"HH24:MI:SS.US') built_at from model.judge_heads where area_id = $1", [a])).rows[0]!;
    await tx((t) => writeJudgeRows(t, Ha({ gens: g(5) }), { attrs: [attr('c1')] }, [], 'full'));
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(5) }), state: 'fresh', counts: { total: 1 }, built: true })).toBe(true);
    const before = await hd();
    expect(before).toMatchObject({ dict_gen: 5, state: 'fresh', counts: { total: 1 } });
    expect(before.built_at).not.toBeNull();
    await new Promise((r) => setTimeout(r, 20)); // now()가 달라지게(같은 시각이면 built_at 비교가 무의미)
    for (const [state, extra] of [['stale', {}], ['failed', { errorCode: 'SERVER_INTERNAL' }], ['building', {}]] as const) {
      expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(6) }), state, ...extra, counts: { total: 99 }, built: true })).toBe(true);
      expect(await hd()).toEqual({ dict_gen: 5, state, counts: { total: 1 }, built_at: before.built_at });
    }
    // 반영 기준을 올리는 표시(fresh)는 집계 · 구축 시각을 함께 바꾼다
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(6) }), state: 'fresh', counts: { total: 2 }, built: true })).toBe(true);
    const after = await hd();
    expect(after).toMatchObject({ dict_gen: 6, state: 'fresh', counts: { total: 2 } });
    expect(after.built_at! > before.built_at!).toBe(true);
    // F-549 상태 생략 — 상태(stale)는 보존하고 반영 기준 · 집계 · 구축 시각은 갱신
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(7) }), state: 'stale' })).toBe(true);
    expect(await hd()).toEqual({ dict_gen: 6, state: 'stale', counts: { total: 2 }, built_at: after.built_at });
    await new Promise((r) => setTimeout(r, 20)); // now()가 달라지게
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({ gens: g(7) }), counts: { total: 3 }, built: true })).toBe(true);
    const omitted = await hd();
    expect(omitted).toMatchObject({ dict_gen: 7, state: 'stale', counts: { total: 3 } });
    expect(omitted.built_at! > after.built_at!).toBe(true);
  });

  it('[ARCH-13.3] TP2501-08 첫 구축 동시성 — 머리가 없는 (영역, 버전)에 두 full이 함께 와도 기본 키 충돌 없이 하나만 씀', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const run = (name: string) => tx((t) => writeJudgeRows(t, H({ areaId: a, gens: g(5) }), { attrs: [attr('f1', { name })] }, [], 'full'));
    const rs = await Promise.all([run('하나'), run('둘')]);
    expect(rs.map((r) => r.headMoved).sort()).toEqual([false, true]);
    expect((await rowsOf(a)).length).toBe(1);
  });

  // ── T-P2-502a 같은 기준 다시 짓기(D-055 ②) ──
  it('[ARCH-13.3] T-P2-502a stale · failed · building 머리에 같은 기준 full이 오면 쓴다 — 머리 fresh · 행 · 색인 교체', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, gens: g(5), ...o });
    const hd = async () => (await app.pool.query('select dict_gen::int, src_seq::int, state, error_code, counts from model.judge_heads where area_id = $1', [a])).rows[0];
    await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('r1'), attr('r2')] }, [{ itemId: 'r1', refKind: 'word', refKey: 'name:고객' }], 'full'));
    for (const [state, extra] of [['stale', {}], ['failed', { errorCode: 'SERVER_INTERNAL' }], ['building', {}]] as const) {
      expect(await markJudgeHead(app.db, a, 1, { basis: Ha({}), state, ...extra })).toBe(true);
      expect(await hd()).toMatchObject({ dict_gen: 5, state });
      const r = await tx((t) => writeJudgeRows(t, Ha({ counts: { total: 1 } }), { attrs: [attr('r3', { name: `다시${state}` })] }, [], 'full'));
      expect(r, state).toEqual({ written: 1, skipped: 0, headMoved: true });
      expect(await hd()).toEqual({ dict_gen: 5, src_seq: 10, state: 'fresh', error_code: null, counts: { total: 1 } });
      expect(await rowsOf(a)).toEqual([`r3=다시${state}@5`]);
      expect((await app.pool.query('select count(*)::int n from model.judge_refs where area_id = $1', [a])).rows[0].n).toBe(0);
    }
    // stale 머리여도 더 오래된 작업(낮은 세대 · 낮은 seq)은 여전히 건너뜀
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({}), state: 'stale' })).toBe(true);
    expect(await tx((t) => writeJudgeRows(t, Ha({ gens: g(4) }), { attrs: [attr('r9')] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    expect(await tx((t) => writeJudgeRows(t, Ha({ srcSeq: 9 }), { attrs: [attr('r9')] }, [], 'full'))).toMatchObject({ written: 0, headMoved: false });
    expect(await hd()).toMatchObject({ state: 'stale' });
    expect(await rowsOf(a)).toEqual(['r3=다시building@5']);
  });

  it('[ARCH-13.3] T-P2-502a fresh 머리에 같은 기준 full이 오면 지금처럼 건너뜀(skipped) · items 규칙은 그대로', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, gens: g(5), ...o });
    await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('q1')] }, [], 'full'));
    expect(await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('q1', { name: '같은기준' })] }, [], 'full'))).toEqual({ written: 0, skipped: 1, headMoved: false });
    expect(await rowsOf(a)).toEqual(['q1=이름q1@5']);
    // stale 머리 + 같은 기준 items — 항목 행 기준과 같으면 쓰지 않음(items 규칙 그대로)
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({}), state: 'stale' })).toBe(true);
    expect(await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('q1', { name: '같은기준' })] }, [], 'items'))).toMatchObject({ written: 0, headMoved: false });
    expect(await rowsOf(a)).toEqual(['q1=이름q1@5']);
  });

  it('[ARCH-13.3] T-P2-502a 같은 기준 두 full이 failed 머리에 동시에 와도 하나만 머리를 fresh로 · 결과 행이 섞이지 않음', async () => {
    for (let round = 0; round < 3; round += 1) {
      const a = await ensureArea(app.pool, { system: 'JG' });
      const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, gens: g(5), ...o });
      await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('m0')] }, [], 'full'));
      expect(await markJudgeHead(app.db, a, 1, { basis: Ha({}), state: 'failed', errorCode: 'SERVER_INTERNAL' })).toBe(true);
      const rs = await Promise.all([
        tx((t) => writeJudgeRows(t, Ha({ counts: { total: 2 } }), { attrs: [attr('x1', { name: 'A' }), attr('x2', { name: 'A' })] }, [], 'full')),
        tx((t) => writeJudgeRows(t, Ha({ counts: { total: 1 } }), { attrs: [attr('y1', { name: 'B' })] }, [], 'full')),
      ]);
      expect(rs.map((r) => r.headMoved).sort()).toEqual([false, true]);
      const won = rs[0]!.headMoved ? ['x1=A@5', 'x2=A@5'] : ['y1=B@5'];
      expect(await rowsOf(a)).toEqual(won);
      const h = (await app.pool.query('select state, counts from model.judge_heads where area_id = $1', [a])).rows[0];
      expect(h).toEqual({ state: 'fresh', counts: { total: won.length } });
    }
  });

  it('[ARCH-13.3][F-564] T-P2-502a 같은 기준 두 full — 첫 쓰기가 커밋 전이면 두 번째 쓰기는 잠금을 기다리고(pg_locks로 확인) 첫 커밋 뒤 skipped · 결과 = 첫 쓰기', async () => {
    const a = await ensureArea(app.pool, { system: 'JG' });
    const Ha = (o: Partial<JudgeHeadInput>) => H({ areaId: a, gens: g(5), ...o });
    await tx((t) => writeJudgeRows(t, Ha({}), { attrs: [attr('m0')] }, [], 'full'));
    expect(await markJudgeHead(app.db, a, 1, { basis: Ha({}), state: 'failed', errorCode: 'SERVER_INTERNAL' })).toBe(true);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let wrote!: (pid: number) => void;
    const firstWrote = new Promise<number>((r) => { wrote = r; });
    // 첫 쓰기 — 쓰고 나서 커밋을 보류(gate)
    const first = tx(async (t) => {
      const r = await writeJudgeRows(t, Ha({ counts: { total: 2 } }), { attrs: [attr('x1', { name: 'A' }), attr('x2', { name: 'A' })] }, [], 'full');
      wrote(Number(((await t.execute(sql`select pg_backend_pid() as p`)).rows[0] as { p: number }).p));
      await gate;
      return r;
    });
    let second: ReturnType<typeof writeJudgeRows> | undefined;
    try {
      const pid = await Promise.race([firstWrote, first.then(() => { throw new Error('첫 쓰기가 보류 전에 끝남'); })]);
      second = tx((t) => writeJudgeRows(t, Ha({ counts: { total: 1 } }), { attrs: [attr('y1', { name: 'B' })] }, [], 'full'));
      // 두 번째 쓰기가 첫 쓰기(커밋 전)가 잡은 잠금을 기다리는지 — 시간 대기가 아니라 pg_locks · pg_blocking_pids로
      await waitBlockedByPid(pid);
    } finally {
      release();
    }
    const [r1, r2] = await Promise.all([first, second!]);
    expect([r1.headMoved, r2.headMoved]).toEqual([true, false]);
    expect(await rowsOf(a)).toEqual(['x1=A@5', 'x2=A@5']);
    const h = (await app.pool.query('select state, counts from model.judge_heads where area_id = $1', [a])).rows[0];
    expect(h).toEqual({ state: 'fresh', counts: { total: 2 } });
  });

  it('[ARCH-13.3] affectedItems — 단어 → 항목 · 도메인 → 항목(용어의 도메인 키를 함께 건 행) · 타입 매핑 sys → 그 시스템 속성, 다른 영역 키는 섞이지 않음', async () => {
    const base = H({ areaId: area2, srcSeq: 1, gens: { dict: 1, type: 1, policy: 1 } });
    await tx((t) => writeJudgeRows(t, base, { attrs: [attr('b1'), attr('b2'), attr('b3')], entities: [{ itemId: 'be1', systemCode: 'JH', name: '고객기본', phys: 'TB_CUST' }] }, [
      { itemId: 'b1', refKind: 'word', refKey: 'name:고객' }, { itemId: 'b2', refKind: 'word', refKey: 'name:고객' },
      { itemId: 'b2', refKind: 'domain', refKey: 'id:D-1' }, { itemId: 'b3', refKind: 'term', refKey: 'id:T-9' },
    ], 'full'));
    const a = await affectedItems(app.db, [{ refKind: 'word', refKey: 'name:고객' }]);
    // 다른 영역의 이름 부분 일치(TP2501-06)는 섞여도 이 영역은 색인 키 둘만 — be1(고객기본)은 테이블명 판정 행이 없어(st null) 단어 바뀜과 무관
    expect(a.filter((x) => x.areaId === area2).map((x) => x.itemId).sort()).toEqual(['b1', 'b2']);
    expect(a.filter((x) => x.areaId === area2).every((x) => x.ver === 1)).toBe(true);
    expect((await affectedItems(app.db, [{ refKind: 'domain', refKey: 'id:D-1' }])).map((x) => x.itemId)).toEqual(['b2']);
    expect((await affectedItems(app.db, [{ refKind: 'type_map', refKey: 'sys:JH' }])).map((x) => x.itemId).sort()).toEqual(['b1', 'b2', 'b3']);
    expect(await affectedItems(app.db, [{ refKind: 'word', refKey: 'name:없음' }, { refKind: 'policy', refKey: '*' }])).toEqual([]);
    // 엔터티 투영 — 시스템 전체 같은 테이블명 조회(F-518)를 색인으로
    const e = await app.pool.query("select item_id from model.entity_idx where system_code = 'JH' and lower(phys) = 'tb_cust'");
    expect(e.rows).toEqual([{ item_id: 'be1' }]);
  });

  it('[ARCH-13.3] 검사 — 판정 상태 · 코드 · 사유 · 머리 상태 · 원본 종류/seq/해시 · 실패 오류 코드 밖 값 거부', async () => {
    const ins = (sqlText: string) => pgErr(owner.pool.query(sqlText, [area2]));
    const cols = "(area_id, ver, item_id, ent_id, name, st, code, s, dict_gen, type_gen, policy_gen)";
    expect(await ins(`insert into model.attr_idx ${cols} values ($1, 1, 'z1', 'e', 'n', 'bad', 'OK', 'ok', 1, 1, 1)`)).toBe('23514 attr_idx_st_ck');
    expect(await ins(`insert into model.attr_idx ${cols} values ($1, 1, 'z1', 'e', 'n', 'ok', 'NOPE', 'ok', 1, 1, 1)`)).toBe('23514 attr_idx_code_ck');
    expect(await ins(`insert into model.attr_idx (area_id, ver, item_id, ent_id, name, st, code, s, reason, dict_gen, type_gen, policy_gen) values ($1, 1, 'z1', 'e', 'n', 'ok', 'OK', 'ok', 'nope', 1, 1, 1)`)).toBe('23514 attr_idx_reason_ck');
    expect(await ins(`insert into model.entity_idx (area_id, ver, item_id, system_code, name, st, dict_gen, type_gen, policy_gen) values ($1, 1, 'z2', 'JH', 'n', 'ok', 1, 1, 1)`)).toBe('23514 entity_idx_st_code_ck');
    // F-524 행 종류별 사유 범위 — 속성 행은 컬럼 사유 12개만, 엔터티 행은 엔터티 사유 3개만 · 판정 없는 엔터티 행은 사유 없음
    const ac = '(area_id, ver, item_id, ent_id, name, st, code, s, reason, dict_gen, type_gen, policy_gen)';
    const ec = '(area_id, ver, item_id, system_code, name, st, code, reason, dict_gen, type_gen, policy_gen)';
    expect(await ins(`insert into model.attr_idx ${ac} values ($1, 1, 'z1', 'e', 'n', 'comb', 'T-HAVE', 'comb', 'entity_term_unset', 1, 1, 1)`)).toBe('23514 attr_idx_reason_ck');
    expect(await ins(`insert into model.entity_idx ${ec} values ($1, 1, 'z2', 'JH', 'n', 'comb', 'T-HAVE', 'term_unset', 1, 1, 1)`)).toBe('23514 entity_idx_reason_ck');
    expect(await ins(`insert into model.entity_idx ${ec} values ($1, 1, 'z2', 'JH', 'n', null, null, 'entity_term_unset', 1, 1, 1)`)).toBe('23514 entity_idx_reason_ck');
    expect(await ins(`insert into model.attr_idx ${ac} values ($1, 1, 'z3', 'e', 'n', 'comb', 'T-HAVE', 'comb', 'term_unset', 1, 1, 1)`)).toBe('ok');
    expect(await ins(`insert into model.entity_idx ${ec} values ($1, 1, 'z4', 'JH', 'n', 'comb', 'E-NAME', 'entity_term_unset', 1, 1, 1)`)).toBe('ok');
    expect(await ins(`update model.judge_heads set state = 'weird' where area_id = $1`)).toBe('23514 judge_heads_state_ck');
    expect(await ins(`update model.judge_heads set src_seq = null where area_id = $1`)).toBe('23514 judge_heads_src_ck');
    expect(await ins(`update model.judge_heads set src_kind = 'snap' where area_id = $1`)).toBe('23514 judge_heads_src_ck');
    expect(await ins(`update model.judge_heads set src_kind = 'snap', src_seq = null, snap_hash = 'short' where area_id = $1`)).toBe('23514 judge_heads_snap_hash_ck');
    expect(await ins(`update model.judge_heads set state = 'failed' where area_id = $1`)).toBe('23514 judge_heads_error_ck');
    expect(await pgErr(owner.pool.query("insert into model.judge_dirty (kind, gen, ref_kind, ref_key) values ('dict', 1, 'nope', 'x')"))).toBe('23514 judge_dirty_ref_kind_ck');
    // 없는 버전 머리 거부
    expect(await pgErr(app.pool.query(`insert into model.judge_heads (area_id, ver, src_kind, src_seq, dict_gen, type_gen, policy_gen, rules_ver, state) values ($1, 99, 'work', 1, 1, 1, 1, 1, 'building')`, [area2]))).toBe('23503 judge_heads_version_fk');
  });

  it('[ARCH-13.3] 버전 행을 지우면 머리 · 행 · 색인이 함께 지워진다(cascade — 영역 영구 삭제)', async () => {
    const count = async (t: string) => (await owner.pool.query(`select count(*)::int n from model.${t} where area_id = $1`, [area2])).rows[0].n;
    expect(await count('attr_idx')).toBeGreaterThan(0);
    await owner.pool.query('delete from model.model_versions where area_id = $1', [area2]);
    for (const t of ['judge_heads', 'attr_idx', 'entity_idx', 'judge_refs', 'judge_gone']) expect(await count(t), t).toBe(0);
  });
});
