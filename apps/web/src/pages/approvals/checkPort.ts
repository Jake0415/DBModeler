/**
 * 신청 항목 검사 포트(D-036) — 검사 결과 탭 · 요약 줄 ‘검사 실패 n건’ · 항목 거르기 ‘검사 실패’가 부르는 곳을 여기 하나로 모은다.
 * 판정은 서버가 한다(F-828 · T-P3-004 approvalsRecheck — POST /approvals/{id}/recheck {exclude}): 서버가 문서 항목의 원본(사전 지금 값) + 변경 칸(신청 after)을
 * 합쳐 승인 때 재검사와 같은 판정 · 문구로 돌린다. 화면은 사전 상세를 항목마다 읽어 신청 값을 다시 만들지 않는다(옛 dictionaryCheckItems · 지금 도메인 조회 제거).
 * - 반려 표시가 없으면 상세 조회 재검사(ApprovalDetail.recheck)를 그대로 쓴다. 칸이 없거나 반려 표시가 있으면 서버 재검사를 부른다(exclude = 반려 · 반려 표시 key)
 * - 결과가 없으면(받는 중 · 실패 · 권한 없음) null — 요약 줄 검사 칸을 그리지 않고 표는 ‘검사하는 중’ 또는 ‘검사 제외’ + 이유
 */
import { useQuery } from '@tanstack/react-query';
import type { ApprovalDetail, ApprovalRecheckDict, DictCheckResult } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { blocking, problemsByKey, warnings } from '../dictionary/request/check';
import { commonOf, isLive, type Marks } from './apprRules';

export interface ItemCheck {
  /** 막는 문제(있으면 실패) */
  problems: string[];
  /** 경고(노랑, BH-approvals-082) */
  warns: string[];
  /** 검사를 요청했는데 응답에 이 항목이 없다 — 통과가 아니다(TPG6F05-06) */
  missing: boolean;
}

/** 서버 재검사의 제외 항목 — 반려된 항목 · 반려 표시(목업 withMarks), 문서 순서 */
export function excludeKeys(d: Pick<ApprovalDetail, 'items'>, marks: Marks): string[] {
  return d.items.filter((it) => it.status === 'rejected' || marks[it.key] != null).map((it) => it.key);
}

/**
 * 반려 표시 재검사(approvalsRecheck — T-P3-004 계약). 생성 타입(operations.gen)은 005와 함께 들어오므로 그전까지는 계약 경로로 직접 부른다.
 * 행위자 헤더는 앱 API가 붙인다(POST — needsActorHeader).
 */
export function postRecheck(api: ReturnType<typeof useApi>, id: string, exclude: readonly string[], signal?: AbortSignal) {
  return api.request<ApprovalRecheckDict>('POST', '/api/v1/approvals/{id}/recheck', { path: { id }, body: { exclude: [...exclude] }, ...(signal ? { signal } : {}) });
}

/** 문서 항목마다 검사 결과(항목 순서 그대로) — null = 검사 결과 없음 */
export function toItemChecks(d: Pick<ApprovalDetail, 'items'>, rejected: ReadonlySet<string>, res: DictCheckResult | null): ItemCheck[] | null {
  if (!res) return null;
  const by = problemsByKey(res);
  return d.items.map((it) => {
    const skip = it.status === 'rejected' || rejected.has(it.key);
    const ps = skip ? [] : (by[it.key] ?? []);
    return { problems: blocking(ps).map((p) => p.msg), warns: warnings(ps).map((p) => p.msg), missing: !skip && !(it.key in by) };
  });
}

export interface DictCheckView {
  /** 항목 순서 그대로 — null = 결과 없음 */
  R: ItemCheck[] | null;
  /** 판정에 쓴 검수 기준 판(현재) */
  policyVer: number | null;
  /** 받는 중 */
  loading: boolean;
}
const NONE: DictCheckView = { R: null, policyVer: null, loading: false };

/** 진행 중 사전 문서의 현재 사전 기준 검사 — 문서 rev · 반려 표시가 바뀌면 다시 받는다 */
export function useDictCheck(d: ApprovalDetail | null | undefined, marks: Marks): DictCheckView {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  // 공통표준 문서는 서버가 실은 재검사만 본다 — 화면이 부르는 일반 검사는 기관 규칙이고, 잘린 1,000건으로는 틀린 결과가 난다(T-P3-604)
  const on = !!d && d.type === 'dict' && isLive(d.step) && d.items.length > 0 && !(commonOf(d) && !d.recheck);
  const exclude = on ? excludeKeys(d, marks) : [];
  const rejected = new Set(exclude);
  // 반려 표시(아직 서버에 반려되지 않은 항목) — 서버 조회 재검사는 그 항목을 묶음에 넣고 돌린 값이라, 표시가 있으면 쓸 수 없다(목업 415 · 471 · 644 withMarks)
  const marked = on && d.items.some((it) => it.status !== 'rejected' && marks[it.key] != null);
  const fromDoc = on && !marked && d.recheck && 'items' in d.recheck ? recheckResult(d.recheck) : null;
  // 서버 재검사는 문서를 볼 수 있는 사전 열람자(dict.view)가 부른다 — 최종 승인자 등 신청 권한이 없는 결재자도(옛 dict.request 제한 없음)
  const canCheck = canNow(me, 'dict.view', today);
  const q = useQuery<DictCheckResult>({
    queryKey: ['approvals', 'recheck', me.id, d?.id ?? '', d?.rev ?? 0, exclude.join('\n')],
    // 모두 반려 · 반려 표시면 검사할 항목이 없다 — 요청하지 않는다(‘검사할 항목이 없습니다.’)
    enabled: on && canCheck && !fromDoc && exclude.length < d.items.length,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await postRecheck(api, d!.id, exclude, signal);
      // 실패는 성공값으로 캐시하지 않는다 — 오류로 두고 같은 반려 표시 묶음으로 돌아오면 다시 부른다(F-828 R4-01)
      if (!r.ok) throw new Error(`recheck ${r.status}`);
      return recheckResult(r.data);
    },
  });
  if (!on || !d) return NONE;
  // 키가 바뀌어 받는 중이면 앞 묶음 결과(placeholder 없음 — useQuery는 키별)를 쓰지 않는다
  const res = fromDoc ?? (canCheck && !q.isError ? (q.data ?? null) : null);
  return { R: toItemChecks(d, rejected, res), policyVer: res ? res.policyVer : null, loading: !res && canCheck && !q.isError && q.isPending };
}

/** 사전 문서 조회 재검사(ApprovalDetail.recheck · approvalsRecheck 응답) → 검사 결과 꼴 — 판 = 그 재검사에 쓴 오늘의 검수 기준 판 */
export function recheckResult(r: ApprovalRecheckDict): DictCheckResult {
  return {
    policyVer: r.rulesVer,
    blocking: r.items.some((x) => x.problems.some((p) => p.lvl === 'block')),
    results: r.items.map((x) => ({ key: x.key, problems: x.problems as DictCheckResult['results'][number]['problems'] })),
  };
}

/** 모델 문서 조회 재검사의 막음 수(목업 sumLine 640줄 ‘검사 실패 n건’ / ‘검사 통과’). 재검사가 없으면 null — 요약 줄에 검사 칸을 그리지 않는다 */
export function modelRecheckFails(d: Pick<ApprovalDetail, 'type' | 'recheck'>): number | null {
  return d.type === 'model' && d.recheck && 'model' in d.recheck ? d.recheck.model.block : null;
}

/** 표준 판정을 못 한 재검사(사전을 읽지 못함 — stdJudged false). 막음이 0건이어도 통과가 아니다: 승인하면 서버가 거부한다(model-effects recheckBeforeConfirm) */
export function modelStdUnjudged(d: Pick<ApprovalDetail, 'type' | 'recheck'>): boolean {
  return d.type === 'model' && !!d.recheck && 'model' in d.recheck && d.recheck.model.stdJudged === false;
}
export const STD_UNJUDGED = '표준 판정 불가';
