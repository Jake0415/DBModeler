// 작업본을 고치는 서버 명령(완전히 지우기 · 물리에 반영)의 공통 흐름(T-P3-013 — 계약 @neodb/domain collab-edit.ts).
//  ① 문서 없이 먼저 판정(잠금 → 실행자 → 재응답 → 버전 상태) — 거절 · 재응답이면 문서를 적재하지 않는다
//  ② 문서를 붙들고 쓰기 문을 닫은 뒤(DocCtl.batchBegin — 묶음과 같은 차례) 한 트랜잭션에서 같은 판정을 다시 + 작업용 사본에서 갱신을 만들어 저장
//  ③ 커밋 뒤에만 실제 문서에 반영 · 방송. 커밋 결과를 모르면 저장 행을 확인하고, 확인할 수 없으면 문서를 무효화한다.
// 잠금 순서는 묶음(batch/tx.ts)과 같다: 시스템 → 사용자 → 영역 → 버전.
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { appendYdocUpdates, schema, seqConflict, type DbTx } from '@neodb/db';
import type { CollabEditActor, CollabEditOrigin } from '@neodb/domain';
import { docName, itemKeysOfTransaction, newIssuesSince, structureBaseline } from '@neodb/model-doc';
import { USER_COLUMNS, todayStr, userFromRow } from '../auth/session.js';
import { rowsOf } from '../batch/kinds/shared.js';
import { dropIfBehind, gateOpened, type BatchDeps } from '../batch/run.js';
import { judgeBatchActor } from '../batch/tx.js';
import { hasPending, incomplete } from '../complete.js';
import { BatchWaitError, type Ctx, type DocCtl } from '../doc-ctl.js';
import { ITEM_CHUNK } from '../store.js';
import { lockVersion, recordWork, type LockedVersion } from '../work.js';

export type EditDeps = Omit<BatchDeps, 'kinds' | 'runTx'>;
/** 두 명령에 공통인 거절(COMMON_REFUSALS) */
export type EditRefusal = 'not_found' | 'not_edit' | 'review' | 'frozen' | 'revoked' | 'forbidden';
export interface EditTarget { areaId: string; ver: number; actor: CollabEditActor; origin: CollabEditOrigin }

/** 쓸 것이 있는 계획 — before는 갱신 저장 전(change_batches · phys_bases), after는 끝(감사)에 같은 트랜잭션에서 부른다 */
export interface EditWrite<R> {
  batchId: string | null;
  /** 갱신이 바꾼 키(Y 트랜잭션에서 셈) 말고 더할 항목 키 */
  keys: readonly string[];
  before(tx: DbTx, seq: number): Promise<void>;
  after(tx: DbTx, systemCode: string): Promise<void>;
  reply(seq: number): R;
}
export interface EditOp<R> {
  refuse(reason: EditRefusal): R;
  /** 서버가 스스로 하는 일(용어 신청 정리) — 갱신 · 항목 변경의 사용자는 null, 작성 상태를 기록하지 않는다. 실행자는 자격 판정에만 쓴다 */
  auto?: boolean;
  /** 실행자 판정 뒤 더 볼 것(예: 세션 행) — 거절 이유 또는 null. 판정할 때마다(문서 적재 전 · 저장 트랜잭션) 부른다 */
  guard?(tx: DbTx): Promise<EditRefusal | null>;
  /** 같은 요청의 첫 결과 — 실행자 확인 뒤, 버전 상태 · 묶음을 보기 전에 */
  replay?(tx: DbTx): Promise<R | null>;
  /** doc = 작업용 사본(여기서 고친다). 쓸 것이 없으면 { reply } */
  plan(tx: DbTx, doc: Y.Doc, lastSeq: number): Promise<{ reply: R } | { write: EditWrite<R> }>;
}

/** 200이 아닌 답 — status는 COLLAB_RPC_HTTP */
export class EditError extends Error {
  constructor(readonly status: 400 | 500 | 503, message: string) { super(message); }
}

/** api 호출 기한(15초)보다 먼저 끝나게 — 넘으면 되돌리고 503 */
const DEADLINE_MS = 13_000;

type Built<R> = { reply: R } | { needDoc: string } | { update: Uint8Array; seq: number; reply: R };

export async function runEdit<R>(deps: EditDeps, q: EditTarget, op: EditOp<R>): Promise<R> {
  const now = deps.now ?? Date.now;
  const deadline = now() + Math.min(deps.cfg.batchTimeoutMs, DEADLINE_MS);
  const first = await transact(null);
  if ('reply' in first) return first.reply;
  if (!('needDoc' in first)) throw new Error('문서 없이 쓸 수 없습니다');
  const name = docName(q.areaId, q.ver);
  const conn = await deps.openDoc(name, { areaId: q.areaId, ver: q.ver, systemCode: first.needDoc, state: 'edit' } as Ctx);
  try {
    const ctl = deps.ctls.get(name);
    if (!ctl || ctl.dead) throw new EditError(503, '문서를 받을 수 없는 상태');
    let end: () => void;
    try {
      end = await ctl.batchBegin(deadline, deps.signal);
    } catch (e) {
      if (e instanceof BatchWaitError) throw new EditError(503, e.message);
      throw e;
    }
    try {
      return await write(ctl);
    } finally {
      end();
    }
  } finally {
    void conn.disconnect().catch(() => undefined);
  }

  async function write(ctl: DocCtl): Promise<R> {
    let built: Built<R> | null = null;
    let bodyDone = false;
    try {
      built = await transact(ctl, (b) => { built = b; bodyDone = true; });
    } catch (e) {
      if (seqConflict(e)) { ctl.ownerConflict(); throw new EditError(503, '다른 쓰기 주인이 같은 순번을 저장함'); }
      const b = built as Built<R> | null;
      if (!bodyDone || !b || !('update' in b)) throw e;
      // 본문이 끝난 뒤(COMMIT 중) 난 오류 — 커밋됐는지 저장 행으로 확인한다
      const got = await deps.store.readUpdates(q.areaId, q.ver, b.seq, b.seq).catch(() => null);
      if (got === null || got.length !== 1 || Buffer.compare(got[0]!.update, Buffer.from(b.update)) !== 0) {
        ctl.invalidate('서버 명령 커밋 결과 불명');
        throw new EditError(503, '커밋 결과 불명 — 다시 시도');
      }
    }
    const b = built as Built<R>;
    if ('needDoc' in b) throw new Error('문서가 있는데 문서를 요구함');
    if ('update' in b) ctl.applyServer(b.update, b.seq);
    return b.reply;
  }

  /** 한 트랜잭션 — ctl이 없으면 판정만(쓸 차례면 needDoc) */
  async function transact(ctl: DocCtl | null, done?: (b: Built<R>) => void): Promise<Built<R>> {
    return deps.store.db.transaction(async (tx) => {
      const step = async (): Promise<void> => {
        if (deps.signal?.aborted) throw new EditError(503, 'collab 종료 중 — 취소');
        const ms = Math.floor(deadline - now());
        if (ms <= 0) throw new EditError(503, '기한을 넘김');
        await tx.execute(sql.raw(`set local statement_timeout = ${ms}; set local lock_timeout = ${ms}`));
      };
      await step();
      const head = await judge(tx, step);
      if (typeof head === 'string') return { reply: op.refuse(head) };
      const no = await op.guard?.(tx);
      if (no) return { reply: op.refuse(no) };
      const replay = await op.replay?.(tx);
      if (replay) return { reply: replay };
      const { v, systemClosed } = head;
      if (v.state === 'review') return { reply: op.refuse('review') };
      if (v.state !== 'edit' || v.area.archived || systemClosed) return { reply: op.refuse('not_edit') };
      if (v.frozen || ctl?.isFrozen) return { reply: op.refuse('frozen') };
      if (!ctl) return { needDoc: v.area.systemCode };

      await step();
      const copy = new Y.Doc();
      try {
        Y.applyUpdate(copy, ctl.encodeState());
        const base = structureBaseline(copy), sv = Y.encodeStateVector(copy);
        const keys = new Set<string>();
        copy.on('afterTransaction', (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); });
        const p = await op.plan(tx, copy, ctl.lastSeq);
        if ('reply' in p) return p;
        const w = p.write;
        const update = Y.encodeStateAsUpdate(copy, sv);
        if (incomplete(ctl.document, update) !== null || hasPending(copy)) throw new Error('갱신을 통째로 반영할 수 없음');
        // 참조 사본의 지운 속성을 없애는 것은 사본 고침이 아니다(ref-modified) — 그 밖의 새 손상이면 쓰지 않는다
        const issues = newIssuesSince(base, copy).filter((i) => i.code !== 'ref-modified');
        if (issues.length > 0) throw new Error(`새 손상이 생김 — ${issues.map((i) => `${i.code} ${i.path}`).slice(0, 5).join(', ')}`);
        for (const k of w.keys) keys.add(k);
        const seq = ctl.lastSeq + 1;
        await step();
        await w.before(tx, seq);
        const userId = op.auto ? null : q.actor.id;
        await appendYdocUpdates(tx, [{ areaId: q.areaId, ver: q.ver, seq, userId, batchId: w.batchId, update: Buffer.from(update) }]);
        const items = [...keys].map((itemKey) => ({ areaId: q.areaId, ver: q.ver, itemKey, seq, userId, batchId: w.batchId }));
        for (let i = 0; i < items.length; i += ITEM_CHUNK) await tx.insert(schema.itemChanges).values(items.slice(i, i + ITEM_CHUNK));
        await step();
        if (!op.auto) await recordWork(tx, q.areaId, q.ver, v, { id: q.actor.id, name: q.actor.name, ip: q.origin.ip });
        await w.after(tx, v.area.systemCode);
        await step();
        const out = { update, seq, reply: w.reply(seq) };
        done?.(out);
        return out;
      } finally {
        copy.destroy();
      }
    });
  }

  /** 잠금(시스템 → 사용자 → 영역 → 버전) 뒤 실행자 판정 */
  async function judge(tx: DbTx, step: () => Promise<void>): Promise<EditRefusal | { v: LockedVersion; systemClosed: boolean }> {
    const [a] = rowsOf<{ system_code: string }>(await tx.execute(sql`select system_code from catalog.areas where id = ${q.areaId}`));
    if (!a) return 'not_found';
    // 시스템 행을 잠그고 상태도 읽는다(TP6408-02 · D-195 ①) — 사용 중지 · 삭제 시스템 아래 영역은 켜져 있어도(F-1904) 조회 전용 → 아래에서 not_edit
    const [s] = rowsOf<{ closed: boolean }>(await tx.execute(sql`select (off or deleted_at is not null) as closed from catalog.systems where code = ${a.system_code} for no key update`));
    await step();
    await tx.execute(sql`select id from iam.users where id = ${q.actor.id} for share`);
    await tx.execute(sql`select id from catalog.areas where id = ${q.areaId} for share`);
    await step();
    const v = await lockVersion(tx, q.areaId, q.ver);
    if (!v || v.area.deleted) return 'not_found';
    const [u] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select ${sql.raw(USER_COLUMNS)} from iam.users u where u.id = ${q.actor.id}`));
    return judgeBatchActor(u ? userFromRow(u) : null, q.actor.sessRev, v.area.systemCode, todayStr()) ?? { v, systemClosed: s?.closed === true };
  }
}

/** 재응답한 결과(순번 seq)가 열린 문서에 있는지 — 진행 중인 쓰기가 끝난 뒤 보고, 없으면 문서를 무효화한다(묶음 재응답과 같은 규칙) */
export async function checkReplayed(deps: EditDeps, areaId: string, ver: number, seq: number, tag: string): Promise<void> {
  const name = docName(areaId, ver);
  if (await gateOpened(deps, name, (deps.now ?? Date.now)() + 1_000)) dropIfBehind(deps, name, { seqTo: seq }, tag);
}
