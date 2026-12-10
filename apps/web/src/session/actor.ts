/**
 * 쓰기 요청 행위자 확인(F-721 · D-077 · T-P3-003) — 화면 쪽 한 곳.
 * - 공급: 쓰기 요청(POST · PUT · PATCH · DELETE, 로그인 · 로그아웃 제외 — 판정은 @neodb/api-client)에 붙일 ‘화면이 아는 계정 id’를
 *   **요청마다** 읽는다. 셸이 확인한 나(/auth/me 캐시)의 id가 먼저, 없으면 로그인 화면이 아는 계정(임시 비밀번호 변경 단계 — /auth/me 전)이다.
 *   둘 다 없으면(로그인 전 · 로그아웃 뒤) 빈 값 → 헤더를 붙이지 않는다.
 * - 감지: 응답이 409 SESSION_ACTOR_MISMATCH면 구독자(셸의 ActorMismatchWatch)에 알린다. 공용 클라이언트와 공용 클라이언트 밖 fetch(올리기 ·
 *   내려받기)가 같은 감싸기를 지난다. 응답은 그대로 돌려준다(화면은 자기 실패 처리를 그대로 한다).
 * - 다시 확인: /auth/me로 지금 계정을 읽어 계정이 바뀌었는지 가른다(recheckActor). 바뀌었으면 D-056 계정 정체 바뀜 처리(applyIdentity —
 *   나 밖 캐시를 비우고 정체 epoch를 올림 → 계정별 패널의 간직본 · 멱등 키가 버려진다).
 * 권한(403)과는 섞지 않는다 — 권한표 행이 아니다.
 */
import type { QueryClient } from '@tanstack/react-query';
import { createApiClient, type ApiClient, type Me } from '@neodb/api-client';
import { ACTOR_HEADER, ACTOR_MISMATCH_CODE } from '@neodb/domain';
import { applyIdentity, ME_QUERY_KEY, switchIdentity } from './sessionIdentity';
import { watchStateFetch } from '../shell/crossTab';

type Source = () => string | null;

let loginActor: string | null = null;

/** 로그인 화면이 아는 계정(임시 비밀번호 변경 단계) — 단계를 떠나거나 화면을 떠나면 null로 지운다 */
export function setLoginActor(id: string | null): void {
  loginActor = id;
}

/** 나 캐시(/auth/me) id → 없으면 로그인 화면이 아는 계정 → 없으면 null */
export function actorSource(qc: QueryClient): Source {
  return () => qc.getQueryData<Me>(ME_QUERY_KEY)?.id ?? loginActor;
}

let source: Source = () => loginActor;

/** 지금 화면이 아는 계정 id — 공용 클라이언트 밖 쓰기(FormData 올리기 · 파일 내려받기)가 actorHeaders()에 넘긴다 */
export function currentActor(): string | null {
  return source();
}

/** 계정 바뀜을 제자리에서 처리하는 화면의 콜백(엑셀 일괄 BH-126) */
export type ActorHolder = (me: Me) => void;
/**
 * 거절 알림 — origin = 거절된 요청을 **시작할 때** 등록돼 있던 제자리 처리 화면(없으면 undefined),
 * sent = 그 요청에 실어 보낸 계정 id(행위자 헤더 — 없으면 null). 계정 바뀜 판정은 이 값 기준이다(TP3106-R3-02 · T-P3-003 · D-056)
 */
type MismatchListener = (origin: ActorHolder | undefined, sent: string | null) => void;

const listeners = new Set<MismatchListener>();

/** 행위자 거절을 받을 때마다 부른다 — 끊는 함수를 돌려준다 */
export function onActorMismatch(f: MismatchListener): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

const holders: ActorHolder[] = [];

/**
 * 계정 바뀜을 화면이 제자리에서 처리한다(엑셀 일괄 BH-126 — 목업 staleRoleToast: 화면에 남아 안내 + [새로고침], 처리는 막힘).
 * 제자리 처리는 **그 화면이 시작한 요청이 그 화면에 있는 동안** 거절됐을 때만이다(actorChangeHolderFor — TP3106-R2-02).
 * 화면을 떠나면 끊는다(돌려준 함수). 마지막에 등록한 것이 지금 화면이다.
 */
export function holdActorChange(f: ActorHolder): () => void {
  holders.push(f);
  return () => {
    const i = holders.lastIndexOf(f);
    if (i >= 0) holders.splice(i, 1);
  };
}

/** 지금 화면의 제자리 처리 — 없으면 undefined */
export function actorChangeHolder(): ActorHolder | undefined {
  return holders[holders.length - 1];
}

/**
 * 거절된 요청들(origins — 요청을 시작할 때의 제자리 처리 화면)을 제자리에서 처리할 화면.
 * 지금 화면이 등록돼 있고 **모든** 거절이 바로 그 등록(같은 화면 인스턴스)에서 시작했을 때만 그 콜백, 아니면 undefined → 셸 공용 처리
 * (첫 화면 이동 + 바뀐 계정 안내, T-P3-003). 다른 화면에서 보낸 요청 · 화면을 떠났다 다시 들어온 뒤 도착한 응답은 공용 처리다(TP3106-R2-02).
 */
export function actorChangeHolderFor(origins: ReadonlyArray<ActorHolder | undefined>): ActorHolder | undefined {
  const now = actorChangeHolder();
  return now && origins.length > 0 && origins.every((o) => o === now) ? now : undefined;
}

/**
 * 받은 실패가 행위자 거절(409 SESSION_ACTOR_MISMATCH)인가 — 화면의 실패 해석이 **업무 409(상태 충돌 · 중복 등)보다 앞에서** 거르는 공용 판별(TP3003-02).
 * 거절 안내 · 계정 바뀜 처리는 셸(ActorMismatchWatch)이 한 번만 한다 — 화면은 자기 안내를 내지 않는다(셸 밖인 로그인 화면만 직접 처리).
 * 서버가 처리하지 않은 요청이라 멱등 키는 확정(버림)으로 다룬다 — 같은 키를 다시 보내지 않는다.
 */
export function actorRefused(r: { status?: number; error?: { code?: unknown } | null } | null | undefined): boolean {
  return !!r && r.status === 409 && r.error?.code === ACTOR_MISMATCH_CODE;
}

/** 응답이 행위자 거절(409 SESSION_ACTOR_MISMATCH)인가 — 본문은 복사본으로 읽는다(원래 응답 본문은 그대로) */
async function isActorMismatch(res: Response): Promise<boolean> {
  if (res.status !== 409) return false;
  try {
    const body = (await res.clone().json()) as unknown;
    return typeof body === 'object' && body !== null && (body as { code?: unknown }).code === ACTOR_MISMATCH_CODE;
  } catch {
    return false;
  }
}

/** 요청에 붙은 행위자 헤더 값 — 없으면 null */
function sentActor(input: RequestInfo | URL, init: RequestInit | undefined): string | null {
  if (init?.headers) return new Headers(init.headers).get(ACTOR_HEADER);
  return input instanceof Request ? input.headers.get(ACTOR_HEADER) : null;
}

/**
 * fetch 감싸기 — 행위자 거절이면 구독자에 알리고 응답은 그대로.
 * 성공한 상태 쓰기는 다른 탭에 알린다(BH-_shell-063 — shell/crossTab): 공용 클라이언트와 공용 클라이언트 밖 쓰기(엑셀 업로드 등)가
 * 모두 이 감싸기를 지나므로 여기 한 곳에서 실제 변경 작업 기준으로 알린다(TP3705-03).
 */
export function watchActorFetch(fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)): typeof fetch {
  const inner = watchStateFetch(fetchFn);
  return async (input, init) => {
    // 요청을 시작한 화면 — 응답이 다른 화면에서 도착해도 그 화면이 가로채지 않게(TP3106-R2-02)
    const origin = actorChangeHolder();
    // 요청에 실어 보낸 계정 — 응답이 올 때 나 캐시가 이미 바뀌었어도 보낸 때의 계정으로 판정한다(TP3106-R3-02)
    const sent = sentActor(input, init);
    const res = await inner(input, init);
    if (await isActorMismatch(res)) listeners.forEach((f) => f(origin, sent));
    return res;
  };
}

/**
 * 앱 API — 행위자 공급 + 거절 감지를 붙인 공용 클라이언트(main.tsx · 시험이 같은 것을 쓴다).
 * 공용 클라이언트 밖 쓰기가 같은 계정을 읽도록 currentActor()의 공급원도 이 queryClient로 묶는다.
 */
export function createAppApi(qc: QueryClient, fetchFn?: typeof fetch): ApiClient {
  source = actorSource(qc);
  // 성공한 상태 쓰기는 같은 브라우저의 다른 탭에 알린다(BH-_shell-063 — watchActorFetch 안에서 한 번)
  return createApiClient({ actor: source, fetch: watchActorFetch(fetchFn ?? ((...a) => globalThis.fetch(...a))) });
}

/**
 * 거절 하나의 판정 기준 계정 — 실어 보낸 계정 id, 헤더가 없던 요청은 **그 거절이 도착한 때**의 나 캐시(둘 다 없으면 null → recheckActor의 prevId).
 * 확인을 기다리는 사이 겹쳐 온 헤더 없는 거절에 확인 시작 때의 이전 캐시 계정을 씌워 첫 화면으로 보내지 않는다(F-1091).
 */
export const refusedActor = (qc: QueryClient, sent: string | null): string | null => sent || (qc.getQueryData<Me>(ME_QUERY_KEY)?.id ?? null);

export type ActorRecheck = { kind: 'changed'; me: Me } | { kind: 'same' } | { kind: 'failed' };

/** 거절된 요청들에 실어 보낸 계정 id — 헤더가 없던 요청은 null */
type SentActors = ReadonlyArray<string | null>;

/**
 * 거절 뒤 다시 확인 — /auth/me로 지금 계정을 읽는다.
 * - 실패(401 · 403 · 네트워크): 나 조회를 무효화한다 → 세션 확인(SessionGate)이 로그인 · 오류 화면 갈래로 보낸다.
 * - 계정 id가 바뀜: D-056 처리(applyIdentity → 나 밖 캐시 비움 · epoch 올림) 뒤 나 캐시를 새 계정으로.
 * - 같은 계정(헤더 빠짐 등): 정체(역할 · 범위)만 맞추고 'same'.
 * 바뀜 판정의 앞 계정: sent(거절된 요청들에 실어 보낸 계정 id — 셸) 전체, 하나라도 지금 계정과 다르면 바뀜.
 * 셸은 헤더가 없던 거절을 도착한 때의 나 캐시 계정으로 채워 넘긴다(refusedActor — F-1091). 남은 null · sent가 없는 호출은 확인을 시작할 때의 나 캐시 → 없으면 prevId(호출부가 아는 계정)로 본다.
 * sent는 **응답을 받은 뒤** 읽는다 — 기다리는 사이 묶인 거절도 판정에 든다(TP3106-R4-01). 함수면 그때 한 번 부른다(셸이 묶음을 닫는 자리).
 * 보낸 계정 기준이라, 다른 확인이 나 캐시를 먼저 새 계정으로 바꿔 둔 뒤 도착한 늦은 거절도 ‘바뀜’이다(TP3106-R3-02 · T-P3-003 · D-056).
 * 정체 전환(나 밖 캐시 비움 · epoch)은 나 캐시 기준 — 캐시가 이미 새 계정이면 다시 비우지 않는다.
 */
export async function recheckActor(
  api: ApiClient,
  qc: QueryClient,
  opts: { prevId?: string; sent?: SentActors | (() => SentActors); signal?: AbortSignal } = {},
): Promise<ActorRecheck> {
  // 보낸 계정을 모르는 거절의 앞 계정 = 나 캐시, 없으면(로그인 화면은 캐시를 비운 채 셸 밖) 호출부가 아는 계정(TP3003-R1-01)
  const prevId = qc.getQueryData<Me>(ME_QUERY_KEY)?.id ?? opts.prevId;
  // 신호가 없으면 던지지 않는다 — 네트워크 실패도 ok: false(api-client). 신호로 끊으면 호출부가 받는다
  const r = await api.call('authGetMe', opts.signal ? { signal: opts.signal } : {});
  // 응답이 도착한 뒤 · 처리 전에 끊겼으면(화면을 떠남) 무효화 · 계정 전환 · 캐시 기록 전에 끝낸다(TP3003-R2-01 · TP108-03).
  // 끊긴 요청과 같이 AbortError로 던진다 — 호출부는 결과를 쓰지 않는다
  opts.signal?.throwIfAborted();
  if (!r.ok) {
    void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    return { kind: 'failed' };
  }
  const sent = typeof opts.sent === 'function' ? opts.sent() : opts.sent;
  const changed = (sent?.length ? sent : [null]).some((id) => (id || prevId) !== r.data.id);
  // 나 캐시가 다른 계정이면(캐시가 없으면 판정대로) 정체 전환(epoch 올림) — 같으면 정체(역할 · 범위)만 맞춘다
  const cachedNow = qc.getQueryData<Me>(ME_QUERY_KEY)?.id;
  const cacheMoved = cachedNow ? cachedNow !== r.data.id : changed;
  if (cacheMoved) switchIdentity(qc);
  else applyIdentity(qc, r.data);
  qc.setQueryData(ME_QUERY_KEY, r.data);
  return changed ? { kind: 'changed', me: r.data } : { kind: 'same' };
}

/** 계정이 바뀌어 첫 화면으로 보낼 때의 안내(디자인 가이드 §11.2 실패 형식 — ‘다른 탭’ 표현을 쓰지 않는다, TP103-01) */
export const actorChangedText = (me: Pick<Me, 'id' | 'name'>): string =>
  `요청을 처리하지 않았습니다. 로그인한 계정이 바뀌었습니다(지금 계정: ${me.name} · ${me.id}). 첫 화면에서 다시 시작하세요`;

/** 같은 계정인데 거절됨(헤더 빠짐 등) */
export const ACTOR_SAME_TEXT = '요청을 처리하지 않았습니다. 요청에 계정 확인 정보가 없습니다. 화면을 새로 고친 뒤 다시 하세요';
