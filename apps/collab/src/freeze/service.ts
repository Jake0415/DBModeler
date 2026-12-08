// 확정 신청 고정 · 해제 · 버전 상태 반응 · 고정 만료 정리(T-P2-602c — §13.1 고정 → 검증 → 커밋 · §13.2 열람 범위 · D-040 ① ② ③).
//
//  · freeze(RPC): DB 버전 행이 근거 — 없음 not_found · edit 아님 not_edit · 고정 칸이 같은 key면 그 값(멱등 · 재시작 뒤에도) · 다른 key면 frozen_other_key ·
//    칸이 만료면 먼저 만료 정리. 그 밖이면 문서를 적재(직접 연결로 붙듦)하고 DocCtl.pin. 고정 칸은 API 트랜잭션이 쓴다(D-040 ①) —
//    그 전 짧은 구간은 메모리 고정(source memory)이고, 그동안 문서를 직접 연결로 붙들어 내리지 않는다(내리면 메모리 고정이 사라짐).
//    메모리 고정은 freezeMemoryTtlMs(기본 MODEL_FREEZE_TTL_SEC) 뒤 DB를 다시 읽어 같은 key 칸이 있으면 DB를 따르고(source db), 없으면 스스로 푼다.
//  · unfreeze(RPC): 같은 key만. 메모리 고정을 풀고 쓰기 재개. DB 칸 비우기는 API 몫(칸이 남아 있으면 다음 적재 · 알림에서 다시 고정된다 — DB가 근거).
//  · 알림(model_version_state): 신호 — 그 버전 행을 다시 읽어 상태 · 고정을 맞춘다(resync). 순서가 바뀌거나 유실돼도 마지막 읽기가 DB와 같다.
//    review: 모두 readOnly + 열람 재검사(볼 수 없는 연결은 review-hidden으로 닫음) · edit: 쓰기 재개(권한대로) · confirmed: 모두 readOnly.
//  · 만료 정리: 시작 때 + freezeSweepMs마다 만료 행을 조건부 UPDATE(같은 key) + 감사 + NOTIFY expired(store.releaseExpired) — 여러 collab이 돌아도 한 번.
import {
  freezeStateOf, type ModelFreezeReply, type ModelFreezeRequest, type ModelUnfreezeReply, type ModelUnfreezeRequest, decodeModelVersionStateNotice,
} from '@neodb/domain';
import { docName } from '@neodb/model-doc';
import type { CollabConfig } from '../config.js';
import { todayOf, type Ctx, type DocCtl, type FreezeInfo } from '../doc-ctl.js';
import type { Store, VersionRow } from '../store.js';
import { canSeeReview, loadReviewWorld } from './review-access.js';

export interface FreezeDeps {
  store: Store;
  cfg: CollabConfig;
  ctls: Map<string, DocCtl>;
  /** 문서를 적재(또는 이미 적재된 것)하고 직접 연결로 붙든다 */
  openDoc(name: string, ctx: Ctx): Promise<{ disconnect(): Promise<void> }>;
  log(m: string): void;
  now?: () => number;
}

/** DB 고정 칸 → 고정 정보(고정 중일 때만) */
export function dbFreeze(row: VersionRow, now: Date): FreezeInfo | null {
  if (row.state !== 'edit' || freezeStateOf(row, now) !== 'frozen') return null;
  return { key: row.freezeKey!, seq: row.frozenSeq!, at: new Date(row.frozenAt!).toISOString(), hash: row.frozenHash!, by: row.frozenBy!, source: 'db' };
}

export class FreezeService {
  /** 메모리 고정 동안 문서를 붙드는 직접 연결 · 만료 시각 */
  private readonly holds = new Map<string, { key: string; until: number; conn: { disconnect(): Promise<void> }; timer: NodeJS.Timeout }>();
  private readonly chains = new Map<string, Promise<void>>();
  private sweepTimer: NodeJS.Timeout | null = null;
  private sweeping: Promise<number> | null = null;
  private readonly now: () => number;

  constructor(private readonly d: FreezeDeps) {
    this.now = d.now ?? Date.now;
  }

  // ── RPC ──────────────────────────────────────────────────────────────────────

  async freeze(req: ModelFreezeRequest): Promise<ModelFreezeReply> {
    const { areaId, ver, key, by } = req;
    let row = await this.d.store.readVersion(areaId, ver);
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.state !== 'edit') return { ok: false, reason: 'not_edit' };
    if (freezeStateOf(row, new Date(this.now())) === 'expired') {
      await this.d.store.releaseExpired({ areaId, ver, key: row.freezeKey!, seq: row.frozenSeq!, by: row.frozenBy!, systemCode: row.systemCode });
      row = await this.d.store.readVersion(areaId, ver);
      if (!row) return { ok: false, reason: 'not_found' };
      if (row.state !== 'edit') return { ok: false, reason: 'not_edit' };
    }
    const name = docName(areaId, ver);
    const fromDb = dbFreeze(row, new Date(this.now()));
    if (fromDb) {
      if (fromDb.key !== key) return { ok: false, reason: 'frozen_other_key' };
      const ctl = this.d.ctls.get(name);
      if (ctl && !ctl.dead) await ctl.setFreeze(fromDb);
      return { ok: true, seq: fromDb.seq, at: fromDb.at, hash: fromDb.hash };
    }
    const conn = await this.d.openDoc(name, { areaId, ver, systemCode: row.systemCode, state: row.state } as Ctx);
    let kept = false;
    try {
      const ctl = this.d.ctls.get(name);
      if (!ctl || ctl.dead) throw new Error('문서를 받을 수 없는 상태');
      const r = await ctl.pin(key, by);
      if (r.ok && ctl.frozen?.source === 'memory' && !this.holds.has(name)) { this.hold(name, key, conn); kept = true; }
      return r;
    } finally {
      if (!kept) void conn.disconnect().catch(() => undefined);
    }
  }

  async unfreeze(req: ModelUnfreezeRequest): Promise<ModelUnfreezeReply> {
    const { areaId, ver, key } = req;
    const row = await this.d.store.readVersion(areaId, ver);
    if (!row) return { ok: false, reason: 'not_found' };
    const name = docName(areaId, ver);
    const ctl = this.d.ctls.get(name);
    if (ctl && !ctl.dead && ctl.isFrozen) {
      const r = await ctl.unpin(key);
      if (r.ok) this.release(name);
      return r;
    }
    // 메모리에 고정이 없다(적재 안 됨 · 이미 풂) — DB 칸으로 답한다. 칸이 남아 있으면 다음 적재 때 다시 고정된다(DB가 근거 — 비우기는 API)
    if (row.freezeKey === null) return { ok: false, reason: 'not_frozen' };
    if (row.freezeKey !== key) return { ok: false, reason: 'key_mismatch' };
    return { ok: true, seq: row.frozenSeq!, at: new Date(this.now()).toISOString() };
  }

  // ── 메모리 고정 붙들기 ──────────────────────────────────────────────────────

  private hold(name: string, key: string, conn: { disconnect(): Promise<void> }): void {
    const ms = this.d.cfg.freezeMemoryTtlMs;
    const timer = setTimeout(() => { void this.resync(name); }, ms + 5);
    timer.unref();
    this.holds.set(name, { key, until: this.now() + ms, conn, timer });
  }

  private release(name: string): void {
    const h = this.holds.get(name);
    if (!h) return;
    this.holds.delete(name);
    clearTimeout(h.timer);
    void h.conn.disconnect().catch(() => undefined);
  }

  private memoryAlive(name: string, key: string): boolean {
    const h = this.holds.get(name);
    return h !== undefined && h.key === key && h.until > this.now();
  }

  // ── DB 상태로 맞추기 ────────────────────────────────────────────────────────

  /** 그 문서(적재돼 있으면)를 DB 버전 행으로 맞춘다 — 문서마다 차례로(나중 읽기가 먼저 끝나 옛 값으로 덮지 않게) */
  resync(name: string): Promise<void> {
    const next = (this.chains.get(name) ?? Promise.resolve()).then(async () => {
      const ctl = this.d.ctls.get(name);
      if (!ctl || ctl.dead) { this.release(name); return; }
      const row = await this.d.store.readVersion(ctl.areaId, ctl.ver);
      await this.apply(ctl, row);
    }).catch((e: unknown) => this.d.log(`[collab] 버전 상태 맞추기 실패 ${name} — ${(e as Error).message}`));
    this.chains.set(name, next);
    void next.finally(() => { if (this.chains.get(name) === next) this.chains.delete(name); });
    return next;
  }

  /** 적재된 문서 모두(알림 연결이 다시 붙음 · 읽을 수 없는 알림) */
  resyncAll(): Promise<void> {
    return Promise.all([...this.d.ctls.keys()].map((n) => this.resync(n))).then(() => undefined);
  }

  /** 알림 하나 — 신호일 뿐: 그 버전을 다시 읽는다. 모양이 틀리면 적재된 문서 모두 */
  onNotice(payload: string): void {
    const n = decodeModelVersionStateNotice(payload);
    if (!n) { void this.resyncAll(); return; }
    let name: string;
    try { name = docName(n.areaId, n.ver); } catch { return; }
    if (this.d.ctls.has(name)) void this.resync(name);
  }

  /** DB 행 → 메모리 상태 · 고정 · 연결(적재 직후에도 부른다) */
  async apply(ctl: DocCtl, row: VersionRow | null): Promise<void> {
    const today = todayOf(this.now());
    if (!row) {
      // 영역이 지워졌거나 버전이 없어짐 — 존재 숨김(not-found)으로 닫는다
      for (const c of ctl.connections()) c.close({ code: 4404, reason: 'not-found' });
      this.release(ctl.name);
      return;
    }
    if (row.state !== ctl.state || (row.state !== 'edit' && ctl.frozen !== null)) {
      if (row.state === 'review' && ctl.pendingUpdates > 0) this.d.log(`[collab] review 전환 — ${ctl.name} 저장 대기 ${ctl.pendingUpdates}건(고정 순번 뒤 갱신 — 제출본에는 들지 않음)`);
      await ctl.setState(row.state, today);
    }
    if (row.state === 'edit') {
      const f = dbFreeze(row, new Date(this.now()));
      if (f) {
        await ctl.setFreeze(f, today);
        this.release(ctl.name);
      } else if (ctl.frozen !== null && (ctl.frozen.source === 'db' || !this.memoryAlive(ctl.name, ctl.frozen.key))) {
        if (ctl.frozen.source === 'memory') this.d.log(`[collab] 메모리 고정 만료 — ${ctl.name} key ${ctl.frozen.key}(DB 고정 칸이 생기지 않음) · 쓰기 재개`);
        await ctl.setFreeze(null, today);
        this.release(ctl.name);
      }
    } else {
      this.release(ctl.name);
    }
    if (row.state === 'review') await this.reviewCheck(ctl, today);
  }

  /** review — 연결마다 열람 재검사: 볼 수 없으면 review-hidden으로 닫는다(볼 수 있는 연결은 setState가 readOnly로 바꿨다) */
  async reviewCheck(ctl: DocCtl, today: string): Promise<void> {
    const conns = ctl.connections();
    if (conns.length === 0) return;
    const w = await loadReviewWorld(this.d.store.db, this.d.store.pool, ctl.areaId, ctl.ver, today);
    for (const c of conns) if (!canSeeReview(w, c.context.userId)) c.close({ code: 4403, reason: 'review-hidden' });
  }

  /** 접속 재판정(onAuthenticate)용 — review 버전을 이 사용자가 볼 수 있는가 */
  async canSee(areaId: string, ver: number, userId: string): Promise<boolean> {
    const w = await loadReviewWorld(this.d.store.db, this.d.store.pool, areaId, ver, todayOf(this.now()));
    return canSeeReview(w, userId);
  }

  // ── 만료 정리(D-040 ③) ───────────────────────────────────────────────────────

  startSweeper(): void {
    void this.sweep();
    this.sweepTimer = setInterval(() => { void this.sweep(); }, this.d.cfg.freezeSweepMs);
    this.sweepTimer.unref();
  }

  /** 만료 행을 정리한다 — 이 collab이 푼 수(다른 collab이 먼저 풀면 세지 않음). 겹쳐 돌지 않는다 */
  sweep(): Promise<number> {
    this.sweeping ??= (async () => {
      let n = 0;
      try {
        for (const f of await this.d.store.expiredFreezes()) {
          if (await this.d.store.releaseExpired(f)) { n++; this.d.log(`[collab] 고정 만료 해제 ${f.areaId}:${f.ver} key ${f.key} · 순번 ${f.seq}`); }
        }
      } catch (e) {
        this.d.log(`[collab] 고정 만료 정리 실패 — ${(e as Error).message}(다음 주기에 다시)`);
      }
      return n;
    })().finally(() => { this.sweeping = null; });
    return this.sweeping;
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
    for (const n of [...this.holds.keys()]) this.release(n);
  }
}
