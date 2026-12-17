/**
 * DB 카탈로그 읽기 질의 · 실패 글 — 원천 목록 · 판 목록 키는 쓰기 뒤 다시 받는다.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@neodb/domain';
import { useApi } from '../../context';
import { failureText } from '../../session/failure';
import { dbcatPort, liveReader, type DbcatReader, type DbcatSnapshot, type DbcatSourceList } from './port';
import { LIVE_NO } from './rules';

/**
 * 이번 방문(이 화면이 붙은 뒤)에 난 조회 실패만 — 캐시에 남은 이전 방문의 실패(성공한 자료와 함께 남은 403 · 503 포함)는 없는 것으로 본다.
 * 이전 실패로 접근 거부 · 오류 화면을 먼저 고정하지 않고, 다시 받은 결과로 판단한다(C3 §1 · F-1667 · TP5216-02 · 04).
 * 새 실패는 방문 시작 때의 오류 갱신 횟수(errorUpdateCount)보다 늘었을 때만 — 시각 비교는 같은 밀리초의 이전 실패를 섞는다(F-1684 · TP5216-06).
 * 기준은 쿼리(key)마다 — 방문 중 쿼리가 바뀌면(스냅샷 전환) 바뀐 쿼리의 지금 횟수로 다시 잡는다(TP6403-03).
 */
export function useVisitError<E>(q: { error: E | null; errorUpdateCount: number }, key: unknown = null): E | null {
  const id = JSON.stringify(key);
  const [base, setBase] = useState(() => ({ id, since: q.errorUpdateCount }));
  let since = base.since;
  if (base.id !== id) {
    // 렌더 중 기준 다시 잡기(React 권장 — 이전 값에서 파생) — 이번 렌더부터 새 기준으로 본다
    since = q.errorUpdateCount;
    setBase({ id, since });
  }
  return q.error && q.errorUpdateCount > since ? q.error : null;
}

export class DbcatError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError & { detail?: unknown },
  ) {
    super(error.message);
  }
}

export const DBCAT_KEY = ['dbcat'] as const;
export const sourcesKey = (code: string) => [...DBCAT_KEY, 'sources', code] as const;
export const snapsKey = (srcId: string) => [...DBCAT_KEY, 'snaps', srcId] as const;
/** 가져오기 후보 키(C3 §3-1) — 가져오기 · 제외 규칙 저장 뒤 다시 받는다. 인자 없으면 모든 판 */
export const candsKey = (snapId?: string) => (snapId === undefined ? ([...DBCAT_KEY, 'impCands'] as const) : ([...DBCAT_KEY, 'impCands', snapId] as const));
/** 보관 화면 키(C3 §4) — 원래 조회와 섞이지 않게 'arch'를 앞에 둔다 */
export const archKey = (...k: readonly unknown[]) => [...DBCAT_KEY, 'arch', ...k] as const;

/** 시스템의 원천 목록 · 고른 원천 · 표시 판정(dbcatListSources). code가 없으면 부르지 않는다 */
export function useSources(code: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: sourcesKey(code ?? ''),
    enabled: !!code,
    retry: false,
    queryFn: async ({ signal }): Promise<DbcatSourceList> => {
      const r = await dbcatPort.dbcatListSources(api, code!, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data;
    },
  });
}

/** 원천의 판 목록(최근 순, dbcatListSnapshots — 한 번에 200개). 보관 화면은 reader = archReader(dbcatListArchivedSnapshots) */
export function useSnaps(srcId: string | null, reader: DbcatReader = liveReader) {
  const api = useApi();
  return useQuery({
    queryKey: reader.arch ? archKey('snaps', srcId ?? '') : snapsKey(srcId ?? ''),
    enabled: !!srcId,
    retry: false,
    queryFn: async ({ signal }): Promise<DbcatSnapshot[]> => {
      const r = await reader.listSnapshots(api, srcId!, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data.items;
    },
  });
}

/** 쓰기 · 읽기 실패 → 알림 글. 권한 회수(403)는 목업 LIVE_NO, 쓰기 잠금(409 DBCAT_WRITE_LOCKED)은 서버 이유(detail.why) */
export function writeFailText(action: string, status: number, e: ApiError & { detail?: unknown }): string {
  const d = (e.detail ?? {}) as { why?: unknown };
  if (status === 403) return LIVE_NO;
  if (e.code === 'DBCAT_WRITE_LOCKED' && typeof d.why === 'string' && d.why) return d.why;
  if (e.code === 'DBCAT_PREVIEW_CHANGED') return '미리보기를 만든 뒤 원천이나 대상 스키마가 바뀌었습니다 — 파일을 다시 올려 미리보기를 새로 만드세요';
  if (e.code === 'DBCAT_PREVIEW_NOT_READY') return '파일을 아직 읽는 중입니다 — 다 읽은 뒤 저장하세요';
  if (e.code === 'DBCAT_BLOCKED') return '막는 문제를 먼저 해결하세요';
  if (e.code === 'SERVER_AUDIT_FAILED') return '감사 기록에 실패해 저장을 되돌렸습니다';
  if (e.code === 'CONFLICT_STALE_REVISION') return '그사이 다른 사람이 원천을 바꿨습니다 — 원천 관리를 다시 열어 확인하세요';
  return failureText(action, e);
}
