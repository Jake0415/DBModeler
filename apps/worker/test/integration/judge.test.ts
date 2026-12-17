// 통합(T4) — T-P2-502 판정 투영 worker(설계 §13.3). Testcontainers 0000 ~ 0013 + 앱 계정(neodb_app)으로 훑기(judge.scan) · 짓기(judge.build)를 돌린다.
// 훑기가 넣는 짓기는 시험 보내기가 그 자리에서 실행한다(pg-boss 없이 같은 함수). 깨우기(LISTEN neodb_judge_wake)는 실제 런타임 · pg-boss로 확인한다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import * as Y from 'yjs';
import { appendYdocUpdates, createDb, markJudgeHead, readJudgeGens, writeJudgeRows, writeOutbox, type Db } from '@neodb/db';
import { defaultCheckPolicy, judgeIdKey, JUDGE_RULES_VER, stdReasonOf } from '@neodb/domain';
import { addEntity, attrsOf, createDoc, fromSnapshot, liveItems, setAttrStd, setEntityStd, snapshotExtraOf, toDdlExtra, toSnapshot, type AttrInput } from '@neodb/model-doc';
import { checkModelOf, runModelCheck } from '../../../api/src/model-versions/model-check.ctx.js';
import { judgeInputSigs, mergeDdlExtra, stdJudge, type DdlExtra, type ModelCheckModel } from '@neodb/rules';
import { modelOfSnapshot } from '../../src/judge/context.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { randomUUID } from 'node:crypto';
import { ensureArea, hashOf } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { basisOf, computeJudge, createJudgeBuildJob, JUDGE_BUILD, JUDGE_ERRORS, judgeBuildKey, readJudge, runJudgeBuild, writeJudge, type JudgeBuildData, type JudgeWriteOutcome } from '../../src/judge/build.js';
import { applyScanPlan, createJudgeScanJob, JUDGE_WAKE_CHANNEL, planScan, runJudgeScan } from '../../src/judge/scan.js';
import { startJudgeWake, type JudgeWake } from '../../src/judge/wake.js';
import { createRegistry, type JobDefinition, type JobSender } from '../../src/jobs/registry.js';
import { installWorkerSchema } from '../../src/install.js';
import { createWorker } from '../../src/runtime.js';
import { createLogger } from '../../src/log.js';
import { dispatchOutbox } from '../../src/jobs/outbox.js';
import { loadCodeLookup } from '../../src/judge/code-lookup.js';
import { createJudgeApprHandler } from '../../src/judge/notify.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
const lines: string[] = [];
const log = createLogger({ write: (s: string) => { lines.push(s); return true; } });
const until = async (cond: () => Promise<boolean>, ms = 15_000) => {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error('기다리던 조건이 시간 안에 오지 않았습니다');
    await new Promise((r) => setTimeout(r, 100));
  }
};

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 8);
}, 300_000);
afterAll(async () => {
  await Promise.all([owner?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

// ---------- 도우미 ----------
const deps = (rulesVer?: number) => ({ db: app.db, log, ...(rulesVer !== undefined ? { rulesVer } : {}) });
/** 훑기 한 번 — 넣은 짓기를 바로 실행하고 결과를 영역 · 버전별로 모은다(실패는 훑기가 로그로 남긴다 — pg-boss 재시도 자리) */
async function scan(o: { rulesVer?: number } = {}) {
  const builds = new Map<string, { asked: JudgeBuildData['mode']; out: JudgeWriteOutcome | null }>();
  const res = await runJudgeScan({
    db: app.db, log, ...(o.rulesVer !== undefined ? { rulesVer: o.rulesVer } : {}),
    sendBuild: async (d) => {
      const rec = { asked: d.mode, out: null as JudgeWriteOutcome | null };
      builds.set(judgeBuildKey(d), rec);
      rec.out = await runJudgeBuild(deps(o.rulesVer), d);
      return 'job';
    },
  });
  return { res, builds, of: (area: string, ver = 1) => builds.get(`${area}:${ver}`) };
}
const q = async <T extends pg.QueryResultRow>(text: string, values: unknown[] = []) => (await app.pool.query<T>(text, values)).rows;
const head = async (area: string, ver = 1) => (await q<{ state: string; src_kind: string; src_seq: string | null; snap_hash: string | null; dict_gen: string; type_gen: string; policy_gen: string; rules_ver: number; counts: Record<string, number>; error_code: string | null }>(
  'select * from model.judge_heads where area_id = $1 and ver = $2', [area, ver]))[0];
const attrRows = async (area: string) => Object.fromEntries((await q<{ item_id: string; code: string; st: string; dict_gen: string; type_gen: string; policy_gen: string; term_id: string | null; domain_id: string | null }>(
  'select item_id, code, st, dict_gen, type_gen, policy_gen, term_id, domain_id from model.attr_idx where area_id = $1 order by item_id', [area])).map((r) => [r.item_id, r]));
const count = async (table: string, area: string) => Number((await q<{ n: string }>(`select count(*) n from model.${table} where area_id = $1`, [area]))[0]!.n);
const gens = () => readJudgeGens(app.db);
const word = (id: string, name: string, abbr = 'X') => app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ($1, 'org', $2, $3, 'ㄱ')", [id, name, abbr]);

/** 작업본 문서 — 저장할 때마다 바뀐 부분을 ydoc_updates 한 줄(다음 순번)로 */
class Work {
  doc: Y.Doc;
  seq = 0;
  private vec = new Uint8Array([0]);
  constructor(readonly areaId: string, system: string, readonly ver = 1) { this.doc = createDoc({ systemCode: system, area: areaId, ver }); }
  entity(id: string, name: string, phys: string, attrs: AttrInput[], extra: { ref?: { area: string; id: string } } = {}) { addEntity(this.doc, { id, name, phys, attrs, ...extra }); return this; }
  dropAttr(entityId: string, attrId: string) { attrsOf(this.doc, entityId)!.get(attrId)!.set('del', { at: '2026-12-08T00:00:00Z', by: 'tmod', grp: `g-${attrId}` }); return this; }
  async save() {
    const up = Y.encodeStateAsUpdate(this.doc, this.vec);
    this.vec = Y.encodeStateVector(this.doc);
    this.seq += 1;
    await appendYdocUpdates(app.db, [{ areaId: this.areaId, ver: this.ver, seq: this.seq, update: Buffer.from(up) }]);
    return this;
  }
}
const at = (id: string, name: string, phys = '', o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 20, ...o });

// ---------- 사례 ----------
describe('[ARCH-13.3] 판정 투영 worker', () => {
  it('[ARCH-13.3] 모델 저장(ydoc_updates) 뒤 훑기 — 머리 fresh · 투영 행 = 살아 있는 항목 · counts = 판정 수 · 역참조', async () => {
    await word('W-A1', '고객', 'CUST'); await word('W-A2', '번호', 'NO'); await word('W-A3', '이름', 'NM');
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type) values ('D-A1', 'org', '번호N10', 'ㅂ', 'NUMERIC')");
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-A1', 'org', '고객번호', 'CUST_NO', 'ㄱ', 'D-A1')");
    const a = await ensureArea(app.pool, { system: 'JA' });
    const w = await new Work(a, 'JA')
      .entity('e1', '고객', 'TB_CUST', [at('a1', '고객번호', 'CUST_NO'), at('a2', '고객이름', 'CUST_NM'), at('a3', '모름칸', 'UNK'), at('a4', '지울칸', 'DEL')])
      .entity('e2', '주문', '', [at('a5', '주문번호')])
      .entity('r1', '참조표', 'TB_REF', [at('ra', '참조칸')], { ref: { area: 'x', id: 'y' } })
      .dropAttr('e1', 'a4')
      .save();
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, written: 6 } });
    const h = (await head(a))!;
    expect([h.state, h.src_kind, Number(h.src_seq), h.rules_ver]).toEqual(['fresh', 'work', w.seq, JUDGE_RULES_VER]);
    const g = await gens();
    expect([Number(h.dict_gen), Number(h.type_gen), Number(h.policy_gen)]).toEqual([g.dict, g.type, g.policy]);
    // 살아 있는 속성 4(a4 지움 · 참조 엔터티 속성 제외) · 엔터티 2(참조 제외)
    const rows = await attrRows(a);
    expect(Object.keys(rows)).toEqual(['a1', 'a2', 'a3', 'a5']);
    expect(await count('entity_idx', a)).toBe(2);
    expect([rows.a1!.code, rows.a1!.term_id, rows.a1!.domain_id]).toEqual(['T-HAVE', 'T-A1', 'D-A1']);
    expect([rows.a2!.code, rows.a3!.code]).toEqual(['T-COMB', 'W-UNREG']);
    // counts — 판정 행 5(속성 4 + 테이블명 없는 엔터티 e2) + 테이블명은 있지만 엔터티 용어가 없는 엔터티 1(MD-54 엔터티 용어 미지정 — T-P2-G6F11 수정 1 TPG6F11-05:
    // 목록에 나오는 엔터티 행과 같은 수) · left = 미등록 + 조합 + 기준 위반
    expect(h.counts).toMatchObject({ total: 6, okapply: 1, unreg: 2, comb: 3, left: 5 });
    // 역참조 — 살아 있는 항목만 · 용어 id · 도메인 id · 단어 id 키
    const refs = await q<{ item_id: string; ref_kind: string; ref_key: string }>('select item_id, ref_kind, ref_key from model.judge_refs where area_id = $1', [a]);
    // 테이블명이 있는 엔터티 e1도 엔터티 용어 · 단어 역참조를 갖는다(TPG6F11-02 — 판정 행과 상관없이 살아 있는 엔터티마다)
    expect(new Set(refs.map((r) => r.item_id))).toEqual(new Set(['a1', 'a2', 'a3', 'a5', 'e1', 'e2']));
    expect(refs.filter((r) => r.item_id === 'e1').map((r) => r.ref_kind)).toContain('entity_term');
    expect(refs.filter((r) => r.item_id === 'a1').map((r) => `${r.ref_kind} ${r.ref_key}`)).toEqual(expect.arrayContaining(['term id:T-A1', 'domain id:D-A1', 'word id:W-A1', 'word id:W-A2', 'term name:고객번호']));
    // 다시 훑어도 할 일 없음
    expect((await scan()).of(a)).toBeUndefined();
  });

  it('[TPG6F11-R1-03][MD-54] 옛 판정 규칙 판(3)으로 만든 fresh 머리 — 원본 · 세대가 그대로여도 worker 한 바퀴 뒤 전체 재구축: 새 건수(엔터티 미지정) · 테이블명 있는 엔터티의 역참조가 채워진다', async () => {
    const a = await ensureArea(app.pool, { system: 'JA' });
    await new Work(a, 'JA').entity('e1', '옛판표', 'TB_OLDVER', [at('a1', '고객번호', 'CUST_NO')]).save();
    await scan();
    const now = (await head(a))!;
    expect(now.state).toBe('fresh');
    // 판 3 때의 모습으로 되돌린다 — 엔터티 미지정 건수 없음 · 엔터티 역참조 없음 · rules_ver 3(원본 순번 · 세대는 그대로)
    const old = { ...now.counts, total: now.counts.total! - 1, comb: now.counts.comb! - 1, todo: now.counts.todo! - 1, left: now.counts.left! - 1 };
    await app.pool.query('update model.judge_heads set rules_ver = 3, counts = $2::jsonb where area_id = $1 and ver = 1', [a, JSON.stringify(old)]);
    await app.pool.query("delete from model.judge_refs where area_id = $1 and item_id = 'e1'", [a]);
    expect((await head(a))!.rules_ver).toBe(3);
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full' } });
    const h = (await head(a))!;
    expect([h.state, h.rules_ver]).toEqual(['fresh', JUDGE_RULES_VER]);
    expect(JUDGE_RULES_VER).toBeGreaterThan(3);
    expect(h.counts).toMatchObject({ total: now.counts.total, comb: now.counts.comb, left: now.counts.left });
    const refs = await q<{ ref_kind: string }>("select ref_kind from model.judge_refs where area_id = $1 and item_id = 'e1'", [a]);
    expect(refs.map((r) => r.ref_kind)).toContain('entity_term');
    // 다시 훑으면 할 일 없음
    expect((await scan()).of(a)).toBeUndefined();
  });

  it('[MD-51][ARCH-13.3] 단어 이름 바꿈(사전 한 트랜잭션) — dict 세대 +1 · 그 단어를 품은 항목만 다시 씀 · 머리 세대 올라감', async () => {
    await word('W-P1', '상품', 'PRD'); await word('W-P2', '코드', 'CD'); await word('W-P3', '수량', 'QTY');
    const a = await ensureArea(app.pool, { system: 'JB' });
    await new Work(a, 'JB').entity('e1', '상품', 'TB_PRD', [at('b1', '상품코드'), at('b2', '수량'), at('b3', '상품수량')]).save();
    await scan();
    const before = await attrRows(a);
    expect(before.b2!.code).toBe('T-COMB');
    const g0 = (await gens()).dict;
    const c = await app.pool.connect();
    try {
      await c.query('begin');
      await c.query("update dict.words set name = '개수' where id = 'W-P3'");
      await c.query("update dict.words set abbr = 'CNT' where id = 'W-P3'");
      await c.query('commit');
    } finally { c.release(); }
    expect((await gens()).dict).toBe(g0 + 1);
    const s = await scan();
    // 영향 항목만(b2 · b3 — 수량을 품음) — b1(상품코드)은 다시 쓰지 않는다
    expect(s.of(a)).toMatchObject({ asked: 'items', out: { mode: 'items', written: 2, headMoved: true } });
    const after = await attrRows(a);
    expect([Number(after.b2!.dict_gen), Number(after.b3!.dict_gen)]).toEqual([g0 + 1, g0 + 1]);
    expect(after.b1!.dict_gen).toBe(before.b1!.dict_gen);
    expect([after.b2!.code, after.b3!.code]).toEqual(['W-UNREG', 'W-UNREG']);
    const h = (await head(a))!;
    expect([h.state, Number(h.dict_gen)]).toEqual(['fresh', g0 + 1]);
    expect(h.counts).toMatchObject({ total: 4, unreg: 2, comb: 2 }); // 엔터티 용어 미지정 엔터티 1 포함(TPG6F11-05)
  });

  it('[MD-51] 도메인 정의 바꿈 → 그 도메인 용어를 건 속성만 다시 씀', async () => {
    await word('W-M1', '회원', 'MBR'); await word('W-M2', '등급', 'GRD');
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type) values ('D-M1', 'org', '회원번호N8', 'ㅎ', 'NUMERIC'), ('D-M2', 'org', '등급V2', 'ㄷ', 'VARCHAR')");
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-M1', 'org', '회원번호', 'MBR_NO', 'ㅎ', 'D-M1'), ('T-M2', 'org', '회원등급', 'MBR_GRD', 'ㅎ', 'D-M2')");
    const a = await ensureArea(app.pool, { system: 'JC' });
    await new Work(a, 'JC').entity('e1', '회원', 'TB_MBR', [at('c1', '회원번호'), at('c2', '회원등급'), at('c3', '회원')]).save();
    await scan();
    const before = await attrRows(a);
    expect([before.c1!.domain_id, before.c2!.domain_id]).toEqual(['D-M1', 'D-M2']);
    const g0 = (await gens()).dict;
    await app.pool.query("update dict.domains set data_type = 'VARCHAR' where id = 'D-M1'");
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'items', out: { mode: 'items', written: 1 } });
    const after = await attrRows(a);
    expect(Number(after.c1!.dict_gen)).toBe(g0 + 1);
    expect([after.c2!.dict_gen, after.c3!.dict_gen]).toEqual([before.c2!.dict_gen, before.c3!.dict_gen]);
    expect(Number((await head(a))!.dict_gen)).toBe(g0 + 1);
  });

  it('[ARCH-13.3] 정책 저장 → 모든 머리 full · 타입 매핑 바꿈 → 그 시스템 속성만(다른 머리는 세대만 올림)', async () => {
    const a = await ensureArea(app.pool, { system: 'JD' });
    const b = await ensureArea(app.pool, { system: 'JE' });
    await new Work(a, 'JD').entity('e1', '정책표', 'TB_P', [at('p1', '정책칸'), at('p2', '정책둘')]).save();
    await new Work(b, 'JE').entity('e1', '다른표', 'TB_Q', [at('q1', '다른칸')]).save();
    await scan();
    const p0 = (await gens()).policy;
    await app.pool.query("insert into appr.org_policies (ver, final_dict, self_appr, why, created_by) values (101, true, false, '시험', 'tadm')");
    expect((await gens()).policy).toBe(p0 + 1);
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, written: 3 } });
    expect(s.of(b)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    expect(Number((await head(a))!.policy_gen)).toBe(p0 + 1);

    const t0 = (await gens()).type;
    await app.pool.query("insert into types.type_maps (system_code, rules) values ('JD', '{}') on conflict (system_code) do update set rules = '{}'");
    expect((await gens()).type).toBe(t0 + 1);
    const s2 = await scan();
    expect(s2.of(a)).toMatchObject({ asked: 'items', out: { mode: 'items', written: 2 } });
    expect(s2.of(b)).toBeUndefined();
    const hb = (await head(b))!;
    expect([hb.state, Number(hb.type_gen)]).toEqual(['fresh', t0 + 1]);
    expect(Number((await attrRows(b)).q1!.type_gen)).toBe(t0);
    expect(Number((await attrRows(a)).p1!.type_gen)).toBe(t0 + 1);
  });

  it('[ARCH-13.3] 낡은 결과가 새 결과를 못 덮음 — 낮은 세대 짓기가 나중에 끝나면 skipped · 행 · 머리 그대로', async () => {
    await word('W-S1', '창고', 'WH');
    const a = await ensureArea(app.pool, { system: 'JF' });
    await new Work(a, 'JF').entity('e1', '창고', 'TB_WH', [at('s1', '창고위치')]).save();
    await scan();
    const old = await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' });
    await word('W-S2', '위치', 'LOC');
    const neu = await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' });
    expect(neu!.gens.dict).toBe(old!.gens.dict + 1);
    const w1 = await writeJudge(app.db, neu!, computeJudge(neu!));
    expect(w1.headMoved).toBe(true);
    const w2 = await writeJudge(app.db, old!, computeJudge(old!));
    expect(w2).toEqual({ mode: 'full', written: 0, skipped: 1 + 1, headMoved: false, staleAfter: false });
    expect(Number((await head(a))!.dict_gen)).toBe(neu!.gens.dict);
    expect((await attrRows(a)).s1!.code).toBe('T-COMB');
  });

  it('[ARCH-13.3] 세대를 읽은 뒤 사전이 바뀜 — 한 스냅샷(REPEATABLE READ): 결과 기준 = 읽은 세대 · 다음 훑기가 다시 짓기', async () => {
    await word('W-L1', '배송', 'DLV');
    const a = await ensureArea(app.pool, { system: 'JG' });
    await new Work(a, 'JG').entity('e1', '배송', 'TB_DLV', [at('l1', '배송지점')]).save();
    const g0 = (await gens()).dict;
    // 사전 쓰기 트랜잭션이 dict.words를 잠근 채 단어를 넣는다(세대 +1, 아직 커밋 전) → 짓기는 세대를 먼저 읽고 단어 읽기에서 기다린다
    const locker = new pg.Client({ connectionString: rpg.uri('neodb_owner') });
    await locker.connect();
    await locker.query('begin');
    await locker.query('lock table dict.words in access exclusive mode');
    await locker.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-L2', 'org', '지점', 'BR', 'ㅈ')");
    const build = runJudgeBuild(deps(), { areaId: a, ver: 1, mode: 'full' });
    const sup = new pg.Client({ connectionString: rpg.superUri() });
    await sup.connect();
    try {
      await until(async () => Number((await sup.query<{ n: string }>("select count(*) n from pg_stat_activity where wait_event_type = 'Lock' and query like '%dict.words%'")).rows[0]!.n) > 0);
    } finally { await sup.end(); }
    await locker.query('commit');
    await locker.end();
    const out = await build;
    expect(out).toMatchObject({ mode: 'full', headMoved: true });
    // 결과 기준 = 읽은 세대(g0) — 판정도 그 시점 사전(‘지점’ 없음 → 미등록)
    expect(Number((await head(a))!.dict_gen)).toBe(g0);
    expect((await attrRows(a)).l1!.code).toBe('W-UNREG');
    expect((await gens()).dict).toBe(g0 + 1);
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'items', out: { mode: 'items', written: 1 } });
    expect(Number((await head(a))!.dict_gen)).toBe(g0 + 1);
    expect((await attrRows(a)).l1!.code).toBe('T-COMB');
  });

  it('[F-523] 첫 구축 두 작업 동시 — PK 충돌 없음 · 한 번만 fresh로 씀', async () => {
    const a = await ensureArea(app.pool, { system: 'JH' });
    await new Work(a, 'JH').entity('e1', '동시표', 'TB_C', [at('k1', '동시칸')]).save();
    const [x, y] = await Promise.all([1, 2].map(() => runJudgeBuild(deps(), { areaId: a, ver: 1, mode: 'full' })));
    expect([x!.headMoved, y!.headMoved].sort()).toEqual([false, true]);
    expect((await head(a))!.state).toBe('fresh');
    expect(await count('attr_idx', a)).toBe(1);
  });

  it('[ARCH-13.3] 항목 지움 뒤 — 훑기가 full로 행 · 색인을 지우고, 지우기 전 기준으로 늦게 끝난 결과는 다시 넣지 못함', async () => {
    const a = await ensureArea(app.pool, { system: 'JI' });
    const w = await new Work(a, 'JI').entity('e1', '지움표', 'TB_D', [at('x1', '남는칸'), at('x2', '지울칸')]).save();
    await scan();
    const late = await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' });
    await w.dropAttr('e1', 'x2').save();
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    expect(Object.keys(await attrRows(a))).toEqual(['x1']);
    expect(Number((await q<{ n: string }>("select count(*) n from model.judge_refs where area_id = $1 and item_id = 'x2'", [a]))[0]!.n)).toBe(0);
    const w2 = await writeJudge(app.db, late!, computeJudge(late!));
    expect(w2.headMoved).toBe(false);
    expect(Object.keys(await attrRows(a))).toEqual(['x1']);
    expect(Number((await head(a))!.src_seq)).toBe(w.seq);
  });

  it('[ARCH-13.3] 결재 신청 → 버전 review — 확정본 해시로 다시 짓기 · 작업본 결과는 skipped', async () => {
    const a = await ensureArea(app.pool, { system: 'JJ' });
    const w = await new Work(a, 'JJ').entity('e1', '신청표', 'TB_R', [at('r1', '신청칸')]).save();
    await scan();
    const workRead = await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' });
    // 제출 사본(불변 — 본문을 넣을 때 함께) — snapshot-fixture insertSnapshot과 같은 칸 + 본문 = toSnapshot(작업본)
    const snap = { hash: hashOf(randomUUID()), id: '' };
    snap.id = (await q<{ id: string }>('insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, $5, 3) returning id', [a, snap.hash, JSON.stringify(toSnapshot(w.doc)), w.seq, 'tmod']))[0]!.id;
    await owner.pool.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [a, snap.id]);
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, written: 2 } });
    const h = (await head(a))!;
    expect([h.src_kind, h.snap_hash, h.src_seq, h.state]).toEqual(['snap', snap.hash, null, 'fresh']);
    const late = await writeJudge(app.db, workRead!, computeJudge(workRead!));
    expect(late.headMoved).toBe(false);
    expect((await head(a))!.src_kind).toBe('snap');
  });

  it('[ARCH-13.3] 사전 읽기 실패 — 투영 그대로 · 머리 failed(JUDGE_INPUT_FAILED) · 다음 시도에 full로 fresh · judge_dirty는 모든 머리가 따라잡은 세대만 지움', async () => {
    await word('W-F1', '계좌', 'ACNT');
    const a = await ensureArea(app.pool, { system: 'JK' });
    await new Work(a, 'JK').entity('e1', '계좌', 'TB_ACNT', [at('f1', '계좌번호'), at('f2', '계좌')]).save();
    await scan();
    const before = await attrRows(a);
    const g0 = (await gens()).dict;
    await owner.pool.query('revoke select on dict.words from neodb_app');
    try {
      await owner.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-F2', 'org', '좌번', 'ZB', 'ㅈ')");
      const s = await scan();
      expect(s.of(a)?.out).toBeNull();
      const h = (await head(a))!;
      expect([h.state, h.error_code, Number(h.dict_gen)]).toEqual(['failed', JUDGE_ERRORS.input, g0]);
      expect(await attrRows(a)).toEqual(before);
      // 정리 — 이 머리가 아직 g0이라 g0 + 1 행은 남고, 그 이하(다른 머리도 모두 따라잡은 세대)는 지워졌다
      const left = await q<{ gen: string }>("select distinct gen from model.judge_dirty where kind = 'dict' order by gen");
      expect(left.map((r) => Number(r.gen))).toEqual([g0 + 1]);
    } finally {
      await owner.pool.query('grant select on dict.words to neodb_app');
    }
    const s2 = await scan();
    expect(s2.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    const h2 = (await head(a))!;
    expect([h2.state, h2.error_code, Number(h2.dict_gen)]).toEqual(['fresh', null, g0 + 1]);
    // 정리는 훑기 계획 시점의 머리 세대로 한다(그 훑기가 지은 결과는 다음 훑기에 반영) — 한 번 더 훑으면 모두 따라잡은 g0 + 1도 지운다
    expect(Number((await q<{ n: string }>("select count(*) n from model.judge_dirty where kind = 'dict' and gen = $1", [g0 + 1]))[0]!.n)).toBeGreaterThan(0);
    await scan();
    expect(Number((await q<{ n: string }>("select count(*) n from model.judge_dirty where kind = 'dict'"))[0]!.n)).toBe(0);
  });

  it('[ARCH-13.3] 사전을 바꾼 뒤 머리 stale 표시(재구축 요청 흉내) + pg_notify(neodb_judge_wake) → 5초 안에 full · fresh(실제 런타임 · pg-boss · LISTEN)', async () => {
    await word('W-N1', '알림', 'NTF');
    const a = await ensureArea(app.pool, { system: 'JL' });
    await new Work(a, 'JL').entity('e1', '알림', 'TB_NTF', [at('n1', '알림문구')]).save();
    await scan();
    let sender: JobSender | undefined;
    let wake: JudgeWake | undefined;
    const buildJob = createJudgeBuildJob(deps);
    const scanJob = createJudgeScanJob(() => ({ db: app.db, log, sendBuild: (d) => sender!.send(JUDGE_BUILD, d, { singletonKey: judgeBuildKey(d) }) }));
    const registry = createRegistry([scanJob as JobDefinition<never>, buildJob as JobDefinition<never>], {
      bind: (s) => { sender = s; wake = startJudgeWake({ url: rpg.uri('neodb_app'), sender: s, intervalSec: 3600, log, debounceMs: 50 }); },
      unbind: async () => { await wake?.stop(); },
    });
    await installWorkerSchema({ ownerUrl: rpg.uri('neodb_owner'), appRole: 'neodb_app', registry, log });
    const worker = createWorker({ config: { databaseUrl: rpg.uri('neodb_app'), concurrency: 2, healthPort: 0, shutdownTimeoutSec: 10 }, registry, log, pollingIntervalSec: 0.5 });
    await worker.start();
    try {
      await new Promise((r) => setTimeout(r, 1500)); // LISTEN이 붙자마자 한 번 훑는다 — 그 훑기가 끝난 뒤
      const h0 = (await head(a))!;
      await word('W-N2', '문구', 'TXT');
      const g = await gens();
      const marked = await markJudgeHead(app.db, a, 1, { basis: { srcKind: 'work', srcSeq: Number(h0.src_seq), snapHash: null, gens: g, rulesVer: JUDGE_RULES_VER }, state: 'stale' });
      expect(marked).toBe(true);
      expect((await head(a))!.state).toBe('stale');
      const t0 = Date.now();
      await app.pool.query(`select pg_notify('${JUDGE_WAKE_CHANNEL}', 'rebuild')`);
      await until(async () => { const h = await head(a); return h!.state === 'fresh' && Number(h!.dict_gen) === g.dict; }, 5_000);
      console.log(`[judge] 재구축 요청 → fresh ${Date.now() - t0}ms`);
      expect((await attrRows(a)).n1!.code).toBe('T-COMB');
    } finally {
      await worker.stop('시험');
    }
  });

  it('[ARCH-13.3] 사전 읽기 규칙 사례 표(602 loadStdJudgeInput과 같음) — 열린 신청 용어 → 신청 중 · 열린 신청 단어 → W-PEND · 반려 항목 제외 · 확정본 extra 연결 신청 문서 단계', async () => {
    await word('W-J1', '예금', 'DPST'); await word('W-J2', '잔액', 'BAL'); await word('W-J3', '이율', 'RT');
    const doc = async (id: string, step: string, items: Array<[string, string, string, string, string?]>) => {
      await app.pool.query("insert into appr.documents (id, type, line, req, key, why, step, done_at) values ($1, 'dict', '{da}', 'tmod', $2, '사전', $3, case when $3 in ('da', 'biz', 'final') then null else now() end)", [id, `dict:${id}`, step]);
      let seq = 0;
      for (const [key, kind, name, abbr, status] of items) {
        seq += 1;
        await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status, reject_why) values ($1, $2, $3, $4, 'add', $5, $6, $7, $8, $9)",
          [id, key, seq, kind, name, abbr, JSON.stringify({ name: ` ${name} `, abbr }), status ?? 'pending', status === 'rejected' ? '시험 반려' : null]);
      }
    };
    await doc('D-J1', 'da', [['k1', 'term', '예금잔액', 'DPST_BAL'], ['k2', 'word', '이자', 'INT'], ['k3', 'word', '수수료', 'FEE', 'rejected']]);
    await doc('D-J2', 'done', [['k1', 'term', '예금이율', 'DPST_RT']]);
    const a = await ensureArea(app.pool, { system: 'JM' });
    const w = await new Work(a, 'JM').entity('e1', '예금', 'TB_DPST', [at('j1', '예금잔액'), at('j2', '예금이자'), at('j3', '예금수수료'), at('j4', '예금이율')]).save();
    await scan();
    const r = await attrRows(a);
    expect([r.j1!.st, r.j1!.code]).toEqual(['req', 'T-WAIT']);
    expect([r.j2!.st, r.j2!.code]).toEqual(['unreg', 'W-PEND']);
    expect((await q<{ cand: string }>("select cand from model.attr_idx where area_id = $1 and item_id = 'j2'", [a]))[0]!.cand).toBe('이자');
    expect(r.j3!.code).toBe('W-UNREG');
    expect(r.j4!.code).toBe('T-COMB');
    // 확정본 · 제출본 본문에 extra(저장된 표준 표시 · 연결 신청 문서)가 있으면 그대로 쓴다(602m toDdlExtra 전에는 작업본 문서에서 나오지 않는다)
    const body = { ...toSnapshot(w.doc), extra: { attrs: { j4: { s: 'req', reqDoc: 'D-J2' } } } };
    const hash = hashOf(randomUUID());
    const sid = (await q<{ id: string }>('insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, $5, 3) returning id', [a, hash, JSON.stringify(body), w.seq, 'tmod']))[0]!.id;
    await owner.pool.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [a, sid]);
    await scan();
    const r2 = await attrRows(a);
    expect([r2.j4!.st, r2.j4!.code]).toEqual(['ok', 'T-DONE']);
    expect((await head(a))!.counts).toMatchObject({ done: 1, req: 1 });
    // [TPG6F26-03] 서버 sig = 화면 sig — 화면은 사본을 fromSnapshot으로 열고 본문 extra(snapshotExtraOf)를 worker와 같은 함수(rules mergeDdlExtra)로 덮는다
    const served = (await q<{ sig: string | null }>("select sig from model.attr_idx where area_id = $1 and item_id = 'j4'", [a]))[0]!.sig;
    const sdoc = fromSnapshot(body);
    const items = liveItems(sdoc);
    const screen = (base: object | undefined) => {
      const extra = mergeDdlExtra(base as DdlExtra | undefined, toDdlExtra(items) as DdlExtra);
      return judgeInputSigs({ entities: items.entities, relations: items.relations, ...(extra ? { extra } : {}) } as unknown as ModelCheckModel).byEnt.e1!.j4;
    };
    expect(served).toBe(screen(snapshotExtraOf(sdoc)));
    expect(served).not.toBe(screen(undefined)); // 본문 extra를 잃으면 영영 다르다
  });

  it('[MD-32] 본문 속성의 코드 그룹(codeId) → judge_refs 코드 줄(T-P3-902) — 연결을 지우면 사라진다', async () => {
    const a = await ensureArea(app.pool, { system: 'JC' });
    const w = await new Work(a, 'JC').entity('e1', '코드표', 'TB_CDG', [at('c1', '예금상태'), at('c2', '예금종류')]).save();
    const put = async (codeId: string | null) => {
      const body = toSnapshot(w.doc) as unknown as { entities: Array<{ attrs: Array<Record<string, unknown>> }> };
      if (codeId) body.entities[0]!.attrs[0]!.codeId = codeId;
      const sid = (await q<{ id: string }>('insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, $4, $5, 3) returning id', [a, hashOf(randomUUID()), JSON.stringify(body), w.seq, 'tmod']))[0]!.id;
      await owner.pool.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [a, sid]);
      await scan();
      return q("select item_id, ref_kind, ref_key, ent_id from model.judge_refs where area_id = $1 and ref_kind = 'code'", [a]);
    };
    expect(await put('C-JC')).toEqual([{ item_id: 'c1', ref_kind: 'code', ref_key: judgeIdKey('C-JC'), ent_id: 'e1' }]);
    expect(await put(null)).toEqual([]);
  });

  it('[MD-32][R-28] 코드 그룹 찾기(산출물 모델 검토 입력) — 공통 + 그 시스템 전용만, 도메인은 id · 이름, 같은 이름이면 사용 중인 것', async () => {
    await q(`insert into dict.domains (id, src, name, chosung, data_type, scope, target_system, status) values ('D-CL1', 'org', '찾기도메인', '', 'CHAR', 'common', null, 'active'),
      ('D-CL2', 'org', '남의찾기', '', 'CHAR', 'system', 'CLX', 'active'), ('D-CL9', 'org', '찾기도메인', '', 'CHAR', 'common', null, 'retired')`);
    await q(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system, status) values ('C-CL1', 'org', '찾기코드', 'CL1', '', 'D-CL1', 'common', null, 'retired'),
      ('C-CL2', 'org', '남의코드', 'CL2', '', 'D-CL2', 'system', 'CLX', 'active'), ('C-CL3', 'org', '도메인남의것', 'CL3', '', 'D-CL2', 'common', null, 'active')`);
    await q("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-CL1', 'org', '찾기용어', 'CLT', '', 'D-CL1')");
    const linked = (attrs: object[]) => ({ relations: [], entities: [{ id: 'e', name: 'e', attrs: attrs.map((x, i) => ({ id: `a${i}`, name: 'a', phys: 'A', ...x })) }], extra: { attrs: { a1: { term: 'T-CL1' } } } }) as unknown as ModelCheckModel;
    const M = linked([{ codeId: 'C-CL1', dom: '찾기도메인' }, { codeId: 'C-CL2', dom: '남의찾기' }, { codeId: 'C-CL3', dom: 'D-CL2', term: 'T-없음' }]);
    // 연결이 없으면 읽지 않고, 있으면 그 id만 읽는다(수정 1 · 06)
    let reads = 0;
    const counted = { execute: (x: never) => { reads += 1; return app.db.execute(x); } } as never;
    const none = await loadCodeLookup(counted, 'JC', linked([{}, { codeId: 'C-CL1', del: { at: 'x' } }]));
    expect([reads, none.code('C-CL1'), none.domain('찾기도메인'), none.term('T-CL1')]).toEqual([0, null, null, null]);
    const one = await loadCodeLookup(counted, 'CLX', linked([{ codeId: 'C-CL1' }]));
    expect([reads, one.code('C-CL1')?.id, one.code('C-CL2')]).toEqual([1, 'C-CL1', null]);
    const mine = await loadCodeLookup(app.db, 'JC', M), theirs = await loadCodeLookup(app.db, 'CLX', M);
    expect(mine.code('C-CL1')).toEqual({ id: 'C-CL1', name: '찾기코드', status: 'retired', domainId: 'D-CL1', domainName: '찾기도메인' });
    expect([mine.code('C-CL2'), mine.domain('남의찾기'), mine.domain('D-CL2'), mine.code('C-CL3')?.domainName]).toEqual([null, null, null, null]);
    expect([theirs.code('C-CL2')?.name, theirs.domain('남의찾기')?.id]).toEqual(['남의코드', 'D-CL2']);
    expect([mine.domain('찾기도메인')?.id, mine.term('T-CL1')?.id, mine.term('T-없음')]).toEqual(['D-CL1', 'D-CL1', null]);
  });

  it('[TPG6F26-02][ARCH-13.3] 두 엔터티에 같은 속성 id — 판정 성공(PK 충돌 없음) · 첫 엔터티 행만 자기 판정 · 자기 sig로 투영, 둘째 행은 투영 없음(F-776)', async () => {
    const a = await ensureArea(app.pool, { system: 'JD' });
    const w = new Work(a, 'JD').entity('e1', '중복가', 'TB_DUP1', [at('x1', '예금잔액')]).entity('e2', '중복나', 'TB_DUP2', [at('x1', '모름모름칸')]);
    await w.save();
    await scan();
    expect((await head(a))!.state).toBe('fresh');
    const got = await q<{ item_id: string; ent_id: string; name: string; st: string; code: string; sig: string | null }>('select item_id, ent_id, name, st, code, sig from model.attr_idx where area_id = $1', [a]);
    expect(got).toHaveLength(1);
    const m = modelOfSnapshot(toSnapshot(w.doc));
    const rd = (await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' }))!;
    const jr = stdJudge(rd.source.model, rd.input.dict, rd.input.opts);
    const mine = jr.find((r) => r.e === 'e1' && r.ai === 'x1')!;
    expect(jr.find((r) => r.e === 'e2' && r.ai === 'x1')!.code).not.toBe(mine.code); // 두 행 판정이 다르다(덮어쓰면 드러난다)
    expect(got[0]).toMatchObject({ item_id: 'x1', ent_id: 'e1', name: '예금잔액', st: mine.st, code: mine.code, sig: judgeInputSigs(m).byEnt.e1!.x1 });
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[F-572] 작업본 문서의 표준 표시(model-doc setAttrStd · setEntityStd) → toDdlExtra로 판정 — 예외 X-EX · 연결 신청 T-WAIT · 표시 없음은 이름 판정 · api 확정 신청 판정과 같다', async () => {
    await app.pool.query("insert into appr.documents (id, type, line, req, key, why) values ('D-M1', 'dict', '{da}', 'tmod', 'dict:D-M1', '사전')");
    await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after) values ('D-M1', 'k1', 1, 'term', 'add', '예치한도', 'DPS_LMT', '{}')");
    const a = await ensureArea(app.pool, { system: 'JX' });
    const w = new Work(a, 'JX').entity('e1', '예치', 'TB_DPS', [at('m1', '예치한도'), at('m2', '예치외부칸'), at('m3', '예치모름')]);
    setAttrStd(w.doc, 'e1', 'm1', { s: 'req', reqDoc: 'D-M1' });
    setAttrStd(w.doc, 'e1', 'm2', { s: 'ex', exReason: '외부 연계 칸' });
    setEntityStd(w.doc, 'e1', { reqDoc: 'D-M1' });
    await w.save();
    await scan();
    const r = await attrRows(a);
    expect([r.m1!.st, r.m1!.code]).toEqual(['req', 'T-WAIT']);
    expect([r.m2!.st, r.m2!.code]).toEqual(['ex', 'X-EX']);
    expect([r.m3!.st, r.m3!.code]).toEqual(['unreg', 'W-UNREG']);
    const x = Object.fromEntries((await q<{ item_id: string; reason: string | null; s: string | null }>('select item_id, reason, s from model.attr_idx where area_id = $1', [a])).map((v) => [v.item_id, v]));
    expect([x.m1!.s, x.m2!.s]).toEqual(['req', 'ex']);
    // api 확정 신청 검증(602 runModelCheck — 같은 스냅샷 · 같은 변환 toDdlExtra)과 상태 · code · reason이 같다
    const run = await runModelCheck(app.db, checkModelOf(toSnapshot(w.doc) as unknown as Record<string, unknown>), defaultCheckPolicy(), undefined, { areaId: a });
    const api = Object.fromEntries(run.rows.filter((v) => v.ai).map((v) => [v.ai!, [v.st, v.code, stdReasonOf(v.code, false)]]));
    expect(api).toEqual(Object.fromEntries(['m1', 'm2', 'm3'].map((id) => [id, [r[id]!.st, r[id]!.code, x[id]!.reason]])));
  });

  it('[TP2602s-R1-01] 연결 항목 이름은 openItemOf와 같게(after.name 우선 · trim, 탭 포함) · 반려는 그 항목의 상태로 — api와 같은 판정', async () => {
    const TAB = String.fromCharCode(9);
    await app.pool.query("insert into appr.documents (id, type, step, line, req, key, why, done_at) values ('D-T6S1', 'dict', 'done', '{da}', 'tmod', 'dict:D-T6S1', '사전', now()), ('D-T6S2', 'dict', 'da', '{da}', 'tmod', 'dict:D-T6S2', '사전', null)");
    await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after) values ('D-T6S1', 'k1', 1, 'term', 'add', '옛이름', 'OLD', $1)", [JSON.stringify({ name: TAB + '예치기간' + TAB })]);
    await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status, reject_why, rejected_by, rejected_at) values ('D-T6S2', 'k1', 1, 'term', 'add', '옛이름', 'OLD', '{\"name\": \"예치금액\"}', 'rejected', '반려', 'tda', now())");
    const a = await ensureArea(app.pool, { system: 'JT6' });
    const w = new Work(a, 'JT6').entity('e1', '예치', 'TB_DPS2', [at('r1', '예치기간'), at('r2', '예치금액')]);
    setAttrStd(w.doc, 'e1', 'r1', { s: 'req', reqDoc: 'D-T6S1' });
    setAttrStd(w.doc, 'e1', 'r2', { s: 'req', reqDoc: 'D-T6S2' });
    await w.save();
    await scan();
    const r = await attrRows(a);
    expect([r.r1!.st, r.r1!.code]).toEqual(['ok', 'T-DONE']);
    expect([r.r2!.st, r.r2!.code]).toEqual(['comb', 'T-ENDED']);
    const run = await runModelCheck(app.db, checkModelOf(toSnapshot(w.doc) as unknown as Record<string, unknown>), defaultCheckPolicy(), undefined, { areaId: a });
    expect(Object.fromEntries(run.rows.filter((v) => v.ai).map((v) => [v.ai!, v.code]))).toEqual({ r1: 'T-DONE', r2: 'T-ENDED' });
  });

  it('[F-571][ARCH-13.3] 훑기 계획(markStale) 뒤 짓기가 같은 세대 fresh를 커밋 — 늦게 온 훑기는 stale로 덮지 않는다 · 계획 때 상태 그대로면 stale', async () => {
    await word('W-F571', '보관', 'KEEP');
    const a = await ensureArea(app.pool, { system: 'JF' });
    await new Work(a, 'JF').entity('e1', '보관', 'TB_KEEP', [at('f1', '보관'), at('f2', '이름')]).save();
    await scan();
    expect((await head(a))!.state).toBe('fresh');
    const bump = async (abbr: string) => app.pool.query('update dict.words set abbr = $2 where id = $1', ['W-F571', abbr]);
    // 다른 영역 짓기는 그대로 실행하고 이 영역만 보내기 기록(짓기가 다시 fresh로 덮어 결함을 가리지 않게)
    const sentMine: string[] = [];
    const lateDeps = { ...deps(), sendBuild: async (d: JudgeBuildData) => { if (d.areaId === a) sentMine.push(d.mode); else await runJudgeBuild(deps(), d); return 'job'; } };
    // ① 계획 → (끼어든) 같은 세대 짓기 커밋 → 늦은 적용: 머리 fresh 그대로
    await bump('KEP');
    const g1 = (await gens()).dict;
    const plan = await planScan(app.db);
    const i = plan.targets.findIndex((t) => t.areaId === a);
    expect(plan.decisions[i]).toMatchObject({ action: 'build', mode: 'items', markStale: true });
    expect(await runJudgeBuild(deps(), { areaId: a, ver: 1, mode: 'items' })).toMatchObject({ headMoved: true });
    expect([(await head(a))!.state, Number((await head(a))!.dict_gen)]).toEqual(['fresh', g1]);
    await applyScanPlan(lateDeps, plan);
    expect([(await head(a))!.state, Number((await head(a))!.dict_gen)]).toEqual(['fresh', g1]);
    expect(sentMine).toEqual(['items']);
    // ② 계획 때 상태 그대로(끼어든 쓰기 없음) → stale 표시
    await bump('KP');
    const plan2 = await planScan(app.db);
    expect(plan2.decisions[plan2.targets.findIndex((t) => t.areaId === a)]).toMatchObject({ action: 'build', markStale: true });
    await applyScanPlan(lateDeps, plan2);
    expect((await head(a))!.state).toBe('stale');
    await scan();
    expect((await head(a))!.state).toBe('fresh');
  });

  describe('[ARCH-13.3] 사전 신청 전이 → appr.notify outbox → 영향 머리 stale → full → fresh(TP2502-01)', () => {
    const wakes: string[] = [];
    const sender: JobSender = { send: async (name) => { wakes.push(name); return 'id'; } };
    const handler = createJudgeApprHandler({ getDb: () => app.db, getSender: () => sender, log });
    /** api가 전이 트랜잭션에서 쓰는 것과 같은 outbox 행(appr:<문서>:<rev>:notify · payload docId · act)을 넣고 전달 한 번 */
    let rev = 100;
    const notify = async (docId: string, act: string) => {
      rev += 1;
      await app.db.transaction((tx) => writeOutbox(tx, { bizKey: `appr:${docId}:${rev}:notify`, topic: 'appr.notify', payload: { docId, act, rev } }));
      const r = await dispatchOutbox(app.pool, { handlers: { 'appr.notify': handler } });
      expect(r).toMatchObject({ retried: 0, failed: 0 });
    };
    const doc = async (id: string, items: Array<[string, string, string]>, type = 'dict') => {
      await app.pool.query("insert into appr.documents (id, type, line, req, key, why) values ($1, $2, '{da}', 'tmod', $3, '사전')", [id, type, `${type}:${id}`]);
      let seq = 0;
      for (const [key, kind, name] of items) {
        seq += 1;
        await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr) values ($1, $2, $3, $4, 'add', $5, 'X')", [id, key, seq, kind, name]);
      }
    };
    let a = '';
    const code = async (item: string) => (await attrRows(a))[item]!.code;

    it('[ARCH-13.3] 준비 — 열린 신청 용어 → T-WAIT · 열린 신청 단어 → W-PEND · 신청 없음 → T-COMB(최초 투영 fresh)', async () => {
      await word('W-Q1', '적립', 'SAV'); await word('W-Q2', '한도', 'LMT'); await word('W-Q3', '기간', 'PRD');
      await doc('D-Q1', [['k1', 'term', '적립한도']]);
      await doc('D-Q2', [['k1', 'word', '포인트'], ['k2', 'word', '마일']]);
      a = await ensureArea(app.pool, { system: 'JQ' });
      await new Work(a, 'JQ').entity('e1', '적립', 'TB_SAV', [at('q1', '적립한도'), at('q2', '적립포인트'), at('q3', '적립마일'), at('q4', '적립기간')]).save();
      await scan();
      expect([await code('q1'), await code('q2'), await code('q3'), await code('q4')]).toEqual(['T-WAIT', 'W-PEND', 'W-PEND', 'T-COMB']);
      expect((await head(a))!.state).toBe('fresh');
    });

    it('[ARCH-13.3] ① 용어 신청 회수 → 머리 stale → 훑기 full → fresh · T-WAIT 사라짐(세대는 그대로)', async () => {
      const g = await gens();
      await app.pool.query("update appr.documents set step = 'withdrawn', done_at = now() where id = 'D-Q1'");
      wakes.length = 0;
      await notify('D-Q1', 'withdraw');
      expect((await head(a))!.state).toBe('stale');
      expect(wakes).toEqual(['judge.scan']);
      const s = await scan();
      expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
      expect((await head(a))!.state).toBe('fresh');
      expect(await code('q1')).toBe('T-COMB');
      expect(await gens()).toEqual(g);
    });

    it('[ARCH-13.3] ② 항목 반려 → 반려한 이름만 W-UNREG(같은 문서의 남은 항목은 W-PEND 그대로)', async () => {
      await app.pool.query("update appr.doc_items set status = 'rejected', reject_why = '시험 반려' where doc_id = 'D-Q2' and key = 'k1'");
      await notify('D-Q2', 'reject_items');
      expect((await head(a))!.state).toBe('stale');
      const s = await scan();
      expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
      expect((await head(a))!.state).toBe('fresh');
      expect([await code('q2'), await code('q3')]).toEqual(['W-UNREG', 'W-PEND']);
    });

    it('[ARCH-13.3] ③ 새 신청 등록 → T-WAIT', async () => {
      await doc('D-Q3', [['k1', 'term', '적립기간']]);
      await notify('D-Q3', 'submit');
      expect((await head(a))!.state).toBe('stale');
      await scan();
      expect((await head(a))!.state).toBe('fresh');
      expect(await code('q4')).toBe('T-WAIT');
    });

    it('[ARCH-13.3] ④ 짓기가 입력을 읽은 뒤 · 커밋 전에 회수 → 커밋 뒤 머리 fresh 아님 → 다음 훑기 뒤 T-WAIT 사라짐 · 이미 stale이어도 처리기는 훑기를 깨움(TP2502-R1-01 · R1-03)', async () => {
      const h0 = (await head(a))!;
      // 진행 중인 재구축(stale 머리의 full)을 흉내 — 같은 기준 다시 짓기(502a)
      expect(await markJudgeHead(app.db, a, 1, { basis: { srcKind: 'work', srcSeq: Number(h0.src_seq), snapHash: null, gens: { dict: Number(h0.dict_gen), type: Number(h0.type_gen), policy: Number(h0.policy_gen) }, rulesVer: h0.rules_ver }, state: 'stale' })).toBe(true);
      const r = await readJudge(app.db, { areaId: a, ver: 1, mode: 'full' });
      // 입력을 읽은 뒤 회수(api 전이와 같이 단계 · rev + 1)
      await app.pool.query("update appr.documents set step = 'withdrawn', done_at = now(), rev = rev + 1 where id = 'D-Q3'");
      const w = await writeJudge(app.db, r!, computeJudge(r!));
      expect(w).toMatchObject({ mode: 'full', headMoved: true, staleAfter: true });
      expect((await head(a))!.state).toBe('stale');
      expect(await code('q4')).toBe('T-WAIT');
      // 회수 알림이 늦게 와도(머리가 이미 stale) 훑기를 다시 깨운다
      wakes.length = 0;
      await notify('D-Q3', 'withdraw');
      expect(wakes).toEqual(['judge.scan']);
      const s = await scan();
      expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, staleAfter: false } });
      expect((await head(a))!.state).toBe('fresh');
      expect(await code('q4')).toBe('T-COMB');
    });

    /**
     * 짓기(full)를 워터마크 재조회 직후 · 커밋 전에 갈고리로 멈추고, 그 사이 회수(단계 · rev + 1)를 커밋한 뒤 알림을 돌린다.
     * 알림이 끝나거나(잠금 없음) 권고 잠금을 기다리기 시작하면(pg_locks — 시간 sleep 아님) 짓기를 풀어 준다 → 짓기 결과를 돌려준다.
     */
    const withdrawDuringWrite = async (areaId: string, docId: string) => {
      const r = await readJudge(app.db, { areaId, ver: 1, mode: 'full' });
      let reached!: () => void;
      const atCheck = new Promise<void>((res) => { reached = res; });
      let release!: () => void;
      const gate = new Promise<void>((res) => { release = res; });
      const write = writeJudge(app.db, r!, computeJudge(r!), { afterApprCheck: async () => { reached(); await gate; } });
      await Promise.race([atCheck, write.then(() => { throw new Error('짓기가 워터마크 재조회 갈고리에 오지 않았습니다'); })]);
      await app.pool.query("update appr.documents set step = 'withdrawn', done_at = now(), rev = rev + 1 where id = $1", [docId]);
      wakes.length = 0;
      let done = false;
      const n = notify(docId, 'withdraw').finally(() => { done = true; });
      const lockWaiters = async () => Number((await q<{ n: string }>("select count(*) n from pg_locks where locktype = 'advisory' and not granted"))[0]!.n);
      await until(async () => done || (await lockWaiters()) > 0);
      release();
      const [w] = await Promise.all([write, n]);
      return w;
    };
    const codeIn = async (area: string, item: string) => (await attrRows(area))[item]!.code;

    it('[ARCH-13.3] ⑤ 기존 머리 + 재구축이 처음 넣는 이름의 사전 신청 — 워터마크 재조회 뒤 · 커밋 전 회수 + 알림 → 머리 stale · 훑기 깨움 → 다음 훑기 full → fresh · T-WAIT 사라짐(TP2502-R1-01 · R2-01)', async () => {
      await word('W-QR1', '등급', 'GRD');
      const ar = await ensureArea(app.pool, { system: 'JR' });
      const w = await new Work(ar, 'JR').entity('e1', '적립', 'TB_SAV2', [at('r1', '적립한도')]).save();
      await scan();
      expect((await head(ar))!.state).toBe('fresh');
      // 새 이름 ‘적립등급’의 용어 신청 — 아직 어떤 머리도 이 이름을 참조하지 않는다(등록 알림은 영향 머리 없음)
      await doc('D-R1', [['k1', 'term', '적립등급']]);
      await notify('D-R1', 'submit');
      expect((await head(ar))!.state).toBe('fresh');
      // 모델에 그 이름을 넣고 저장 → 재구축(full)이 처음으로 그 이름의 역참조를 넣는다
      w.entity('e2', '적립등급', 'TB_GRD', [at('r2', '적립등급')]);
      await w.save();
      const out = await withdrawDuringWrite(ar, 'D-R1');
      expect(out).toMatchObject({ mode: 'full', headMoved: true, staleAfter: false });
      expect(await codeIn(ar, 'r2')).toBe('T-WAIT');
      expect((await head(ar))!.state).toBe('stale');
      expect(wakes).toEqual(['judge.scan']);
      const s = await scan();
      expect(s.of(ar)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, staleAfter: false } });
      expect((await head(ar))!.state).toBe('fresh');
      expect(await codeIn(ar, 'r2')).toBe('T-COMB');
    });

    it('[ARCH-13.3] ⑥ 첫 구축(머리 없음) 도중 — 워터마크 재조회 뒤 · 커밋 전 회수 + 알림 → 머리 stale · 훑기 깨움 → 다음 훑기 full → fresh · T-WAIT 사라짐(TP2502-R1-01 · R2-01)', async () => {
      await word('W-QS1', '단계', 'STP');
      await doc('D-S1', [['k1', 'term', '적립단계']]);
      const as = await ensureArea(app.pool, { system: 'JS' });
      await new Work(as, 'JS').entity('e1', '적립', 'TB_SAV3', [at('s1', '적립단계')]).save();
      expect(await head(as)).toBeUndefined();
      const out = await withdrawDuringWrite(as, 'D-S1');
      expect(out).toMatchObject({ mode: 'full', headMoved: true, staleAfter: false });
      expect(await codeIn(as, 's1')).toBe('T-WAIT');
      expect((await head(as))!.state).toBe('stale');
      expect(wakes).toEqual(['judge.scan']);
      const s = await scan();
      expect(s.of(as)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true, staleAfter: false } });
      expect((await head(as))!.state).toBe('fresh');
      expect(await codeIn(as, 's1')).toBe('T-COMB');
    });

    it('[ARCH-13.3] 영향 없는 신청 · 모델 문서 · 없는 문서 → 머리를 건드리지 않는다', async () => {
      await doc('D-Q4', [['k1', 'term', '관계없는용어']]);
      await notify('D-Q4', 'submit');
      await notify('D-QX', 'submit');
      expect((await head(a))!.state).toBe('fresh');
      expect((await scan()).of(a)).toBeUndefined();
    });
  });

  it('[ARCH-13.3] items 삭제 쓰기 — removeItemIds로 행 · 역참조를 지우고 묘비에 지운 기준, 머리 기준은 통과하는 늦은 옛 items(t2 포함)도 묘비에서 거부(TP2502-02 ① · R1-02)', async () => {
    await word('W-T1', '주소', 'ADDR');
    const a = await ensureArea(app.pool, { system: 'JT' });
    await new Work(a, 'JT').entity('e1', '배달', 'TB_DLV2', [at('t1', '배달주소'), at('t2', '수령주소')]).save();
    await scan();
    const g0 = Number((await head(a))!.dict_gen);
    const refsOf = async (item: string) => Number((await q<{ n: string }>('select count(*) n from model.judge_refs where area_id = $1 and item_id = $2', [a, item]))[0]!.n);
    expect(await refsOf('t2')).toBeGreaterThan(0);
    // 옛 작업(items · 세대 g0 + 1) — 단어 ‘수령’이 t2만 영향
    await word('W-T3', '수령', 'RCV');
    const late = await readJudge(app.db, { areaId: a, ver: 1, mode: 'items' });
    expect([late!.mode, late!.items, late!.gens.dict]).toEqual(['items', ['t2'], g0 + 1]);
    // 새 작업(items · 세대 g0 + 2 — ‘주소’가 t1 · t2 영향) — 같은 원본 순번에서 t2가 사라진 모델(작업본 지움은 순번이 바뀌어 full로 가므로 items 쓰기 경로를 직접).
    // 삭제 묶음만 먼저 커밋하고 머리 기준 올리기(markJudgeHead)는 아직 — 머리 g0 · 묘비 g0 + 2
    await app.pool.query("update dict.words set abbr = 'AD' where id = 'W-T1'");
    const neu = await readJudge(app.db, { areaId: a, ver: 1, mode: 'items' });
    expect([...neu!.items].sort()).toEqual(['t1', 't2']);
    const e1 = neu!.source.model.entities[0]!;
    const nr = { ...neu!, source: { ...neu!.source, model: { ...neu!.source.model, entities: [{ ...e1, attrs: e1.attrs.filter((x) => x.id !== 't2') }] } } };
    const c = computeJudge(nr);
    const hin = { ...basisOf(nr.source, nr.gens), areaId: a, ver: 1 };
    const del = await app.db.transaction((tx) => writeJudgeRows(tx, hin, { attrs: c.rows.attrs.filter((x) => x.itemId === 't1'), entities: [] }, c.refs.filter((x) => x.itemId === 't1'), 'items', { removeItemIds: ['t2'] }));
    expect(del).toMatchObject({ written: 2, headMoved: false });
    expect(Number((await head(a))!.dict_gen)).toBe(g0);
    expect(Object.keys(await attrRows(a))).toEqual(['t1']);
    expect(await refsOf('t2')).toBe(0);
    const tomb = () => q<{ item_id: string; dict_gen: string }>('select item_id, dict_gen from model.judge_gone where area_id = $1', [a]);
    expect(await tomb()).toEqual([{ item_id: 't2', dict_gen: String(g0 + 2) }]);
    // 늦은 옛 items(g0 + 1, t2 포함) — 머리 기준(g0)은 통과하지만 묘비(g0 + 2)보다 이르다 → t2를 되살리지 않는다
    const w2 = await writeJudge(app.db, late!, computeJudge(late!));
    expect(w2).toMatchObject({ mode: 'items', written: 0, skipped: 1 });
    expect(Object.keys(await attrRows(a))).toEqual(['t1']);
    expect(await refsOf('t2')).toBe(0);
    expect(await tomb()).toEqual([{ item_id: 't2', dict_gen: String(g0 + 2) }]);
  });

  it('[BH-standardize-068][F-809][ARCH-13.3] 삭제가 승인된 용어를 쓰는 표준 속성 — 투영 T-GONE(연결 끊김), 사용 중지만 된 용어 · 다시 쓰이게 된 용어는 아님', async () => {
    const term = (id: string, name: string, status: string) => app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id, status) values ($1, 'org', $2, $1, 'ㄱ', 'D-A1', $3)", [id, name, status]);
    await term('T14B_DEL', '삭제된용어', 'retired'); await term('T14B_STOP', '중지된용어', 'retired'); await term('T14B_BACK', '되살린용어', 'active');
    await app.pool.query("insert into appr.documents (id, type, step, line, req, key, title, why, done_at) values ('D-14B', 'dict', 'done', '{da}', 'tmod', 'dict:14b', '삭제', '사유', now())");
    let seq = 0;
    for (const [id, name] of [['T14B_DEL', '삭제된용어'], ['T14B_BACK', '되살린용어'], ['T14B_GONE', '영구삭제용어']]) {
      seq += 1;
      await app.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status) values ('D-14B', $1, $2, 'term', 'delete', $3, 1, $4, 'applied')", [`k${seq}`, seq, id, name]);
    }
    const a = await ensureArea(app.pool, { system: 'JG' });
    const w = new Work(a, 'JG').entity('e1', '끊김표', 'TB_GONE', [at('g1', '삭제된용어', 'X1'), at('g2', '중지된용어', 'X2'), at('g3', '되살린용어', 'X3'), at('g4', '영구삭제용어', 'X4')]);
    for (const [id, t] of [['g1', 'T14B_DEL'], ['g2', 'T14B_STOP'], ['g3', 'T14B_BACK'], ['g4', 'T14B_GONE']] as const) setAttrStd(w.doc, 'e1', id, { s: 'ok', term: t });
    await w.save();
    await scan();
    const gone = Object.fromEntries((await q<{ item_id: string; code: string; st: string; gone: boolean }>("select item_id, code, st, gone from model.attr_idx where area_id = $1", [a])).map((r) => [r.item_id, [r.code, r.gone, r.st]]));
    expect(gone.g1).toEqual(['T-GONE', true, 'comb']);
    expect(gone.g4).toEqual(['T-GONE', true, 'comb']);
    expect(gone.g3).toEqual(['OK', false, 'ok']);
    expect(gone.g2![0]).not.toBe('T-GONE');
  });

  it('[F-775][ARCH-13.3] 규칙 판을 올린 뒤 첫 재구축이 실패하면 옛 판 머리에도 failed가 남는다(기준 · 투영 그대로) · 되면 새 판 fresh', async () => {
    const a = await ensureArea(app.pool, { system: 'JW' });
    await new Work(a, 'JW').entity('e1', '실패표', 'TB_FAIL', [at('w1', '실패칸')]).save();
    await scan();
    const before = (await head(a))!, rows0 = await attrRows(a);
    await owner.pool.query('revoke select on dict.words from neodb_app');
    try {
      await scan({ rulesVer: JUDGE_RULES_VER + 1 });
    } finally {
      await owner.pool.query('grant select on dict.words to neodb_app');
    }
    const h = (await head(a))!;
    expect([h.state, h.error_code, h.rules_ver, h.src_seq, h.dict_gen]).toEqual(['failed', JUDGE_ERRORS.input, JUDGE_RULES_VER, before.src_seq, before.dict_gen]);
    expect(await attrRows(a)).toEqual(rows0);
    await scan({ rulesVer: JUDGE_RULES_VER + 1 });
    const h2 = (await head(a))!;
    expect([h2.state, h2.rules_ver]).toEqual(['fresh', JUDGE_RULES_VER + 1]);
    // 다른 사례에 섞이지 않게 — 이 시험이 올린 판을 되돌린다
    await owner.pool.query('update model.judge_heads set rules_ver = $1 where rules_ver > $1', [JUDGE_RULES_VER]);
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[ARCH-13.3] 규칙 판이 낮은 머리 → 훑기 full → rules_ver 오름(TP2502-02 ② — 규칙 판 2를 주입)', async () => {
    const a = await ensureArea(app.pool, { system: 'JU' });
    await new Work(a, 'JU').entity('e1', '규칙표', 'TB_RV', [at('u1', '규칙칸')]).save();
    await scan();
    expect((await head(a))!.rules_ver).toBe(JUDGE_RULES_VER);
    const s = await scan({ rulesVer: JUDGE_RULES_VER + 1 });
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    const h = (await head(a))!;
    expect([h.rules_ver, h.state]).toEqual([JUDGE_RULES_VER + 1, 'fresh']);
    // 다른 사례에 섞이지 않게 이 영역을 삭제 보관(대상에서 빠짐)
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[TP2602s-05][ARCH-13.3] JUDGE_RULES_VER = 2(문서 표시 확인 규칙) — 이전 판(1) fresh 투영을 기본 훑기가 새 판정으로 다시 짓는다', async () => {
    expect(JUDGE_RULES_VER).toBe(7); // 7 = G6F4 테이블명 엔터티 행 T-HAVE · T-WAIT · 3 = F-636 W-UNREG cand(T-P2-CB1) · 4 = 엔터티 역참조 · 엔터티 사유 건수(TPG6F11-R1-03) · 5 = 판정 입력 지문 sig(T-P2-G6F26) — 판 2 규칙(문서 표시 확인)은 그대로 포함
    const a = await ensureArea(app.pool, { system: 'JV' });
    const w = new Work(a, 'JV').entity('e1', '판올림', 'TB_RV2', [at('v1', '판올림칸'), at('v2', '판올림예외')]);
    setAttrStd(w.doc, 'e1', 'v1', { s: 'ok' }); // 같은 이름 용어 없음 → 판 2에서는 표준 아님
    setAttrStd(w.doc, 'e1', 'v2', { s: 'ex', exReason: '   ' }); // 공백 사유 → 판 2에서는 예외 아님
    await w.save();
    await scan({ rulesVer: 1 });
    expect([(await head(a))!.rules_ver, (await head(a))!.state]).toEqual([1, 'fresh']);
    // 판 1 투영(표시를 그대로 믿던 판정 — OK · X-EX)이 남아 있는 상태
    await owner.pool.query("update model.attr_idx set code = case item_id when 'v1' then 'OK' else 'X-EX' end, st = case item_id when 'v1' then 'ok' else 'ex' end where area_id = $1", [a]);
    expect([(await attrRows(a)).v1!.code, (await attrRows(a)).v2!.code]).toEqual(['OK', 'X-EX']);
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    const h = (await head(a))!;
    expect([h.rules_ver, h.state]).toEqual([JUDGE_RULES_VER, 'fresh']);
    const r = await attrRows(a);
    expect([r.v1!.code, r.v2!.code]).not.toContain('OK');
    expect([r.v1!.code, r.v2!.code]).not.toContain('X-EX');
    expect([r.v1!.st, r.v2!.st]).toEqual(['unreg', 'unreg']);
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[F-636][ARCH-13.3] 판 2 → 3 — 판 2 투영(W-UNREG cand null)을 기본 훑기가 전체 재구축해 attr_idx.cand = 분해에서 못 찾은 단어', async () => {
    const a = await ensureArea(app.pool, { system: 'JV' });
    await word('W-F636', '판셋', 'PS');
    const w = new Work(a, 'JV').entity('e1', '판셋', 'TB_RV3', [at('u1', '판셋모를말')]);
    await w.save();
    await scan({ rulesVer: 2 });
    expect([(await head(a))!.rules_ver, (await head(a))!.state]).toEqual([2, 'fresh']);
    // 판 2 투영 — W-UNREG 행에 cand가 없던 판(판 3 규칙으로 지은 값을 판 2 모양으로 되돌린다)
    await owner.pool.query("update model.attr_idx set cand = null where area_id = $1 and item_id = 'u1'", [a]);
    const cand = async () => (await q<{ code: string; cand: string | null }>('select code, cand from model.attr_idx where area_id = $1 and item_id = $2', [a, 'u1']))[0]!;
    expect(await cand()).toEqual({ code: 'W-UNREG', cand: null });
    const s = await scan();
    expect(s.of(a)).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    expect((await head(a))!.rules_ver).toBe(JUDGE_RULES_VER);
    // ‘판셋모를말’ — 사전 단어 ‘판셋’ 뒤 분해하지 못한 부분이 미등록 단어
    expect(await cand()).toEqual({ code: 'W-UNREG', cand: '모를말' });
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[MD-42][ARCH-13.3] 후보 대기열 단어(T-P3-202a) — 대기 후보는 W-CAND, 닫힌 후보는 W-UNREG · 후보 변화만으로는 다시 판정하지 않는다(D-109 2)', async () => {
    const a = await ensureArea(app.pool, { system: 'JK' });
    await word('W-P3202', '후보판', 'HBP');
    const cand = (name: string, closed: boolean) => owner.pool.query(
      `insert into dict.candidates (kind, name, name_key, created_by, closed, closed_why, closed_by, closed_at) values ('word', $1, $1, 'kim', ${closed ? "'rejected', '중복', 'lee', now()" : 'null, null, null, null'})`, [name]);
    await cand('대기말', false);
    await cand('닫힌말', true);
    await new Work(a, 'JK').entity('e1', '후보판', 'TB_HBP', [at('c1', '후보판대기말'), at('c2', '후보판닫힌말')]).save();
    await scan();
    const codes = () => q<{ item_id: string; code: string; cand: string | null }>("select item_id, code, cand from model.attr_idx where area_id = $1 and item_id in ('c1', 'c2') order by 1", [a]);
    const want = [{ item_id: 'c1', code: 'W-CAND', cand: '대기말' }, { item_id: 'c2', code: 'W-UNREG', cand: '닫힌말' }];
    expect(await codes()).toEqual(want);
    await owner.pool.query("update dict.candidates set closed = 'rejected', closed_why = 'x', closed_by = 'lee', closed_at = now() where name = '대기말'");
    await scan();
    expect(await codes()).toEqual(want);
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[BH-model-372][ARCH-13.3] 판정 입력 지문 sig(T-P2-G6F26) — 다시 판정한 행에 판정과 같은 원본(작업본 스냅샷 → modelOfSnapshot)의 지문 · 표시를 바꾸면 그 행만 바뀜 · 판 4(sig 없음) 투영은 전체 재구축', async () => {
    const a = await ensureArea(app.pool, { system: 'JS' });
    const w = new Work(a, 'JS').entity('e1', '지문', 'TB_SIG', [at('g1', '등록일시'), at('g2', '지문외부칸')]);
    await w.save();
    await scan();
    const sigs = async () => ({
      a: Object.fromEntries((await q<{ item_id: string; sig: string | null }>('select item_id, sig from model.attr_idx where area_id = $1', [a])).map((v) => [v.item_id, v.sig])),
      e: Object.fromEntries((await q<{ item_id: string; sig: string | null }>('select item_id, sig from model.entity_idx where area_id = $1', [a])).map((v) => [v.item_id, v.sig])),
    });
    const want = () => judgeInputSigs(modelOfSnapshot(toSnapshot(w.doc)));
    const s1 = await sigs();
    expect(s1.a).toEqual(want().byEnt.e1);
    expect(s1.e).toEqual(want().entities);
    // g1만 비대상 표시 — 저장 뒤 다시 판정하면 g1 지문만 바뀐다
    setAttrStd(w.doc, 'e1', 'g1', { s: 'na', naReason: '감사 칸' });
    await w.save();
    await scan();
    const s2 = await sigs();
    expect(s2.a).toEqual(want().byEnt.e1);
    expect(s2.a.g1).not.toBe(s1.a.g1);
    expect(s2.a.g2).toBe(s1.a.g2);
    // 판 4 투영(sig 칸이 생기기 전) — 기본 훑기가 전체 재구축해 지문을 채운다
    await owner.pool.query('update model.attr_idx set sig = null where area_id = $1', [a]);
    await owner.pool.query('update model.entity_idx set sig = null where area_id = $1', [a]);
    await owner.pool.query('update model.judge_heads set rules_ver = 4 where area_id = $1', [a]);
    expect(await scan().then((s) => s.of(a))).toMatchObject({ asked: 'full', out: { mode: 'full', headMoved: true } });
    expect((await sigs()).a).toEqual(want().byEnt.e1);
    expect(JUDGE_RULES_VER).toBe(7);
    await owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [a]);
  });

  it('[ARCH-13.3] 깨우기 채널 이름은 503b(apps/api)와 같은 문자열', () => {
    expect(JUDGE_WAKE_CHANNEL).toBe('neodb_judge_wake');
  });
});

describe('성능(할 일 9 — 501 06 근거와 같은 조건: 사전 200행)', () => {
  it('[ARCH-13.3] 엔터티 300 · 속성 6 000 full · 단어 하나 바뀜 → items · 영역 50개 훑기', async () => {
    const c = await app.pool.connect();
    try {
      await c.query('begin');
      for (let i = 0; i < 200; i += 1) await c.query("insert into dict.words (id, src, name, abbr, chosung) values ($1, 'org', $2, $3, 'ㄱ')", [`W-Z${i}`, `성능단어${i}`, `Z${i}`]);
      await c.query('commit');
    } finally { c.release(); }
    const a = await ensureArea(app.pool, { system: 'JZ' });
    const w = new Work(a, 'JZ');
    for (let e = 0; e < 300; e += 1) w.entity(`pe${e}`, `성능표${e}`, `TB_P${e}`, Array.from({ length: 20 }, (_, j) => at(`pe${e}a${j}`, `성능단어${(e * 20 + j) % 200}칸${j}`)));
    await w.save();
    let t = Date.now();
    const full = await runJudgeBuild(deps(), { areaId: a, ver: 1, mode: 'full' });
    const fullMs = Date.now() - t;
    expect(full).toMatchObject({ mode: 'full', headMoved: true, written: 6300 });
    await app.pool.query("update dict.words set abbr = 'ZZ7' where id = 'W-Z7'");
    t = Date.now();
    const s = await scan();
    const itemsMs = Date.now() - t;
    const it = s.of(a)!;
    expect(it.out!.mode).toBe('items');
    // 성능단어7을 품은 이름(성능단어7 · 70 ~ 79 · 170 ~ 179 칸)만 — 6 000개 중 일부
    expect(it.out!.written).toBeGreaterThan(0);
    expect(it.out!.written).toBeLessThan(1000);
    // 영역 50개(작은 모델) — 모두 fresh인 상태에서 훑기 한 번(할 일 없음)
    for (let i = 0; i < 50; i += 1) {
      const b = await ensureArea(app.pool, { system: 'JY' });
      await new Work(b, 'JY').entity('e', `영역표${i}`, `TB_Y${i}`, [at('y', `영역칸${i}`)]).save();
    }
    await scan();
    t = Date.now();
    const plan = await planScan(app.db);
    const idle = await scan();
    const scanMs = Date.now() - t;
    expect(plan.targets.length).toBeGreaterThanOrEqual(50);
    expect(idle.res.sent).toBe(0);
    console.log(`[judge] full 엔터티 300 · 속성 6000: ${fullMs}ms · 단어 하나 바뀜 items ${it.out!.written}행: ${itemsMs}ms(훑기 포함) · 훑기(대상 ${plan.targets.length}개, 할 일 없음): ${scanMs}ms`);
    expect(fullMs).toBeLessThan(60_000);
  }, 300_000);
});
