/**
 * 행위자 거절(409 SESSION_ACTOR_MISMATCH) 처리 — 셸에 하나(토스트 · 라우터 안). 순서(D-077 뼈대 3 · D-056):
 * 1. 거절을 받으면(session/actor watchActorFetch) /auth/me로 지금 계정을 다시 확인한다. 거절이 겹쳐 와도 확인은 한 번씩만.
 *    바뀜 판정은 거절된 요청에 실어 보낸 계정 id 기준이다(나 캐시가 그새 바뀌었어도 — TP3106-R3-02). 확인을 기다리는 사이 온 거절까지
 *    응답을 받은 뒤 함께 보고, 하나라도 지금 계정과 다르면 바뀜이다(TP3106-R4-01).
 * 2. 계정이 바뀌었으면: 나 밖 캐시 비움 · 정체 epoch 올림(applyIdentity — 계정별 패널의 간직본 · 멱등 키가 버려진다) →
 *    첫 화면(/)으로 세션 종료 표지와 함께 이동(미저장 확인 없이 — 앞 계정의 입력이다) → 바뀐 계정 안내(오류 토스트, [닫기]로만 닫힘).
 *    단, 거절된 요청을 **시작한 화면과 지금 화면이 모두** 제자리 처리를 등록한 같은 화면(holdActorChange — 엑셀 일괄 BH-126)이면
 *    옮기지 않고 그 화면에 새 계정을 넘긴다. 다른 화면에서 보낸 요청 · 화면을 떠났다 다시 들어온 뒤 도착한 응답은 공용 처리(TP3106-R2-02).
 * 3. 같은 계정(헤더 빠짐 등)이면: 오류 안내 토스트만. 화면은 그대로 두고, 보낸 요청은 다시 보내지 않는다(새 요청은 새 멱등 키).
 * 4. 다시 확인이 실패하면(401 등): 나 조회를 무효화해 세션 확인 갈래(로그인 · 오류 화면)로 넘긴다.
 */
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useApi } from '../context';
import { flashState, useToast } from '../shell/Toast';
import { ACTOR_SAME_TEXT, actorChangeHolderFor, actorChangedText, onActorMismatch, recheckActor, refusedActor, type ActorHolder } from './actor';
import { exitState } from './sessionExit';

export function ActorMismatchWatch() {
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  /** 지금 다시 확인에 묶인 거절들 — 시작 화면(origins) · 판정 기준 계정 id(sents — refusedActor). 확인 중이 아니면 null */
  const open = useRef<{ origins: Array<ActorHolder | undefined>; sents: Array<string | null> } | null>(null);
  useEffect(
    () =>
      onActorMismatch((origin, sentId) => {
        // 헤더 없는 거절은 도착한 지금의 나 캐시 계정으로 본다 — 겹친 묶음의 시작 때 계정을 씌우지 않는다(F-1091)
        const sent = refusedActor(qc, sentId);
        // 확인을 기다리는 중에 겹쳐 온 거절은 그 묶음에 더한다 — 판정은 응답을 받은 뒤 묶음 전체로(TP3106-R4-01)
        if (open.current) {
          open.current.origins.push(origin);
          open.current.sents.push(sent);
          return;
        }
        const batch = { origins: [origin], sents: [sent] };
        open.current = batch;
        // 판정하는 자리에서 묶음을 닫는다 — 그 뒤에 온 거절은 새 확인으로(판정에서 빠진 채 버려지지 않게)
        const close = () => {
          if (open.current === batch) open.current = null;
        };
        void recheckActor(api, qc, {
          sent: () => {
            close();
            return batch.sents;
          },
        })
          .then((out) => {
            if (out.kind === 'changed') {
              // 제자리 처리(엑셀 일괄 BH-126)는 시작 화면 = 지금 화면일 때만 — 그 화면이 비우기 · 안내 · [새로고침]을 한다(세션 전환은 위에서 끝남)
              const hold = actorChangeHolderFor(batch.origins);
              if (hold) hold(out.me);
              else void nav('/', { state: exitState(flashState(actorChangedText(out.me), 'danger')) });
            } else if (out.kind === 'same') toast(ACTOR_SAME_TEXT, 'danger');
          })
          .finally(close);
      }),
    [api, qc, nav, toast],
  );
  return null;
}
