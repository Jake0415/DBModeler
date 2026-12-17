// 통합(T4) — T-P3-702 알림 만들기: outbox 행 → worker 처리기 → notify.notifications. 앱 계정(neodb_app)으로 돌린다.
// 한 번만 만들어지는지(다시 전달 · 겹친 처리), 끈 사람 · 볼 수 없는 사람을 빼는지, 끝난 작업이 같은 트랜잭션에 job.done을 쓰는지, 30일 정리.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { createDb, schema, writeOutbox, type Db } from '@neodb/db';
import { notifyOutbox, type NotifyTopic } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { ensureArea, insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { reclaimStale, runTableDefQueue } from '../../src/outputs/table-def.js';
import { dispatchOutbox, type OutboxHandlers } from '../../src/jobs/outbox.js';
import { runReadModelDef } from '../../src/intake/read-model-def.js';
import { chainHandlers, createNotifyHandlers } from '../../src/notify/handlers.js';
import { putJobDone } from '../../src/notify/job-done.js';
import { purgeNotifications } from '../../src/notify/purge.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
let ear: pg.Client;
const signals: Array<{ channel: string; payload: string }> = [];
let AREA = '';
let handlers: OutboxHandlers;

const USERS: Array<[string, string[], string[], string?]> = [
  ['tmod', ['modeler'], ['ERP']], ['tmod2', ['modeler'], ['ERP']], ['tmod9', ['modeler'], ['HR']],
  ['tda', ['da'], ['ERP']], ['tda2', ['da'], ['ERP']], ['tstop', ['da', 'modeler'], ['ERP'], 'stopped'], ['town', ['owner'], ['ERP']], ['tcc', ['biz'], ['ERP']],
];
const sql = (q: string, p: unknown[] = []) => owner.pool.query(q, p);
const notes = async (like: string) => (await app.pool.query<{ user_id: string; kind: string; title: string; body: string; href: string }>('select user_id, kind, title, body, href from notify.notifications where event_key like $1 order by kind, user_id', [like])).rows;
const who = async (like: string, kind?: string) => (await notes(like)).filter((n) => !kind || n.kind === kind).map((n) => n.user_id);
const put = (e: { bizKey: string; topic: NotifyTopic; payload: Record<string, unknown> }) => app.db.transaction((tx) => writeOutbox(tx, e));
const deliver = () => dispatchOutbox(app.pool, { handlers });
const redeliver = (k: string) => sql('update outbox.events set delivered_at = null where biz_key = $1', [k]);
const until = async (cond: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw new Error('신호가 시간 안에 오지 않았습니다'); await new Promise((r) => setTimeout(r, 30)); }
};

/** 사전 문서 하나 — 신청 이력까지 */
async function dictDoc(id: string, o: { step?: string; cc?: string[]; rev?: number } = {}): Promise<void> {
  const step = o.step ?? 'da';
  await sql(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, rev, done_at) values ($1, 'dict', $2, '{da,final}', 'tmod', $3, $4, '고객 용어', '신청', $5, case when $2 in ('da','final') then null else now() end)`, [id, step, o.cc ?? [], `dict:${id}`, o.rev ?? 1]);
  await sql(`insert into appr.doc_history (doc_id, step, act, who, why) values ($1, 'da', 'submit', 'tmod', '신청')`, [id]);
}
const apprRow = (id: string, act: string, from: string | null, to: string, rev: number) => ({ bizKey: `appr:${id}:${rev}:notify`, topic: 'appr.notify' as const, payload: { docId: id, act, from, to, rev, req: 'tmod' } });

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 6);
  await ensureArea(owner.pool, { system: 'HR' });
  AREA = await ensureArea(owner.pool, { system: 'ERP', area: '인사' });
  for (const [id, roles, systems, status] of USERS) {
    await sql('insert into iam.users (id, name, mail, status) values ($1, $2, $3, $4)', [id, `시험 ${id}`, `${id}@t`, status ?? 'active']);
    for (const r of roles) await sql('insert into iam.user_roles (user_id, role) values ($1, $2)', [id, r]);
    for (const s of systems) await sql('insert into iam.user_systems (user_id, system_code) values ($1, $2)', [id, s]);
  }
  await sql("update catalog.areas set owner = 'tmod2' where id = $1", [AREA]);
  await sql("insert into notify.notify_prefs (user_id, app_off) values ('tcc', '{cc}')");
  handlers = createNotifyHandlers({ getDb: () => app.db });
  ear = new pg.Client({ connectionString: rpg.uri('neodb_app') });
  await ear.connect();
  ear.on('notification', (m) => signals.push({ channel: m.channel, payload: m.payload ?? '' }));
  for (const c of ['neodb_notify', 'neodb_events', 'neodb_outbox_wake']) await ear.query(`listen ${c}`);
}, 300_000);
afterAll(async () => {
  await ear?.end();
  await Promise.all([owner?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

describe('[MD-27] 결재 알림(appr.notify)', () => {
  it('[MD-27] 신청 → 지금 단계 결재자(DA 둘)에게만 · 중지된 DA · 신청자 제외, 커밋되면 사람마다 신호 + 결재함 갱신 신호', async () => {
    await dictDoc('REQ-1');
    await put(apprRow('REQ-1', 'submit', null, 'da', 1));
    expect(await deliver()).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(await who('appr:REQ-1:%')).toEqual(['tda', 'tda2']);
    expect((await notes('appr:REQ-1:%'))[0]).toMatchObject({ kind: 'appr', title: 'REQ-1 사전 신청 — DA 승인 차례', body: '시험 tmod · 고객 용어', href: '/approvals?doc=REQ-1' });
    await until(() => signals.some((s) => s.channel === 'neodb_events' && s.payload.includes('REQ-1')));
    expect(signals.filter((s) => s.channel === 'neodb_notify').map((s) => (JSON.parse(s.payload) as { userId: string }).userId).sort()).toEqual(['tda', 'tda2']);
    expect(JSON.parse(signals.find((s) => s.channel === 'neodb_events')!.payload)).toEqual({ t: 'changed', what: 'approvals', id: 'REQ-1' });
  });

  it('[MD-27] 같은 행이 다시 전달되거나 처리가 겹쳐도 한 번만 만든다', async () => {
    await redeliver('appr:REQ-1:1:notify');
    expect((await deliver()).delivered).toBe(1);
    expect(await who('appr:REQ-1:%')).toEqual(['tda', 'tda2']);
    await dictDoc('REQ-2');
    const e = { id: 0, attempt: 1, ...apprRow('REQ-2', 'submit', null, 'da', 1) };
    await Promise.all([1, 2, 3].map(() => handlers['appr.notify']!(e, {})));
    expect(await who('appr:REQ-2:%')).toEqual(['tda', 'tda2']);
  });

  it('[MD-27] 앞 처리기(판정 깨우기)가 실패해 재시도돼도 알림은 이미 갔고 두 번 만들지 않는다', async () => {
    await dictDoc('REQ-3');
    await put(apprRow('REQ-3', 'submit', null, 'da', 1));
    let n = 0;
    const flaky: OutboxHandlers = { ...handlers, 'appr.notify': chainHandlers(async () => { if (++n === 1) throw new Error('판정 실패'); }, handlers['appr.notify']!) };
    expect((await dispatchOutbox(app.pool, { handlers: flaky })).retried).toBe(1);
    expect(await who('appr:REQ-3:%')).toEqual(['tda', 'tda2']);
    await sql("update outbox.events set available_at = now() where biz_key = 'appr:REQ-3:1:notify'");
    expect((await dispatchOutbox(app.pool, { handlers: flaky })).delivered).toBe(1);
    expect(await who('appr:REQ-3:%')).toEqual(['tda', 'tda2']);
  });

  it('[MD-27] 전달이 늦어 문서가 이미 끝났으면 지난 차례를 알리지 않는다', async () => {
    await dictDoc('REQ-4', { step: 'withdrawn', rev: 2 });
    await put(apprRow('REQ-4', 'submit', null, 'da', 1));
    await deliver();
    expect(await notes('appr:REQ-4:%')).toEqual([]);
  });

  it('[BH-approvals-138][MD-27] 반려 → 신청자에게 결과(사유) · 참조자에게 참조 — 참조를 끈 사람은 뺀다', async () => {
    await dictDoc('REQ-5', { step: 'rejected', cc: ['tcc', 'tmod2'], rev: 2 });
    await sql("insert into appr.doc_history (doc_id, step, act, who, why) values ('REQ-5', 'da', 'reject', 'tda', '약어 중복')");
    await put(apprRow('REQ-5', 'reject', 'da', 'rejected', 2));
    await deliver();
    const rows = await notes('appr:REQ-5:%');
    expect(rows.find((r) => r.kind === 'res')).toMatchObject({ user_id: 'tmod', title: 'REQ-5 반려됨. 보완 필요', body: '약어 중복' });
    expect(rows.filter((r) => r.kind === 'cc').map((r) => r.user_id)).toEqual(['tmod2']);
  });

  it('[ARCH-13.5] 본문 모양이 틀리면 알림 없이 재시도로 남는다(실패 목록으로 간다)', async () => {
    await put({ bizKey: 'appr:BAD:1:notify', topic: 'appr.notify', payload: { docId: 'BAD' } });
    expect((await deliver()).retried).toBe(1);
    expect((await app.pool.query("select last_error from outbox.events where biz_key = 'appr:BAD:1:notify'")).rows[0].last_error).toMatch(/본문/);
    await sql("delete from outbox.events where biz_key = 'appr:BAD:1:notify'");
  });
});

describe('[MD-43] 후보 승인 뒤 반영 — 재검토 가능(rev)', () => {
  let HR_AREA = '';
  /** 후보 하나 — 신청 항목에 잇고 발생 위치(영역)들 */
  async function cand(name: string, docId: string, itemKey: string, areas: string[]): Promise<void> {
    const r = await sql(`insert into dict.candidates (kind, name, name_key, doc_id, doc_item_key, created_by) values ('word', $1, $1, $2, $3, 'tmod') returning id`, [name, docId, itemKey]);
    for (const [i, a] of areas.entries()) {
      await sql(`insert into dict.candidate_places (cand_id, area_id, ver, ent_id, ent_name, attr_id, attr_name, by) values ($1, $2, 1, $3, '엔터티', $4, $5, 'tmod')`, [r.rows[0].id, a, `e-${name}-${i}`, `a-${name}-${i}`, name]);
    }
  }
  beforeAll(async () => {
    HR_AREA = await ensureArea(owner.pool, { system: 'HR', area: '급여' });
    // 참조자 tmod2 · tmod9는 문서를 볼 수 있다. tcc(업무 담당 — 영역 편집은 되지만 결재선 · 참조 밖, appr.viewall 없음)는 볼 수 없다(설계 §13.2 · TP4G6S9-01)
    await dictDoc('CR-1', { step: 'done', rev: 3, cc: ['tmod2', 'tmod9'] });
    await sql(`insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status, reject_why) values
      ('CR-1', 'k1', 1, 'word', 'add', '후보단어', 'CWA', '{}', 'applied', null), ('CR-1', 'k2', 2, 'word', 'add', '후보둘', 'CWB', '{}', 'applied', null),
      ('CR-1', 'k3', 3, 'word', 'add', '반려후보', 'CWC', '{}', 'rejected', '약어 중복')`);
    await sql("insert into appr.doc_history (doc_id, step, act, who, why) values ('CR-1', 'da', 'approve', 'tda', ''), ('CR-1', 'final', 'approve', 'town', '')");
    await cand('후보단어', 'CR-1', 'k1', [AREA, HR_AREA]);
    await cand('후보둘', 'CR-1', 'k2', [AREA, AREA]);
    await cand('반려후보', 'CR-1', 'k3', [AREA]);
  });

  it('[MD-43] 반영되면 후보가 나온 영역마다 그 영역을 편집할 수 있는 사람(모델러 · 업무 담당)에게 한 건 — 문서 열람권 없는 사람은 문서 번호 · 상태 없는 문구, 다른 시스템 · 중지 계정 · 반려 항목 제외, 다시 전달해도 한 번', async () => {
    await put(apprRow('CR-1', 'approve', 'final', 'done', 3));
    await deliver();
    expect(await who(`appr:CR-1:3:notify:cand:${AREA}%`, 'rev')).toEqual(['tcc', 'tmod', 'tmod2']);
    // tcc는 영역 편집 권한만 있고 CR-1을 열람할 수 없다 — 문서 번호 · 반영 상태 없는 문구(목업 model.html 2783줄 토스트 · 설계 §13.2 · TP4G6S9-01)
    const blind = (await notes(`appr:CR-1:3:notify:cand:${AREA}%`)).find((n) => n.user_id === 'tcc')!;
    expect(blind).toMatchObject({
      kind: 'rev', title: '후보였던 2건이 표준이 됐습니다. 인사 재검토 가능', body: '후보단어, 후보둘 · [표준 맞추기]에서 다시 판정하세요', href: `/standardize?area=${encodeURIComponent(AREA)}`,
    });
    for (const s of [blind.title, blind.body, blind.href]) {
      expect(s).not.toContain('CR-1');
      expect(s).not.toMatch(/반영|승인|결재/);
    }
    expect((await notes(`appr:CR-1:3:notify:cand:${AREA}%`)).find((n) => n.user_id === 'tmod2')?.title).toBe('CR-1 반영 — 후보였던 2건이 표준이 됐습니다. 인사 재검토 가능');
    expect(await who(`appr:CR-1:3:notify:cand:${HR_AREA}%`, 'rev')).toEqual(['tmod9']);
    expect((await notes(`appr:CR-1:3:notify:cand:${AREA}%`)).find((n) => n.user_id === 'tmod')).toMatchObject({
      kind: 'rev', title: 'CR-1 반영 — 후보였던 2건이 표준이 됐습니다. 인사 재검토 가능', body: '후보단어, 후보둘 · [표준 맞추기]에서 다시 판정하세요', href: `/standardize?area=${encodeURIComponent(AREA)}`,
    });
    expect((await notes(`appr:CR-1:3:notify:cand:${HR_AREA}%`))[0]).toMatchObject({ title: 'CR-1 반영 — 후보였던 1건이 표준이 됐습니다. 급여 재검토 가능', body: '후보단어 · [표준 맞추기]에서 다시 판정하세요' });
    // 신청자 결과 알림(res)은 그대로
    expect(await who('appr:CR-1:3:notify%', 'res')).toEqual(['tmod']);
    await redeliver('appr:CR-1:3:notify');
    await deliver();
    expect(await who('appr:CR-1:%', 'rev')).toEqual(['tcc', 'tmod', 'tmod2', 'tmod9']);
  });

  it('[MD-43] 반영 전(다음 차례) · 후보 없는 문서 · 지운 영역은 재검토 알림 없음', async () => {
    await dictDoc('CR-2', { step: 'final', rev: 2 });
    await sql("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status) values ('CR-2', 'k1', 1, 'word', 'add', '대기후보', 'CWD', '{}', 'pending')");
    await sql("insert into appr.doc_history (doc_id, step, act, who, why) values ('CR-2', 'da', 'approve', 'tda', '')");
    await cand('대기후보', 'CR-2', 'k1', [AREA]);
    await put(apprRow('CR-2', 'approve', 'da', 'final', 2));
    await deliver();
    expect(await who('appr:CR-2:%', 'rev')).toEqual([]);
    // 지운 영역에서만 나온 후보
    const gone = await ensureArea(owner.pool, { system: 'ERP', area: '지운영역' });
    await sql("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [gone]);
    await dictDoc('CR-3', { step: 'done', rev: 3 });
    await sql("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status) values ('CR-3', 'k1', 1, 'word', 'add', '지운후보', 'CWE', '{}', 'applied')");
    await sql("insert into appr.doc_history (doc_id, step, act, who, why) values ('CR-3', 'da', 'approve', 'tda', ''), ('CR-3', 'final', 'approve', 'town', '')");
    await cand('지운후보', 'CR-3', 'k1', [gone]);
    await put(apprRow('CR-3', 'approve', 'final', 'done', 3));
    expect((await deliver()).failed).toBe(0);
    expect(await who('appr:CR-3:%', 'rev')).toEqual([]);
  });

  it('[MD-43] 사용 중지(off) 영역은 재검토 알림 없음 — 같은 문서의 살아 있는 영역에는 간다(TP4G6S9-02)', async () => {
    const off = await ensureArea(owner.pool, { system: 'ERP', area: '중지영역' });
    await sql('update catalog.areas set off = true, off_at = now() where id = $1', [off]);
    await dictDoc('CR-4', { step: 'done', rev: 3 });
    await sql("insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after, status) values ('CR-4', 'k1', 1, 'word', 'add', '중지후보', 'CWF', '{}', 'applied')");
    await sql("insert into appr.doc_history (doc_id, step, act, who, why) values ('CR-4', 'da', 'approve', 'tda', ''), ('CR-4', 'final', 'approve', 'town', '')");
    await cand('중지후보', 'CR-4', 'k1', [off, AREA]);
    await put(apprRow('CR-4', 'approve', 'final', 'done', 3));
    expect((await deliver()).failed).toBe(0);
    expect(await who(`appr:CR-4:3:notify:cand:${off}%`, 'rev')).toEqual([]);
    expect(await who(`appr:CR-4:3:notify:cand:${AREA}%`, 'rev')).toEqual(['tcc', 'tmod', 'tmod2']);
  });
});

describe('[MD-27] 모델 · 작업 알림', () => {
  const work = (rev: number, st: 'doing' | 'done', cause: 'set' | 'touch') => notifyOutbox('model.work', { areaId: AREA, ver: 1, rev, st, by: 'tmod', cause });
  it('[BH-model-531][MD-27] 작업 완료 표시 → 그 시스템 DA + 영역 담당(본인 · 중지 제외)에게 참조', async () => {
    await put(work(1, 'done', 'set') as never);
    await deliver();
    expect(await who(`work:${AREA}:1:1#%`, 'cc')).toEqual(['tda', 'tda2', 'tmod2']);
    expect((await notes(`work:${AREA}:1:1#%`))[0]).toMatchObject({ title: '인사 v1 작업 완료 — 확정 신청 전', body: '시험 tmod' });
  });

  it('[MD-27] 작업 중으로 풀기 · 저장 때 자동 기록은 알림 없이 화면 갱신 신호만', async () => {
    signals.length = 0;
    await put(work(2, 'doing', 'set') as never);
    await put(work(3, 'doing', 'touch') as never);
    await deliver();
    expect([...(await notes(`work:${AREA}:1:2#%`)), ...(await notes(`work:${AREA}:1:3#%`))]).toEqual([]);
    await until(() => signals.some((s) => s.channel === 'neodb_events'));
    expect(JSON.parse(signals.find((s) => s.channel === 'neodb_events')!.payload)).toEqual({ t: 'changed', what: 'work', id: AREA });
  });

  const restore = (id: string, editors: string[]) => notifyOutbox('model.restore_all', { areaId: AREA, ver: 1, changeBatchId: id, by: 'tmod', label: '어제 저녁', applied: 7, editors });
  it('[BH-model-522][MD-27] 전체 되돌리기 → 그때 접속 중이던 사람 가운데 편집할 수 있는 사람만(본인 · 조회만 하는 사람 · 접속하지 않은 모델러 제외)', async () => {
    await put(restore('b-1', ['tmod', 'tcc', 'tmod9', 'town']) as never);
    await deliver();
    expect(await who('restore-all:b-1#%')).toEqual(['tcc']);
    await put(restore('b-2', []) as never);
    await deliver();
    expect(await who('restore-all:b-2#%')).toEqual([]);
  });

  it('[MD-27][ARCH-13.2] 없는 영역 · 지운 영역이면 아무에게도 만들지 않고 전달로 끝낸다', async () => {
    await put(notifyOutbox('model.work', { areaId: randomUUID(), ver: 1, rev: 1, st: 'done', by: 'tmod', cause: 'set' }) as never);
    await sql("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [AREA]);
    try {
      await put(work(9, 'done', 'set') as never);
      await put(restore('b-3', ['tmod2']) as never);
      expect(await deliver()).toEqual({ delivered: 3, retried: 0, failed: 0 });
      expect([...(await notes(`work:${AREA}:1:9#%`)), ...(await notes('restore-all:b-3#%'))]).toEqual([]);
    } finally { await sql('update catalog.areas set deleted_at = null, purge_at = null, off = false, off_at = null, off_by = null where id = $1', [AREA]); }
  });

  it('[MD-27] 긴 작업 — 끝남 · 실패를 시킨 사람에게만', async () => {
    await put(notifyOutbox('job.done', { job: 'export', id: 'x1', by: 'tmod', ok: true, name: '정의서.xlsx', run: 1 }) as never);
    await put(notifyOutbox('job.done', { job: 'export', id: 'x2', by: 'tstop', ok: false, name: '정의서.xlsx', run: 1, error: '만들지 못했습니다' }) as never);
    await deliver();
    expect(await notes('job:export:%')).toEqual([{ user_id: 'tmod', kind: 'job', title: '산출물 만들기 완료 — 정의서.xlsx', body: '', href: '/outputs' }]);
  });

  it('[MD-27] 엑셀 정의서 읽기 실패 — 묶음 failed와 같은 트랜잭션에 job.done(실패 · 사유) + 깨우기, 다시 돌려도 한 번', async () => {
    signals.length = 0;
    const id = randomUUID();
    await app.db.insert(schema.intakeBatches).values({
      id, kind: 'model_def', systemCode: 'ERP', target: 'new_area', areaName: '새 영역', status: 'reading', by: 'tmod', fileName: '정의서.xlsx', fileKey: 'no/such.xlsx', fileSha256: 'a'.repeat(64), fileBytes: 1, basis: {}, choices: {},
    } as never);
    const deps = { db: app.db, filesDir: tmpdir() };
    expect(await runReadModelDef(deps, id)).toBe('failed');
    expect(await runReadModelDef(deps, id)).toBe('skipped');
    const ob = (await app.pool.query('select topic, payload from outbox.events where biz_key = $1', [`job:model_def:${id}:1`])).rows;
    expect(ob).toEqual([{ topic: 'job.done', payload: expect.objectContaining({ job: 'model_def', id, by: 'tmod', ok: false, name: '정의서.xlsx', run: 1, error: expect.stringMatching(/.+/) }) }]);
    await until(() => signals.some((s) => s.channel === 'neodb_outbox_wake'));
    await deliver();
    expect((await notes(`job:model_def:${id}%`))[0]).toMatchObject({ user_id: 'tmod', title: '엑셀 정의서 읽기 실패 — 정의서.xlsx', href: '/import-excel' });
  });

  it('[MD-27] 산출물 — 다 만든 것 · 실패 · 회수(worker가 죽음) 모두 상태와 같은 트랜잭션에 job.done을 한 번씩', async () => {
    const snap = await insertSnapshot(app.pool, { areaId: AREA });
    const add = async (name: string, rulesVer: number, status = 'queued') => (await app.pool.query<{ id: string }>(`insert into outputs.exports (kind, system_code, area_id, ver, basis_kind, snapshot_id, snapshot_hash, dbms, type_rules_ver, naming_template_id, naming_template_ver, renderer_ver, file_name, by, status, format)
      values ('table_def', 'ERP', $1, 1, 'confirmed', $2, $3, 'Oracle', $4, 'default', 1, 1, $5, 'tmod', $6, 'xlsx') returning id`, [AREA, snap.id, snap.hash, rulesVer, name, status])).rows[0]!.id;
    const deps = { db: app.db, filesDir: mkdtempSync(join(tmpdir(), 'neodb-notify-')) };
    const ok = await add('성공.xlsx', 1), bad = await add('실패.xlsx', 99);
    expect(await runTableDefQueue(deps)).toEqual({ done: 1, failed: 1, stale: 0 });
    const dead = await add('죽음.xlsx', 1);
    await app.pool.query("update outputs.exports set status = 'running' where id = $1", [dead]);
    expect(await reclaimStale(deps)).toBe(1);
    expect(await reclaimStale(deps)).toBe(0);
    const ob = (await app.pool.query<{ payload: Record<string, unknown> }>("select payload from outbox.events where biz_key like 'job:export:%' and payload->>'id' = any($1)", [[ok, bad, dead]])).rows.map((r) => r.payload);
    expect(Object.fromEntries(ob.map((p) => [p.name, [p.ok, p.by, p.run]]))).toEqual({ '성공.xlsx': [true, 'tmod', 1], '실패.xlsx': [false, 'tmod', 1], '죽음.xlsx': [false, 'tmod', 1] });
    // 내부 오류 글(타입 규칙 판 등)을 알림에 그대로 싣지 않는다
    expect(ob.find((p) => p.name === '실패.xlsx')!.error).toBe('산출물을 만들지 못했습니다. 산출물 화면에서 다시 만드세요');
    await deliver();
    for (const id of [ok, bad, dead]) expect(await who(`job:export:${id}:%`)).toEqual(['tmod']);
  });

  it('[MD-27][ARCH-13.5] 본문이 틀린 job.done(숫자 자리에 문자열 · 빈 파일 이름)은 쓸 때 던진다 — 같은 트랜잭션의 다른 쓰기도 되돌아간다', async () => {
    const id = randomUUID();
    const good = { job: 'model_def', id, by: 'tmod', ok: true, name: 'a.xlsx', run: 1 } as const;
    for (const bad of [{ ...good, run: '2' }, { ...good, name: '' }, { ...good, counts: { new: '1' } }]) {
      await expect(app.db.transaction(async (tx) => {
        await writeOutbox(tx, { bizKey: `t:${id}`, topic: 'model.work', payload: {} });
        await putJobDone(tx, bad as never);
      })).rejects.toThrow('job.done');
    }
    expect((await app.pool.query('select 1 from outbox.events where biz_key like $1', [`%${id}%`])).rowCount).toBe(0);
  });
});

describe('[MD-27] 보관 정리', () => {
  it('[MD-27] 30일이 지난 알림만 지운다 — 안 읽은 것도, 그 안의 것은 남긴다', async () => {
    const add = (k: string, days: number) => sql(`insert into notify.notifications (user_id, kind, event_key, title, href, target_kind, created_at) values ('tmod', 'sys', $1, '공지', '/', 'org', now() - make_interval(days => $2))`, [k, days]);
    await add('old:1', 31); await add('old:2', 400); await add('old:3', 29);
    const before = Number((await sql('select count(*)::int n from notify.notifications')).rows[0].n);
    expect(await purgeNotifications(app.db)).toBe(2);
    expect((await notes('old:%')).length).toBe(1);
    expect(Number((await sql('select count(*)::int n from notify.notifications')).rows[0].n)).toBe(before - 2);
    expect(await purgeNotifications(app.db)).toBe(0);
  });
});
