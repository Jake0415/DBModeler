import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JUDGE_RULES_VER, judgeIdKey, judgeNameKey, type Role } from '@neodb/domain';
import { readJudgeGens, schema, writeJudgeRows, type JudgeAttrRow, type JudgeEntityRow } from '@neodb/db';
// 운영 시드(기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 판) — catalog.test와 같은 방식(packages 수정 금지)
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadRulesCtx } from '../../src/approvals/approvals.sql.js';
import { docImpact, impactTotals, type ImpactItem } from '../../src/approvals/doc-impact.js';
import { defaultCheckPolicy } from '@neodb/domain';
import type { ModelCheckModel } from '@neodb/rules';
// worker의 실제 판정 계산(stdJudge → 투영 행 · 역참조 · 건수) — 역참조를 손으로 심지 않고 그 결과를 저장한다(TPG6F11-02)
import { computeJudge } from '../../../worker/src/judge/build.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-G6F11 사전 항목 사용처(usages) 통합 시험 — 실제 DB의 판정 투영(model.attr_idx · entity_idx · judge_refs)에서 읽는다.
 * 투영 행은 502 worker 대신 judge-store writeJudgeRows로 준비한다(std-align.test와 같은 방식).
 * 추적 ID: BH-dictionary-075 · 076 · 097 · 215 · 216 · MD-11(API 쪽 — 화면은 G6F03).
 */
interface MkUser { roles: Role[]; systems: string[]; kind?: 'out' }
const ACCOUNTS: Record<string, MkUser> = {
  tda: { roles: ['da'], systems: ['ERP'] }, // 담당 시스템 ERP의 DA — ERP 모델 문서의 결재선
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tviewx: { roles: [], systems: ['RQMS'], kind: 'out' },
  // 시스템 열람만 있는 계정(신청자 · 결재선 아님) — 결재 중 사본은 보지 못한다(§13.2)
  tviewe: { roles: [], systems: ['ERP'], kind: 'out' },
};
type Usage = { kind: string; systemCode: string; areaId: string; areaName: string; ver: number; state: string; entityId: string; entityName: string; itemId: string; name: string; phys: string; docId?: string | null };
type Detail = { usages: Usage[]; usageSplit?: { work: number; review: number; confirmed: number }; relations: { terms: { items: Array<{ id: string; name: string }>; total: number } } };

describe('통합: 사전 항목 사용처(T-P2-G6F11)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let aErp = '', aRq = '', aGone = '';

  async function req(method: 'GET' | 'POST', url: string, who: string, body?: unknown): Promise<Reply> {
    const headers: Record<string, string> = method === 'POST' ? { 'idempotency-key': `k-${randomUUID()}` } : {};
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(body !== undefined ? { payload: body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let b: Record<string, unknown> = {};
    try { b = res.json(); } catch { b = { raw: res.body }; }
    return { status: res.statusCode, body: b, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const detail = async (who: string, kind: string, id: string): Promise<Detail> => {
    const r = await req('GET', `/dictionary/${kind}/${id}`, who);
    expect(r.status, r.raw).toBe(200);
    return r.body as unknown as Detail;
  };

  /** 투영 준비 — 엔터티 e1(고객 · TB_CUST) 아래 속성 a1(고객번호 · 용어 T-1) · a2(주문번호 · 용어 없음, 단어 번호만) */
  async function project(area: string, systemCode: string, ver = 1, o: { useTerm?: boolean; entTerm?: string | null } = {}) {
    const gens = await readJudgeGens(pg.owner.db);
    const at = (itemId: string, name: string, phys: string, termId: string | null): JudgeAttrRow =>
      ({ itemId, entId: 'e1', name, phys, t: 'V', len: 10, scale: null, domainId: termId ? 'D-1' : null, termId, st: termId ? 'ok' : 'comb', code: termId ? 'OK' : 'T-COMB', reason: null, cand: null, s: termId ? 'ok' : 'comb', gone: false, xt: null });
    const entTerm = o.entTerm === undefined ? 'ET-1' : o.entTerm;
    const entities: JudgeEntityRow[] = [{ itemId: 'e1', systemCode, name: '고객기본', phys: 'CUST_M', termId: entTerm, st: null, code: null, reason: null }];
    const useTerm = o.useTerm ?? true;
    const attrs = [...(useTerm ? [at('a1', '고객번호', 'CUST_NO', 'T-1')] : []), at('a2', '주문번호', 'ORD_NO', null)];
    const refs = [
      ...(useTerm ? [
        { itemId: 'a1', refKind: 'term' as const, refKey: judgeNameKey('고객번호') }, { itemId: 'a1', refKind: 'term' as const, refKey: judgeIdKey('T-1') },
        { itemId: 'a1', refKind: 'word' as const, refKey: judgeIdKey('W-1') }, { itemId: 'a1', refKind: 'word' as const, refKey: judgeIdKey('W-2') },
        { itemId: 'a1', refKind: 'domain' as const, refKey: judgeIdKey('D-1') },
      ] : []),
      { itemId: 'a2', refKind: 'word' as const, refKey: judgeIdKey('W-2') },
      ...(entTerm ? [{ itemId: 'e1', refKind: 'entity_term' as const, refKey: judgeIdKey(entTerm) }] : []),
    ];
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver, srcKind: 'work', srcSeq: 0, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: {} }, { attrs, entities }, refs, 'full'));
  }

  /**
   * 버전 상태를 손으로 바꾼 뒤 투영 머리의 원본을 그 버전의 유효 원본으로 맞춘다(worker가 다시 지은 것과 같은 상태 — 결재 중 · 확정본 = 그 사본 해시).
   * TPG6F16-01부터 사용 건수는 머리 원본이 버전의 유효 원본과 같을 때만 센다 — 시험 준비도 실제 경로와 같은 짝을 맞춘다.
   */
  async function syncHead(area: string, ver: number) {
    await pg.owner.pool.query(
      `update model.judge_heads h set src_kind = case when mv.state = 'edit' then 'work' else 'snap' end,
         src_seq = case when mv.state = 'edit' then 0 else null end, snap_hash = case when mv.state = 'edit' then null else s.hash end
       from model.model_versions mv left join model.snapshots s on s.id = mv.snapshot_id
       where mv.area_id = h.area_id and mv.ver = h.ver and h.area_id = $1 and h.ver = $2`, [area, ver]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', 'tadm', { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.kind) await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const mk = async (name: string, code: string) => {
      const r = await req('POST', `/systems/${code}/areas`, 'tadm', { name });
      expect(r.status, r.raw).toBe(201);
      return r.body.id as string;
    };
    aErp = await mk('인사관리', 'ERP');
    aRq = await mk('요구사항', 'RQMS');
    aGone = await mk('지운영역', 'ERP');
    const W = (id: string, name: string, abbr: string) => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '' } as never);
    await W('W-1', '고객', 'CUST');
    await W('W-2', '번호', 'NO');
    await W('W-9', '안씀', 'NUSE');
    await pg.owner.db.insert(schema.domains).values({ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'VARCHAR', length: 20 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-1', src: 'org', name: '고객번호', abbr: 'CUST_NO', chosung: '', domainId: 'D-1', wordIds: ['W-1', 'W-2'] } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-9', src: 'org', name: '안씀번호', abbr: 'NUSE_NO', chosung: '', domainId: 'D-1', wordIds: ['W-9', 'W-2'] } as never);
    await pg.owner.db.insert(schema.entityTerms).values({ id: 'ET-1', src: 'org', name: '고객기본', abbr: 'CUST_M', chosung: '' } as never);
    await project(aErp, 'ERP');
    await project(aRq, 'RQMS');
    await project(aGone, 'ERP');
    await pg.owner.db.update(schema.areas).set({ deletedAt: new Date(), deletedBy: 'tadm', purgeAt: new Date(Date.now() + 30 * 86_400_000), off: true, offAt: new Date(), offBy: 'tadm' }).where(eq(schema.areas.id, aGone));
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-dictionary-097][BH-dictionary-215] 용어 상세 usages — 그 용어를 쓰는 모델 속성(위치 · 컬럼)을 판정 투영에서 채운다(지운 영역 제외)', async () => {
    const d = await detail('tda', 'term', 'T-1');
    expect(d.usages.map((u) => [u.systemCode, u.areaName, u.entityName, u.name, u.phys]).sort()).toEqual([
      ['ERP', '인사관리', '고객기본', '고객번호', 'CUST_NO'],
      ['RQMS', '요구사항', '고객기본', '고객번호', 'CUST_NO'],
    ]);
    expect(d.usages[0]).toMatchObject({ kind: 'attr', areaId: expect.any(String), ver: 1, state: 'edit', entityId: 'e1', itemId: 'a1' });
    expect(d.usages.some((u) => u.areaId === aGone), '지운 영역은 사용처가 아님').toBe(false);
  });

  it('[BH-dictionary-216] 모델에서 쓰지 않는 용어 · 단어는 usages = [](안 씀)', async () => {
    expect((await detail('tda', 'term', 'T-9')).usages).toEqual([]);
    expect((await detail('tda', 'word', 'W-9')).usages).toEqual([]);
  });

  it('[F-802][T-P3-008] 상세 usageSplit — 작업본 = 사용 컬럼 수(영역마다 한 곳이 아니라 컬럼마다) · 결재 중 · 확정본 버전 수, 조회 범위 밖은 세지 않는다', async () => {
    expect((await detail('tda', 'term', 'T-1')).usageSplit).toEqual({ work: 2, review: 0, confirmed: 0 });
    expect((await detail('tmod', 'term', 'T-1')).usageSplit).toEqual({ work: 1, review: 0, confirmed: 0 });
    expect((await detail('tda', 'term', 'T-9')).usageSplit).toEqual({ work: 0, review: 0, confirmed: 0 });
    expect((await detail('tda', 'entity-term', 'ET-1')).usageSplit).toEqual({ work: 2, review: 0, confirmed: 0 });
  });

  it('[F-305][T-P3-008] 검색 st=unused(안 씀) — 볼 수 있는 모델에서 쓰는 용어(id · 이름 키)는 빠지고 안 쓰는 용어만', async () => {
    const r = await req('GET', '/dictionary/search?st=unused&kind=term', 'tda');
    expect(r.status, r.raw).toBe(200);
    const got = (r.body as { items: Array<{ id: string }> }).items.map((x) => x.id);
    expect(got).toContain('T-9');
    expect(got).not.toContain('T-1');
  });

  it('[BH-dictionary-075][BH-dictionary-076] 범위 밖 시스템의 사용처는 숨긴다(존재 누설 없음) — 담당 시스템만 보는 계정은 자기 시스템 행만, 건수도 그만큼', async () => {
    const mod = await detail('tmod', 'term', 'T-1');
    expect(mod.usages.map((u) => u.systemCode)).toEqual(['ERP']);
    const vx = await detail('tviewx', 'term', 'T-1');
    expect(vx.usages.map((u) => u.systemCode)).toEqual(['RQMS']);
    expect(JSON.stringify(vx.usages)).not.toContain('인사관리');
    expect(JSON.stringify(mod.usages)).not.toContain(aRq);
  });

  it('[MD-11] 단어 상세 — 연관에 ‘이 단어를 쓰는 용어’(relations.terms) · usages = 그 단어가 든 이름의 모델 속성', async () => {
    const d = await detail('tda', 'word', 'W-2');
    expect(d.relations.terms.items.map((t) => t.name).sort()).toEqual(['고객번호', '안씀번호']);
    expect(d.relations.terms.total).toBe(2);
    expect(d.usages.map((u) => `${u.systemCode}:${u.name}`).sort()).toEqual(['ERP:고객번호', 'ERP:주문번호', 'RQMS:고객번호', 'RQMS:주문번호']);
    const w1 = await detail('tda', 'word', 'W-1');
    expect(w1.usages.map((u) => u.name)).toEqual(['고객번호', '고객번호']);
  });

  it('[BH-dictionary-215] 도메인 · 엔터티 용어 사용처 — 도메인은 속성, 엔터티 용어는 엔터티 행(kind entity)', async () => {
    expect((await detail('tda', 'domain', 'D-1')).usages.map((u) => u.itemId)).toEqual(['a1', 'a1']);
    const e = await detail('tda', 'entity-term', 'ET-1');
    expect(e.usages.map((u) => [u.kind, u.systemCode, u.name, u.phys]).sort()).toEqual([['entity', 'ERP', '고객기본', 'CUST_M'], ['entity', 'RQMS', '고객기본', 'CUST_M']]);
  });

  it('[BH-approvals-053][BH-approvals-087][BH-approvals-088] 결재 문서 영향 자료(docImpact) — 사용처 수는 실행자가 볼 수 있는 시스템만 · 기대는 항목은 사전에서 · 주의 문구', async () => {
    const { ctx, users } = await loadRulesCtx(pg.db);
    const items: ImpactItem[] = [
      { key: 'c', kind: 'word', op: 'change', itemId: 'W-2', name: '번호', abbr: 'NO', before: { name: '번호', abbr: 'NO' }, after: { abbr: 'NUM' }, status: 'pending' },
      { key: 'x', kind: 'term', op: 'delete', itemId: 'T-1', name: '고객번호', abbr: 'CUST_NO', before: null, after: null, status: 'pending' },
      { key: 'n', kind: 'word', op: 'add', itemId: null, name: '새말', abbr: 'NEWW', before: null, after: null, status: 'pending' },
      { key: 'd', kind: 'domain', op: 'retire', itemId: 'D-1', name: '번호V20', abbr: '', before: null, after: null, status: 'pending' },
    ];
    const da = await docImpact(pg.db, ctx, users.get('tda')!, items);
    expect(da).toEqual([
      { key: 'c', isNew: false, use: 4, deps: ['고객번호', '안씀번호'], warn: ['이름·약어·규격이 바뀜 — 사용처 다시 판정 필요'] },
      { key: 'x', isNew: false, use: 2, deps: [], warn: ['삭제되면 작업본 2곳 · 결재 중 0건 · 확정본 0버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)'] },
      { key: 'n', isNew: true, use: 0, deps: [], warn: [] },
      { key: 'd', isNew: false, use: 2, deps: ['고객번호', '안씀번호'], warn: ['사용 중지 대상인데 아직 쓰는 곳이 있음'] },
    ]);
    expect(impactTotals(da)).toEqual({ use: 8, deps: 4, warn: 3 });
    // 담당 시스템만 보는 계정 — 범위 밖(RQMS) 사용처는 건수에도 세지 않는다
    const mod = await docImpact(pg.db, ctx, users.get('tmod')!, items);
    expect(mod.map((x) => x.use)).toEqual([2, 1, 0, 1]);
    expect(mod[1]!.warn[0]).toContain('작업본 1곳');
  });

  it('[BH-dictionary-097] 영역마다 가장 새 버전의 투영만 센다 — 새 버전에서 용어를 안 쓰면 그 영역은 사용처에서 빠진다', async () => {
    // v1 확정(확정 버전은 사본이 있어야 한다 — model_versions_snapshot_ck) → v2 작업 중
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tadm', 1) returning id`, [aRq, 'a'.repeat(64)])).rows[0]!.id;
    await pg.owner.pool.query(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1`, [aRq, snap]);
    await syncHead(aRq, 1);
    await pg.owner.pool.query(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)`, [aRq]);
    await project(aRq, 'RQMS', 2, { useTerm: false });
    const d = await detail('tda', 'term', 'T-1');
    expect(d.usages.map((u) => u.systemCode)).toEqual(['ERP']);
    expect((await detail('tda', 'word', 'W-2')).usages.filter((u) => u.systemCode === 'RQMS').map((u) => [u.ver, u.name])).toEqual([[2, '주문번호']]);
    // [F-802] 나눔은 볼 수 있는 버전 전부 — RQMS v1 확정본은 남고 v2 작업본에서는 빠짐
    expect(d.usageSplit).toEqual({ work: 1, review: 0, confirmed: 1 });
  });

  /** 영역의 v(ver)를 결재 중으로 — 제출 사본 + 진행 중 모델 결재 문서(신청자 tmod · 결재선 da → final) */
  async function toReview(area: string, ver: number, docId: string) {
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, $2, $3, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, ver, docId.slice(-1).repeat(64).replace(/[^0-9a-f]/g, 'c')])).rows[0]!.id;
    const hash = (await pg.owner.pool.query<{ hash: string }>('select hash from model.snapshots where id = $1', [snap])).rows[0]!.hash;
    await pg.owner.pool.query(`update model.model_versions set state = 'review', snapshot_id = $3 where area_id = $1 and ver = $2`, [area, ver, snap]);
    await syncHead(area, ver);
    await pg.owner.db.insert(schema.documents).values({
      id: docId, type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:${ver}`, area, modelVer: ver, title: `${docId} 모델 확정`, why: '열람 시험',
      snapshotId: snap, snapshotHash: hash, snapshotLegacy: false,
    } as never);
    await pg.owner.db.insert(schema.docHistory).values({ docId, step: 'da', act: 'submit', who: 'tmod', why: '열람 시험' });
  }

  it('[TPG6F11-01][BH-dictionary-097] 결재 중 사본의 사용처는 신청자 · 결재선에게만 — 시스템 열람만 있는 계정은 마지막 확정본 내용(없으면 0건)만, 건수 · 영향 집계도 같은 필터', async () => {
    const mk = async (name: string) => {
      const r = await req('POST', '/systems/ERP/areas', 'tadm', { name });
      expect(r.status, r.raw).toBe(201);
      return r.body.id as string;
    };
    // ① 결재 중 버전만 있는 영역
    const aRev = await mk('결재중영역');
    await project(aRev, 'ERP');
    await toReview(aRev, 1, 'REQ-2026-9201');
    // ② 확정본 v1(용어 씀) + 결재 중 v2(용어 안 씀)
    const aMix = await mk('확정뒤결재영역');
    await project(aMix, 'ERP');
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tadm', 1) returning id`, [aMix, 'd'.repeat(64)])).rows[0]!.id;
    await pg.owner.pool.query(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1`, [aMix, snap]);
    await syncHead(aMix, 1);
    await pg.owner.pool.query(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)`, [aMix]);
    await project(aMix, 'ERP', 2, { useTerm: false });
    await toReview(aMix, 2, 'REQ-2026-9202');

    const of = async (who: string) => (await detail(who, 'term', 'T-1')).usages.filter((u) => u.areaName === '결재중영역' || u.areaName === '확정뒤결재영역').map((u) => `${u.areaName}:v${u.ver}:${u.state}:${u.name}`);
    // 신청자 · 결재자(DA) — 결재 중 사본이 보인다. 확정뒤결재영역은 볼 수 있는 가장 새 버전(v2 결재 중)에 용어가 없어 사용처 아님
    expect(await of('tmod')).toEqual(['결재중영역:v1:review:고객번호']);
    expect(await of('tda')).toEqual(['결재중영역:v1:review:고객번호']);
    // F-1069(BH-dictionary-216): 결재 중 행에는 그 버전을 올린 결재 문서 번호, 작업본 · 확정본 행은 null
    const docOf = async (who: string) => (await detail(who, 'term', 'T-1')).usages.map((u) => `${u.areaName}:${u.state}:${u.docId === undefined ? 'undef' : u.docId}`);
    expect(await docOf('tmod')).toContain('결재중영역:review:REQ-2026-9201');
    expect(await docOf('tda')).toContain('결재중영역:review:REQ-2026-9201');
    for (const x of await docOf('tmod')) if (!x.includes(':review:')) expect(x, '작업본 · 확정본은 번호 없음').toMatch(/:null$/);
    // 시스템 열람만 — 결재 중 사본 내용은 없고 마지막 확정본(v1)만
    const viewer = await detail('tviewe', 'term', 'T-1');
    expect(viewer.usages.filter((u) => u.areaName !== '인사관리').map((u) => `${u.areaName}:v${u.ver}:${u.state}:${u.name}`)).toEqual(['확정뒤결재영역:v1:confirmed:고객번호']);
    expect(JSON.stringify(viewer.usages)).not.toContain(aRev);
    // 가림 규칙은 번호에도 — 결재선 밖 사람의 응답에 결재 중 문서 번호가 나오지 않는다(확정본 행은 null)
    expect(JSON.stringify(viewer.usages)).not.toMatch(/REQ-2026-920[12]/);
    expect(viewer.usages.filter((u) => u.areaName === '확정뒤결재영역').map((u) => u.docId)).toEqual([null]);
    expect(JSON.stringify((await detail('tviewe', 'word', 'W-2')).usages)).not.toContain('결재중영역');
    // 영향 집계(TPG6F11-07) — 볼 수 있는 버전을 상태별로: 최신(결재 중 v2)에서 빠졌어도 이전 확정본 v1의 영향은 남는다
    const { ctx, users } = await loadRulesCtx(pg.db);
    const del: ImpactItem[] = [{ key: 'x', kind: 'term', op: 'delete', itemId: 'T-1', name: '고객번호', abbr: 'CUST_NO', before: null, after: null, status: 'pending' }];
    const mine = await docImpact(pg.db, ctx, users.get('tmod')!, del);
    expect(mine[0]).toMatchObject({ use: 2, warn: ['삭제되면 작업본 1곳 · 결재 중 1건 · 확정본 1버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)'] });
    const other = await docImpact(pg.db, ctx, users.get('tviewe')!, del);
    expect(other[0]).toMatchObject({ use: 2, warn: ['삭제되면 작업본 1곳 · 결재 중 0건 · 확정본 1버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)'] });
  });

  it('[TPG6F11-02][BH-dictionary-215] 테이블명이 있는 엔터티도 엔터티 용어 사용처에 나온다 — worker 판정 계산(투영 · 역참조)을 그대로 저장한 뒤 상세 API usages로', async () => {
    const r = await req('POST', '/systems/ERP/areas', 'tadm', { name: '실제경로영역' });
    expect(r.status, r.raw).toBe(201);
    const area = r.body.id as string;
    const model = {
      entities: [
        { id: 'en1', name: '고객기본', phys: 'CUST_M', desc: '', ref: null, attrs: [{ id: 'at1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, nn: true, desc: '' }] },
        { id: 'en2', name: '고객기본', phys: 'KOGAEK_M', desc: '', ref: null, attrs: [] },
      ],
      relations: [],
    } as unknown as ModelCheckModel;
    const word = (id: string, name: string, abbr: string) => ({ id, kind: 'word' as const, name, abbr, ver: 1, status: 'active' as const });
    const c = computeJudge({
      source: { model, systemCode: 'ERP' },
      input: {
        dict: { entries: [word('W-1', '고객', 'CUST'), word('W-2', '번호', 'NO'), { id: 'T-1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO', ver: 1, status: 'active' as const }] },
        opts: { policy: defaultCheckPolicy() },
        terms: [
          { id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainId: 'D-1', codeId: null, ver: 1, status: 'active' },
          { id: 'ET-1', kind: 'entity-term', name: '고객기본', abbr: 'CUST_M', domainId: null, ver: 1, status: 'active' },
        ],
      },
    } as never);
    // 두 엔터티 모두 테이블명이 있어 rules 판정 행이 없다 — 그래도 역참조가 생긴다
    expect(c.refs.filter((x) => x.refKind === 'entity_term').map((x) => x.itemId).sort()).toEqual(['en1', 'en1', 'en2', 'en2']);
    const gens = await readJudgeGens(pg.owner.db);
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver: 1, srcKind: 'work', srcSeq: 0, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: c.counts }, c.rows, c.refs, 'full'));
    const d = await detail('tda', 'entity-term', 'ET-1');
    expect(d.usages.filter((u) => u.areaName === '실제경로영역').map((u) => [u.kind, u.itemId, u.name, u.phys])).toEqual([['entity', 'en1', '고객기본', 'CUST_M'], ['entity', 'en2', '고객기본', 'KOGAEK_M']]);
    // 같은 계산의 속성 역참조도 그대로(용어 · 단어)
    expect((await detail('tda', 'term', 'T-1')).usages.some((u) => u.areaName === '실제경로영역' && u.itemId === 'at1')).toBe(true);
  });

  it('[TPG6F11-R1-01] 열람 판정과 투영 읽기는 같은 DB 스냅샷 — 두 읽기 사이에 작업본이 결재 사본으로 바뀌어도 사본의 내용이 앞 판정을 이어받아 보이지 않는다(목록 · 영향 집계)', async () => {
    const r = await req('POST', '/systems/ERP/areas', 'tadm', { name: '경합영역' });
    expect(r.status, r.raw).toBe(201);
    const area = r.body.id as string;
    await project(area, 'ERP');
    // 판정(버전 상태 읽기) 뒤 · 투영(judge_refs) 읽기 직전에: 그 버전이 결재 사본이 되고 사본 내용이 바뀐다
    const flip = async (docId: string) => {
      await toReview(area, 1, docId);
      await pg.owner.pool.query(`update model.attr_idx set name = '결재사본비밀컬럼', phys = 'SECRET_COL' where area_id = $1 and item_id = 'a1'`, [area]);
    };
    const hook = api.interleave('before', /judge_refs/, () => flip('REQ-2026-9204'));
    const d = await detail('tviewe', 'term', 'T-1');
    expect(hook.fired, '두 읽기 사이에 끼어들었어야 한다').toBe(true);
    expect(JSON.stringify(d.usages)).not.toContain('결재사본비밀컬럼');
    expect(JSON.stringify(d.usages)).not.toContain('SECRET_COL');
    // 끼어든 뒤의 다음 요청 — 결재 사본은 신청자 · 결재선 밖에는 아예 없다
    const after = await detail('tviewe', 'term', 'T-1');
    expect(after.usages.some((u) => u.areaName === '경합영역')).toBe(false);
    // 영향 집계(docImpact)도 같은 길 — 볼 수 없는 결재 사본은 세지 않는다
    const { ctx, users } = await loadRulesCtx(pg.db);
    const del: ImpactItem[] = [{ key: 'x', kind: 'term', op: 'delete', itemId: 'T-1', name: '고객번호', abbr: 'CUST_NO', before: null, after: null, status: 'pending' }];
    const seenBy = async (who: string) => (await docImpact(pg.db, ctx, users.get(who)!, del))[0]!.warn[0]!;
    const reviewN = (s: string) => Number(/결재 중 ([0-9]+)건/.exec(s)![1]);
    // 신청자에게만 보이는 결재 사본: 결재중영역 · 경합영역(확정뒤결재영역 v2는 용어를 쓰지 않는다) — 열람 계정에게는 0건
    expect(reviewN(await seenBy('tviewe'))).toBe(0);
    expect(reviewN(await seenBy('tmod'))).toBe(2);
  });

  it('[TPG6F16-01][BH-dictionary-058][BH-dictionary-097] 같은 버전을 다시 제출해 사본이 바뀌었는데 옛 사본의 투영이 남아 있으면 — 그 버전은 use · usageTotal · usages · impact 어디에도 세지 않는다(다시 지은 뒤 센다)', async () => {
    const r = await req('POST', '/systems/ERP/areas', 'tadm', { name: '재제출영역' });
    expect(r.status, r.raw).toBe(201);
    const area = r.body.id as string;
    await project(area, 'ERP');
    await toReview(area, 1, 'REQ-2026-9205');
    const { ctx, users } = await loadRulesCtx(pg.db);
    const del: ImpactItem[] = [{ key: 'x', kind: 'term', op: 'delete', itemId: 'T-1', name: '고객번호', abbr: 'CUST_NO', before: null, after: null, status: 'pending' }];
    const facts = async () => {
      const s = await req('GET', `/dictionary/search?q=${encodeURIComponent('고객번호')}`, 'tmod');
      expect(s.status, s.raw).toBe(200);
      const d = await req('GET', '/dictionary/term/T-1', 'tmod');
      expect(d.status, d.raw).toBe(200);
      const im = (await docImpact(pg.db, ctx, users.get('tmod')!, del))[0]!;
      return {
        use: (s.body.items as Array<{ id: string; use?: number }>).find((x) => x.id === 'T-1')!.use,
        total: d.body.usageTotal as number,
        here: (d.body.usages as Usage[]).filter((u) => u.areaId === area).map((u) => `v${u.ver}:${u.state}:${u.name}`),
        impact: im.use,
        review: Number(/결재 중 ([0-9]+)건/.exec(im.warn[0]!)![1]),
      };
    };
    // ① 사본 H1의 투영이 맞게 지어져 있다 — 신청자(tmod)에게 이 영역의 사용처가 보이고 건수에 든다
    const before = await facts();
    expect(before.here).toEqual(['v1:review:고객번호']);
    // ② 반려 뒤 같은 버전을 다시 제출 — 새 사본 H2(사본 id · 해시가 바뀜). 투영은 아직 옛 사본 H1 그대로(비동기 재구축 전)
    const h2 = 'f'.repeat(64);
    const snap2 = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, h2])).rows[0]!.id;
    await pg.owner.pool.query(`update model.model_versions set snapshot_id = $2 where area_id = $1 and ver = 1`, [area, snap2]);
    await pg.owner.db.update(schema.documents).set({ snapshotId: snap2, snapshotHash: h2 } as never).where(eq(schema.documents.id, 'REQ-2026-9205'));
    const stale = await facts();
    expect(stale.here, '옛 사본의 행을 새 사본의 사용처로 내지 않는다').toEqual([]);
    expect([stale.use, stale.total, stale.impact, stale.review]).toEqual([before.use! - 1, before.total - 1, before.impact - 1, before.review - 1]);
    // ③ 새 사본으로 다시 지으면(머리 원본 = H2) 다시 센다
    await syncHead(area, 1);
    const rebuilt = await facts();
    expect([rebuilt.use, rebuilt.total, rebuilt.impact, rebuilt.review, rebuilt.here]).toEqual([before.use, before.total, before.impact, before.review, before.here]);
  });

  it('[TPG6F16-04][BH-approvals-087] 영향 use · 작업본 건수는 모델 컬럼(속성)만 센다 — 엔터티에만 연결된 엔터티 용어는 use 0 · 작업본 0곳 문구 대신 ‘아직 쓰는 곳이 있음’', async () => {
    const { ctx, users } = await loadRulesCtx(pg.db);
    const items: ImpactItem[] = [
      { key: 'et', kind: 'entity-term', op: 'delete', itemId: 'ET-1', name: '고객기본', abbr: 'CUST_M', before: null, after: null, status: 'pending' },
      { key: 'er', kind: 'entity-term', op: 'retire', itemId: 'ET-1', name: '고객기본', abbr: 'CUST_M', before: null, after: null, status: 'pending' },
    ];
    // 엔터티 용어 사용처는 엔터티 행(kind entity)만 있다 — 상세 usages에는 나온다
    expect((await detail('tda', 'entity-term', 'ET-1')).usages.some((u) => u.kind === 'entity')).toBe(true);
    const da = await docImpact(pg.db, ctx, users.get('tda')!, items);
    expect(da).toEqual([
      { key: 'et', isNew: false, use: 0, deps: [], warn: ['삭제 대상인데 아직 쓰는 곳이 있음'] },
      { key: 'er', isNew: false, use: 0, deps: [], warn: ['사용 중지 대상인데 아직 쓰는 곳이 있음'] },
    ]);
  });

  it('[TPG6F16-R1-01][BH-approvals-087] 엔터티 참조가 최신 작업본에서 빠지고 열람 가능한 이전 확정본에만 남아도 ‘아직 쓰는 곳이 있음’ 경고는 남는다 — use 0', async () => {
    await pg.owner.db.insert(schema.entityTerms).values({ id: 'ET-9', src: 'org', name: '이전고객', abbr: 'OLD_CUST', chosung: '' } as never);
    const r = await req('POST', '/systems/ERP/areas', 'tadm', { name: '이전엔터티영역' });
    expect(r.status, r.raw).toBe(201);
    const area = r.body.id as string;
    await project(area, 'ERP', 1, { useTerm: false, entTerm: 'ET-9' });
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tadm', 1) returning id`, [area, 'e'.repeat(64)])).rows[0]!.id;
    await pg.owner.pool.query(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1`, [area, snap]);
    await syncHead(area, 1);
    await pg.owner.pool.query(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)`, [area]);
    await project(area, 'ERP', 2, { useTerm: false, entTerm: null });
    const { ctx, users } = await loadRulesCtx(pg.db);
    const items: ImpactItem[] = [
      { key: 'd', kind: 'entity-term', op: 'delete', itemId: 'ET-9', name: '이전고객', abbr: 'OLD_CUST', before: null, after: null, status: 'pending' },
      { key: 'r', kind: 'entity-term', op: 'retire', itemId: 'ET-9', name: '이전고객', abbr: 'OLD_CUST', before: null, after: null, status: 'pending' },
    ];
    // 최신(v2 작업본)엔 참조 없음 — 이전 확정본 v1에만 엔터티 참조
    expect((await detail('tda', 'entity-term', 'ET-9')).usages.filter((u) => u.areaName === '이전엔터티영역')).toEqual([]);
    expect(await docImpact(pg.db, ctx, users.get('tda')!, items)).toEqual([
      { key: 'd', isNew: false, use: 0, deps: [], warn: ['삭제 대상인데 아직 쓰는 곳이 있음'] },
      { key: 'r', isNew: false, use: 0, deps: [], warn: ['사용 중지 대상인데 아직 쓰는 곳이 있음'] },
    ]);
  });

  it('[T-P3-118][BH-dictionary-058][BH-dictionary-097] 검색 한 쪽의 use = 상세 usageTotal — 계정마다(범위 밖 시스템 · 지운 영역 · 남의 결재 중 사본 · 새 버전에서 빠진 참조 제외가 같다)', async () => {
    // 앞 시험들이 만든 영역 전부(인사관리 · 요구사항 · 지운영역 · 결재중영역 · 확정뒤결재영역 · 이전엔터티영역 …) 위에서 잰다
    const items: Array<[kind: string, id: string, q: string]> = [
      ['word', 'W-1', '고객'], ['word', 'W-2', '번호'], ['word', 'W-9', '안씀'], ['domain', 'D-1', '번호V20'],
      ['term', 'T-1', '고객번호'], ['term', 'T-9', '안씀번호'], ['entity-term', 'ET-1', '고객기본'], ['entity-term', 'ET-9', '이전고객'],
    ];
    const seen: string[] = [];
    for (const who of Object.keys(ACCOUNTS)) {
      for (const [kind, id, q] of items) {
        const s = await req('GET', `/dictionary/search?limit=200&q=${encodeURIComponent(q)}`, who);
        expect(s.status, s.raw).toBe(200);
        const row = (s.body.items as Array<{ kind: string; id: string; use?: number }>).find((x) => x.kind === kind && x.id === id);
        expect(row, `${who} ${kind}/${id} 검색 결과`).toBeDefined();
        const d = await req('GET', `/dictionary/${kind}/${id}`, who);
        expect(d.status, d.raw).toBe(200);
        expect(row!.use, `${who} ${kind}/${id} use = usageTotal`).toBe(d.body.usageTotal);
        seen.push(`${who}:${id}=${row!.use}`);
      }
    }
    // 값 자체도 고정 — 고친 뒤에도 같은 수(지운 영역 · 결재 중 사본 · 범위 밖은 세지 않음)
    expect(seen).toEqual(EXPECTED_USE_118);
  });
});

/** T-P3-118 고치기 전 실행에서 읽은 값(계정:항목=use) — 사용 수 질의를 바꿔도 같아야 한다 */
const EXPECTED_USE_118: string[] = [
  // 결재선(DA) — 결재 중 사본까지 본다
  'tda:W-1=7', 'tda:W-2=12', 'tda:W-9=0', 'tda:D-1=5', 'tda:T-1=5', 'tda:T-9=0', 'tda:ET-1=8', 'tda:ET-9=0',
  // 신청자(모델러)
  'tmod:W-1=7', 'tmod:W-2=11', 'tmod:W-9=0', 'tmod:D-1=5', 'tmod:T-1=5', 'tmod:T-9=0', 'tmod:ET-1=7', 'tmod:ET-9=0',
  // RQMS만 보는 계정 — ERP 영역은 세지 않는다
  'tviewx:W-1=0', 'tviewx:W-2=1', 'tviewx:W-9=0', 'tviewx:D-1=0', 'tviewx:T-1=0', 'tviewx:T-9=0', 'tviewx:ET-1=1', 'tviewx:ET-9=0',
  // ERP 열람만 — 결재 중 사본 제외(마지막 확정본 · 작업본만)
  'tviewe:W-1=5', 'tviewe:W-2=6', 'tviewe:W-9=0', 'tviewe:D-1=3', 'tviewe:T-1=3', 'tviewe:T-9=0', 'tviewe:ET-1=4', 'tviewe:ET-9=0',
];
