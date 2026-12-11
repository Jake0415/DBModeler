/**
 * 저장한 분석(termDraft) 맞추기 — 저장 · 지우기를 한 줄로 세우고 다른 탭 · 다른 계정 · 떠날 때를 다룬다(T-P3-603 수정 1).
 * - 시작한 계정 · 정체 epoch가 달라지면(same) 보내지도, 응답을 처리하지도 않는다.
 * - 409(다른 탭이 먼저 저장) = 멈추고 알린다 — 사용자가 takeLatest · keepMine 중 고른다. 다시 읽기가 404면(다른 탭이 지움) 되살리지 않는다.
 * - 지우기 = 다시 읽은 판이 이 탭이 마지막으로 알던 판일 때만(계약 DELETE에 판이 없어 읽기 ↔ 지우기 사이의 짧은 틈은 남는다).
 * - 떠날 때 = keepalive로 보내고, 세션 저장소에도 두어 다음에 열 때 확인한다(64KB를 넘으면 세션 저장소만).
 */
import { actorHeaders, type ApiClient, type ApiResult } from '@neodb/api-client';
import type { TermDraft } from '@neodb/domain';
import { currentActor } from '../../session/actor';
import { sigOf } from '../standardize/flow';
import { deleteDraft, getDraft, saveDraft, type TermDraftSaved } from './port';

/** conflict 다른 탭이 먼저 저장함 · gone 다른 탭이 지움 · unsaved 지난번에 저장하지 못한 것을 이번에도 저장하지 못함 */
export type DraftNotice = 'conflict' | 'gone' | 'unsaved';
interface Stash {
  rev: number;
  draft: TermDraft;
}
/** 브라우저 keepalive 본문 한도(64KB)보다 조금 작게 */
const KEEPALIVE_MAX = 60_000;
export const stashKey = (uid: string, areaId: string): string => `neodb-wiz-draft:${uid}:${areaId}`;

export class DraftSync {
  /** 이 탭이 마지막으로 안 판(없으면 0) */
  private rev = 0;
  /** 아직 저장하지 못한 본문 */
  private body: TermDraft | null = null;
  private sending = false;
  private held = false;
  private gone = false;
  /** 세션 저장소에서 되살리는 중 — body가 그 임시 초안이다. 저장되거나 사용자가 고를 때까지 화면의 저장본으로 바꾸지 않는다 */
  private recover = false;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly key: string;

  constructor(
    private readonly api: ApiClient,
    private readonly areaId: string,
    uid: string,
    private readonly same: () => boolean,
    private readonly notify: (n: DraftNotice) => void,
  ) {
    this.key = stashKey(uid, areaId);
  }

  private enqueue<T>(f: () => Promise<T>): Promise<T> {
    const p = this.chain.then(f);
    this.chain = p.catch(() => {});
    return p;
  }

  /* ---------- 세션 저장소 ---------- */
  stash(): void {
    if (!this.body || this.gone || this.recover || !this.same()) return; // 되살리는 중이면 이미 들어 있다(그때의 판 그대로)
    try {
      sessionStorage.setItem(this.key, JSON.stringify({ rev: this.rev, draft: this.body } satisfies Stash));
    } catch {
      // 가득 참 · 막힘 — 서버 저장만
    }
  }
  private clearStash(): void {
    try {
      sessionStorage.removeItem(this.key);
    } catch {
      // 막힘
    }
  }
  private readStash(): Stash | null {
    try {
      return JSON.parse(sessionStorage.getItem(this.key) ?? 'null') as Stash | null;
    } catch {
      return null;
    }
  }

  /* ---------- 열기 · 저장 ---------- */
  open(): Promise<TermDraftSaved | null> {
    return this.enqueue(async () => {
      if (!this.same()) return null;
      const g = await getDraft(this.api, this.areaId);
      if (!this.same()) return null;
      const s = this.readStash();
      if (!g.ok && g.status !== 404) {
        if (s) this.keep(s, 'unsaved');
        return null;
      }
      const saved = g.ok ? g.data : null;
      this.rev = saved?.rev ?? 0;
      if (!s) return saved;
      if (saved ? sigOf(saved.draft) === sigOf(s.draft) : s.rev > 0) {
        // 이미 닿았거나 · 그사이 지워짐(되살리지 않는다)
        this.clearStash();
        return saved;
      }
      if (s.rev !== this.rev) {
        this.keep(s, 'conflict');
        return saved;
      }
      this.body = s.draft;
      this.recover = true;
      const r = await this.push().catch(() => null);
      if (r) return r;
      if (!this.same()) return null;
      // 409는 push가 알렸고, 다시 보내도 같은 실패면 본문이 비었다
      if (this.body && !this.held) this.keep(s, 'unsaved');
      return saved;
    });
  }
  /** 임시 초안을 지킨다 — 고를 때까지 저장을 멈춤 */
  private keep(s: Stash, why: DraftNotice): void {
    if (why === 'unsaved') this.rev = s.rev;
    this.body = s.draft;
    this.recover = true;
    this.held = true;
    this.notify(why);
  }
  /** 임시 초안을 지키는 중 */
  get recovering(): boolean {
    return this.recover;
  }
  set(b: TermDraft): void {
    if (!this.gone && !this.recover) this.body = b;
  }
  /** 새로 분석 — 다른 탭이 지운 뒤라도 새 분석은 저장한다 */
  renew(): void {
    if (!this.gone) return;
    this.gone = false;
    this.rev = 0;
  }
  flush(): void {
    if (this.body) void this.enqueue(() => this.push()).catch(() => {});
  }
  async finish(): Promise<void> {
    this.flush();
    await this.chain;
  }
  dirty(): boolean {
    return !this.gone && (this.sending || this.body !== null);
  }

  private async push(): Promise<TermDraftSaved | null> {
    const b = this.body;
    if (!b || this.held || this.gone || !this.same()) return null;
    this.sending = true;
    let r: ApiResult<TermDraftSaved>;
    try {
      r = await saveDraft(this.api, this.areaId, this.rev, b);
    } finally {
      this.sending = false;
    }
    if (!this.same()) return null;
    if (r.ok) return this.accept(r.data, b);
    if (r.status === 409 && r.error.code === 'CONFLICT_STALE_REVISION') {
      const g = await getDraft(this.api, this.areaId);
      if (!this.same()) return null;
      if (g.ok && sigOf(g.data.draft) === sigOf(b)) return this.accept(g.data, b); // 먼저 보낸 것이 닿아 있었음
      if (!g.ok && g.status === 404) {
        this.lost();
        return null;
      }
      this.held = true;
      this.notify('conflict');
    } else if ([400, 403, 404, 413, 422].includes(r.status) && this.body === b) {
      // 다시 보내도 같다
      this.body = null;
      this.recover = false;
      this.clearStash();
    }
    return null;
  }
  private accept(s: TermDraftSaved, sent: TermDraft): TermDraftSaved {
    this.rev = s.rev;
    if (this.body === sent) {
      this.body = null;
      this.recover = false;
      this.clearStash();
    }
    return s;
  }
  private lost(): void {
    this.gone = true;
    this.held = false;
    this.recover = false;
    this.body = null;
    this.rev = 0;
    this.clearStash();
    this.notify('gone');
  }

  /* ---------- 다른 탭과 겹침 ---------- */
  /** 최신 판으로 — 이 탭 것은 버린다(그사이 지워졌거나 읽지 못하면 null) */
  takeLatest(): Promise<TermDraftSaved | null> {
    return this.resolve((s) => {
      this.body = null;
      this.recover = false;
      this.clearStash();
      return Promise.resolve(s);
    });
  }
  /** 이 탭 것을 최신 판 위에 저장 */
  keepMine(): Promise<TermDraftSaved | null> {
    return this.resolve(async (s) => {
      if (!this.body) return s;
      const r = await this.push().catch(() => null);
      if (!r && this.recover) this.held = true; // 또 실패 — 계속 지킨다
      return r;
    });
  }
  private resolve(then: (s: TermDraftSaved | null) => Promise<TermDraftSaved | null>): Promise<TermDraftSaved | null> {
    return this.enqueue(async () => {
      if (!this.same()) return null;
      const g = await getDraft(this.api, this.areaId);
      if (!this.same()) return null;
      // 임시 초안이 서버에 저장된 적 없으면(판 0) 404는 지워진 것이 아니다
      const fresh = this.recover && this.rev === 0;
      if (!g.ok && !(g.status === 404 && fresh)) {
        if (g.status === 404) this.lost();
        return null;
      }
      this.rev = g.ok ? g.data.rev : 0;
      this.held = false;
      return then(g.ok ? g.data : null);
    });
  }

  /* ---------- 지우기 ---------- */
  /** chosen = 사용자가 [새로 분석]을 골랐다 — 아니면 임시 초안을 지키는 동안 지우지 않는다 */
  drop(chosen = false): Promise<'deleted' | 'kept' | 'failed'> {
    if (this.recover && !chosen) return Promise.resolve('kept');
    if (chosen) {
      this.recover = false;
      this.held = false;
    }
    this.body = null;
    this.clearStash();
    return this.enqueue(async () => {
      if (!this.same()) return 'failed' as const;
      const g = await getDraft(this.api, this.areaId);
      if (!this.same()) return 'failed' as const;
      if (g.ok) {
        if (g.data.rev !== this.rev) return 'kept' as const;
        const d = await deleteDraft(this.api, this.areaId);
        if (!this.same() || (!d.ok && d.status !== 404)) return 'failed' as const;
      } else if (g.status !== 404) return 'failed' as const;
      this.rev = 0;
      return 'deleted' as const;
    }).catch(() => 'failed' as const);
  }

  /* ---------- 떠날 때(새로고침 · 탭 닫기) ---------- */
  leave(): void {
    const b = this.body;
    if (!b || this.gone || !this.same()) return;
    this.stash();
    const json = JSON.stringify(b);
    if (this.held || new TextEncoder().encode(json).length > KEEPALIVE_MAX) return;
    void fetch(`/api/v1/areas/${encodeURIComponent(this.areaId)}/term-draft`, {
      method: 'PUT', keepalive: true, credentials: 'same-origin', body: json,
      headers: { accept: 'application/json', 'content-type': 'application/json', 'If-Match': String(this.rev), ...actorHeaders(currentActor()) },
    })
      .then(async (r) => {
        // 뒤로 돌아와(bfcache) 화면이 살아 있으면 그 판부터
        if (!r.ok) return;
        const s = (await r.json()) as TermDraftSaved;
        if (this.same()) this.accept(s, b);
      })
      .catch(() => {});
  }
}
