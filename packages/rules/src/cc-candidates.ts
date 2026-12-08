import type { CcCandidateList, Role, UserStatus } from '@neodb/domain';

/**
 * 모델러용 참조자 후보(T-P2-602a2 — model.html 1495 ~ 1502줄 · BH-model-353 · 354). iamListUsers(users = Admin 전용)를 열지 않고 최소 칸만 준다.
 * 후보 = 나를 뺀 사용자 중 사용 중지(stopped)가 아닌 사람(잠김 locked는 로그인 잠금일 뿐 받는 사람으로는 유효 — 목업은 상태로 거르지 않음).
 * 기본값 = 후보 중 첫 기관 담당자(owner) 한 명(목업 ccList.slice(0, 1)), 없으면 빈 배열. 순서는 입력 순서(BE가 이름순으로 넘긴다).
 */
export interface CcUserInput { id: string; name: string; roles: readonly Role[] | readonly string[]; status: UserStatus }

export function ccCandidatesOf(users: readonly CcUserInput[], meId: string): CcCandidateList {
  const items = users.filter((u) => u.id !== meId && u.status !== 'stopped').map((u) => ({ id: u.id, name: u.name, roles: [...u.roles] as Role[] }));
  const owner = items.find((u) => u.roles.includes('owner'));
  return { items, defaultIds: owner ? [owner.id] : [] };
}
