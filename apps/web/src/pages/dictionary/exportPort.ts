/**
 * 편집용 내려받기 포트 — POST /api/v1/dict-exports(계약 조각 dict-batch.openapi.json dictExportsCreate, T-P3-103).
 * 응답 헤더 X-Baseline-Id(기록한 기준본 — 알림 문구)는 @neodb/api-client ApiResult에 실리지 않아(etag · fileName만) 같은 출처 fetch로 받는다.
 * 행 서명(숨김 열) · 파일 이름 · 기준본 기록은 서버 몫 — 화면은 받은 파일을 그대로 저장한다.
 * 행위자 헤더 = 화면이 아는 계정(session/actor), 거절(409 SESSION_ACTOR_MISMATCH)은 셸에 알린다(uploadPort와 같은 방식).
 */
import { actorHeaders, fileNameOf, toApiError, type ApiClient, type ApiResult, type ClientError } from '@neodb/api-client';
import { apiError, DICT_BATCH_KIND_NAME, DICT_BATCH_KINDS, type DictBatchKind, type DictKind } from '@neodb/domain';
import { currentActor, watchActorFetch } from '../../session/actor';

export type ExportScope = 'filter' | 'org' | 'blank';
export interface ExportInput {
  kind: DictBatchKind;
  scope: ExportScope;
  q?: string;
  filters?: Record<string, unknown>;
}
export type ExportResult = { ok: true; blob: Blob; fileName: string | null; baselineId: string | null } | { ok: false; status: number; error: ClientError };

export const EXPORT_URL = '/api/v1/dict-exports';

/** 빈 양식 — 한 파일 한 종류(종류 칩, 전체 · 엔터티 용어면 용어). 파일 이름은 서버 규칙 ‘KDA표준사전_{종류}_{yyyymmdd-hhmm}_빈양식.xlsx’(T-P4-010 F-1267 · F-1294) —
 * 응답에 이름이 없을 때만 같은 규칙으로 만든다 */
const p2 = (n: number) => String(n).padStart(2, '0');
export function blankFileName(kind: DictBatchKind, at: Date = new Date()): string {
  return `KDA표준사전_${DICT_BATCH_KIND_NAME[kind]}_${at.getFullYear()}${p2(at.getMonth() + 1)}${p2(at.getDate())}-${p2(at.getHours())}${p2(at.getMinutes())}_빈양식.xlsx`;
}
/** 빈 양식 알림 — ‘{파일} — 안내·{종류}·목록 시트’ */
export const blankNote = (name: string, kind: DictBatchKind): string => `${name} — 안내·${DICT_BATCH_KIND_NAME[kind]}·목록 시트`;

/** 사전 화면 종류(통합 검색 칩) → 내려받기 종류 — 엑셀 일괄 대상(단어 · 도메인 · 용어 · 코드값)이 아니거나 전체면 용어(계약 kind 필수 · 한 파일 한 종류) */
export const exportKindOf = (k: string): DictBatchKind => ((DICT_BATCH_KINDS as readonly string[]).includes(k) ? (k as DictBatchKind) : 'term');

export async function createDictExport(input: ExportInput, fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)): Promise<ExportResult> {
  const body: Record<string, unknown> = { kind: input.kind, scope: input.scope };
  if (input.q) body.q = input.q;
  if (input.filters && Object.keys(input.filters).length) body.filters = input.filters;
  const init: RequestInit = {
    method: 'POST',
    credentials: 'same-origin',
    headers: { accept: '*/*', 'content-type': 'application/json', ...actorHeaders(currentActor()) },
    body: JSON.stringify(body),
  };
  const network = (): ExportResult => ({ ok: false, status: 0, error: apiError('SERVER_INTERNAL', undefined, { detail: { reason: 'network' } }) });
  let res: Response;
  try {
    res = await watchActorFetch(fetchFn)(EXPORT_URL, init);
    if (res.ok) return { ok: true, blob: await res.blob(), fileName: fileNameOf(res.headers.get('content-disposition')), baselineId: res.headers.get('x-baseline-id') };
  } catch {
    return network();
  }
  let parsed: unknown;
  try {
    const text = await res.text();
    parsed = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    parsed = undefined;
  }
  return { ok: false, status: res.status, error: toApiError(res.status, parsed, res.headers.get('x-request-id')) };
}

/**
 * 사전 항목 한 버전 엑셀(GET /api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx — 계약 조각 dict-version.openapi.json dictionaryExportVersion, T-P3-056 · BH-dictionary-086).
 * 권한 · 404는 상세와 같다. 파일 이름(‘{이름}_V{버전}.xlsx’)은 서버의 Content-Disposition
 */
export const downloadItemVersion = (api: ApiClient, kind: DictKind, id: string, ver: number): Promise<ApiResult<Blob>> =>
  api.request<Blob>('GET', '/api/v1/dictionary/{kind}/{id}/versions/{ver}/xlsx', { path: { kind, id, ver }, responseType: 'blob' });
