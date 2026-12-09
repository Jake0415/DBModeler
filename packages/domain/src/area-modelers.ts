/**
 * 업무 영역 담당 모델러 후보(T-P2-G6F20 · F-737) — 계약 조각 catalog.openapi.json areasListModelerCandidates.
 * 목업 system.html 196 ~ 197줄(영역 정보 바꾸기 #ae-owner): 후보 = 사용 중지가 아니고 그 시스템에 model.edit가 있는 계정
 * (rules canUser — 담당 범위 · 사용 기한 포함), 보기 = ‘이름 · 소속’. 서버가 판정한다 — 참조자 API(cc-candidates)로 대신 거르지 않는다
 * (기한이 지난 외주 모델러가 보이던 문제 — G6F07 리뷰 03).
 */

/** 후보 한 명 — 최소 칸만(이메일 · 전화 · 상태 · 역할 · 담당 시스템은 싣지 않는다). org = 소속(없으면 빈 문자열 — 목업 `u.org || ''`) */
export interface ModelerCandidate { id: string; name: string; org: string }
/** areasListModelerCandidates 응답 — 이름순(같으면 id순) 앞 MODELER_CANDIDATES_MAX명. truncated = 그보다 많아 잘랐다 */
export interface ModelerCandidateList { items: ModelerCandidate[]; truncated: boolean }
/** 후보 응답 상한 — 참조자 후보(CC_CANDIDATES_MAX)와 같은 500 */
export const MODELER_CANDIDATES_MAX = 500;
