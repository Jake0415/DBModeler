// 통합(T4) — T-P3-302 검수 기준 영향 미리보기(rules.impact): policy.rule_impacts queued 행 → 사전 · 신청 중 · 모델 · 엑셀 묶음에 두 기준을 돌린 수 → done.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { appendYdocUpdates, createDb, saveRulePolicy } from '@neodb/db';
import { defaultPolicyBody, type PolicyBody } from '@neodb/domain';
import { addEntity, createDoc, type AttrInput } from '@neodb/model-doc';
import { policyBodyHash } from '@neodb/rules';
import { RULE_IMPACT_CHANNEL as API_CHANNEL } from '../../../api/src/rules-policy/rules-policy.service.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { releaseHoldsForDoc } from '../../src/jobs/dict-batch-holds.js';
import { loadJudgeInput } from '../../src/judge/context.js';
import { createRuleImpactJob, RULE_IMPACT_CHANNEL, runRuleImpacts } from '../../src/judge/rules-impact.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let own: ReturnType<typeof createDb>;
let app: ReturnType<typeof createDb>;
let areaA = '', areaB = '';
const q = async <T = Record<string, unknown>>(text: string, v: unknown[] = []) => (await own.pool.query(text, v)).rows as T[];
const body = (f: (x: PolicyBody) => void): PolicyBody => { const x = defaultPolicyBody(); f(x); return x; };
interface Row { state: string; result: Result | null; error_code: string | null; done_at: Date | null }
interface Result {
  dict: { block: number; warn: number; pass: number; exempt: number; examples: Array<{ kind: string; id: string; name: string; abbr: string }> };
  separator: { terms: number; clashes: number; examples: Array<{ abbr: string; a: string; b: string }> } | null;
  openItems: number; attrs: { block: number; examples: string[] }; batches: number; modelInput: { block: number; warn: number; ease: number; examples: string[] } | null;
}
const log: string[] = [];
const deps = () => ({ db: app.db, log: { info: () => {}, warn: (m: string) => { log.push(m); }, error: (m: string) => { log.push(m); } } });
async function add(b: PolicyBody, o: { by?: string; baseVer?: number; age?: string } = {}): Promise<string> {
  const id = randomUUID();
  await q(`insert into policy.rule_impacts (id, base_ver, body, body_hash, created_by, created_at) values ($1, $2, $3, $4, $5, now() - $6::interval)`, [id, o.baseVer ?? 3, JSON.stringify(b), policyBodyHash(b), o.by ?? 'uda', o.age ?? '0 sec']);
  return id;
}
const row = async (id: string) => (await q<Row & Record<string, unknown>>('select state, result, error_code, done_at from policy.rule_impacts where id = $1', [id]))[0]!;
async function run(b: PolicyBody, o: { by?: string; baseVer?: number } = {}): Promise<Result> {
  const id = await add(b, o);
  await runRuleImpacts(deps());
  const r = await row(id);
  expect([r.state, r.error_code], log.join('\n')).toEqual(['done', null]);
  return r.result!;
}
async function model(area: string, system: string, ver: number, build: (d: Y.Doc) => void) {
  await q(`insert into model.model_versions (area_id, ver, state) values ($1, $2, 'edit') on conflict do nothing`, [area, ver]);
  const d = createDoc({ systemCode: system, area, ver });
  build(d);
  await appendYdocUpdates(app.db, [{ areaId: area, ver, seq: 1, update: Buffer.from(Y.encodeStateAsUpdate(d)) }]);
}
const at = (id: string, name: string, phys: string, desc = '설명이 충분히 깁니다'): AttrInput => ({ id, name, phys, type: 'V', len: 20, desc }) as AttrInput;

beforeAll(async () => {
  rpg = await startRolePg();
  own = createDb(rpg.uri('neodb_owner'), 3);
  await migrate(own.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 4);
  await q(`insert into iam.users (id, name, mail, view_scope) values ('uda', '표준', 'uda@t', null), ('unone', '범위없음', 'unone@t', 'sys')`);
  await q(`insert into iam.user_roles (user_id, role) values ('uda', 'da')`);
  await q(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T1', 1, '2026-01-01', 1, 0, 0, 0, 0, 'x')`);
  await q(`insert into dict.words (id, src, name, abbr, eng, description, chosung, status, edition_ver) values
    ('W-1', 'org', '고객', 'CUSTM', 'Customer', '고객 설명', '', 'active', null), ('W-2', 'org', '번호', 'NO', 'Number', '번호 설명', '', 'active', null),
    ('W-3', 'common', '공통단어', 'COMMN', 'Common', '공통 설명', '', 'active', 'T1'), ('W-4', 'org', '옛단어', 'OLDWD', 'Old', '옛 설명', '', 'retired', null)`);
  await q(`insert into dict.domains (id, src, name, description, chosung, data_type) values ('D-1', 'org', '번호V20', '번호', '', 'VARCHAR')`);
  await q(`insert into dict.terms (id, src, name, abbr, description, chosung, domain_id) values ('T-1', 'org', '고객번호', 'CUST_NO', '고객 번호', '', 'D-1'), ('T-2', 'org', '고객의번호', 'CUSTNO', '붙임', '', 'D-1'), ('T-3', 'org', '이름', 'NM', '이름', '', 'D-1')`);
  await q(`insert into dict.codes (id, src, name, abbr, chosung, domain_id) values ('C-1', 'org', '구분', 'SE_CD', '', 'D-1')`);
  await q(`insert into dict.code_values (code_id, value, meaning) values ('C-1', '01', '아주 긴 코드값 이름입니다')`);
  // 신청 중 — 새 단어(약어 8자) · 고객의 변경(after는 바뀌는 칸만) · 반려된 항목 · 끝난 문서는 세지 않는다
  await q(`insert into appr.documents (id, type, step, line, req, key, title, why) values ('REQ-1', 'dict', 'da', '{da,final}', 'uda', 'dict:1', 't', 'w')`);
  await q(`insert into appr.documents (id, type, step, line, req, key, title, why, done_at) values ('REQ-2', 'dict', 'done', '{da}', 'uda', 'dict:2', 't', 'w', now())`);
  const item = (doc: string, key: string, seq: number, op: string, id: string | null, name: string, abbr: string, status: string, after: object) =>
    q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status, after, reject_why) values ($1, $2, $3, 'word', $4, $5, $6, $7, $8, $9, $10, case when $9 = 'rejected' then '반려 사유' end)`, [doc, key, seq, op, id, id ? 1 : null, name, abbr, status, JSON.stringify(after)]);
  await item('REQ-1', 'a', 1, 'add', null, '신규', 'NEWWD', 'pending', { eng: 'New', description: '새 단어' });
  await item('REQ-1', 'b', 2, 'change', 'W-2', '번호', 'NO', 'pending', { abbr: 'NUMBR' });
  await item('REQ-1', 'c', 3, 'add', null, '반려', 'REJCT', 'rejected', {});
  await item('REQ-1', 'd', 4, 'change', 'W-1', '고객', 'CUSTM', 'pending', { abbr: 'CU' });
  await item('REQ-2', 'a', 1, 'add', null, '끝남', 'FINSH', 'applied', {});
  // 삭제 보관(사용 중지 + 삭제 반영) — 세지 않는다
  await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status) values ('REQ-2', 'z', 9, 'word', 'delete', 'W-4', 1, '옛단어', 'OLDWD', 'applied')`);
  areaA = await ensureArea(app.pool, { system: 'IA' });
  areaB = await ensureArea(app.pool, { system: 'IB' });
  // 영역마다 가장 새 버전 하나만 — 옛 버전(1)의 긴 물리명은 세지 않는다
  const old = { schemaVer: 1, entities: [{ id: 'old', name: '옛표', phys: 'TB_OLD', desc: '옛 테이블입니다', attrs: [{ id: 'o1', name: '옛칸', phys: 'OLDCOLUMN_NAME', type: 'V', len: 20, scale: null, pk: false, nn: false, desc: '옛 칸 설명입니다' }] }], relations: [], views: [], memos: [] };
  const [snap] = await q<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'uda', 3) returning id`, [areaA, 'b'.repeat(64), JSON.stringify(old)]);
  await q(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1`, [areaA, snap!.id]);
  await model(areaA, 'IA', 2, (d) => {
    addEntity(d, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs: [at('a1', '고객번호', 'CUSTOMER_NO'), at('a2', '이름', 'NM', '이름')] });
    addEntity(d, { id: 'r1', name: '참조', phys: 'TB_REF', desc: '', ref: { area: 'x', id: 'y' }, attrs: [at('r', '참조칸', 'REFERENCE_COLUMN')] } as never);
  });
  await model(areaB, 'IB', 1, (d) => addEntity(d, { id: 'e2', name: '주문', phys: 'TB_ORD', desc: '주문 테이블입니다', attrs: [at('b1', '주문번호', 'ORDER_NUMBER_X')] }));
  for (const [i, [status, ver]] of ([['ready', 3], ['ready', 2], ['discarded', 3], ['submitted', 3], ['reading', 3]] as const).entries())
    await q(`insert into intake.dict_batches (id, no, kind, status, by, file_name, file_key, file_sha256, file_bytes, file_type, check_ver) values ($1, $2, 'word', $3, 'uda', 'a.xlsx', 'k', $4, 1, 'xlsx', $5)`, [randomUUID(), `UP-2026-${String(i + 1).padStart(4, '0')}`, status, 'a'.repeat(64), ver]);
}, 300_000);
afterAll(async () => {
  await Promise.all([own?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

describe('[T-P3-302] 검수 기준 영향 미리보기 worker', () => {
  it('깨우기 채널 이름이 api와 같다', () => expect(RULE_IMPACT_CHANNEL).toBe(API_CHANNEL));

  it('단어 약어 상한을 줄이면 — 새로 막히는 사전 항목 · 공통 예외 · 신청 중 항목, 바뀌지 않은 것은 0 · null', async () => {
    const r = await run(body((x) => { x.fields.word.abbr.max = 4;x.fields.word.abbr.lvl = 'block'; }));
    expect(r.dict).toEqual({ block: 1, warn: 0, pass: 0, exempt: 1, examples: [{ kind: 'word', id: 'W-1', name: '고객', abbr: 'CUSTM' }] });
    // 새 단어 · 번호의 변경(NUMBR) 둘 — 고객의 변경(CU)은 통과
    expect(r.openItems).toBe(2);
    expect(r).toMatchObject({ separator: null, attrs: { block: 0, examples: [] }, batches: 2, modelInput: null });
  });

  it('구분자 — 다시 검사할 기관 용어와 약어가 같아지는 쌍', async () => {
    const r = await run(body((x) => { x.naming.sep = ''; }));
    expect(r.separator).toEqual({ terms: 1, clashes: 1, examples: [{ abbr: 'CUSTNO', a: '고객번호', b: '고객의번호' }] });
  });

  it('코드값 이름도 본다 · 막힘 → 통과', async () => {
    const tight = body((x) => { x.fields.code.valueName.max = 5; x.fields.code.valueName.lvl = 'block'; });
    expect((await run(tight)).dict.examples.map((e) => e.id)).toEqual(['C-1']);
    const saved = await app.db.transaction((tx) => saveRulePolicy(tx, { expectVer: 3, body: tight as unknown as Record<string, unknown>, changes: [{ k: 'code' }], what: '시험', why: '', by: 'uda', byName: '표준' }));
    expect(saved).toMatchObject({ ok: true, ver: 4 });
    const r = await run(defaultPolicyBody(), { baseVer: 4 });
    expect([r.dict.block, r.dict.pass, r.batches]).toEqual([0, 1, 0]);
  });

  it('저장한 판으로 모델을 판정한다 — 판정 입력의 정책이 지금 판', async () => {
    const i = await loadJudgeInput(app.db, { entities: [], relations: [] }, 'IA');
    expect([i.opts.policy.ver, i.opts.policy.fields.code.valueName.max]).toEqual([4, 5]);
  });

  it('[수정 1 · 04] 보류 해제 — 검증한 판이 지금 판과 다르면 그 행만 다시 판정하지 않고 묶음 전체를 다시 검증한다(한 번만)', async () => {
    const mk = async (ver: number) => {
      const id = randomUUID();
      const [c] = await q<{ n: number }>('select count(*)::int as n from intake.dict_batches');
      await q(`insert into intake.dict_batches (id, no, kind, status, by, file_name, file_key, file_sha256, file_bytes, file_type, check_ver, rows_total, rows_done) values ($1, $2, 'word', 'ready', 'uda', 'a.xlsx', 'k', $3, 1, 'xlsx', $4, 1, 1)`, [id, `UP-2026-${String(c!.n + 1).padStart(4, '0')}`, 'a'.repeat(64), ver]);
      await q(`insert into intake.dict_batch_rows (batch_id, n, r, st, why, name, abbr, eng, descr) values ($1, 1, 2, 'waitDiff', '대기', '보류어', 'HOLDW', 'Hold', '설명입니다')`, [id]);
      await q(`insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc) values ($1, 1, 'waitDiff', 'REQ-2')`, [id]);
      return id;
    };
    const batch = async (id: string) => (await q<{ status: string; rev: string; rows_done: number }>('select status, rev, rows_done from intake.dict_batches where id = $1', [id]))[0]!;
    const st = async (id: string) => (await q<{ st: string }>('select st from intake.dict_batch_rows where batch_id = $1', [id]))[0]!.st;
    const old = await mk(3), now = await mk(4);
    expect(await releaseHoldsForDoc(app.db, 'REQ-2')).toEqual({ batches: 1, rejudged: 1, released: 1 });
    expect([await st(now), await st(old)]).toEqual(['new', 'waitDiff']);
    expect(await batch(old)).toEqual({ status: 'reading', rev: '2', rows_done: 0 });
    const sent = () => q('select topic, payload from outbox.events where biz_key like $1', [`dictbatch:${old}:read:%`]);
    expect(await sent()).toEqual([{ topic: 'intake.read', payload: { dictBatchId: old } }]);
    await releaseHoldsForDoc(app.db, 'REQ-2');
    expect([await sent(), (await batch(old)).rev]).toEqual([[{ topic: 'intake.read', payload: { dictBatchId: old } }], '2']);
    await q("update intake.dict_batches set status = 'discarded' where id in ($1, $2)", [old, now]);
  });

  it('모델 속성 — 영역마다 가장 새 버전, 참조 테이블 제외. 예시는 요청한 사람이 볼 수 있는 영역만(수는 전체)', async () => {
    const b = body((x) => { x.model.attr!.phys.max = 8; x.model.attr!.phys.lvl = 'block'; });
    const r = await run(b);
    expect(r.attrs.block).toBe(2);
    expect([...r.attrs.examples].sort()).toEqual(['TB_CUST.CUSTOMER_NO', 'TB_ORD.ORDER_NUMBER_X']);
    expect((await run(b, { by: 'unone' })).attrs).toEqual({ block: 2, examples: [] });
  });

  it('모델 입력 규칙 — 정의 · 설명의 새 막음 · 경고 · 완화', async () => {
    const ease = await run(body((x) => { x.modelInput.defEmpty = 'warn'; }));
    expect(ease.modelInput).toEqual({ block: 0, warn: 0, ease: 1, examples: [] });
    const tight = await run(body((x) => { x.modelInput.defShort = 'block'; }));
    // 이름과 같은 설명(고객.이름)
    expect(tight.modelInput).toEqual({ block: 1, warn: 0, ease: 0, examples: ['고객.이름'] });
  });

  it('여러 행을 차례로 · 동시에 돌아도 한 번씩 · 끝난 행은 건드리지 않는다', async () => {
    const ids = await Promise.all([1, 2, 3].map((n) => add(body((x) => { x.fields.word.abbr.max = n; }))));
    const rs = await Promise.all([runRuleImpacts(deps()), runRuleImpacts(deps())]);
    expect(rs.reduce((n, r) => n + r.done, 0)).toBe(3);
    const done = await Promise.all(ids.map(row));
    expect(done.map((x) => x.state)).toEqual(['done', 'done', 'done']);
    expect(await runRuleImpacts(deps())).toEqual({ done: 0, failed: 0 });
    expect(await Promise.all(ids.map(row))).toEqual(done);
  });

  it('계산하지 못하면 failed · 오류 코드, 다음 행은 계속한다 · 오래 기다린 행은 계산하지 않고 실패로', async () => {
    const bad = await add(body(() => {}), { baseVer: 77 });
    const old = await add(body(() => {}), { age: '2 hours' });
    const good = await add(body(() => {}));
    expect(await runRuleImpacts(deps())).toEqual({ done: 1, failed: 2 });
    expect((await row(good)).state).toBe('done');
    for (const id of [bad, old]) expect(await row(id)).toMatchObject({ state: 'failed', error_code: 'SERVER_INTERNAL', result: null, done_at: expect.any(Date) });
  });

  it('작업 정의 — 이름 · 1분 안전망 · 처리기가 대기 행을 돌린다, 중단 신호면 시작하지 않는다', async () => {
    const job = createRuleImpactJob(deps);
    expect([job.name, job.cron]).toEqual(['rules.impact', '* * * * *']);
    const id = await add(body(() => {}));
    const ac = new AbortController();
    ac.abort();
    await job.handler({}, { id: 'j', name: job.name, retryCount: 0, signal: ac.signal });
    expect((await row(id)).state).toBe('queued');
    await job.handler({}, { id: 'j', name: job.name, retryCount: 0, signal: new AbortController().signal });
    expect((await row(id)).state).toBe('done');
  });
});
