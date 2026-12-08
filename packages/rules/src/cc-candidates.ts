import { CC_CANDIDATES_MAX, type CcCandidateList, type Role, type UserStatus } from '@neodb/domain';
import { inScope } from './access.js';

/**
 * 모델러용 참조자 후보(T-P2-602a2 — model.html 1495 ~ 1502줄 · BH-model-353 · 354). iamListUsers(users = Admin 전용)를 열지 않고 최소 칸만 준다.
 * 공개 범위(수정 1 · TP2602a2-05): **그 영역 시스템을 담당하는 사람만**(inScope — 담당 시스템에 그 코드 또는 '전체'). 다른 영역 전용 계정은 id · 이름 · 역할도 싣지 않는다.
 * 순서: ① 범위로 먼저 거른다 → ② 나 · 사용 중지(stopped) 제외(잠김 locked는 로그인 잠금일 뿐 받는 사람으로는 유효 — 목업은 상태로 거르지 않음)
 *   → ③ 이름순(같은 이름은 id순) → ④ 앞 CC_CANDIDATES_MAX(500)명 → ⑤ 기본값 = 그 안의 첫 기관 담당자(owner) 한 명(목업 ccList.slice(0, 1)), 없으면 빈 배열.
 * BE(602)는 사용자 행을 그대로 넘기면 된다(정렬 · 상한은 이 함수). 신청 본문 cc 재판정도 같은 함수 결과의 items로 한다.
 */
export interface CcUserInput { id: string; name: string; roles: readonly Role[] | readonly string[]; status: UserStatus; systems: readonly string[] }

const byName = (a: { id: string; name: string }, b: { id: string; name: string }): number => a.name.localeCompare(b.name, 'ko') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function ccCandidatesOf(users: readonly CcUserInput[], meId: string, systemCode: string): CcCandidateList {
  const items = users
    .filter((u) => inScope(u, systemCode) && u.id !== meId && u.status !== 'stopped')
    .sort(byName)
    .slice(0, CC_CANDIDATES_MAX)
    .map((u) => ({ id: u.id, name: u.name, roles: [...u.roles] as Role[] }));
  const owner = items.find((u) => u.roles.includes('owner'));
  return { items, defaultIds: owner ? [owner.id] : [] };
}
