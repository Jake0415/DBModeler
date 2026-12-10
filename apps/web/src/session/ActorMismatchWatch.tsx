/**
 * 행위자 거절(409 SESSION_ACTOR_MISMATCH) 처리 — 셸에 하나(토스트 · 라우터 안). 순서(D-077 뼈대 3 · D-056):
 * 1. 거절을 받으면(session/actor watchActorFetch) /auth/me로 지금 계정을 다시 확인한다. 거절이 겹쳐 와도 확인은 한 번씩만.
 * 2. 계정이 바뀌었으면: 나 밖 캐시 비움 · 정체 epoch 올림(applyIdentity — 계정별 패널의 간직본 · 멱등 키가 버려진다) →
 *    첫 화면(/)으로 세션 종료 표지와 함께 이동(미저장 확인 없이 — 앞 계정의 입력이다) → 바뀐 계정 안내(오류 토스트, [닫기]로만 닫힘).
 *    단, 제자리 처리를 등록한 화면(holdActorChange — 엑셀 일괄 BH-126)이 있으면 옮기지 않고 그 화면에 새 계정을 넘긴다.
 * 3. 같은 계정(헤더 빠짐 등)이면: 오류 안내 토스트만. 화면은 그대로 두고, 보낸 요청은 다시 보내지 않는다(새 요청은 새 멱등 키).
 * 4. 다시 확인이 실패하면(401 등): 나 조회를 무효화해 세션 확인 갈래(로그인 · 오류 화면)로 넘긴다.
 */
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useApi } from '../context';
import { flashState, useToast } from '../shell/Toast';
import { ACTOR_SAME_TEXT, actorChangeHolder, actorChangedText, onActorMismatch, recheckActor } from './actor';
import { exitState } from './sessionExit';

export function ActorMismatchWatch() {
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const busy = useRef(false);
  useEffect(
    () =>
      onActorMismatch(() => {
        if (busy.current) return;
        busy.current = true;
        void recheckActor(api, qc)
          .then((out) => {
            if (out.kind === 'changed') {
              // 제자리 처리하는 화면(엑셀 일괄 BH-126)이 있으면 그 화면이 안내 · [새로고침] · 처리 막기를 한다(세션 전환은 위에서 끝남)
              const hold = actorChangeHolder();
              if (hold) hold(out.me);
              else void nav('/', { state: exitState(flashState(actorChangedText(out.me), 'danger')) });
            }
            else if (out.kind === 'same') toast(ACTOR_SAME_TEXT, 'danger');
          })
          .finally(() => {
            busy.current = false;
          });
      }),
    [api, qc, nav, toast],
  );
  return null;
}
