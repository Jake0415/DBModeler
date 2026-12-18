// 통합(T4) — T-P3-602a 공통표준 새 판 worker: 원본 읽기 · 비교(intake.common_read) → 반영(intake.common_apply). 운영 시드(2025.11 판)를 적재한 DB에서.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, type Db } from '@neodb/db';
import { splitWords } from '@neodb/rules';
import pgLib, { type Pool } from 'pg';
import { SSE_DICT_ID } from '@neodb/domain';
import { EVENTS_CHANNEL } from '../../src/notify/signal.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { loadCommonEdition } from '../../../../packages/db/src/dict-seed.js';
import { runCommonApply, createCommonWatchJob, createCommonApplyJob, writeCodeValues } from '../../src/jobs/common-apply.js';
import { runCommonRead } from '../../src/jobs/common-read.js';
import { createLogger } from '../../src/log.js';
import { bookRows, seedEdition, writeCommonBook, type BookRows } from '../common-book.js';
import { tmpDir } from '../xlsx-helpers.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
type Conn = { db: Db; pool: Pool };
let pg: RolePg, owner: Conn, app: Conn;
const t = tmpDir('neodb-common-it-');
const seed = seedEdition();
let no = 0;
const q = async <T = Record<string, unknown>>(s: string, p: unknown[] = []) => (await owner.pool.query(s, p)).rows as T[];
const one = async <T = Record<string, unknown>>(s: string, p: unknown[] = []) => (await q<T>(s, p))[0]!;
const batch = (id: string) => one('select * from intake.common_batches where id = $1', [id]);
const read = (id: string, rev = 1) => runCommonRead({ db: app.db, filesDir: t.dir }, id, { rev });
const apply = (id: string, run = 1, o: Partial<Parameters<typeof runCommonApply>[0]> = {}, lastTry = true) => runCommonApply({ db: app.db, progressDb: owner.db, ...o }, id, { run, lastTry });

async function newBatch(file: string, ver: string): Promise<string> {
  const id = randomUUID(), key = `uploads/${path.basename(file)}`;
  fs.mkdirSync(path.join(t.dir, 'uploads'), { recursive: true });
  fs.copyFileSync(file, path.join(t.dir, key));
  const sha = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  await app.pool.query(`insert into intake.common_batches (id, no, status, ver, by, file_name, file_key, file_sha256, file_bytes) values ($1, $2, 'reading', $3, 'tda', $4, $5, $6, $7)`,
    [id, `CE-2026-${String(++no).padStart(4, '0')}`, ver, path.basename(file), key, sha, fs.statSync(file).size]);
  return id;
}

/** 신청 값 — api가 행에서 만드는 것과 같은 열쇠(용어 · 코드의 도메인은 dom) */
const afterOf = (r: { kind: string; change: string; values: Record<string, unknown>; fields: Record<string, { after: unknown }> }) => {
  const src = r.change === 'add' ? r.values : Object.fromEntries(Object.entries(r.fields).map(([k, v]) => [k, v.after]));
  return r.change === 'retire' ? null : Object.fromEntries(Object.entries(src).map(([k, v]) => [(r.kind === 'term' || r.kind === 'code') && k === 'domain' ? 'dom' : k, v]));
};
/** 고른 행으로 공통표준 신청을 만들고 최종 승인까지 된 상태(반영 대기)로 둔다 */
async function submitApproved(id: string, round: number, only: (r: Record<string, unknown>) => boolean = () => true): Promise<string> {
  const doc = `DR-CE-${no}`;
  await app.pool.query(`update intake.common_batches set status = 'submitted', submitted_at = now(), round = $2, rev = rev + 1, apply_state = 'queued', apply_run = apply_run + 1 where id = $1`, [id, round]);
  await app.pool.query(`insert into appr.documents (id, type, title, line, req, key, why, common_batch_id) values ($1, 'dict', '공통표준 새 판', '{da}', 'tda', 'common:edition', '시험', $2)`, [doc, id]);
  const rows = (await q<Record<string, never>>('select * from intake.common_batch_rows where batch_id = $1 and picked order by n', [id])).filter(only);
  const items = rows.map((r, i) => ({ key: r.key, seq: i + 1, kind: r.kind, op: r.change, item_id: r.item_id, item_ver: r.item_ver, name: r.name, abbr: r.abbr, after: afterOf(r) }));
  await app.pool.query(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, after)
    select $1, key, seq, kind, op, item_id, item_ver, name, abbr, after from jsonb_to_recordset($2::jsonb) as v(key text, seq int, kind text, op text, item_id text, item_ver int, name text, abbr text, after jsonb)`, [doc, JSON.stringify(items)]);
  await app.pool.query(`insert into appr.doc_history (doc_id, step, act, who) values ($1, 'da', 'approve', 'tok')`, [doc]);
  return doc;
}
/** 화면 갱신 신호(neodb_events) 중 사전 바뀜(F-1159)만 모은다 — api처럼 앱 계정으로 LISTEN */
let ear: pgLib.Client | undefined;
const dictSignals: unknown[] = [];
/** n건이 올 때까지(최대 2초) 기다린 뒤 조금 더 기다려 늦게 온 신호까지 센다 */
const settled = async (n: number): Promise<number> => {
  for (let i = 0; i < 40 && dictSignals.length < n; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 300));
  return dictSignals.length;
};
const counts = () => one('select (select count(*)::int from dict.words) w, (select count(*)::int from dict.terms) t, (select count(*)::int from dict.common_editions) e, (select count(*)::int from outbox.events) o');

beforeAll(async () => {
  pg = await startRolePg();
  owner = createDb(pg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(pg.uri('neodb_app'), 4);
  await loadCommonEdition(owner.db, seed);
  await q("insert into iam.users (id, name, mail) values ('tda', '표준담당', 'tda@example.test'), ('tok', '승인자', 'tok@example.test')");
  ear = new pgLib.Client({ connectionString: pg.uri('neodb_app') });
  await ear.connect();
  ear.on('notification', (m) => { const j = JSON.parse(m.payload ?? '{}') as { what?: string }; if (m.channel === EVENTS_CHANNEL && j.what === 'dict') dictSignals.push(j); });
  await ear.query(`listen ${EVENTS_CHANNEL}`);
}, 300_000);
afterAll(async () => {
  await ear?.end();
  for (const c of [app, owner]) await c?.pool.end();
  await pg?.container.stop();
  t.clean();
});

/** 시드 원본에 단어 · 용어 하나씩을 더하고 단어 하나의 설명을 바꾼 새 판. tag = 이름 · 약어 꼬리 */
function nextBook(tag: string, n = 1): BookRows {
  const r = bookRows(seed);
  const nm = seed.domains.find((d) => /^명V\d+$/.test(d.name))!.name;
  const letters = (i: number) => String.fromCharCode(0xac00 + Math.floor(i / 400) * 28, 0xac00 + (i % 400) * 28 + 1);
  const ab = (i: number) => { let s = ''; for (let x = i, k = 0; k < 4; k++, x = Math.floor(x / 26)) s += String.fromCharCode(65 + (x % 26)); return s; };
  for (let i = 0; i < n; i++) r.word.push(['9차(2026-05)', `새${tag}${letters(i)}`, `Q${tag === '가' ? 'A' : tag === '나' ? 'B' : 'C'}${ab(i)}`, `new word ${i}`, '새 단어', 'N', '', '-', '-']);
  for (let i = 0; i < n; i++) r.term.push(['9차(2026-05)', `새${tag}${letters(i)}명`, '새 용어', `Q${tag === '가' ? 'A' : tag === '나' ? 'B' : 'C'}${ab(i)}_NM`, nm, '', '-', '', '']);
  return r;
}

describe('공통표준 새 판 worker', () => {
  let first = '';

  it('[BH-std-common-037] 읽기 — 비교 · 집계 · 검증 토큰이 남고 알림이 간다, 낡은 작업(다른 rev)과 이미 끝난 묶음은 버린다', async () => {
    const r = nextBook('가');
    r.word[0]![4] = '바뀐 설명';
    first = await newBatch(await writeCommonBook(t.file(), r), '2026.05');
    expect(await read(first, 2)).toBe('skipped');
    expect((await batch(first)).status).toBe('reading');
    expect(await read(first)).toBe('ready');
    const b = await batch(first);
    expect(b).toMatchObject({ status: 'ready', base_ver: '2025.11', rows_total: r.word.length + r.domain.length + r.term.length, rev: '2', apply_state: 'none' });
    expect(b.token).toMatch(/^[0-9a-f]{64}$/);
    const rows = await q('select change, kind, name, picked, fields from intake.common_batch_rows where batch_id = $1 and change <> $2 order by n', [first, 'retire']);
    expect(rows.map((x) => `${x.change} ${x.kind} ${x.name}`)).toEqual(expect.arrayContaining(['add word 새가가각', 'add term 새가가각명', `change word ${seed.words[0]!.name}`]));
    expect((await q("select 1 from outbox.events where topic = 'job.done' and payload ->> 'id' = $1", [first])).length).toBe(1);
    expect(await read(first, 2)).toBe('skipped');
  }, 120_000);

  it('읽기 실패 — 다른 파일 · 지금 판과 같은 판은 failed와 이유', async () => {
    const f = t.file();
    fs.writeFileSync(f, 'not a zip');
    const bad = await newBatch(f, '2026.06');
    expect(await read(bad)).toBe('failed');
    expect(await batch(bad)).toMatchObject({ status: 'failed', error_code: 'FILE_UNREADABLE' });
    const same = await newBatch(await writeCommonBook(t.file(), bookRows(seed)), '2025.11');
    expect(await read(same)).toBe('failed');
    expect(await batch(same)).toMatchObject({ status: 'failed', error_code: 'EDITION_DONE' });
  }, 120_000);

  it('[F-1159] 반영 — 커밋 전에 멈추면 전부 되돌아가고(사전 바뀜 신호 0건), 다시 돌면 한 번만 반영한다(나란히 · 다시 실행 포함 — 커밋 때 신호 1건)', async () => {
    const doc = await submitApproved(first, 9, (r) => r.change !== 'retire');
    const before = await counts();
    dictSignals.length = 0;
    // worker가 커밋 직전에 죽음(사전 · 신호를 다 쓴 뒤) — 재시도가 남았으므로 running인 채 던진다
    await expect(apply(first, 1, { beforeCommit: () => { throw new Error('죽음'); } }, false)).rejects.toThrow('죽음');
    expect(await counts()).toEqual(before);
    expect(await settled(1)).toBe(0);
    expect((await batch(first)).apply_state).toBe('running');
    expect(await apply(first, 9)).toBe('skipped');
    const both = await Promise.all([apply(first), apply(first)]);
    expect(both.sort()).toEqual(['done', 'skipped']);
    expect(await apply(first)).toBe('skipped');
    expect(await batch(first)).toMatchObject({ apply_state: 'done', apply_error: null });
    const word = await one("select * from dict.words where name = '새가가각'");
    expect(word).toMatchObject({ src: 'common', status: 'active', ver: 1, edition_ver: '2026.05', abbr: 'QAAAAA' });
    const term = await one<{ word_ids: string[] }>("select * from dict.terms where name = '새가가각명'");
    expect(term.word_ids[0]).toBe(word.id);
    expect(await one('select description, ver from dict.words where id = $1', [seed.words[0]!.id])).toEqual({ description: '바뀐 설명', ver: seed.words[0]!.ver + 1 });
    expect((await q("select 1 from dict.words where name = '새가가각'")).length).toBe(1);
    const ed = await one<{ archived_n: number }>("select round, doc_id, archived_n from dict.common_editions where ver = '2026.05'");
    expect(ed).toMatchObject({ round: 9, doc_id: doc });
    expect((await one<{ n: number }>("select count(*)::int n from dict.edition_items where edition_ver = '2026.05'")).n).toBe(ed.archived_n);
    expect(await one('select step, done_at is not null as ended from appr.documents where id = $1', [doc])).toEqual({ step: 'done', ended: true });
    expect((await one<{ n: number }>("select count(*)::int n from appr.doc_items where doc_id = $1 and status <> 'applied'", [doc])).n).toBe(0);
    expect((await q('select 1 from outbox.events where topic = $1', ['dict.applied'])).length).toBe(1);
    expect((await q("select 1 from outbox.events where topic = 'appr.notify' and payload ->> 'docId' = $1", [doc])).length).toBe(1);
    // F-1159 — 내용 없이 종류만(id 고정 *): 결재를 볼 수 없는 모델 화면도 표준 연결 판정을 다시 읽는다
    expect(await settled(1)).toBe(1);
    expect(dictSignals[0]).toEqual({ t: 'changed', what: 'dict', id: SSE_DICT_ID });
  }, 180_000);

  it('[F-1159] 재검사에 걸리면 하나도 반영하지 않고 failed(사전 바뀜 신호 0건) — 이력 · 이유가 남고, 새 회차로 다시 승인하면 반영한다(신호 1건)', async () => {
    const r = bookRows(seed);
    r.word.push(['10차(2026-06)', '새나무늬', 'QMN', 'x', '새 단어', 'N', '', '-', '-']);
    r.word[1]![4] = '다른 설명';
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.06');
    expect(await read(id)).toBe('ready');
    const doc = await submitApproved(id, 10, (x) => x.name === '새나무늬' || (x.change === 'change' && x.name === seed.words[1]!.name));
    // 신청 뒤 사전이 바뀜(버전)
    await q('update dict.words set ver = ver + 1 where id = $1', [seed.words[1]!.id]);
    const before = await counts();
    dictSignals.length = 0;
    expect(await apply(id)).toBe('failed');
    expect(await counts()).toEqual(before);
    expect(await settled(1)).toBe(0);
    const b = await batch(id);
    expect(b).toMatchObject({ apply_state: 'failed', status: 'submitted' });
    expect(b.apply_error).toContain('다른 변경이 먼저 반영됨');
    expect(await one("select act, who from appr.doc_history where doc_id = $1 order by id desc limit 1", [doc])).toEqual({ act: 'recheck_fail', who: 'tok' });
    expect((await one('select step from appr.documents where id = $1', [doc])).step).toBe('da');
    // 다시 승인(새 회차) — 사전을 되돌린 뒤
    await q('update dict.words set ver = ver - 1 where id = $1', [seed.words[1]!.id]);
    await app.pool.query(`update intake.common_batches set apply_state = 'queued', apply_run = 2, apply_error = null where id = $1`, [id]);
    expect(await apply(id, 1)).toBe('skipped');
    expect(await apply(id, 2)).toBe('done');
    expect((await one('select ver from dict.common_editions order by round desc limit 1')).ver).toBe('2026.06');
    expect(await settled(1)).toBe(1);
  }, 180_000);

  it('[R-27] 기관 항목을 가리키는 항목은 반영하지 않는다 — 예상 밖 오류도 마지막 시도면 failed로 닫힌다', async () => {
    await q("insert into dict.words (id, src, name, abbr, chosung) values ('W-ORG1', 'org', '기관단어하나', 'ORGONE', 'ㄱ')");
    const r = bookRows(seed);
    r.word[2]![4] = '또 다른 설명';
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.07');
    await read(id);
    const doc = await submitApproved(id, 11, (x) => x.change === 'change' && x.name === seed.words[2]!.name);
    await q("update appr.doc_items set item_id = 'W-ORG1', item_ver = 1 where doc_id = $1", [doc]);
    expect(await apply(id)).toBe('failed');
    expect((await batch(id)).apply_error).toContain('사전에 없음');
    expect(await one("select description, ver from dict.words where id = 'W-ORG1'")).toEqual({ description: '', ver: 1 });
    await q('update appr.doc_items set item_id = $2, item_ver = (select ver from dict.words where id = $2) where doc_id = $1', [doc, seed.words[2]!.id]);
    await app.pool.query(`update intake.common_batches set apply_state = 'queued', apply_run = 2, apply_error = null where id = $1`, [id]);
    expect(await apply(id, 2, { beforeCommit: () => { throw new Error('끊김'); } })).toBe('failed');
    expect((await batch(id)).apply_error).toContain('다시 승인하거나 반려');
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = $1", [doc]);
  }, 180_000);

  it('멈춘 반영 — 5분 넘게 queued · running이면 같은 회차를 다시 넣는다', async () => {
    const sent: unknown[] = [];
    const job = createCommonWatchJob(() => app.db, () => ({ send: (_n: string, d: object) => { sent.push(d); return Promise.resolve('1'); } }), createCommonApplyJob(() => ({ db: app.db })));
    const [b] = await q<{ id: string }>("select id from intake.common_batches where apply_state = 'failed' limit 1");
    await q("update intake.common_batches set apply_state = 'running', apply_error = null, updated_at = now() - interval '6 minutes' where id = $1", [b!.id]);
    await job.handler({}, { signal: new AbortController().signal, retryCount: 0 } as never);
    expect(sent).toEqual([{ batchId: b!.id, run: 2 }]);
    await q("update intake.common_batches set apply_state = 'failed', apply_error = '시험' where id = $1", [b!.id]);
  });

  /** 반영해 failed를 확인하고 문서를 닫는다 — 이유를 돌려준다 */
  async function failsWith(r: BookRows, only: (x: Record<string, unknown>) => boolean): Promise<string> {
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.08');
    expect(await read(id)).toBe('ready');
    const doc = await submitApproved(id, 12, only);
    expect((await one<{ n: number }>('select count(*)::int n from appr.doc_items where doc_id = $1', [doc])).n).toBeGreaterThan(0);
    const before = await counts();
    expect(await apply(id)).toBe('failed');
    expect(await counts()).toEqual(before);
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = $1", [doc]);
    return String((await batch(id)).apply_error);
  }
  const plain = (x: { status: string; enactRound: string }) => x.status === 'active' && !/폐기/.test(x.enactRound);

  it('변경 항목의 최종값도 다시 검사한다 — 없는 분류 · 중지된 분류 · 같이 폐기한 도메인 · 없는 코드를 가리키면 전부 되돌린다', async () => {
    const w = seed.words.filter((x) => plain(x) && x.domainClassId)[5]!;
    const cls = seed.domainClasses.find((c) => c.id !== w.domainClassId)!;
    const mine = (x: Record<string, unknown>) => x.change === 'change' && x.name === w.name;
    const withClass = (name: string) => { const r = bookRows(seed); r.word.find((x) => x[1] === w.name && x[2] === w.abbr)![6] = name; return r; };
    const none = await failsWith(withClass('없는분류'), mine);
    expect(none).toContain(w.name);
    expect(none).toContain('없는분류');
    await q("update dict.domain_classes set status = 'retired' where id = $1", [cls.id]);
    expect(await failsWith(withClass(cls.name), mine)).toContain(cls.name);
    await q("update dict.domain_classes set status = 'active' where id = $1", [cls.id]);
    expect(await one('select domain_class_id from dict.words where id = $1', [w.id])).toEqual({ domain_class_id: w.domainClassId });

    const term = seed.terms.filter(plain)[7]!, dom = seed.domains.find((d) => plain(d) && d.id !== term.domainId)!;
    const r = bookRows(seed);
    r.term.find((x) => x[1] === term.name)![4] = dom.name;
    const d = r.domain.find((x) => x[3] === dom.name)!;
    d[0] = `${String(d[0])}(폐기)`;
    const gone = await failsWith(r, (x) => (x.kind === 'term' && x.name === term.name) || (x.kind === 'domain' && x.name === dom.name));
    expect(gone).toContain(term.name);
    expect(gone).toContain(dom.name);

    const c = bookRows(seed);
    c.term.find((x) => x[1] === term.name)![6] = '없는코드이름';
    expect(await failsWith(c, (x) => x.kind === 'term' && x.name === term.name)).toContain('없는코드이름');
  }, 240_000);

  it('변경 항목도 공통 모드의 신청 검사를 거친다 — 이음동의어가 다른 단어와 겹치면 되돌린다', async () => {
    const [a, b] = seed.words.filter(plain).filter((x) => /^[A-Z]{4,}$/.test(x.abbr)).slice(20) as [typeof seed.words[number], typeof seed.words[number]];
    const r = bookRows(seed);
    r.word.find((x) => x[1] === a.name && x[2] === a.abbr)![7] = b.name;
    expect(await failsWith(r, (x) => x.change === 'change' && x.kind === 'word' && x.name === a.name)).toContain(a.name);
  }, 120_000);

  it('새 용어의 구성 단어가 같은 묶음에서 폐기되면 되돌린다 — word_ids를 비운 채 저장하지 않는다', async () => {
    const all = new Set(seed.words.filter((x) => x.status === 'active').map((x) => x.name));
    const w = seed.words.find((x) => plain(x) && x.name.length >= 2 && seed.words.filter((y) => y.name === x.name).length === 1
      && splitWords(`${x.name}명`, (p) => p !== x.name && all.has(p)) === null && !seed.terms.some((y) => y.name === `${x.name}명`))!;
    const nm = seed.domains.find((d) => /^명V\d+$/.test(d.name))!.name;
    const r = bookRows(seed);
    r.term.push(['9차(2026-05)', `${w.name}명`, '새 용어', `${w.abbr}_NM`, nm, '', '-', '', '']);
    const row = r.word.find((x) => x[1] === w.name)!;
    row[0] = `${String(row[0])}(폐기)`;
    const why = await failsWith(r, (x) => x.name === `${w.name}명` || (x.kind === 'word' && x.name === w.name && x.change === 'retire'));
    expect(why).toContain(`${w.name}명`);
    expect(await q('select 1 from dict.terms where name = $1', [`${w.name}명`])).toEqual([]);
    expect((await one('select status from dict.words where id = $1', [w.id])).status).toBe('active');
  }, 120_000);

  it('새 용어의 구성 단어가 다른 문서에서 승인 대기 중이면 반영하지 않는다', async () => {
    await q("insert into appr.documents (id, type, title, line, req, key, why) values ('DR-WAIT', 'dict', '대기 신청', '{da}', 'tda', 'wait:1', '시험')");
    await q("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after) values ('DR-WAIT', 'w', 1, 'word', 'add', '쀍뷁', 'QPW', '{}')");
    const r = bookRows(seed);
    r.term.push(['9차(2026-05)', '쀍뷁명', '새 용어', 'QPW_NM', seed.domains.find((d) => /^명V\d+$/.test(d.name))!.name, '', '-', '', '']);
    expect(await failsWith(r, (x) => x.name === '쀍뷁명')).toContain('구성 단어');
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = 'DR-WAIT'");
  }, 120_000);

  it('변경 코드 — 지금 코드값을 최종 도메인 규격으로 다시 검사한다: 신청 뒤 도메인 길이가 줄거나 같은 묶음에서 줄면 되돌린다', async () => {
    const dom = seed.domains.find((d) => d.name === '코드C3')!, all = seed.codes.filter((c) => c.domainId === dom.id && plain(c));
    const code = all.find((c) => { const vs = seed.codeValues.filter((v) => v.codeId === c.id); return vs.length > 0 && vs.every((v) => v.value.length === 3); })!;
    const term = seed.terms.find((x) => x.codeId === code.id && plain(x))!;
    const orgChanged = () => { const r = bookRows(seed); for (const x of r.term) if (x[6] === code.name) x[7] = '바뀐기관'; return r; };
    const mine = (x: Record<string, unknown>) => x.kind === 'code' && x.name === code.name;
    expect(term).toBeTruthy();
    // ① 신청 뒤 다른 길로 도메인이 줄었다
    const id = await newBatch(await writeCommonBook(t.file(), orgChanged()), '2026.08');
    expect(await read(id)).toBe('ready');
    const doc = await submitApproved(id, 12, mine);
    expect((await one<{ n: number }>('select count(*)::int n from appr.doc_items where doc_id = $1', [doc])).n).toBe(1);
    await q('update dict.domains set length = 2, ver = ver + 1, updated_at = now() where id = $1', [dom.id]);
    expect(await apply(id)).toBe('failed');
    expect((await batch(id)).apply_error).toContain(code.name);
    expect((await batch(id)).apply_error).toContain('길이 2자');
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = $1", [doc]);
    await q('update dict.domains set length = 3 where id = $1', [dom.id]);
    // ② 같은 묶음에서 줄었다
    const r = orgChanged();
    r.domain.find((x) => x[3] === dom.name)![6] = 2;
    const why = await failsWith(r, (x) => mine(x) || (x.kind === 'domain' && x.name === dom.name));
    expect(why).toContain('길이 2자');
  }, 120_000);

  it('변경 코드 — 신청 전부터 규격에 어긋난 코드값은 그대로 두고 반영한다', async () => {
    const code = seed.codes.find((c) => c.name === '비위유형코드')!;
    const r = bookRows(seed);
    for (const x of r.term) if (x[6] === code.name) x[7] = '바뀐기관';
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.08');
    expect(await read(id)).toBe('ready');
    // 앞 시험이 만진 도메인의 바뀐 때를 되돌린다
    await q("update dict.domains set updated_at = now() - interval '1 day' where id = $1", [code.domainId]);
    await submitApproved(id, 12, (x) => x.kind === 'code' && x.name === code.name);
    expect([await apply(id), (await batch(id)).apply_error]).toEqual(['done', null]);
    expect((await one('select org_name from dict.codes where id = $1', [code.id])).org_name).toBe('바뀐기관');
  }, 120_000);

  it('원본의 ‘(미사용)’ 코드값은 반영 뒤에도 미사용이다', async () => {
    const r = bookRows(seed), dom = seed.domains.find((d) => /^코드C2$/.test(d.name))!.name;
    r.word.push(['9차(2026-05)', '새코드말', 'QZCODE', 'x', '', 'N', '', '-', '-']);
    r.term.push(['9차(2026-05)', '새코드말코드', '새 용어', 'QZCODE_CD', dom, '01 : 가 (미사용), 02 : 나', '새코드말', '행정안전부', '']);
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.09');
    expect(await read(id)).toBe('ready');
    await submitApproved(id, 13, (x) => String(x.name).startsWith('새코드말'));
    expect([await apply(id), (await batch(id)).apply_error]).toEqual(['done', null]);
    expect(await q("select v.value, v.status from dict.code_values v join dict.codes c on c.id = v.code_id where c.name = '새코드말' order by 1")).toEqual([{ value: '01', status: 'retired' }, { value: '02', status: 'active' }]);
    const term = await one<{ word_ids: string[]; code_id: string }>("select word_ids, code_id from dict.terms where name = '새코드말코드'");
    expect([term.word_ids.length, typeof term.code_id]).toEqual([2, 'string']);
  }, 120_000);

  it('읽는 동안 진행 건수가 오른다 — 0에서 시작해 전체 행 수 안에서, 끝나면 읽은 행 수(F-1220)', async () => {
    const id = await newBatch(await writeCommonBook(t.file(), bookRows(seed)), '2026.11');
    await q('create table public.prog_log (n serial, batch uuid, status text, done int, total int)');
    await q(`create function public.prog_log_fn() returns trigger language plpgsql security definer set search_path = '' as $f$ begin
      insert into public.prog_log (batch, status, done, total) values (new.id, new.status, new.rows_done, new.rows_total); return new; end $f$`);
    await q('create trigger prog_log_tr after update on intake.common_batches for each row execute function public.prog_log_fn()');
    try {
      await read(id);
      const log = await q<{ status: string; done: number; total: number }>('select status, done, total from public.prog_log where batch = $1 order by n', [id]);
      const during = log.filter((x) => x.status === 'reading');
      expect(during.length).toBeGreaterThan(2);
      expect(during[0]!.done).toBe(0);
      expect(during.map((x) => x.done)).toEqual([...during.map((x) => x.done)].sort((a, b) => a - b));
      expect(during.at(-1)!.done).toBeGreaterThan(10_000);
      for (const x of during) expect(x.total).toBeGreaterThanOrEqual(x.done);
      const end = await batch(id);
      expect(Number(end.rows_done)).toBe(Number(end.rows_total));
    } finally {
      await q('drop trigger prog_log_tr on intake.common_batches');
      await q('drop function public.prog_log_fn()');
      await q('drop table public.prog_log');
    }
  }, 120_000);

  it('코드값 쓰기 — 목록에 없는 값은 사용 중지(값이 하나도 없는 코드 포함), 다른 코드는 그대로 · 코드 수와 상관없이 문장 수가 늘지 않는다(F-1220)', async () => {
    const back = new Error('rollback');
    await expect(app.db.transaction(async (tx) => {
      const made = async (n: number) => {
        await tx.execute(sql`insert into dict.codes (id, name, abbr, src, scope, structure, code_type, edition_ver, chosung) select 'CT' || i, '시험코드' || i, 'CT' || i, 'common', 'common', 'flat', '행정표준', '2025.11', '' from generate_series(1, ${n}::int) i`);
        await tx.execute(sql`insert into dict.code_values (code_id, value, meaning, sort, status) select 'CT' || i, v, '뜻' || v, 1, 'active' from generate_series(1, ${n}::int) i, unnest(array['1', '2', '3']) v`);
      };
      await made(10_000); // 코드값 3만 행
      let stmts = 0;
      const counted = new Proxy(tx, { get: (o, k) => (k === 'execute' ? (s: Parameters<typeof tx.execute>[0]) => { stmts++; return o.execute(s); } : Reflect.get(o, k)) });
      const v = (value: string, status: 'active' | 'retired' = 'active') => ({ value, meaning: `새뜻${value}`, sort: 1, parentValue: null, status });
      // 짝수 = 1 · 4(새 값), 홀수 = 값 없음, 마지막 코드는 목록에 넣지 않는다
      const t0 = Date.now();
      await writeCodeValues(counted, Array.from({ length: 9999 }, (_, i) => ({ id: `CT${i + 1}`, values: (i + 1) % 2 ? [] : [v('1'), v('4', 'retired')] })));
      console.info(`코드 1만 개(코드값 3만 행) 쓰기: ${stmts}문장 · ${Date.now() - t0}ms`);
      const st = async (id: string) => (await tx.execute<{ s: string }>(sql`select string_agg(value || ':' || status || ':' || meaning, ' ' order by value) s from dict.code_values where code_id = ${id}`)).rows[0]!.s;
      expect(await st('CT2')).toBe('1:active:새뜻1 2:retired:뜻2 3:retired:뜻3 4:retired:새뜻4');
      expect(await st('CT1')).toBe('1:retired:뜻1 2:retired:뜻2 3:retired:뜻3');
      expect(await st('CT10000')).toBe('1:active:뜻1 2:active:뜻2 3:active:뜻3');
      expect((await tx.execute<{ n: number }>(sql`select count(*)::int n from dict.code_values where code_id like 'CT%' and status = 'retired'`)).rows[0]!.n).toBe(9999 * 3);
      expect(stmts).toBeLessThanOrEqual(30);
      throw back;
    })).rejects.toBe(back);
  }, 120_000);

  it('[ARCH-13.6] 3만 행 — 읽기 · 비교 · 반영 시간', async () => {
    const r0 = bookRows(seed), base = r0.word.length + r0.domain.length + r0.term.length;
    const r = nextBook('다', Math.ceil((30_000 - base) / 2));
    const n = r.word.length + r.domain.length + r.term.length;
    const id = await newBatch(await writeCommonBook(t.file(), r), '2026.10');
    const t0 = Date.now();
    expect(await read(id)).toBe('ready');
    const t1 = Date.now();
    await submitApproved(id, 14, (x) => x.change === 'add');
    const t2 = Date.now();
    const logged: Array<Record<string, unknown>> = [];
    const res = await apply(id, 1, { log: createLogger({ write: (s: string) => { logged.push(JSON.parse(s) as Record<string, unknown>); return true; } }) });
    expect((await batch(id)).apply_error).toBeNull();
    expect(res).toBe('done');
    const b = await batch(id);
    // F-1249 — 반영 구간별 시간(잠금 · 재검사 · 종류별 쓰기 · 판 · 결재 · 커밋)
    const phases = logged.find((x) => x.msg === '공통표준 새 판 반영')?.phases as Record<string, number> | undefined;
    expect(Object.keys(phases ?? {})).toEqual(expect.arrayContaining(['lock', 'recheck', 'write.word', 'write.term', 'edition', 'approval', 'commit']));
    console.info(`공통표준 3만 행: ${n}행 · 읽기+비교 ${t1 - t0}ms · 반영 ${b.apply_done}건 ${Date.now() - t2}ms · 구간 ${JSON.stringify(phases)}`);
    expect(Number(b.rows_total)).toBeGreaterThanOrEqual(30_000);
    expect(t1 - t0).toBeLessThan(120_000);
    expect(Date.now() - t2).toBeLessThan(300_000);
  }, 600_000);
});
