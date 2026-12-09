import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asc, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { APPR_HIST_ACTS, apprActLabel } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, schema, type Db } from '../../src/index.js';

// T-P2-G6F15 마이그레이션 0018 — 결재 이력 act에 final_unassigned(최종 승인 담당자 없음) · comment(의견)를 더한다.
// 0017까지 쓰던 DB를 올려도 기존 이력 행은 그대로이고(지우는 변경 없음 — 제약만 다시 만듦), 되돌리기 SQL(머리 주석)도 행을 지우지 않는다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const TAG = '0018_hist_acts_final_comment';
const CK = '23514 doc_history_act_ck';
const OLD_ACTS = ['submit', 'approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned'];
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ 0017만 담은 마이그레이션 폴더(올리기 전 DB) */
function upTo0017(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0017-'));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 17)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 17);
  writeFileSync(journalFile, JSON.stringify(j));
  return dir;
}

const sqlFile = (): string => readFileSync(join(migrations, `${TAG}.sql`), 'utf8');
/** 머리 주석의 되돌리기 SQL(‘-- 되돌리기’ 다음 줄들의 ‘--   <문장>;’) */
const downSql = (): string[] => {
  const lines = sqlFile().split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('-- 되돌리기'));
  const out: string[] = [];
  for (const l of lines.slice(at + 1)) {
    const m = /^--\s{3}(.+;)\s*$/.exec(l);
    if (!m) break;
    out.push(m[1]!);
  }
  return out;
};
const upSql = (): string[] => sqlFile().split('--> statement-breakpoint').map((s) => s.split(/\r?\n/).filter((l) => !l.startsWith('--')).join('\n').trim()).filter(Boolean);

describe('[BH-approvals-118][BH-approvals-090] 0017 → 0018 결재 이력 act', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;

  const ins = (act: string, step = 'da', why = '') =>
    app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ('D-HA1', $1, $2, 'tda', $3)`, [step, act, why]);
  const acts = async (): Promise<string[]> =>
    (await owner.pool.query<{ act: string }>(`select act from appr.doc_history where doc_id = 'D-HA1' order by id`)).rows.map((r) => r.act);
  const ckDef = async (): Promise<string> =>
    (await owner.pool.query<{ def: string }>(`select pg_get_constraintdef(oid) def from pg_constraint where conname = 'doc_history_act_ck'`)).rows[0]!.def;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo0017();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    await app.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ('D-HA1', 'dict', '{da,final}', 'tmod', 'dict:ha1', '시험')`);
    // 올리기 전: 옛 값 목록은 모두 들어가고 새 act 두 개는 제약에 막힌다
    for (const a of OLD_ACTS) expect(await pgErr(ins(a)), a).toBe('ok');
    expect(await pgErr(ins('final_unassigned', 'final'))).toBe(CK);
    expect(await pgErr(ins('comment'))).toBe(CK);
    await migrate(owner.db, { migrationsFolder: migrations });
  }, 180_000);

  afterAll(async () => {
    await Promise.all([owner?.pool.end(), app?.pool.end()]);
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-approvals-118] 마이그레이션은 제약만 다시 만든다 — 문장 두 개(DROP · ADD CONSTRAINT), 표 · 칸 · 행을 지우는 문장이 없다', () => {
    const up = upSql();
    expect(up).toHaveLength(2);
    expect(up[0]).toMatch(/^ALTER TABLE "appr"\."doc_history" DROP CONSTRAINT "doc_history_act_ck";?$/);
    expect(up[1]).toMatch(/^ALTER TABLE "appr"\."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK \(/);
    for (const s of up) expect(s).not.toMatch(/\b(DROP (TABLE|COLUMN|SCHEMA)|DELETE|TRUNCATE|UPDATE)\b/i);
  });

  it('[BH-approvals-118] 올린 뒤에도 기존 이력 행이 그대로 있다(행 수 · 순서 · 값)', async () => {
    expect(await acts()).toEqual(OLD_ACTS);
  });

  it('[BH-approvals-118][BH-approvals-090] 새 act — final_unassigned · comment가 들어가고, 값 목록은 domain APPR_HIST_ACTS + submit · 모르는 값은 23514', async () => {
    expect(await pgErr(ins('final_unassigned', 'final', ''))).toBe('ok');
    expect(await pgErr(ins('comment', 'da', '도메인 길이를 다시 확인해 주세요'))).toBe('ok');
    for (const a of [...APPR_HIST_ACTS, 'submit']) expect(await ckDef(), a).toContain(`'${a}'`);
    expect(await pgErr(ins('final_unassign', 'final'))).toBe(CK);
    expect(await pgErr(ins('comments'))).toBe(CK);
    for (const a of OLD_ACTS) expect(await pgErr(ins(a)), a).toBe('ok');
  });

  it('[BH-approvals-090] 스키마(drizzle) 읽기 — 의견은 step = 그때 단계 · why = 의견 글, 문구는 apprActLabel', async () => {
    const H = schema.docHistory;
    const rows = await app.db.select({ step: H.step, act: H.act, who: H.who, why: H.why }).from(H).where(eq(H.docId, 'D-HA1')).orderBy(asc(H.id));
    const cm = rows.find((r) => r.act === 'comment')!;
    expect(cm).toEqual({ step: 'da', act: 'comment', who: 'tda', why: '도메인 길이를 다시 확인해 주세요' });
    expect(apprActLabel(cm.step === 'da' ? 'da' : undefined, cm.act)).toBe('의견');
    const fu = rows.find((r) => r.act === 'final_unassigned')!;
    expect(fu).toMatchObject({ step: 'final', act: 'final_unassigned' });
    expect(apprActLabel('final', fu.act)).toBe('최종 승인 담당자 없음 — 담당 지정 필요');
  });

  it('[BH-approvals-118] 되돌리기 — 머리 주석의 SQL은 제약만 옛 값 목록으로 바꾸고 이력 행(새 act 포함)을 지우지 않는다 · 다시 올릴 수 있다', async () => {
    const down = downSql();
    expect(down).toHaveLength(2);
    for (const s of down) expect(s).not.toMatch(/\b(DROP (TABLE|COLUMN|SCHEMA)|DELETE|TRUNCATE|UPDATE)\b/i);
    const before = await acts();
    expect(before).toEqual(expect.arrayContaining(['final_unassigned', 'comment']));
    for (const s of down) await owner.pool.query(s);
    expect(await acts()).toEqual(before); // 행 보존
    expect(await ckDef()).not.toContain('final_unassigned');
    expect(await pgErr(ins('comment'))).toBe(CK); // 되돌린 뒤에는 새로 넣지 못한다
    expect(await pgErr(ins('final_unassigned', 'final'))).toBe(CK);
    expect(await pgErr(ins('approve'))).toBe('ok');
    // 다시 올리기 — 마이그레이션 문장 그대로
    for (const s of upSql()) await owner.pool.query(s);
    expect(await acts()).toEqual([...before, 'approve']);
    expect(await pgErr(ins('comment'))).toBe('ok');
    expect(await pgErr(ins('final_unassigned', 'final'))).toBe('ok');
  });
});
