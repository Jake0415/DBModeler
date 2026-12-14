import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JUDGE_RULES_VER, judgeIdKey, type Role } from '@neodb/domain';
import { splitWords } from '@neodb/rules';
import { readJudgeGens, schema, writeJudgeRows, type JudgeAttrRow } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadCommonEdition } from '../../../../packages/db/src/dict-seed.js';
import { runCommonApply } from '../../../worker/src/jobs/common-apply.js';
import { runCommonRead } from '../../../worker/src/jobs/common-read.js';
import { bookRows, seedEdition, writeCommonBook, type BookRows } from '../../../worker/test/common-book.js';
import { editionUploadLimits } from '../../src/common-editions/common-editions-files.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-602a 통합 — 공통표준 새 판 API를 실제 DB로: 올리기 → (worker) 읽기 · 비교 → 고르기 · 보완 → 신청 → 승인 → (worker) 반영 → 이전 판 보기.
 * 추적 ID: BH-std-common-014 ~ 055 · R-07 · R-11 · R-28.
 */
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, { roles: Role[]; systems?: string[]; kind?: 'out' }> = {
  tda: { roles: ['da'] }, tda2: { roles: ['da'] }, tmod: { roles: ['modeler'] }, tbiz: { roles: ['biz'] }, town: { roles: ['owner'] },
  // 외부 인력 — 조회 범위가 담당 시스템뿐
  tout: { roles: ['modeler'], systems: ['RQMS'], kind: 'out' },
};
const seed = seedEdition();
// 모델에서 쓰는 폐기 대상 · 기관과 겹치는 이름 · 바뀌는 단어
const RETIRE = seed.terms.find((x) => x.status === 'active' && !/폐기/.test(x.enactRound))!;
const CHANGE = seed.words.find((x) => x.status === 'active' && !/폐기/.test(x.enactRound))!;
const CODE = seed.codes.find((x) => x.status === 'active' && x.domainId && seed.codeValues.filter((v) => v.codeId === x.id).length >= 2)!;

function multipart(fields: Record<string, string>, file: { name: string; data: Buffer } | null): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${randomUUID()}`;
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) => Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  if (file) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

describe('통합: 공통표준 새 판(T-P3-602a)', () => {
  let pg: TestPg, api: TestApi, files: string, area = '';
  const ck: Record<string, string> = {};
  const q = async <T = J>(s: string, p: unknown[] = []) => (await pg.owner.pool.query(s, p)).rows as T[];

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, who: string, o: { body?: unknown; rev?: number | string; idem?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = { ...(o.rev !== undefined ? { 'if-match': String(o.rev) } : {}), ...(o.idem ? { 'idempotency-key': o.idem } : {}) };
    return reply(await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[who]! } }));
  }
  const reply = (res: { statusCode: number; body: string; headers: unknown; json(): unknown }): Reply => {
    let body: J;
    try { body = res.json() as J; } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  };
  async function upload(who: string, ver: string | null, data: Buffer, o: { name?: string; idem?: string } = {}): Promise<Reply> {
    const m = multipart(ver === null ? {} : { ver }, { name: o.name ?? '공통표준.xlsx', data });
    return reply(await api.app.inject({ method: 'POST', url: '/api/v1/common-batches', payload: m.payload, headers: { ...m.headers, 'idempotency-key': o.idem ?? randomUUID() }, cookies: { neodb_sid: ck[who]! } }));
  }
  /** 시드 원본에서 바꾼 새 판 — 새 단어 · 새 용어 · 단어 변경 · 용어 폐기 · 기관과 겹치는 새 단어 */
  async function book(tag: string, edit: (r: BookRows) => void = () => {}): Promise<Buffer> {
    const r = bookRows(seed);
    r.word.push(['9차(2026-05)', `새${tag}어`, `QX${tag.codePointAt(0)!.toString(36).toUpperCase()}`, 'x', '', 'N', '', '-', '-'], ['9차(2026-05)', '기관겹침', 'DIFF', 'x', '', 'N', '', '-', '-']);
    const w = r.word.find((x) => x[1] === CHANGE.name && x[2] === CHANGE.abbr)!;
    w[4] = `바뀐 설명 ${tag}`;
    const t = r.term.find((x) => x[1] === RETIRE.name)!;
    t[0] = `${String(t[0])}(폐기)`;
    edit(r);
    const f = path.join(files, `${randomUUID()}.xlsx`);
    await writeCommonBook(f, r);
    return fs.readFileSync(f);
  }
  async function ready(who: string, ver: string, tag: string, edit?: (r: BookRows) => void): Promise<J & { id: string; rev: number }> {
    const u = await upload(who, ver, await book(tag, edit));
    expect(u.status, u.raw).toBe(202);
    expect(await runCommonRead({ db: pg.db, filesDir: files }, u.body.id as string, { rev: 1 })).toBe('ready');
    const g = await req('GET', `/common-batches/${u.body.id as string}`, who);
    expect(g.status, g.raw).toBe(200);
    return g.body as J & { id: string; rev: number };
  }
  type Row = J & { key: string; name: string; change: string; kind: string; uses: number; usesPartial: boolean; picked: boolean; issues: Array<{ code: string; uses?: number }>; fields: Record<string, { before: unknown; after: unknown }>; values: J };
  const rows = async (id: string, who: string, query = '') => {
    const r = await req('GET', `/common-batches/${id}/rows?limit=1000${query}`, who);
    expect(r.status, r.raw).toBe(200);
    return r.body.items as Row[];
  };
  const doc = async (id: string, who = 'tda2') => {
    const r = await req('GET', `/approvals/${id}`, who);
    expect(r.status, r.raw).toBe(200);
    return r.body as J & { rev: number; step: string; n: number; items: J[]; common: { apply: { state: string; error: string | null } }; actions: J };
  };
  const act = async (id: string, what: string, who: string, body: unknown = {}) => req('POST', `/approvals/${id}/${what}`, who, { rev: (await doc(id)).rev, body });
  const apply = (id: string, run: number) => runCommonApply({ db: pg.db }, id, { run, lastTry: true });
  /** 보완 · 폐기 빼고 몇 건만 고른다 */
  async function pickOnly(who: string, b: { id: string; rev: number }, keys: string[]): Promise<number> {
    const off = await req('PUT', `/common-batches/${b.id}/picks`, who, { rev: b.rev, body: { picked: false, all: {} } });
    expect(off.status, off.raw).toBe(200);
    const on = await req('PUT', `/common-batches/${b.id}/picks`, who, { rev: off.body.rev as number, body: { picked: true, keys } });
    expect(on.status, on.raw).toBe(200);
    return on.body.rev as number;
  }

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-common-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    await loadCommonEdition(pg.owner.db, seed);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'RQMS']) {
      const r = await req('POST', '/systems', 'tadm', { idem: randomUUID(), body: { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems ?? []) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.kind) await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const a = await req('POST', '/systems/ERP/areas', 'tadm', { idem: randomUUID(), body: { name: '인사관리' } });
    expect(a.status, a.raw).toBe(201);
    area = a.body.id as string;
    // ERP 모델이 폐기 대상 용어를 쓴다
    const attr = { itemId: 'a1', entId: 'e1', name: RETIRE.name, phys: RETIRE.abbr, t: 'V', len: 10, scale: null, domainId: null, termId: RETIRE.id, st: 'ok', code: 'OK', reason: null, cand: null, s: 'ok', gone: false } as unknown as JudgeAttrRow;
    const gens = await readJudgeGens(pg.owner.db);
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver: 1, srcKind: 'work', srcSeq: 0, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: {} },
      { attrs: [attr], entities: [{ itemId: 'e1', systemCode: 'ERP', name: '직원', phys: 'EMP', termId: null, st: null, code: null, reason: null }] }, [{ itemId: 'a1', refKind: 'term', refKey: judgeIdKey(RETIRE.id) }], 'full'));
    await q("insert into dict.words (id, src, name, abbr, chosung) values ('W-ORG1', 'org', '기관겹침', 'ORGDUP', 'ㄱ')");
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  it('[BH-std-common-030] 올리기 — 202 · 번호 · 격리한 파일 · outbox · 감사, 형식 · 크기 · 판 오류, 같은 멱등 키에 다른 판은 409', async () => {
    const small = await book('상');
    const idem = randomUUID();
    const u = await upload('tmod', '2026.05', small, { name: '../../판.xlsx', idem });
    expect(u.status, u.raw).toBe(202);
    expect(u.body).toMatchObject({ status: 'reading', ver: '2026.05', baseVer: '2025.11', baseRound: seed.edition.round, round: null, by: 'tmod', mine: true, fileName: '판.xlsx', rev: 1, counts: null, doc: null, apply: { state: 'none', done: 0, error: null, at: null } });
    expect(u.body.no).toMatch(/^CE-\d{4}-\d{4,}$/);
    expect(u.headers.etag).toBe('1');
    const id = u.body.id as string;
    const [row] = await q<{ file_key: string }>('select file_key from intake.common_batches where id = $1', [id]);
    expect(row!.file_key).toMatch(/^uploads\/\d{4}\/\d{2}\/[0-9a-f]{64}\.xlsx$/);
    expect(fs.existsSync(path.join(files, row!.file_key))).toBe(true);
    expect(await q("select topic, payload from outbox.events where biz_key = $1", [`commonbatch:${id}:read:1`])).toEqual([{ topic: 'intake.read', payload: { commonBatchId: id, rev: 1 } }]);
    expect((await q("select act from audit.events where target like $1", [`%${u.body.no as string}%`])).map((x) => x.act)).toEqual(['공통표준 원본 올리기']);
    const again = await upload('tmod', '2026.05', small, { idem });
    expect([again.status, again.body.id]).toEqual([202, id]);
    expect((await upload('tmod', '2026.06', small, { idem })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE' });
    expect((await upload('tmod', '2025.11', small)).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'done' } });
    for (const [ver, name, data, code] of [
      ['2026.5', 'a.xlsx', small, 'VALIDATION_FORMAT'], [null, 'a.xlsx', small, 'VALIDATION_REQUIRED_INPUT'], ['2026.05', 'a.csv', small, 'VALIDATION_FILE_TYPE'], ['2026.05', 'a.xlsx', Buffer.from('hello world'), 'VALIDATION_FILE_TYPE'],
    ] as const) expect((await upload('tmod', ver, data, { name })).body.code, `${ver} ${name}`).toBe(code);
    editionUploadLimits.fileBytes = 1000;
    const big = await upload('tmod', '2026.05', small);
    editionUploadLimits.fileBytes = 20_971_520;
    expect([big.status, big.body.code]).toEqual([413, 'VALIDATION_FILE_TOO_LARGE']);
    const none = multipart({ ver: '2026.05' }, null);
    expect(reply(await api.app.inject({ method: 'POST', url: '/api/v1/common-batches', payload: none.payload, headers: { ...none.headers, 'idempotency-key': randomUUID() }, cookies: { neodb_sid: ck.tmod! } })).body.code).toBe('VALIDATION_REQUIRED_INPUT');
    // 남의 신청 전 묶음은 없는 것과 같다
    for (const url of [`/common-batches/${id}`, `/common-batches/${id}/rows`, `/common-batches/${id}/conflicts`, `/common-batches/${randomUUID()}`, '/common-batches/nope']) expect((await req('GET', url, 'tda')).status, url).toBe(404);
    expect(((await req('GET', '/common-batches', 'tda')).body.items as J[]).length).toBe(0);
    expect(((await req('GET', '/common-batches', 'tmod')).body.items as J[]).map((x) => x.id)).toEqual([id]);
    // 취소
    expect((await req('POST', `/common-batches/${id}/discard`, 'tda', { rev: 1 })).status).toBe(404);
    expect((await req('POST', `/common-batches/${id}/discard`, 'tmod')).body.code).toBe('VALIDATION_FORMAT');
    expect((await req('POST', `/common-batches/${id}/discard`, 'tmod', { rev: 9 })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { rev: 1 } });
    expect((await req('POST', `/common-batches/${id}/discard`, 'tmod', { rev: 1 })).body).toMatchObject({ status: 'discarded', rev: 2 });
    expect((await req('POST', `/common-batches/${id}/discard`, 'tmod', { rev: 2 })).body.code).toBe('CONFLICT_STATE');
    expect(((await req('GET', '/common-batches', 'tmod')).body.items as J[]).length).toBe(0);
  }, 120_000);

  it('[R-07] 역할 — 올리기 · 조회는 누구나, 고르기 · 보완 · 신청은 DA · Admin만(403). 로그인 없이는 401', async () => {
    const id = randomUUID();
    for (const who of ['tmod', 'tbiz', 'town', 'tout']) {
      for (const [m, url] of [['PUT', `/common-batches/${id}/picks`], ['PUT', `/common-batches/${id}/supplements/${CODE.id}`], ['POST', `/common-batches/${id}/submit`]] as const) {
        const r = await req(m, url, who, { rev: 1, idem: randomUUID(), body: {} });
        expect([who, url, r.status, r.body.code]).toEqual([who, url, 403, 'FORBIDDEN']);
      }
      expect((await req('GET', '/common-batches', who)).status).toBe(200);
      expect((await req('GET', `/common-editions/2025.11/items?kind=word&limit=1`, who)).status).toBe(200);
    }
    for (const who of ['tda', 'tadm']) expect((await req('PUT', `/common-batches/${id}/picks`, who, { rev: 1, body: { picked: true, all: {} } })).status).toBe(404);
    expect((await api.app.inject({ method: 'GET', url: '/api/v1/common-batches' })).statusCode).toBe(401);
  });

  it('[R-28] 비교 행 — 거르기 · 쪽 · 충돌, 모델 사용 수는 보는 사람의 범위로 센다(수 · 경고 · CSV 모두)', async () => {
    const b = await ready('tda', '2026.05', '가');
    expect(b).toMatchObject({ status: 'ready', stale: false });
    const all = await rows(b.id, 'tda');
    const by = (n: string) => all.find((x) => x.name === n)!;
    expect(by('새가어')).toMatchObject({ change: 'add', kind: 'word', picked: true, itemId: null, uses: 0 });
    expect(by('기관겹침')).toMatchObject({ change: 'add', picked: false, issues: [{ code: 'same_name', level: 'block', items: [{ id: 'W-ORG1', name: '기관겹침', abbr: 'ORGDUP', domain: null }] }] });
    expect(all.find((x) => x.key === `change:${CHANGE.id}`)).toMatchObject({ fields: { description: { before: CHANGE.description, after: '바뀐 설명 가' } } });
    expect(all.find((x) => x.key === `retire:${RETIRE.id}`)).toMatchObject({ uses: 1, usesPartial: false, missing: false, issues: [{ code: 'retired_used', level: 'warn', n: 0, uses: 1, items: [] }] });
    expect((await rows(b.id, 'tda', '&level=block')).map((x) => x.name)).toEqual(['기관겹침']);
    expect((await rows(b.id, 'tda', '&level=warn')).map((x) => x.key)).toContain(`retire:${RETIRE.id}`);
    expect((await rows(b.id, 'tda', '&change=retire&kind=term&q=' + encodeURIComponent(RETIRE.name))).map((x) => x.key)).toContain(`retire:${RETIRE.id}`);
    expect((await rows(b.id, 'tda', '&picked=false&kind=word&change=add')).map((x) => x.name)).toEqual(['기관겹침']);
    const p1 = (await req('GET', `/common-batches/${b.id}/rows?limit=2`, 'tda')).body as { items: Row[]; nextCursor: string };
    const p2 = (await req('GET', `/common-batches/${b.id}/rows?limit=2&cursor=${p1.nextCursor}`, 'tda')).body as { items: Row[] };
    expect([...p1.items, ...p2.items].map((x) => x.key)).toEqual(all.slice(0, 4).map((x) => x.key));
    for (const bad of ['limit=0', 'limit=1001', 'cursor=x', 'change=x', 'picked=1', 'level=x']) expect((await req('GET', `/common-batches/${b.id}/rows?${bad}`, 'tda')).body.code, bad).toBe('VALIDATION_FORMAT');

    // 신청하면 모두가 본다 — 담당 밖 시스템의 사용은 세지 않고, 일부만 셌다고만 알린다
    const rev = await pickOnly('tda', b, ['add:word:새가어:' + (by('새가어').abbr as string), `retire:${RETIRE.id}`, 'add:word:기관겹침:DIFF', '없는 열쇠']);
    expect((await rows(b.id, 'tda', '&picked=true')).map((x) => x.name).sort()).toEqual([RETIRE.name, '새가어'].sort());
    const s = await req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '2026.05 개정' } });
    expect(s.status, s.raw).toBe(201);
    expect(s.body).toEqual({ docId: expect.stringMatching(/^REQ-/), title: '공통표준 9차(2026.05) 반영 — 2건', n: 2 });
    const warnOf = async (who: string) => ((await req('GET', `/common-batches/${b.id}`, who)).body.counts as { warn: number }).warn;
    const out = (await rows(b.id, 'tout')).find((x) => x.key === `retire:${RETIRE.id}`)!;
    expect(out).toMatchObject({ uses: 0, usesPartial: true, issues: [] });
    expect((await rows(b.id, 'tout', '&level=warn')).map((x) => x.key)).not.toContain(`retire:${RETIRE.id}`);
    expect(await warnOf('tda2')).toBe((await warnOf('tout')) + 1);
    const csv = async (who: string) => req('GET', `/common-batches/${b.id}/conflicts`, who);
    const full = await csv('tda2');
    expect([full.status, full.headers['content-type'], String(full.headers['content-disposition'])]).toEqual([200, 'text/csv; charset=utf-8', expect.stringContaining(encodeURIComponent('충돌검토_공통표준_9차_2026.05.csv'))]);
    expect(full.raw).toContain('모델 1곳');
    const cut = (await csv('tout')).raw;
    expect(cut).toContain('기관겹침');
    expect(cut).not.toContain('모델 1곳');
    expect(cut).not.toContain(RETIRE.name);
    // 결재 문서는 볼 수 있는 사람에게만
    expect((await req('GET', `/common-batches/${b.id}`, 'tda2')).body.doc).toMatchObject({ id: s.body.docId, step: 'da', n: 2 });
    expect((await req('GET', `/common-batches/${b.id}`, 'tout')).body.doc).toBeNull();
    const w = await act(s.body.docId as string, 'withdraw', 'tda', { why: '다시' });
    expect(w.status, w.raw).toBe(200);
  }, 180_000);

  it('[BH-std-common-014] 코드값 보완 — 목록 그대로 담고, 빈 목록이면 원본에서 온 것만 남는다', async () => {
    const b = await ready('tda', '2026.05', '나');
    const url = `/common-batches/${b.id}/supplements`;
    const base = seed.codeValues.filter((v) => v.codeId === CODE.id).map((v) => ({ value: v.value, meaning: v.meaning, sort: v.sort, parentValue: v.parentValue, status: v.status }));
    const len = base[0]!.value.length, extra = { value: '9'.repeat(len), meaning: '보완 값' };
    const put = (rev: number, values: unknown, code = CODE.id, who = 'tda') => req('PUT', `${url}/${code}`, who, { rev, body: { values } });
    expect((await put(b.rev, base)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'values', detail: { problems: [expect.stringContaining('같습니다')] } });
    expect((await put(b.rev, [...base, { ...extra, value: '9'.repeat(len + 3) }])).body.code).toBe('VALIDATION_FORMAT');
    expect((await put(b.rev, [{ value: '1' }])).body.code).toBe('VALIDATION_FORMAT');
    expect((await put(b.rev, [extra], 'W-ORG1')).status).toBe(404);
    expect((await put(b.rev, [extra], CODE.id, 'tda2')).status).toBe(404);
    const before = (await rows(b.id, 'tda')).filter((x) => x.kind === 'code');
    const list = [...base.map((v, i) => (i === 0 ? { ...v, meaning: '바꾼 이름' } : v)), extra];
    const on = await put(b.rev, list);
    expect(on.status, on.raw).toBe(200);
    expect(on.body.rev).toBe(b.rev + 1);
    const row = (await rows(b.id, 'tda')).find((x) => x.key === `change:${CODE.id}`)!;
    expect(row).toMatchObject({ supplement: true, picked: true, kind: 'code', change: 'change' });
    expect((row.fields.values!.after as J[]).map((v) => [v.value, v.meaning])).toEqual(list.map((v) => [v.value, v.meaning]));
    expect(Object.keys(row.values)).not.toContain('$origin');
    expect(await req('GET', `/common-batches/${b.id}`, 'tda').then((r) => (r.body.counts as J).code)).toBe(before.some((x) => x.itemId === CODE.id) ? before.length : before.length + 1);
    const off = await put(on.body.rev as number, []);
    expect(off.status, off.raw).toBe(200);
    expect((await rows(b.id, 'tda')).filter((x) => x.kind === 'code')).toEqual(before);
    await req('POST', `/common-batches/${b.id}/discard`, 'tda', { rev: off.body.rev as number });
  }, 120_000);

  it('신청 막음 — 차수 · 빈 신청 · 사전이 바뀜(DICT_BATCH_CHANGED) · 진행 중 신청 하나 · 멱등 재생', async () => {
    const b = await ready('tda', '2026.05', '다');
    const submit = (rev: number, body: unknown, idem = randomUUID(), who = 'tda') => req('POST', `/common-batches/${b.id}/submit`, who, { rev, idem, body });
    expect((await submit(b.rev, { round: seed.edition.round, why: 'x' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'round' });
    expect((await submit(b.rev, { why: 'x' })).body.code).toBe('VALIDATION_REQUIRED_INPUT');
    expect((await submit(b.rev, { round: 9, why: ' ' })).body.code).toBe('VALIDATION_REQUIRED_INPUT');
    expect((await submit(b.rev, { round: 9, why: 'x', extra: 1 })).body.code).toBe('VALIDATION_MALFORMED');
    expect((await submit(b.rev, { round: 9, why: 'x' }, randomUUID(), 'tda2')).status).toBe(404);
    const off = await req('PUT', `/common-batches/${b.id}/picks`, 'tda', { rev: b.rev, body: { picked: false, all: {} } });
    expect((await submit(off.body.rev as number, { round: 9, why: 'x' })).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'empty' } });
    const key = (await rows(b.id, 'tda')).find((x) => x.name === '새다어')!.key;
    const on = await req('PUT', `/common-batches/${b.id}/picks`, 'tda', { rev: off.body.rev as number, body: { picked: true, keys: [key] } });
    expect(on.body.picked).toBe(1);
    const rev = on.body.rev as number;
    // 사전이 바뀌면 다시 읽어야 한다
    await q("update dict.words set description = '바뀜' where id = 'W-ORG1'");
    expect((await req('GET', `/common-batches/${b.id}`, 'tda')).body.stale).toBe(true);
    expect((await submit(rev, { round: 9, why: 'x' })).body.code).toBe('DICT_BATCH_CHANGED');
    await req('POST', `/common-batches/${b.id}/discard`, 'tda', { rev });
    // 새로 올려 신청 — 진행 중이면 올리기 · 신청이 막힌다
    const c = await ready('tda', '2026.05', '라'), d = await ready('tda2', '2026.06', '마');
    const only = async (x: { id: string; rev: number }, who: string, name: string) => pickOnly(who, x, [(await rows(x.id, who)).find((r) => r.name === name)!.key]);
    const cRev = await only(c, 'tda', '새라어'), dRev = await only(d, 'tda2', '새마어');
    const idem = randomUUID();
    const send = () => req('POST', `/common-batches/${c.id}/submit`, 'tda', { rev: cRev, idem, body: { round: 9, why: '반영' } });
    const s = await send();
    expect(s.status, s.raw).toBe(201);
    const docId = s.body.docId as string;
    expect((await send()).body).toEqual(s.body);
    expect((await q("select act from audit.events where target like $1", [`%${docId}%`])).map((x) => x.act).sort()).toEqual(['공통표준 새 판 신청', '신청']);
    expect((await upload('tmod', '2026.07', await book('바'))).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'open' } });
    expect(((await upload('tmod', '2026.07', await book('바'))).body.detail as J).docId).toBeUndefined();
    // F-1223 — 문서를 볼 수 없는 사람에게도 ‘진행 중’만 알린다(번호 없이)
    const listed = async () => ((await req('GET', '/common-batches?limit=100', 'tmod')).body.items as J[]).find((x) => x.id === c.id)!;
    expect(await listed()).toMatchObject({ open: true, doc: null });
    expect(JSON.stringify(await listed())).not.toContain(docId);
    // [F-1241 · TP3052-05] open은 신청한 묶음에만 — 묶음 행이 ready로 보이는 순간에는 결재 중 문서가 있어도 open이 함께 오지 않는다
    const st0 = (await q<{ submitted_at: Date; round: number; token: string }>('select submitted_at, round, token from intake.common_batches where id = $1', [c.id]))[0]!;
    await pg.owner.pool.query("update intake.common_batches set status = 'ready', submitted_at = null where id = $1", [c.id]);
    const one = async () => (await req('GET', `/common-batches/${c.id}`, 'tda')).body;
    expect(await one()).toMatchObject({ status: 'ready', open: false });
    await pg.owner.pool.query("update intake.common_batches set status = 'submitted', submitted_at = $2, round = $3, token = $4 where id = $1", [c.id, st0.submitted_at, st0.round, st0.token]);
    expect(await one()).toMatchObject({ status: 'submitted', open: true });
    expect((await req('GET', `/common-batches/${d.id}`, 'tda2')).body.open).toBe(false);
    const second = await req('POST', `/common-batches/${d.id}/submit`, 'tda2', { rev: dRev, idem: randomUUID(), body: { round: 10, why: '또' } });
    expect(second.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'open', docId } });
    expect((await req('POST', `/common-batches/${c.id}/discard`, 'tda', { rev: cRev + 1 })).body.code).toBe('CONFLICT_STATE');
    // 권한을 잃으면 저장된 응답도 다시 받지 못한다
    await pg.owner.pool.query("delete from iam.user_roles where user_id = 'tda'");
    const lost = await send();
    expect([lost.status, lost.body.docId]).toEqual([403, undefined]);
    await pg.owner.pool.query("insert into iam.user_roles (user_id, role) values ('tda', 'da')");
    await act(docId, 'withdraw', 'tda', { why: '시험 끝' });
    expect(await listed()).toMatchObject({ open: false });
    await req('POST', `/common-batches/${d.id}/discard`, 'tda2', { rev: dRev });
  }, 240_000);

  it('[F-1215 · T-P3-055] Admin은 자기 공통표준 신청을 회수한다 — 남의 신청 회수는 지금처럼 거절', async () => {
    const sub = async (who: string, tag: string) => {
      const b = await ready(who, '2026.05', tag);
      const rev = await pickOnly(who, b, [(await rows(b.id, who)).find((r) => r.name === `새${tag}어`)!.key]);
      const s = await req('POST', `/common-batches/${b.id}/submit`, who, { rev, idem: randomUUID(), body: { round: 9, why: '회수 시험' } });
      expect(s.status, s.raw).toBe(201);
      return { batch: b, docId: s.body.docId as string };
    };
    const other = await sub('tda', '카');
    const no = await act(other.docId, 'withdraw', 'tadm', { why: '남의 것' });
    // 가드를 지나도 전이표가 막는다 — Admin은 결재 중인 남의 문서를 볼 수 없어 없는 문서와 같은 404(APPR_HIDDEN_ERROR), 볼 수 있는 DA(tda2)는 신청자가 아니라 403
    const seen = await act(other.docId, 'withdraw', 'tda2', { why: '남의 것' });
    await act(other.docId, 'withdraw', 'tda', { why: '시험 끝' }).then((r) => expect(r.status, r.raw).toBe(200));
    expect([no.status, no.body.code], no.raw).toEqual([404, 'NOT_FOUND']);
    expect([seen.status, seen.body.code], seen.raw).toEqual([403, 'FORBIDDEN']);
    const mine = await sub('tadm', '타');
    const w = await act(mine.docId, 'withdraw', 'tadm', { why: '다시 낸다' });
    expect(w.status, w.raw).toBe(200);
    expect(w.body).toMatchObject({ step: 'withdrawn' });
  }, 240_000);

  it('[R-27] 공통 잠금 — 일반 신청으로 공통 항목을 바꾸거나 지울 수 없고, 공통 신청으로 기관 항목을 바꾸거나 공통 항목을 지울 수 없다', async () => {
    const post = (items: unknown[]) => req('POST', '/approvals', 'tmod', { idem: randomUUID(), body: { type: 'dict', basket: `b-${randomUUID()}`, title: '시험', why: '시험', items } });
    for (const op of ['change', 'retire', 'delete']) {
      const r = await post([{ key: 'k', kind: 'word', op, itemId: CHANGE.id, itemVer: CHANGE.ver, name: CHANGE.name, abbr: CHANGE.abbr, ...(op === 'change' ? { after: { description: '몰래' } } : {}) }]);
      expect([op, r.status, r.body.code]).toEqual([op, 400, 'VALIDATION_FORMAT']);
      expect(r.raw).toContain('공통 표준은 기관에서 바꿀 수 없음');
    }
    // 공통 신청의 행을 기관 항목으로 바꿔 놓아도(저장된 자료가 틀려도) 신청 검사가 막는다
    const b = await ready('tda', '2026.05', '사');
    const key = `change:${CHANGE.id}`;
    const rev = await pickOnly('tda', b, [key]);
    const submit = () => req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '반영' } });
    await q("update intake.common_batch_rows set item_id = 'W-ORG1', item_ver = 1, name = '기관겹침', abbr = 'ORGDUP', fields = '{\"description\":{\"before\":\"\",\"after\":\"x\"}}' where batch_id = $1 and key = $2", [b.id, key]);
    const org = await submit();
    expect([org.status, org.body.code]).toEqual([400, 'VALIDATION_FORMAT']);
    expect(org.raw).toContain('공통표준 신청에서는 공통 항목');
    await expect(q("update intake.common_batch_rows set change = 'delete' where batch_id = $1 and key = $2", [b.id, key])).rejects.toThrow(/common_batch_rows_list_ck/);
    await req('POST', `/common-batches/${b.id}/discard`, 'tda', { rev });
    expect(await q("select description, ver from dict.words where id = 'W-ORG1'")).toEqual([{ description: '바뀜', ver: 1 }]);
  }, 120_000);

  it('신청 검사 — 없는 분류를 가리키는 변경, 구성 단어를 함께 폐기하는 새 용어는 신청하지 못한다', async () => {
    const all = new Set(seed.words.filter((x) => x.status === 'active').map((x) => x.name));
    const w = seed.words.find((x) => x.status === 'active' && !/폐기/.test(x.enactRound) && x.id !== CHANGE.id && x.name.length >= 2 && seed.words.filter((y) => y.name === x.name).length === 1
      && splitWords(`${x.name}명`, (p) => p !== x.name && all.has(p)) === null && !seed.terms.some((y) => y.name === `${x.name}명`))!;
    const b = await ready('tda', '2026.05', '차', (r) => {
      r.word.find((x) => x[1] === CHANGE.name && x[2] === CHANGE.abbr)![6] = '없는분류';
      const row = r.word.find((x) => x[1] === w.name)!;
      row[0] = `${String(row[0])}(폐기)`;
      r.term.push(['9차(2026-05)', `${w.name}명`, '', `${w.abbr}_NM`, seed.domains.find((d) => /^명V\d+$/.test(d.name))!.name, '', '-', '', '']);
    });
    const submit = async (keys: string[], at: number) => {
      const rev = await pickOnly('tda', { id: b.id, rev: at }, keys);
      return { rev, r: await req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '반영' } }) };
    };
    const cls = await submit([`change:${CHANGE.id}`], b.rev);
    expect([cls.r.status, cls.r.body.code]).toEqual([400, 'VALIDATION_FORMAT']);
    expect(cls.r.raw).toContain('없는분류');
    const term = await submit([`add:term:${w.name}명:${w.abbr}_NM`, `retire:${w.id}`], cls.rev);
    expect([term.r.status, term.r.body.code]).toEqual([400, 'VALIDATION_FORMAT']);
    expect(term.r.raw).toContain('구성 단어');
    // 단어를 폐기하지 않으면 신청할 수 있다
    const ok = await submit([`add:term:${w.name}명:${w.abbr}_NM`], term.rev);
    expect(ok.r.status, ok.r.raw).toBe(201);
    await act(ok.r.body.docId as string, 'withdraw', 'tda', { why: '시험 끝' });
  }, 120_000);

  it('[F-1225] 신청 검사 — 바뀌지 않은 공통 용어가 쓰는 단어를 같은 묶음에서 폐기하면 신청하지 못한다(그 용어도 폐기하면 된다)', async () => {
    const [x] = await q<{ tid: string; tname: string; wid: string; wname: string }>(`select t.id as tid, t.name as tname, w.id as wid, w.name as wname
      from dict.terms t join dict.words w on w.id = any(t.word_ids)
      where t.src = 'common' and t.status = 'active' and w.src = 'common' and w.status = 'active' and t.id <> $1 and w.id <> $2
        and (select count(*) from dict.words y where y.name = w.name) = 1 and (select count(*) from dict.terms y where y.name = t.name) = 1
        and (select count(*) from dict.terms y where y.status = 'active' and y.src = 'common' and w.id = any(y.word_ids)) = 1
      order by t.id limit 1`, [RETIRE.id, CHANGE.id]);
    expect(x, '시드에 공통 용어 · 구성 단어가 있어야 한다').toBeDefined();
    const b = await ready('tda', '2026.05', '구성', (r) => {
      const row = r.word.find((y) => y[1] === x!.wname)!;
      row[0] = `${String(row[0])}(폐기)`;
      const t = r.term.find((y) => y[1] === x!.tname)!;
      t[0] = `${String(t[0])}(폐기)`;
    });
    const submit = async (keys: string[], at: number) => {
      const rev = await pickOnly('tda', { id: b.id, rev: at }, keys);
      return { rev, r: await req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '반영' } }) };
    };
    const bad = await submit([`retire:${x!.wid}`], b.rev);
    expect([bad.r.status, bad.r.body.code], bad.r.raw).toEqual([400, 'VALIDATION_FORMAT']);
    expect(bad.r.raw).toContain(`용어 '${x!.tname}'이(가) 이 단어로 구성돼 폐기할 수 없음`);
    // 그 용어도 같은 묶음에서 폐기하면 통과
    const ok = await submit([`retire:${x!.wid}`, `retire:${x!.tid}`], bad.rev);
    expect(ok.r.status, ok.r.raw).toBe(201);
    await act(ok.r.body.docId as string, 'withdraw', 'tda', { why: '시험 끝' });
  }, 120_000);

  it('신청 검사 — 다른 문서에서 승인 대기 중인 단어 · 분류 · 코드는 접수하고(checkItem과 같다), 대기 중인 도메인 · 도메인의 분류와 어디에도 없는 단어는 막는다', async () => {
    await q("insert into appr.documents (id, type, title, line, req, key, why) values ('DR-WAIT', 'dict', '대기 신청', '{da}', 'tmod', 'wait:1', '시험')");
    await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after) values ('DR-WAIT', 'w', 1, 'word', 'add', '쀍뷁', 'QPW', '{}'), ('DR-WAIT', 'c', 2, 'class', 'add', '대기분류', '', '{}'),
      ('DR-WAIT', 'd', 3, 'domain', 'add', '대기도메인', '', '{}'), ('DR-WAIT', 'k', 4, 'code', 'add', '대기코드', 'QPK', '{}')`);
    const dom = (re: RegExp) => seed.domains.find((d) => re.test(d.name))!.name, nm = dom(/^명V\d+$/), R = '9차(2026-05)';
    const b = await ready('tda', '2026.05', '파', (r) => {
      r.word.push([R, '낱말하나', 'QPA', 'x', '', 'N', '대기분류', '-', '-']);
      r.domain.push([R, '코드', '대기분류', '대기분류C1', '', 'CHAR', 1, '', '', '', '', '']);
      r.term.push([R, '쀍뷁명', '', 'QPW_NM', nm, '', '-', '', ''], [R, '쀍뷁코드', '', 'QPW_CD', dom(/^코드C2$/), '', '대기코드', '', ''], [R, '쀍뷁번호', '', 'QPW_NO', '대기도메인', '', '-', '', ''], [R, '뜗뷁명', '', 'QPX_NM', nm, '', '-', '', '']);
    });
    let rev = b.rev;
    const submit = async (keys: string[]) => {
      rev = await pickOnly('tda', { id: b.id, rev }, keys);
      return req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '반영' } });
    };
    for (const [key, text] of [['add:term:뜗뷁명:QPX_NM', '구성 단어'], ['add:term:쀍뷁번호:QPW_NO', '대기도메인'], ['add:domain:대기분류C1:', '대기분류']] as const) {
      const r = await submit([key]);
      expect([r.status, r.body.code], key).toEqual([400, 'VALIDATION_FORMAT']);
      expect(r.raw).toContain(text);
    }
    const ok = await submit(['add:word:낱말하나:QPA', 'add:term:쀍뷁명:QPW_NM', 'add:term:쀍뷁코드:QPW_CD']);
    expect(ok.status, ok.raw).toBe(201);
    await act(ok.body.docId as string, 'withdraw', 'tda', { why: '시험 끝' });
    // 회수한 문서의 항목은 대기 중이 아니다
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = 'DR-WAIT'");
    const c = await ready('tda', '2026.05', '하', (r) => { r.term.push([R, '쀍뷁명', '', 'QPW_NM', nm, '', '-', '', '']); });
    rev = await pickOnly('tda', c, ['add:term:쀍뷁명:QPW_NM']);
    expect((await req('POST', `/common-batches/${c.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '반영' } })).status).toBe(400);
    await req('POST', `/common-batches/${c.id}/discard`, 'tda', { rev });
  }, 120_000);

  it('[R-28] 충돌 상대는 사전 목록에서 이미 보이는 것과 같다 — 담당 밖 시스템 전용 도메인도 dict.view면 목록 · 상세에 그대로 나온다', async () => {
    await q("insert into dict.domains (id, src, name, abbr, chosung, data_type, length, scope, target_system) values ('D-SYS1', 'org', '전용겹침C9', '', 'ㅈ', 'CHAR', 8, 'system', 'ERP')");
    const b = await ready('tout', '2026.05', '카', (r) => { const d = r.domain[0]!; r.domain.push([...d.slice(0, 3), '전용겹침C9', '', 'CHAR', 9, ...d.slice(7)]); });
    const hit = (await rows(b.id, 'tout')).find((x) => x.name === '전용겹침C9')!;
    const found = ((await req('GET', `/dictionary/search?q=${encodeURIComponent('전용겹침C9')}&kind=domain`, 'tout')).body.items as Array<{ id: string; name: string; abbr: string }>).map((x) => ({ id: x.id, name: x.name, abbr: x.abbr, domain: null }));
    expect(found).toEqual([{ id: 'D-SYS1', name: '전용겹침C9', abbr: '', domain: null }]);
    expect(hit.issues).toEqual([{ code: 'same_name', level: 'block', n: 1, items: found }]);
    // 도메인 자체는 그대로 보이고(R-28), 조회 범위 밖 시스템 코드만 숨긴다(F-1237 · T-P4-202 — 외주 tout은 RQMS 담당)
    expect((await req('GET', '/dictionary/domain/D-SYS1', 'tout')).body).toMatchObject({ name: '전용겹침C9', scope: 'system', targetSystem: null });
    await req('POST', `/common-batches/${b.id}/discard`, 'tout', { rev: b.rev });
  }, 60_000);

  it('결재 — 최종 승인은 반영 대기만, 반영 중에는 409 applying, 실패하면 다시 승인 · 반영되면 문서가 끝나고 이전 판을 볼 수 있다', async () => {
    const b = await ready('tda', '2026.05', '아');
    const code = (await rows(b.id, 'tda')).filter((x) => x.kind === 'code').length;
    const sup = await req('PUT', `/common-batches/${b.id}/supplements/${CODE.id}`, 'tda', {
      rev: b.rev, body: { values: [...seed.codeValues.filter((v) => v.codeId === CODE.id).slice(1).map((v) => ({ value: v.value, meaning: v.meaning })), { value: '8'.repeat(seed.codeValues.find((v) => v.codeId === CODE.id)!.value.length), meaning: '새 값', status: 'retired' }] },
    });
    expect(sup.status, sup.raw).toBe(200);
    expect((sup.body.counts as { code: number }).code).toBeGreaterThanOrEqual(code);
    const all = await rows(b.id, 'tda');
    const rev = await pickOnly('tda', { id: b.id, rev: sup.body.rev as number }, [all.find((x) => x.name === '새아어')!.key, `change:${CHANGE.id}`, `retire:${RETIRE.id}`, `change:${CODE.id}`]);
    const s = await req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev, idem: randomUUID(), body: { round: 9, why: '2026.05 개정' } });
    expect(s.status, s.raw).toBe(201);
    const id = s.body.docId as string;
    const d0 = await doc(id);
    expect(d0).toMatchObject({ step: 'da', n: 4, common: { batchId: b.id, ver: '2026.05', round: 9, apply: { state: 'none' } } });
    expect(d0.items.map((x) => `${x.op as string} ${x.kind as string}`)).toEqual(['add word', 'change word', 'change code', 'retire term']);
    expect(d0.impact).toBeUndefined();
    expect(d0.items[1]!.before).toMatchObject({ name: CHANGE.name, description: CHANGE.description });
    expect((await req('GET', '/approvals?box=all', 'tda2')).body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id, common: expect.objectContaining({ no: b.no }) })]));
    // 상신자는 최종 승인할 수 없다 · 중간 승인 재검사
    const da = await act(id, 'approve', 'tda2');
    expect(da.status, da.raw).toBe(200);
    expect(da.body).toMatchObject({ step: 'final', common: { apply: { state: 'none' } } });
    expect((await act(id, 'approve', 'tda')).status).toBe(403);
    const fin = await act(id, 'approve', 'town');
    expect(fin.status, fin.raw).toBe(200);
    expect(fin.body).toMatchObject({ step: 'final', common: { apply: { state: 'queued' } }, actions: { approve: false, reject: false, rejectItems: false, withdraw: false } });
    expect(await q('select payload from outbox.events where biz_key = $1', [`commonbatch:${b.id}:apply:1`])).toEqual([{ payload: { commonBatchId: b.id, run: 1 } }]);
    expect((await q('select 1 from dict.words where name = $1', ['새아어'])).length).toBe(0);
    // 반영 중 — 어떤 처리도 409
    for (const [what, who, body] of [['approve', 'town', {}], ['reject', 'town', { why: 'x' }], ['reject-items', 'town', { why: 'x', items: [d0.items[0]!.key] }], ['withdraw', 'tda', { why: 'x' }], ['undo', 'town', undefined]] as const) {
      const r = await act(id, what, who, body);
      expect([what, r.status, (r.body.detail as J | undefined)?.reason], r.raw).toEqual([what, 409, 'applying']);
    }
    // 사전 세대와 상관없이 항목 버전이 바뀌어 있으면 반영이 실패 → 다시 승인할 수 있다
    await q('update dict.words set ver = ver + 1 where id = $1', [CHANGE.id]);
    expect(await apply(b.id, 1)).toBe('failed');
    const failed = await doc(id, 'town');
    expect(failed).toMatchObject({ step: 'final', common: { apply: { state: 'failed', error: expect.stringContaining('다른 변경') } }, actions: { approve: true, reject: true } });
    expect((await act(id, 'undo', 'town')).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { undo: 'UNDO_NONE' } });
    await q('update dict.words set ver = ver - 1 where id = $1', [CHANGE.id]);
    const re = await act(id, 'approve', 'town');
    expect(re.status, re.raw).toBe(200);
    expect(re.body).toMatchObject({ common: { apply: { state: 'queued', error: null } } });
    expect(await apply(b.id, 1)).toBe('skipped');
    expect(await apply(b.id, 2)).toBe('done');
    const done = await doc(id, 'town');
    expect(done).toMatchObject({ step: 'done', common: { apply: { state: 'done', done: 4 } } });
    expect((await act(id, 'undo', 'town')).status).toBe(409);
    expect(await q('select description from dict.words where id = $1', [CHANGE.id])).toEqual([{ description: '바뀐 설명 아' }]);
    expect(await q('select status from dict.terms where id = $1', [RETIRE.id])).toEqual([{ status: 'retired' }]);
    const values = seed.codeValues.filter((v) => v.codeId === CODE.id);
    expect(await q("select status from dict.code_values where code_id = $1 and value = $2", [CODE.id, values[0]!.value])).toEqual([{ status: 'retired' }]);
    expect(await q("select meaning, status from dict.code_values where code_id = $1 and value = $2", [CODE.id, '8'.repeat(values[0]!.value.length)])).toEqual([{ meaning: '새 값', status: 'retired' }]);

    // 이전 판 보기 · 비교
    const eds = async (who: string) => (await req('GET', '/dictionary/common-editions', who)).body.items as Array<J & { ver: string; docId: string | null }>;
    expect((await eds('tda2')).map((x) => [x.ver, x.docId])).toEqual([['2026.05', id], ['2025.11', null]]);
    expect((await eds('tout'))[0]!.docId).toBeNull();
    const enacted = (await req('GET', '/common-editions/2026.05/items?kind=word&enacted=true', 'tmod')).body as { items: J[] };
    expect(enacted.items.map((x) => x.name)).toEqual(['새아어']);
    const pageOf = async (c = '') => (await req('GET', `/common-editions/2026.05/items?kind=word&limit=3${c}`, 'tmod')).body as { items: Array<{ id: string }>; nextCursor: string };
    const p1 = await pageOf(), p2 = await pageOf(`&cursor=${p1.nextCursor}`);
    expect(new Set([...p1.items, ...p2.items].map((x) => x.id)).size).toBe(6);
    expect(((await req('GET', `/common-editions/2026.05/items?kind=term&q=${encodeURIComponent(RETIRE.name)}`, 'tmod')).body.items as J[]).map((x) => x.id)).not.toContain(RETIRE.id);
    expect(((await req('GET', `/common-editions/2026.05/items?kind=term&retired=true&q=${encodeURIComponent(RETIRE.name)}`, 'tmod')).body.items as J[]).map((x) => x.id)).toContain(RETIRE.id);
    const cmp = (query: string) => req('GET', `/common-editions/compare?${query}`, 'tmod');
    const c1 = (await cmp('from=2025.11&to=2026.05')).body as { counts: J; items: Array<{ change: string; id: string }> };
    expect(c1.counts).toEqual({ add: 1, change: 2, retire: 1 });
    expect(((await cmp('from=2025.11&to=2026.05&change=retire')).body.items as J[]).map((x) => x.id)).toEqual([RETIRE.id]);
    expect((await cmp('from=2025.11&to=2026.05&kind=code')).body.counts).toEqual({ add: 0, change: 1, retire: 0 });
    const one = (await cmp('from=2025.11&to=2026.05&limit=1')).body as { items: J[]; nextCursor: string };
    expect(((await cmp(`from=2025.11&to=2026.05&limit=3&cursor=${one.nextCursor}`)).body.items as J[]).length).toBe(3);
    expect((await cmp('from=2026.05&to=2025.11')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });
    expect((await cmp('from=2020.01&to=2025.11')).status).toBe(404);
    expect((await req('GET', '/common-editions/2020.01/items?kind=word', 'tmod')).status).toBe(404);
    for (const bad of ['', 'kind=class', 'kind=word&cursor=x', 'kind=word&enacted=yes']) expect((await req('GET', `/common-editions/2026.05/items?${bad}`, 'tmod')).body.code, bad).toBe('VALIDATION_FORMAT');
    const list = (await req('GET', '/common-batches?limit=1', 'tout')).body as { items: J[]; nextCursor: string };
    expect([list.items.length, typeof list.nextCursor]).toEqual([1, 'string']);
    expect(((await req('GET', `/common-batches?limit=50&cursor=${list.nextCursor}`, 'tout')).body.items as J[]).map((x) => x.id)).not.toContain(list.items[0]!.id);
    expect((await req('GET', '/common-batches?cursor=x', 'tout')).body.code).toBe('VALIDATION_FORMAT');
  }, 240_000);

  it('수천 건 신청 — 결재 상세는 앞 1,000건만 싣고 전체 수는 따로, 반려하면 예약이 풀리고 실행 취소로 되살아난다', async () => {
    const letter = (i: number) => String.fromCharCode(0xac00 + i * 3);
    const ab = (i: number) => String.fromCharCode(65 + Math.floor(i / 676) % 26, 65 + Math.floor(i / 26) % 26, 65 + (i % 26));
    const b = await ready('tda', '2026.06', '자', (r) => { for (let i = 0; i < 1500; i++) r.word.push(['10차(2026-06)', `대량${letter(i)}`, `QZZ${ab(i)}`, 'x', '', 'N', '', '-', '-']); });
    const off = await req('PUT', `/common-batches/${b.id}/picks`, 'tda', { rev: b.rev, body: { picked: false, all: {} } });
    const on = await req('PUT', `/common-batches/${b.id}/picks`, 'tda', { rev: off.body.rev as number, body: { picked: true, all: { change: 'add', kind: 'word' } } });
    const t0 = Date.now();
    const s = await req('POST', `/common-batches/${b.id}/submit`, 'tda', { rev: on.body.rev as number, idem: randomUUID(), body: { round: 10, why: '대량' } });
    expect(s.status, s.raw.slice(0, 500)).toBe(201);
    console.info(`공통표준 신청 ${s.body.n as number}건 ${Date.now() - t0}ms`);
    expect(s.body.n).toBeGreaterThan(1400);
    const id = s.body.docId as string;
    const d = await doc(id);
    expect([d.items.length, d.n, d.recheck]).toEqual([1000, s.body.n, undefined]);
    const reserved = async () => (await q<{ n: number }>('select count(*)::int n from dict.item_reservations where doc_id = $1', [id]))[0]!.n;
    expect(await reserved()).toBe(s.body.n);
    const rj = await act(id, 'reject', 'tda2', { why: '보완' });
    expect(rj.status, rj.raw.slice(0, 300)).toBe(200);
    expect(await reserved()).toBe(0);
    const un = await act(id, 'undo', 'tda2');
    expect(un.status, un.raw.slice(0, 300)).toBe(200);
    expect([un.body.step, await reserved()]).toEqual(['da', s.body.n]);
    // 항목별 반려 · 다시 승인 → 최종 승인까지
    const ri = await act(id, 'reject-items', 'tda2', { why: '이건 빼고', items: [d.items[0]!.key] });
    expect(ri.status, ri.raw.slice(0, 300)).toBe(200);
    const ok = await act(id, 'approve', 'tda2');
    expect(ok.status, ok.raw.slice(0, 300)).toBe(200);
    expect((await act(id, 'approve', 'town')).status).toBe(200);
    expect(await apply(b.id, 1)).toBe('done');
    expect((await q('select 1 from dict.words where name = $1', [d.items[0]!.name])).length).toBe(0);
    expect((await q<{ n: number }>("select count(*)::int n from dict.words where name like '대량%'"))[0]!.n).toBeGreaterThan(1400);
  }, 240_000);
});
