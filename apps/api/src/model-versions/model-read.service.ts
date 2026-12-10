import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import * as Y from 'yjs';
import { readJudgeDictRows, readJudgeGens, readPhysBasis, schema, type DbTx } from '@neodb/db';
import { isSnapshotHash, type Actor, type PhysBasisInfo } from '@neodb/domain';
import { entitiesMap, isPhysBasis, memosMap, relationsMap, toSnapshot, viewsMap, type DelMark } from '@neodb/model-doc';
import { goneTermNames, judgeDictNames, judgeDictOf, type RulesCtx } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { loadDoc } from '../model-imports/plan-context.js';
import { deny } from '../model-imports/access.js';
import { areaFor } from '../outputs/basis.js';
import { checkModelOf } from './model-check.ctx.js';
import { parseVer } from './model-versions-input.js';
import { docsOfSnapshots, snapRow, versionRow, type VersionRow } from './model-versions.sql.js';
import { snapshotDocAccess } from './visible-doc.js';

const MV = schema.modelVersions, CB = schema.changeBatches, U = schema.users;
type Body = Record<string, unknown>;

export interface PhysBasisDto { basis: PhysBasisInfo | null; model: { entities: unknown[]; relations: unknown[] } | null }
export interface DictLinksDto { dictGen: number; goneTerms: string[]; entityTerms: Array<{ id: string; phys: string }> }
export interface PeopleDto { items: Array<{ id: string; name: string }> }

/** 글자 코드 순 — DB · 로케일과 상관없이 같은 순서 */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** 문서에 남은 지운 사람 id(del.by) — 엔터티 · 속성 · 관계 · 보기 · 메모 */
export function deletersOf(doc: Y.Doc): Set<string> {
  const out = new Set<string>();
  const add = (m: unknown): void => {
    if (!(m instanceof Y.Map)) return;
    const by = (m.get('del') as DelMark | null | undefined)?.by;
    if (typeof by === 'string' && by) out.add(by);
  };
  entitiesMap(doc).forEach((e) => {
    add(e);
    const attrs = e instanceof Y.Map ? e.get('attrs') : null;
    if (attrs instanceof Y.Map) attrs.forEach(add);
  });
  for (const m of [relationsMap(doc), viewsMap(doc), memosMap(doc)]) m.forEach(add);
  return out;
}

/** 스냅샷 본문의 물리 반영 기준(pm) → 계약 PhysBasis. 없거나 모양이 계약과 다르면 null */
export function basisOfBody(body: Body): PhysBasisInfo | null {
  const pm = body.pm;
  return isPhysBasis(pm) && isSnapshotHash(pm.hash) ? { n: pm.n, hash: pm.hash, at: pm.at, by: pm.by } : null;
}

/**
 * 버전 부가 읽기 셋(T-P3-014a — 계약 조각 model-p3.openapi.json): 물리 반영 기준 · 사전 연결 상태 · 고친 사람 이름.
 * 열람 = model.view + 조회 범위(areaFor — 없는 영역과 못 보는 영역이 같은 응답), 결재 중 버전은 그 결재 문서를 볼 수 있는 사람만(아니면 없는 버전과 같은 404).
 * 한 요청의 읽기는 한 시점(repeatable read)으로 — 판정 뒤 상태가 바뀐 버전을 섞어 읽지 않는다.
 */
@Injectable()
export class ModelReadService {
  constructor(@InjectDb() private readonly db: Db) {}

  async physBasis(actor: Actor, areaId: string, rawVer: string): Promise<PhysBasisDto> {
    return this.read(actor, areaId, rawVer, async (tx, v) => {
      const basis = basisOfBody(await this.body(tx, v));
      const snap = basis ? await readPhysBasis(tx, v.areaId, basis.hash) : null;
      const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
      return { basis, model: snap ? { entities: list(snap.entities), relations: list(snap.relations) } : null };
    });
  }

  async dictLinks(actor: Actor, areaId: string, rawVer: string): Promise<DictLinksDto> {
    return this.read(actor, areaId, rawVer, async (tx, v) => {
      const model = checkModelOf(await this.body(tx, v));
      const names = judgeDictNames(model);
      const dictGen = (await readJudgeGens(tx)).dict;
      const input = judgeDictOf(await readJudgeDictRows(tx, names));
      const attrNames = new Set(names.attrs);
      const marks = model.extra?.entities ?? {};
      const linked = new Set(model.entities.filter((e) => e.del == null && !e.ref && Object.hasOwn(marks, e.id)).map((e) => marks[e.id]?.term).filter((t): t is string => !!t));
      return {
        dictGen,
        goneTerms: [...goneTermNames(input.dict)].filter((n) => attrNames.has(n)).sort(byCode),
        // 삭제(보관 · 영구)된 엔터티 용어는 빠진다 — 사용 중지(retired)는 사전에 있다
        entityTerms: input.terms.filter((t) => t.kind === 'entity-term' && t.status !== 'archived' && linked.has(t.id)).map((t) => ({ id: t.id, phys: t.abbr })).sort((a, b) => byCode(a.id, b.id)),
      };
    });
  }

  async people(actor: Actor, areaId: string, rawVer: string): Promise<PeopleDto> {
    return this.read(actor, areaId, rawVer, async (tx, v) => {
      const doc = await loadDoc(tx, v.areaId, v.ver);
      const ids = doc ? deletersOf(doc.doc) : new Set<string>();
      for (const b of await tx.selectDistinct({ by: CB.by }).from(CB).where(and(eq(CB.areaId, v.areaId), eq(CB.ver, v.ver)))) ids.add(b.by);
      if (v.workDoneBy) ids.add(v.workDoneBy);
      const rows = ids.size ? await tx.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, [...ids])) : [];
      return { items: rows.sort((a, b) => byCode(a.id, b.id)) };
    });
  }

  /** 열람 판정 → 읽기 */
  private async read<T>(actor: Actor, areaId: string, rawVer: string, fn: (tx: DbTx, v: VersionRow) => Promise<T>): Promise<T> {
    const ver = parseVer(rawVer);
    return this.db.transaction(async (tx) => {
      const { ctx, users } = await loadRulesCtx(tx);
      const me = users.get(actor.id);
      if (!me) throw deny('FORBIDDEN', '조회', 'model.view');
      const { area } = await areaFor(tx, { ctx, actor: me }, areaId, 'model.view', '조회');
      const v = await versionRow(tx, area.id, ver);
      if (!v || !(await this.seen(tx, ctx, me, v))) throw fail('NOT_FOUND');
      return fn(tx, v);
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 결재 중 버전은 그 결재 문서를 볼 수 있는 사람만 */
  private async seen(tx: DbTx, ctx: RulesCtx, me: Actor, v: VersionRow): Promise<boolean> {
    if (v.state !== 'review') return true;
    if (!v.snapshotId) return false;
    const docs = (await docsOfSnapshots(tx, [v.snapshotId])).get(v.snapshotId) ?? [];
    return snapshotDocAccess(ctx, me, { snapshotId: v.snapshotId, version: v, docs }) !== null;
  }

  /** 버전 내용 — 작업본은 지금 문서(저장된 것이 없는 새 작업 버전은 기준 확정본 — collab이 처음 열 때와 같다), 결재 중 · 확정은 그 사본 */
  private async body(tx: DbTx, v: VersionRow): Promise<Body> {
    if (v.state === 'edit') {
      const doc = await loadDoc(tx, v.areaId, v.ver);
      if (doc) return toSnapshot(doc.doc) as unknown as Body;
    }
    const id = v.state === 'edit' ? await this.baseSnapshot(tx, v) : v.snapshotId;
    return (id ? (await snapRow(tx, id))?.body : null) ?? {};
  }

  private async baseSnapshot(tx: DbTx, v: VersionRow): Promise<string | null> {
    const at = v.baseVer !== null ? eq(MV.ver, v.baseVer) : lt(MV.ver, v.ver);
    const [b] = await tx.select({ id: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, v.areaId), eq(MV.state, 'confirmed'), at)).orderBy(desc(MV.ver)).limit(1);
    return b?.id ?? null;
  }
}
