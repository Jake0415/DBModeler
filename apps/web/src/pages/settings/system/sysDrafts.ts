/**
 * 시스템 탭의 저장 전 편집값(초안) — 설정 페이지 한 곳이 가진다(TP2405-04 · R1-01 · R1-02 · R2-01 · R2-02).
 * 시스템 코드별 { 마지막 입력(last) · 저장 요청 중인 값(inFlight) · 서버 기준값(base) }.
 * - 편집(edit): 요청 중이 아니고 마지막 입력 === 기준값이면 지운다(되돌림). 요청 중이면 기준값과 같아져도 지우지 않는다
 * - 저장 성공(settle): 응답의 저장값 === 지금 마지막 입력일 때만 지운다. 다르면 마지막 입력을 남기고 기준값을 저장값으로
 * - 저장 실패(fail): 초안을 그대로 둔다(요청 중 표시만 푼다)
 * - 저장 성공으로 초안이 0이 되면 onDrained 구독자에게 알린다 — 설정 페이지가 열린 버리기 확인 창을 닫고 대기 중 이동을 이어 간다
 * - 시스템 컬럼(공통 설정)도 같은 규칙 — 요청 중(submitCols ~ settleCols · failCols)에는 되돌려도 마지막 입력을 남기고 응답 값과 비교해 정리한다(TP4105b-R202)
 * 화면 전환(탭 · 시스템 바꿈)과 무관하게 동작한다 — 편집 폼이 닫혀도 저장 응답은 여기로 온다.
 */
import type { System } from '@neodb/api-client';
import type { NamingTemplate } from '@neodb/domain';
import { namingChanges } from './sysRules';

export type SysVal = { nm: NamingTemplate; fin: boolean };
/** 시스템 컬럼 두 체크(모든 시스템 공통 — BH-settings-050). 시스템 초안과 같은 떠나기 확인 · 탭 표시에 센다(TP4105b-04) */
/** excl = ‘제외할 테이블 유형’(T-P5-406 · BH-settings-162 — sysColsW2.exclKey 꼴, 없으면 비교하지 않음) */
export type ColVal = { hideInLogical: boolean; codeTableRegOnly: boolean; excl?: string };
const sameCols = (a: ColVal, b: ColVal) => a.hideInLogical === b.hideInLogical && a.codeTableRegOnly === b.codeTableRegOnly && (a.excl ?? '') === (b.excl ?? '');
type Entry = { last: SysVal; inFlight: SysVal | null; base: SysVal };

export const valOf = (s: System): SysVal => ({ nm: s.naming, fin: s.finalModel });
const same = (a: SysVal, b: SysVal) => !namingChanges(a.nm, b.nm) && a.fin === b.fin;

export class SysDrafts {
  private readonly m = new Map<string, Entry>();
  private readonly subs = new Set<() => void>();
  private readonly drainSubs = new Set<() => void>();
  private readonly finSubs = new Set<(code: string, fin: boolean) => void>();
  private colsLast: ColVal | null = null;
  private colsInFlight = false;
  /**
   * 409 뒤 서버 값을 아직 확인하지 못함(F-1492 · F-1493 · F-1494, D-154) — 캐시가 낡았을 수 있어 캐시와 같아도 초안을 지우지 않는다.
   * 실제 다시 읽기 성공(verifyCols) · 저장 성공(settleCols) · 되돌리기 · 버리기에서만 푼다
   */
  private colsStale = false;
  /** 409 뒤 서버 값 확인을 기다리는 조회 감시(TP4G6S1-01 · 02) — 확인 · 되돌리기 · 버리기 · 저장 성공에서 끝낸다 */
  private colsWatch: (() => void) | null = null;
  /** 설정 페이지가 내려감(F-1520) — 그 뒤 늦게 온 409가 감시를 남기지 않게 */
  private disposed = false;
  /** 409 뒤 서버 값 확인 감시를 건다 — 이전 감시는 끝낸다. 이미 확인됐거나 페이지가 내려갔으면 바로 끝낸다 */
  watchCols(stop: () => void): void {
    this.stopColsWatch();
    if (this.disposed || !this.colsStale) return stop();
    this.colsWatch = stop;
  }
  /** 설정 페이지가 내려갈 때(F-1520) — 걸린 감시를 끝내고 확인 못 함 표시를 푼다. 그 뒤의 늦은 409는 감시를 등록하지 못한다 */
  dispose(): void {
    this.disposed = true;
    this.colsStale = false;
    this.stopColsWatch();
  }
  /** 다시 올라옴(StrictMode의 효과 다시 실행 등) — 평소대로 */
  revive(): void {
    this.disposed = false;
  }
  private stopColsWatch(): void {
    const w = this.colsWatch;
    this.colsWatch = null;
    w?.();
  }

  /** 남은 초안 수 — 떠나기 확인(차단기 · beforeunload)은 이것 하나로 */
  get size(): number {
    return this.m.size + (this.colsLast ? 1 : 0);
  }
  /** 시스템 컬럼의 마지막 입력(없으면 null) — 폼을 다시 열 때 이어 받는다 */
  get cols(): ColVal | null {
    return this.colsLast;
  }
  /** 시스템 컬럼 저장 요청 중인지 — 요청 중에는 입력이 서버 값과 같아져도 초안을 지우지 않는다(TP4105b-R202) */
  get colsSaving(): boolean {
    return this.colsInFlight;
  }
  /**
   * 시스템 컬럼 입력이 바뀜 — base = 지금 서버 값. 요청 중이 아니고 같아지면(되돌림) 초안을 지운다.
   * 요청 중이면 같아져도 마지막 입력으로 남긴다 — 응답이 오면 settleCols가 응답 값과 비교해 정리한다(TP4105b-R202)
   */
  editCols(base: ColVal, last: ColVal): void {
    // 서버 값을 확인하지 못한 동안(colsStale)은 base가 낡은 캐시일 수 있어 같아도 지우지 않는다 — 폼 재진입 포함(F-1492)
    if (!this.colsInFlight && !this.colsStale && sameCols(base, last)) {
      this.revertCols();
      return;
    }
    if (this.colsLast && sameCols(this.colsLast, last)) return;
    this.colsLast = last;
    this.emit();
  }
  /** 되돌리기 버튼은 진행 중인 저장과 무관하게 편집값을 버린다. */
  revertCols(): void {
    const was = this.colsStale;
    this.colsStale = false;
    this.stopColsWatch();
    if (!this.colsLast) {
      if (was) this.emit();
      return;
    }
    this.colsLast = null;
    this.emit();
  }
  /** 서버 값을 확인하지 못한 초안이 있는지(409 뒤 다시 읽기 전 · 실패) */
  get colsUnverified(): boolean {
    return this.colsStale;
  }
  /**
   * 실제 다시 읽기 성공(F-1494 — 타임스탬프가 아닌 재조회 결과) — 받은 서버 값과 마지막 입력을 직접 비교해 같으면 정리한다.
   * 요청 중이면 응답(settleCols · failCols)이 정리하므로 확인 표시만 푼다
   */
  verifyCols(server: ColVal): void {
    const was = this.colsStale;
    this.colsStale = false;
    this.stopColsWatch();
    if (this.colsInFlight) {
      if (was) this.emit();
      return;
    }
    if (this.colsLast && sameCols(this.colsLast, server)) this.colsLast = null;
    // 확인 못 함 표시(F-1511)나 초안이 바뀌었으면 알린다
    this.emit();
  }
  /** 모든 시스템이 같은 컬럼을 저장하므로 응답 전까지 다음 요청을 막는다. */
  submitCols(sent: ColVal): boolean {
    if (this.colsInFlight) return false;
    this.colsInFlight = true;
    this.colsLast ??= sent;
    this.emit();
    return true;
  }
  /** 시스템 컬럼 저장 성공 — 요청 중 표시를 풀고, 저장값이 마지막 입력과 같을 때만 지운다. 초안이 0이 되면 onDrained */
  settleCols(saved: ColVal): void {
    this.colsInFlight = false;
    this.colsStale = false;
    this.stopColsWatch();
    const savedLast = this.colsLast !== null && sameCols(this.colsLast, saved);
    if (savedLast) this.colsLast = null;
    this.emit();
    if (savedLast && !this.size) for (const f of [...this.drainSubs]) f();
  }
  /**
   * 시스템 컬럼 저장 실패 — 초안은 그대로(요청 중 표시만 푼다). 마지막 입력이 서버 값(base)과 같으면 그때 지운다.
   * stale = 409(캐시가 낡음) — 서버 값을 다시 확인할 때까지 표시. 이미 확인 못 한 상태면 다른 실패(500 등)에서도 base(낡은 캐시)와 비교하지 않는다(F-1493)
   */
  failCols(base: ColVal | null, stale = false): void {
    this.colsInFlight = false;
    // 버리고 이동(clear)으로 초안이 없거나 페이지가 내려간 뒤의 늦은 409는 확인 못 함으로 두지 않는다(F-1520)
    if (stale && this.colsLast && !this.disposed) this.colsStale = true;
    if (!this.colsStale && base && this.colsLast && sameCols(base, this.colsLast)) this.colsLast = null;
    this.emit();
  }
  /** 그 시스템의 마지막 입력 — 폼을 다시 열 때 이어 받는다 */
  get(code: string): SysVal | undefined {
    return this.m.get(code)?.last;
  }
  /** 초안 수가 바뀌면 알림(useSyncExternalStore용) */
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => {
      this.subs.delete(f);
    };
  };
  /** 저장 성공으로 초안이 0이 되면 알림 */
  onDrained(f: () => void): () => void {
    this.drainSubs.add(f);
    return () => {
      this.drainSubs.delete(f);
    };
  }
  private emit() {
    for (const f of [...this.subs]) f();
  }

  /** 폼의 입력이 바뀜 — base는 지금 서버 기준값 */
  edit(code: string, base: SysVal, last: SysVal): void {
    const e = this.m.get(code);
    const inFlight = e?.inFlight ?? null;
    if (!inFlight && same(last, base)) {
      if (e) {
        this.m.delete(code);
        this.emit();
      }
      return;
    }
    this.m.set(code, { last, inFlight, base });
    if (!e) this.emit();
  }
  /** 저장 요청을 보냄 — 보낸 값을 요청 중인 값으로 */
  submit(code: string, base: SysVal, val: SysVal): void {
    const e = this.m.get(code);
    const had = !!e;
    this.m.set(code, { last: e?.last ?? val, inFlight: val, base });
    if (!had) this.emit();
  }
  /** 저장 성공 — 응답 저장값과 마지막 입력이 같을 때만 지운다 */
  settle(saved: System): void {
    const e = this.m.get(saved.code);
    if (!e) return;
    const v = valOf(saved);
    if (!same(e.last, v)) {
      this.m.set(saved.code, { last: e.last, inFlight: null, base: v });
      return;
    }
    this.m.delete(saved.code);
    this.emit();
    if (!this.size) for (const f of [...this.drainSubs]) f();
  }
  /** 저장 실패 — 초안은 그대로(요청 중 표시만 푼다) */
  fail(code: string): void {
    const e = this.m.get(code);
    if (e) this.m.set(code, { ...e, inFlight: null });
  }
  /**
   * 최종 승인 끄기를 보낸 결과가 ‘확인 요청으로 감’ 또는 ‘409 no_confirmer’ — 끄기는 저장되지 않았으므로 초안에서 뺀다(TP4105-01 · BH-settings-052).
   * 마지막 입력의 fin이 아직 보낸 값(sent)일 때만 적용 중 값(to)으로 돌린다 — 요청 뒤 사용자가 바꾼 값(명명 템플릿 · 다시 켠 체크)은 그대로.
   * settle · fail 뒤에 부른다(요청 중 표시가 풀린 뒤). 마지막 입력이 기준값과 같아지면 초안을 지운다. 열린 폼은 onFin으로 체크를 맞춘다
   */
  dropFin(code: string, sent: boolean, to: boolean): void {
    const e = this.m.get(code);
    if (!e || e.last.fin !== sent) return;
    const last = { ...e.last, fin: to };
    const drop = !e.inFlight && same(last, e.base);
    if (drop) this.m.delete(code);
    else this.m.set(code, { ...e, last });
    for (const f of [...this.finSubs]) f(code, to);
    if (!drop) return;
    this.emit();
    if (!this.size) for (const f of [...this.drainSubs]) f();
  }
  /** dropFin으로 마지막 입력의 fin이 바뀌면 알림 — 그 시스템의 열린 폼(새로 마운트된 폼 포함)이 체크를 맞춘다 */
  onFin(f: (code: string, fin: boolean) => void): () => void {
    this.finSubs.add(f);
    return () => {
      this.finSubs.delete(f);
    };
  }
  /** 버리고 이동 */
  clear(): void {
    this.colsStale = false;
    this.stopColsWatch();
    if (!this.size) return;
    this.m.clear();
    this.colsLast = null;
    this.emit();
  }
}
