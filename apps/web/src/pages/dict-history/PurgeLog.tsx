/**
 * 영구 삭제 로그(MD-24) — 변경 내역 화면의 목록 자리에 그린다. 목업 dict-history.html 57줄, BH-dict-history-007 · 008.
 * 머리(건수)는 화면이, 행은 PurgeRows가. 최근 순 · 커서 이어 받기.
 */
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { PurgeLogPage } from '@neodb/api-client';
import { DICT_KIND_NAME } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { fmtAt } from '../audit/rows';
import { ListError, failText } from '../dictionary/fail';

const COLS = 10;

export function usePurgeLog(on: boolean) {
  const api = useApi();
  const me = useMeData();
  return useInfiniteQuery<PurgeLogPage, ListError, InfiniteData<PurgeLogPage>, readonly unknown[], string | undefined>({
    queryKey: ['dict', 'purge-log', me.id],
    enabled: on,
    initialPageParam: undefined,
    queryFn: async ({ pageParam, signal }) => {
      const r = await api.call('dictionaryListPurged', { query: pageParam ? { cursor: pageParam } : {}, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    getNextPageParam: (p) => p.nextCursor ?? undefined,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}

function Wide({ children, cls }: { children: React.ReactNode; cls: string }) {
  return (
    <tr className={`er ${cls}`}>
      <td colSpan={COLS} className="caption muted u-tc u-p-32">
        {children}
      </td>
    </tr>
  );
}

/** 실패 문구 — 403은 서버 문구(가드) 그대로 */
const errText = (e: ListError) => (e.status === 403 ? e.error.message : failText(e));

export function PurgeRows({ q }: { q: ReturnType<typeof usePurgeLog> }) {
  const pages = q.data?.pages;
  if (!pages)
    return q.isError ? (
      <Wide cls="fail">
        {errText(q.error)}{' '}
        <button className="btn sm ghost" type="button" onClick={() => void q.refetch()}>
          다시 시도
        </button>
      </Wide>
    ) : (
      <Wide cls="none">불러오는 중</Wide>
    );
  const rows = pages.flatMap((p) => p.items);
  if (!rows.length) return <Wide cls="none">영구 삭제 기록이 없습니다</Wide>;
  return (
    <>
      {rows.map((x) => (
        <tr key={x.id}>
          <td className="mono">{fmtAt(x.at)}</td>
          <td>
            <b>{x.name}</b>
            <div className="caption faint mono">{x.itemId}</div>
          </td>
          <td>{DICT_KIND_NAME[x.kind]}</td>
          <td>
            <span className="badge b-danger">영구 삭제</span>
          </td>
          <td>DA · Admin</td>
          <td className="mono">—</td>
          <td className="caption wrap">사유: {x.why}</td>
          <td>
            {x.doc?.visible ? (
              <Link className="mono" to={`/approvals?doc=${encodeURIComponent(x.doc.id)}`}>
                {x.doc.id}
              </Link>
            ) : (
              (x.doc?.id ?? '—')
            )}
          </td>
          <td className="caption">{x.who.name ?? x.who.id}</td>
          <td />
        </tr>
      ))}
      {q.isFetchNextPageError || q.hasNextPage ? (
        <tr>
          <td colSpan={COLS} className="caption muted u-tc">
            {q.isFetchNextPageError ? `${errText(q.error)} ` : null}
            <button className="btn sm ghost" type="button" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              {q.isFetchNextPageError ? '다시 시도' : '더 보기'}
            </button>
          </td>
        </tr>
      ) : null}
    </>
  );
}
