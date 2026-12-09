/**
 * 늦은 응답을 버리는 조건 — 신청 패널의 기다리는 길(새 항목 담기 · 변경 반영 · 줄 고치기)이 모두 이 한 곳을 쓴다(TPG6F03-R3-01).
 * 사전 화면의 다시 신청 조회(?redo= · DictionaryPage)도 같은 조건을 쓴다 — 앞 계정에서 시작한 조회가 계정이 바뀐 뒤 끝나면 버린다(TPG6F03-R4-01).
 * 요청을 시작할 때 불러 그때의 계정 epoch(와 폼 서명)를 잡아 두고, 돌려받은 함수를 응답을 반영하기 직전마다 부른다.
 * true = 반영해도 된다: 패널이 화면에 살아 있고 · 계정이 요청 때와 같고(D-056) · (서명을 줬으면) 폼이 요청 때와 같다.
 * false면 그 응답을 버린다 — 바구니 · 폼 · 알림을 건드리지 않는다. 길마다 조건을 따로 적지 않는다(한 길에서 계정 비교가 빠졌던 것이 R3-01).
 */
import { identityEpochNow } from '../../../session/sessionIdentity';

export function lateGuard(alive: { readonly current: boolean }, sig?: () => string): () => boolean {
  const ep0 = identityEpochNow();
  const sig0 = sig?.();
  return () => alive.current && identityEpochNow() === ep0 && (!sig || sig() === sig0);
}
