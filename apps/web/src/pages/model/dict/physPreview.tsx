/**
 * 물리명 미리보기(BH-model-155 · PH-R03) — 통합 보기의 엔터티 · 속성 이름 입력 칸 옆 ‘물리 → <분해한 약어>’(목업 model.html 577 · 589 · 1902 · 1903).
 * - 분해는 새로 만들지 않는다: @neodb/rules decomposeName에 사전 검사 문맥(GET /dictionary/check-context — 생성 operation dictionaryGetCheckContext)을 넣는다.
 * - 약어 잇기는 목업 decompose().abbr(app.js 1641 — `parts.map(p => p.abbr || '?').join(polSep())`) 그대로: 미확인 조각은 한 묶음마다 ‘?’.
 * - 문맥은 화면에서 한 번 읽어 캐시한다(입력마다 서버를 부르지 않는다). 조회 키에 계정 정체 epoch(D-056) — 계정이 바뀌면 이전 계정의 문맥을 쓰지 않는다.
 * - 문맥이 없으면(읽는 중 · 403 · 실패) 약어를 지어내지 않는다 — ‘물리명은 이름에서 만듭니다’.
 */
import { createContext, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient, DictCheckContext } from '@neodb/api-client';
import { decomposeName } from '@neodb/rules';
import { useApi } from '../../../context';
import { useIdentityEpoch } from '../../../session/sessionIdentity';

/** 약어를 낼 수 없을 때의 문구(목업 577 · 589) */
export const NO_PHYS = '물리명은 이름에서 만듭니다';

/** 이름 → 단어 약어 조합(목업 decompose(name).abbr) — 구분자는 문맥의 검수 기준(naming.sep) */
export function physAbbr(name: string, ctx: DictCheckContext): string {
  return decomposeName(name, ctx)
    .parts.map((p) => p.abbr || '?')
    .join(ctx.policy.naming.sep);
}

/** 미리보기 문구(목업 1902 · 1903 — 값은 앞뒤 공백을 뺀다). 값이 비었거나 문맥이 없으면 NO_PHYS */
export function physPreviewText(value: string, ctx: DictCheckContext | null): string {
  const v = value.trim();
  return v && ctx ? `물리 → ${physAbbr(v, ctx)}` : NO_PHYS;
}

export const nameCtxKey = (epoch: number) => ['model', 'name-ctx', epoch] as const;

/**
 * 문맥 한 번 읽기 — 403(dict.request 없음)은 ‘없음(null)’으로 기억해 다시 부르지 않는다. 그 밖의 실패는 기억하지 않는다(다음에 입력 칸을 열 때 다시 읽는다).
 */
async function loadNameCtx(api: ApiClient, signal: AbortSignal): Promise<DictCheckContext | null> {
  const r = await api.call('dictionaryGetCheckContext', { signal });
  if (r.ok) return r.data;
  if (r.status === 403) return null;
  throw new Error('name-ctx');
}

/** 사전 검사 문맥 — 읽는 동안 · 못 읽으면 null */
export function useNameCtx(): DictCheckContext | null {
  const api = useApi();
  const epoch = useIdentityEpoch();
  const q = useQuery({
    queryKey: nameCtxKey(epoch),
    queryFn: ({ signal }) => loadNameCtx(api, signal),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return q.data ?? null;
}

/**
 * 미리보기를 그릴지 — 통합 보기 + 지금 편집할 수 있음(canEdit). 모델 화면이 한 곳에서 정해 넣는다(TPG6F17-01):
 * 입력 중 잠금 · 권한 · 버전 상태가 바뀌어 편집할 수 없게 되면 그 순간 미리보기가 사라진다. 기본 = 그리지 않음.
 */
export const PhysPreviewOn = createContext(false);

/** 입력 칸 옆 미리보기 — PhysPreviewOn이 참일 때만 그린다. 그릴 때만 문맥을 읽는다 */
export function PhysPreview({ value }: { value: string }) {
  return useContext(PhysPreviewOn) ? <PreviewText value={value} /> : null;
}

function PreviewText({ value }: { value: string }) {
  const ctx = useNameCtx();
  const text = useMemo(() => physPreviewText(value, ctx), [value, ctx]);
  return (
    <span className="pv mono" aria-live="polite">
      {text}
    </span>
  );
}
