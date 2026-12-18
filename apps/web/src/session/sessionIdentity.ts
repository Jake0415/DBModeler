/**
 * 계정 정체 바뀜(D-056) — /auth/me 응답의 정체(사용자 id + 역할 · 조회 범위 서명)를 직전에 확인한 나와 비교하는 한 곳.
 * - 바뀌었을 때만 나(me) 밖의 queryClient 캐시를 모두 처음 상태로 되돌리고(열린 화면은 로딩으로 그리고 새 계정으로 다시 묻는다) 정체 epoch를 올린다.
 * - 같은 정체로 다시 확인한 것(경로 이동 · DDL 권한 재확인)은 아무것도 지우지 않는다 — 진행 중인 조회를 취소하지 않음(TP2407f-R2-01).
 * - 직전 나가 없으면(첫 확인 · 로그인 · 로그아웃이 캐시를 이미 비움) 비교하지 않는다.
 * 조회 범위 서명 = 역할 · 담당 시스템 · 구분(/auth/me에 있는 값 — viewScope 자체는 응답에 없다).
 */
import { useSyncExternalStore } from 'react';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { Me } from '@neodb/api-client';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

const isMeKey = (k: QueryKey): boolean => k[0] === ME_QUERY_KEY[0] && k[1] === ME_QUERY_KEY[1];

/** 정체 서명 — 사용자 · 역할 · 담당 시스템 · 구분 */
export const identityOf = (m: Me): string => JSON.stringify([m.id, [...m.roles].sort(), [...m.systems].sort(), m.kind]);

let epoch = 0;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** 지금 정체 epoch — 변경(저장 · 등록)을 시작할 때 잡아 두고, 완료 때 같을 때만 공유 캐시에 반영한다(TP2407f-R4-01) */
export const identityEpochNow = (): number => epoch;

/** 정체 epoch — 계정 정체가 바뀔 때마다 하나 오른다(시스템 바꾸기 메뉴 · 가져오기 판정이 키에 넣어 새로 묻는다) */
export const useIdentityEpoch = (): number => useSyncExternalStore(subscribe, () => epoch);

/**
 * 나 응답(next)을 캐시에 쓰기 전에 부른다. 직전 나와 정체가 다르면 me 밖 캐시를 되돌리고 epoch를 올린 뒤 true.
 * resetQueries = 데이터를 비우고(열린 화면에 이전 계정 값이 남지 않음 — removeQueries는 열린 관찰자에 알리지 않는다) 열린 조회는 새로 묻는다.
 */
export function applyIdentity(qc: QueryClient, next: Me): boolean {
  const prev = qc.getQueryData<Me>(ME_QUERY_KEY);
  if (!prev || identityOf(prev) === identityOf(next)) return false;
  switchIdentity(qc);
  return true;
}

/**
 * 세션 끝 · 새 로그인 — 캐시를 모두 비우고 epoch를 올린다(TP6403-01). 비운 뒤에는 applyIdentity가 비교할 직전 나가 없어
 * epoch가 그대로 남으므로, 여기서 올려 앞 세션의 계정별 보관물(데이터 타입 Pins · 멱등 키)과 늦은 응답을 함께 버린다.
 */
export function endSession(qc: QueryClient): void {
  qc.clear();
  bumpEpoch();
}

/**
 * 확인된 세션의 나 조회가 401 — 그 조회 함수 안에서(같은 흐름) 이전 계정 보호 데이터를 비우고 epoch를 올린다(F-1771 · TP6403-RR2-04).
 * 나(me) 조회는 지금 진행 중인 자기 자신이라 지우지 않는다(지우면 401 결과 · 로그인 갈래를 잃는다) — 나 밖 조회 · 변경 캐시만 지운다.
 * 되돌리기(resetQueries)가 아니라 지우기 — 열린 조회를 끝난 세션으로 다시 묻지 않는다. 남은 나는 로그인 화면이 endSession으로 비운다.
 */
export function dropSessionData(qc: QueryClient): void {
  qc.removeQueries({ predicate: (q) => !isMeKey(q.queryKey) });
  qc.getMutationCache().clear();
  bumpEpoch();
}

/**
 * 세션 끝이 확인된 곳에서 epoch만 올린다(TP6403-RR1-01).
 * 로그아웃 · 유휴 만료 · 다른 탭 로그아웃은 endSession(캐시 + epoch), 나 조회 401은 dropSessionData(나 밖 캐시 + epoch)를 부른다.
 */
export function bumpEpoch(): void {
  epoch += 1;
  subs.forEach((f) => f());
}

/**
 * 계정 정체 전환 한 곳 — 나 밖 캐시를 되돌리고 epoch를 올린다(계정별 간직본 · 멱등 키가 버려진다).
 * 나 캐시 유무와 상관없이 정체가 바뀐 것을 이미 안 호출부(applyIdentity · 행위자 거절 다시 확인)가 부른다(TP3003-R1-01).
 */
export function switchIdentity(qc: QueryClient): void {
  void qc.resetQueries({ predicate: (q) => !isMeKey(q.queryKey) });
  bumpEpoch();
}
