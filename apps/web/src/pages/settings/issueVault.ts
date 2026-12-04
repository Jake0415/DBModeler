/**
 * 발급 보관소 — 등록 · 비밀번호 초기화가 서버에서 한 번만 받는 임시 비밀번호를 대상 계정 id와 함께 둔다(TP109-13 · 15, 수정 3 구조).
 * - 설정 페이지가 하나 만들어(SettingsPage) 사용자 탭 · 패널 · 창이 구독한다(useSyncExternalStore). 요청은 issue()로 보내고 응답도
 *   이 보관소가 받는다 — 목록 오류 · 다시 읽기 · 선택 바뀜 · 패널 언마운트와 상관없이 응답을 버리지 않는다.
 * - 창은 보관소에 값이 있으면 그려진다. 값을 지우는 때는 창 닫기(close)와, 창이 보인 뒤 선택 계정이 바뀐 때(화면이 close를 부른다)뿐이다.
 * - 값은 비공개 필드에만(상태 · 쿼리 캐시 · 주소 · 저장소 · 로그에 넣지 않는다 — 지시서 9번). 스냅숏에는 대상 · 이름 · 계정만.
 */
import { useSyncExternalStore } from 'react';
import type { UserItem } from '@neodb/api-client';

export type IssueKind = 'create' | 'reset';

/** 서버가 발급한 결과 — 대상 계정과 임시 비밀번호 */
export interface Issued {
  user: UserItem;
  tempPassword: string;
}

export interface IssueSnap {
  /** 응답 대기 중인 발급(한 번에 하나) */
  pending: { forId: string; kind: IssueKind } | null;
  /** 창에 보일 발급 — seq는 새 발급마다 올라간다(화면이 ‘처음 보는 발급’을 가린다) */
  shown: { seq: number; kind: IssueKind; forId: string; user: UserItem } | null;
}

export class IssueVault {
  #snap: IssueSnap = { pending: null, shown: null };
  #value: string | null = null;
  #seq = 0;
  readonly #subs = new Set<() => void>();

  readonly subscribe = (fn: () => void): (() => void) => {
    this.#subs.add(fn);
    return () => {
      this.#subs.delete(fn);
    };
  };

  readonly snapshot = (): IssueSnap => this.#snap;

  /** 창에 보일 임시 비밀번호(없으면 null) */
  value(): string | null {
    return this.#value;
  }

  #set(next: IssueSnap): void {
    this.#snap = next;
    for (const fn of this.#subs) fn();
  }

  /**
   * 발급 요청 — run의 응답을 이 보관소가 받는다. accept가 성공 응답에서 결과를 꺼내면(그 안에서 목록 캐시 반영 등도 한다) 값을 보관하고 창을 띄운다.
   * 대기 중인 발급이 있으면 보내지 않는다(undefined). 던지면 undefined(부르는 쪽이 실패 문구).
   */
  async issue<R>(forId: string, kind: IssueKind, run: () => Promise<R>, accept: (r: R) => Issued | null): Promise<R | undefined> {
    if (this.#snap.pending) return undefined;
    this.#set({ ...this.#snap, pending: { forId, kind } });
    let r: R | undefined;
    let got: Issued | null = null;
    try {
      r = await run();
      got = accept(r);
    } catch {
      r = undefined;
    }
    if (got) {
      this.#value = got.tempPassword;
      this.#set({ pending: null, shown: { seq: ++this.#seq, kind, forId: got.user.id, user: got.user } });
    } else {
      this.#set({ ...this.#snap, pending: null });
    }
    return r;
  }

  /** 값을 지우고 창을 닫는다 */
  close(): void {
    this.#value = null;
    if (this.#snap.shown) this.#set({ ...this.#snap, shown: null });
  }

  toString(): string {
    return '[IssueVault]';
  }

  toJSON(): string {
    return '[IssueVault]';
  }
}

export function useIssueSnap(v: IssueVault): IssueSnap {
  return useSyncExternalStore(v.subscribe, v.snapshot);
}

/** 등록 양식의 발급 대상 표시 — 계정 ID와 겹치지 않는 값(ID는 영문 소문자 · 숫자) */
export const NEW_TARGET = '#new';
