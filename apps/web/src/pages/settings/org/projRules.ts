/**
 * 설정 › 기관 › 사업 · 외부 계정(N-03 · R-09 · R-10) 순수 함수 — 목업 settings.html drawProj · openPjEnd(768 ~ 816줄).
 */
import type { ProjectCloseConflict } from '@neodb/domain';

export const PJ_ADD_ERR = '사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요';
export const PJ_TO_ERR = '종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요';
export const PJ_PICK_ERR = '중지할 계정을 고르세요';
export const PJ_HEIR_ERR = '인계할 일이 있습니다 — 인수자를 고르세요';
export const PJ_LAST_ADMIN = '마지막 Admin은 중지할 수 없습니다';
export const PJ_NO_HEIR = '넘겨받을 내부 모델러 · DA가 없습니다';
export const KIND_NAME = { out: '외주', aud: '감리' } as const;

const DAY = 86_400_000;
const dayOf = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
/** 종료일 칸 옆 배지 — 끝난 사업 ‘끝남’, 30일 안 ‘D-n’, 그 밖 없음 */
export function pjBadge(p: { to: string; endedAt: string | null }, today: string): { text: string; warn: boolean } | null {
  if (p.endedAt) return { text: '끝남', warn: false };
  const left = Math.round((dayOf(p.to) - dayOf(today)) / DAY);
  return left >= 0 && left <= 30 ? { text: `D-${left}`, warn: true } : null;
}

/** 사업 추가 입력 검사 — 사업명 · 시작일 · 종료일(시작일 뒤) */
export const pjAddOk = (name: string, from: string, to: string): boolean => !!name.trim() && !!from && !!to && to >= from;
/** 종료일 바꾸기 검사 — 비었거나 시작일보다 앞이면 거절 */
export const pjToOk = (from: string, to: string): boolean => !!to && to >= from;

/** 사업 기간 변경 확인 창 본문(목업 askConfirm) — n = 함께 바뀔 계정 수(모르면 0 → 그 문장 생략) */
/**
 * 기간 변경 확인 문장 — 목업(settings.html 778줄)은 ‘이 사업 계정 n명’이지만 바뀔 계정(기한 = 옛 종료일인 외주 · 감리)의 정확한 수를 주는 계약이 없어
 * 수치를 뺀다(TP4103-03). 실제 바뀐 수는 저장 결과 usersUpdated로 알린다(pjToDoneText). linked = 이 사업에 연결된 계정이 있는지
 */
export const pjToConfirmBody = (name: string, from: string, to: string, linked: boolean) =>
  `${name} 종료일을 ${from} → ${to}로 바꿉니다.${linked ? ' 사용 기한이 옛 종료일과 같은 이 사업 계정의 기한도 함께 바뀝니다.' : ''} 바로 적용되고 감사 로그에 남습니다.`;
export const pjToDoneText = (name: string, to: string, n: number) => `${name} 종료일을 ${to}로 바꿨습니다${n ? ` — 계정 ${n}명의 기한도 함께` : ''}`;
export const pjAddDoneText = (name: string) => `사업 ‘${name}’을(를) 등록했습니다 — 계정 양식의 사업에서 고를 수 있습니다`;
export const pjCloseDoneText = (name: string, stopped: number, handed: number) => `${name}: 계정 ${stopped}명을 중지했습니다 · 인계 ${handed}건 · 감사 로그에 기록`;
export const pjHeirInLine = (docs: readonly string[]) => `인수자가 결재선에 있는 문서가 있습니다(${docs.join(', ')}) — 신청자가 되면 직무 분리가 깨집니다. 다른 인수자를 고르세요`;

/** 사업 종료 실행 전 화면 검사(목업 pje-go 순서) — 사유 없음은 칸 포커스(field), 그 밖은 알림 문구 */
export function pjCloseCheck(i: { pick: readonly string[]; why: string; heir: string | null; work: { docs: readonly { req: string }[]; areas: readonly { owner: string }[]; batches: readonly { by: string }[] } }):
  { ok: true } | { ok: false; field?: 'why'; text?: string } {
  if (!i.pick.length) return { ok: false, text: PJ_PICK_ERR };
  if (!i.why.trim()) return { ok: false, field: 'why' };
  const has = i.work.docs.some((d) => i.pick.includes(d.req)) || i.work.areas.some((a) => i.pick.includes(a.owner)) || i.work.batches.some((b) => i.pick.includes(b.by));
  if (has && !i.heir) return { ok: false, text: PJ_HEIR_ERR };
  return { ok: true };
}

/** 사업 종료 409 CONFLICT_STATE detail.reason → 문구(domain PROJECT_CLOSE_CONFLICTS) */
export function pjCloseConflictText(reason: ProjectCloseConflict | string | undefined, docs: readonly string[] = []): string | null {
  switch (reason) {
    case 'pick_required': return PJ_PICK_ERR;
    case 'heir_required': return PJ_HEIR_ERR;
    case 'heir_invalid': return '고른 인수자는 넘겨받을 수 없습니다 — 대상 시스템을 편집할 수 있는 내부 모델러를 고르세요';
    case 'heir_in_line': return pjHeirInLine(docs);
    case 'last_admin': return PJ_LAST_ADMIN;
    case 'project_ended': return '이미 끝난 사업입니다 — 목록을 새로 불러왔습니다';
    default: return null;
  }
}
