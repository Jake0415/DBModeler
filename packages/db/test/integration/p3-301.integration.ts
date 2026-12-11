import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { checkPolicyOf, defaultCheckPolicy, defaultPolicyBody, policyBodyFrom } from '@neodb/domain';
import { policyBodyHash, policyChangeSummary, policyChanges, policyOf } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, publishDict, readJudgeGens, readRulePolicy, readRulePolicyAt, readUnpublished, saveRulePolicy, type Db } from '../../src/index.js';

// T-P3-301 마이그레이션 0030 — 검수 기준 판(빈틈 · 고정 · 동시 저장 · 판정 세대) · 제안 · 영향 · 도메인 그룹 기록 · 분류 신청 자리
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

describe('0030 검수 기준 판 · 도메인 그룹', () => {
  let box: RolePg;
  let owner: Conn, app: Conn, ro: Conn;
  const q = async (sql: string, a: unknown[] = [], c: Conn = app) => (await c.pool.query(sql, a)).rows;
  const body = (max: number) => { const b = defaultPolicyBody(); b.fields.word.abbr.max = max; return b; };
  const save = async (expectVer: number, max: number, hold = 0) => app.db.transaction(async (tx) => {
    const now = await readRulePolicy(tx), b = body(max);
    const ch = policyChanges(policyOf(now ? { ...now, body: policyBodyFrom(now.body) } : null).body, b);
    const r = await saveRulePolicy(tx, { expectVer, body: b as unknown as Record<string, unknown>, changes: ch, what: policyChangeSummary(ch), why: '', by: 'lee', byName: '이데이터' });
    if (hold) await new Promise((res) => setTimeout(res, hold));
    return r;
  });

  beforeAll(async () => {
    box = await startRolePg();
    owner = createDb(box.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(box.uri('neodb_app'), 6);
    ro = createDb(box.uri('neodb_ro'), 1);
    await q("insert into dict.domain_groups (id, src, name) values ('G1', 'org', '번호')");
    await q("insert into dict.domain_classes (id, src, group_id, name) values ('C1', 'org', 'G1', '번호')");
  });
  afterAll(async () => {
    await Promise.all([owner, app, ro].map((c) => c?.pool.end()));
    await box?.container.stop();
  });

  describe('검수 기준 판', () => {
    it('저장한 적이 없으면 판 3 = 기본값', async () => {
      expect(await readRulePolicy(app.db)).toBeNull();
      expect([await readRulePolicyAt(app.db, 3), await readRulePolicyAt(app.db, 4)]).toEqual(['base', null]);
      const base = defaultCheckPolicy();
      expect(checkPolicyOf(policyOf(await readRulePolicy(app.db) as null))).toEqual({ ...base, naming: { ...base.naming, scaleSep: ',' } });
    });

    it('첫 저장이 판 4 — 본문 · 차이가 남고 판정 세대가 오르며 전체를 다시 판정하게 한다', async () => {
      const gens = await readJudgeGens(app.db);
      expect(await save(3, 8)).toMatchObject({ ok: true, ver: 4 });
      const now = (await readRulePolicy(app.db))!;
      expect(now).toMatchObject({ ver: 4, by: { id: 'lee', name: '이데이터' } });
      expect(policyBodyHash(policyBodyFrom(now.body))).toBe(policyBodyHash(body(8)));
      expect((await q('select what, changes from policy.rule_policies'))[0]).toMatchObject({ what: '단어 · 단어 영문약어명: 6자 · 영문 대문자 · 숫자 · 차단 → 8자 · 영문 대문자 · 숫자 · 차단', changes: [{ k: 'word', f: 'abbr' }] });
      const after = await readJudgeGens(app.db);
      expect([after.policy - gens.policy, after.dict - gens.dict, after.type - gens.type]).toEqual([1, 0, 0]);
      expect(await q("select ref_kind, ref_key from model.judge_dirty where kind = 'policy' and gen = $1", [after.policy])).toEqual([{ ref_kind: 'policy', ref_key: '*' }]);
    });

    it('화면이 본 판이 지금 판이 아니면 저장하지 않는다 — 같은 판을 본 두 저장은 하나만', async () => {
      expect(await save(3, 9)).toEqual({ ok: false, ver: 4 });
      const r = await Promise.all([save(4, 10, 200), save(4, 11, 200)]);
      expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
      expect(r.map((x) => x.ver)).toEqual([5, 5]);
      expect((await q('select ver from policy.rule_policies order by ver')).map((x) => x.ver)).toEqual([4, 5]);
    });

    it('옛 판의 본문은 그대로 읽힌다', async () => {
      const old = await readRulePolicyAt(app.db, 4);
      expect(policyBodyFrom((old as { body: unknown }).body).fields.word.abbr.max).toBe(8);
    });

    it('판을 건너뛰거나 되돌리거나 고치거나 지울 수 없다 — 소유 계정도', async () => {
      const ins = (ver: number, b = '{"schemaVersion":2}', ch = '[{}]') => pgErr(q('insert into policy.rule_policies (ver, body, changes, what, created_by, created_by_name) values ($1, $2, $3, $4, $5, $6)', [ver, b, ch, '요약', 'lee', '이데이터'], owner));
      for (const v of [3, 5, 7]) expect(await ins(v), String(v)).toBe('23514 rule_policies_seq');
      expect(await ins(6, '{}')).toBe('23514 rule_policies_body_ck');
      expect(await ins(6, undefined, '[]')).toBe('23514 rule_policies_changes_ck');
      expect(await pgErr(q("update policy.rule_policies set what = 'x' where ver = 4", [], owner))).toBe('23514 rule_policies_fixed');
      expect(await pgErr(q('delete from policy.rule_policies where ver = 5', [], owner))).toBe('23514 rule_policies_fixed');
      for (const s of ["update policy.rule_policies set what = 'x'", 'delete from policy.rule_policies']) expect(await pgErr(q(s)), s).toBe('42501');
    });

    it('검사 기록이 판 번호를 고정하는 자리 — 사전 신청 · 모델 사본 · 엑셀 검증', async () => {
      const rows = await q("select table_schema || '.' || table_name as t from information_schema.columns where column_name = 'check_ver' and table_schema in ('appr', 'model', 'intake') order by 1");
      expect(rows.map((r) => r.t)).toEqual(['appr.documents', 'intake.dict_batches', 'model.snapshots']);
    });
  });

  it('변경 제안 — 처리 칸은 함께 채우고, 앱은 처리 결과만 고칠 수 있으며 지울 수 없다', async () => {
    const ins = (k: string, want = '8자') => app.pool.query("insert into policy.rule_proposals (k, f, base_ver, want, why, created_by, created_by_name) values ($1, 'abbr', 3, $2, '연계', 'kim', '김모델') returning id", [k, want]);
    const id = Number((await ins('word')).rows[0].id);
    expect(await pgErr(ins('sfx'))).toBe('23514 rule_proposals_k_ck');
    expect(await pgErr(ins('word', ' '))).toBe('23514 rule_proposals_text_ck');
    expect(await pgErr(q("update policy.rule_proposals set state = 'applied' where id = $1", [id]))).toBe('23514 rule_proposals_done_ck');
    expect(await pgErr(q("update policy.rule_proposals set state = 'applied', rev = 2, done_at = now(), done_by = 'lee', done_by_name = '이데이터' where id = $1", [id]))).toBe('ok');
    expect(await pgErr(q("update policy.rule_proposals set want = '9자' where id = $1", [id]))).toBe('42501');
    expect(await pgErr(q('delete from policy.rule_proposals'))).toBe('42501');
  });

  it('저장 전 영향 — 끝난 작업만 결과를 갖는다', async () => {
    const id = (await q(`insert into policy.rule_impacts (base_ver, body, body_hash, created_by) values (5, '{}', $1, 'lee') returning id`, ['a'.repeat(64)]))[0].id as string;
    const set = (s: string) => pgErr(q(`update policy.rule_impacts set ${s} where id = $1`, [id]));
    expect(await set("state = 'done'")).toBe('23514 rule_impacts_result_ck');
    expect(await set("state = 'failed', done_at = now()")).toBe('23514 rule_impacts_result_ck');
    expect(await set("state = 'done', result = '{}', done_at = now()")).toBe('ok');
    expect(await pgErr(q('delete from policy.rule_impacts'))).toBe('ok');
  });

  it('읽기 전용 계정은 읽기만 한다', async () => {
    expect(await q('select count(*)::int as n from policy.rule_policies', [], ro)).toEqual([{ n: 2 }]);
    expect(await pgErr(q("insert into dict.domain_group_log (group_id, act, target, why, who, who_name) values ('G1', 'edit', 'x', 'x', 'x', 'x')", [], ro))).toBe('25006');
  });

  it('도메인 그룹 변경 기록은 추가만 — 사유가 있어야 한다', async () => {
    const ins = (act: string, why: string) => pgErr(q("insert into dict.domain_group_log (group_id, act, target, why, who, who_name) values ('G1', $1, '번호', $2, 'lee', '이데이터')", [act, why]));
    expect([await ins('edit', '정비'), await ins('edit', ' '), await ins('drop', '정비')]).toEqual(['ok', '23514 domain_group_log_why_ck', '23514 domain_group_log_act_ck']);
    expect(await pgErr(q("update dict.domain_group_log set why = 'x'"))).toBe('42501');
    expect(await pgErr(q('delete from dict.domain_group_log', [], owner))).toBe('23514 domain_group_log_fixed');
  });

  it('분류 이름 — 같은 그룹의 쓰는 중인 분류끼리만 겹치지 않는다. 사용 중지한 이름은 다시 추가할 수 있다', async () => {
    const add = (id: string, o: { name?: string; group?: string; status?: string } = {}) =>
      pgErr(q('insert into dict.domain_classes (id, src, group_id, name, status) values ($1, $2, $3, $4, $5)', [id, 'org', o.group ?? 'G1', o.name ?? '순번', o.status ?? 'active']));
    const status = (id: string, s: string) => pgErr(q('update dict.domain_classes set status = $2, ver = ver + 1 where id = $1', [id, s]));
    const dup = '23505 domain_classes_group_name_uq';
    expect([await add('K1'), await add('K2')]).toEqual(['ok', dup]);
    expect([await status('K1', 'retired'), await add('K2')]).toEqual(['ok', 'ok']);
    expect(await add('K3')).toBe(dup);
    expect(await add('K4', { status: 'retired' })).toBe('ok');
    expect(await status('K1', 'active')).toBe(dup);
    await q("insert into dict.domain_groups (id, src, name) values ('G2', 'org', '둘째')");
    expect(await add('K5', { group: 'G2' })).toBe('ok');
  });

  it('분류 신청의 사유 — 사용 중지에만 있고 비울 수 없다. 사전 항목은 그대로', async () => {
    await q("insert into appr.documents (id, type, line, req, key, why) values ('R0', 'dict', '{da}', 'kim', 'dict:R0', '사유')");
    let n = 0;
    const item = (kind: string, op: string, why: string | null) => pgErr(q(
      "insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, why) values ('R0', $1, 1, $2, $3, $4, $5, '번호', $6)", [`i${++n}`, kind, op, op === 'add' ? null : 'C1', op === 'add' ? null : 1, why]));
    const bad = '23514 doc_items_why_ck';
    expect([await item('class', 'retire', '정리'), await item('class', 'add', null), await item('class', 'change', null), await item('word', 'retire', null)]).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect([await item('class', 'retire', null), await item('class', 'retire', ' '), await item('class', 'add', '정리'), await item('class', 'delete', null)]).toEqual([bad, bad, bad, bad]);
  });

  it('분류 신청 — 결재 항목 · 예약이 class를 받고, 기대 버전이 다르면 막는다. 반영돼도 공표 대상은 아니다', async () => {
    await q("insert into appr.documents (id, type, line, req, key, why, step, done_at) values ('R1', 'dict', '{da}', 'kim', 'dict:R1', '사유', 'done', now())");
    const item = (key: string, kind: string) => pgErr(q("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status) values ('R1', $1, 1, $2, 'change', 'C1', 1, '번호', 'applied')", [key, kind]));
    expect([await item('i1', 'class'), await item('i2', 'group')]).toEqual(['ok', '23514 doc_items_kind_ck']);
    const reserve = (ver: number) => pgErr(q("insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('R1', 'i1', 'edit', 'class', 'C1', $1)", [ver]));
    expect([await reserve(2), await reserve(1)]).toEqual(['23514 item_reservations_expected_ver', 'ok']);
    expect(await readUnpublished(app.db)).toEqual([]);
    const r = await app.db.transaction((tx) => publishDict(tx, { by: 'lee', byName: '이데이터', why: 'x', expectRound: 0, expectHash: '', hashOf: () => '', summaryOf: () => ({ changes: 0, items: 0, adds: 0, chgs: 0, rets: 0 }) }));
    expect(r).toEqual({ ok: false, reason: 'empty' });
  });
});
