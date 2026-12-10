/**
 * [제출 사본 항목] 탭(목업 approvals.html snapItems 555 ~ 600줄 · 47 ~ 55줄 표 스타일 — BH-approvals-159 ~ 161 · 165 · 166).
 * approvalsListSnapshotItems — 처음 열 때 한 번 읽고(같은 조건은 캐시), 엔터티 묶음 줄 + 속성 줄, 배지는 서버 change 그대로(화면이 다시 짝짓지 않음).
 * 바뀐 칸의 앞 값은 직전 확정본 사본(modelVersionsGetSnapshot ver = baseVer · hash = baseHash)에서. 찾기(q — 입력 중 초점 유지 · Esc 지움) ·
 * ‘변경분만 k’(changed=true, aria-pressed) · 표 안에서만 가로 스크롤 · 더 보기(cursor) · 404 = 볼 수 없는 문서.
 */
import { useState, type KeyboardEvent } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { ApprovalDetail } from '@neodb/api-client';
import { useApi } from '../../../context';
import { getSnapshot, listSnapshotItems, type SnapshotItemPage, type SnapshotItemRow } from '../../model-confirm/modelVersionsPort';
import { fmtAt } from '../apprRules';
import { CELL_KEYS, CHANGE_BADGE, baseIndex, cellText, groupRows, needsBase, reIndex, reKey, wasAttr, type BaseAttr, type CellKey } from './modelDocRules';
import type { ModelDocInfo } from './useModelDocInfo';

class Gone extends Error {}

/** 직전 확정본 사본 조회 실패의 이유(TP2603-04) — 404는 계약대로 ‘없음 · 볼 수 없음’을 가리지 않는다 */
export const baseFailReason = (status: number, message: string): string => (status === 404 ? '사본이 없거나 볼 수 없습니다' : status === 0 ? '서버에 닿지 못했습니다' : message);

/** 직전 확정본 사본 색인 — idx = 읽은 색인(읽기 전 null), error = 못 읽은 이유(정상 비교처럼 보이지 않게) */
export function useBaseIndex(d: ApprovalDetail, base: number | null, baseHash: string | null, on: boolean): { idx: Map<string, BaseAttr> | null; error: string | null } {
  const api = useApi();
  const q = useQuery({
    queryKey: ['snap-base', d.area, base, baseHash],
    queryFn: async () => {
      const r = await getSnapshot(api, d.area ?? '', base!, { hash: baseHash });
      return r.ok ? { idx: baseIndex(r.data.body), error: null } : { idx: null, error: baseFailReason(r.status, r.error.message) };
    },
    enabled: on && !!d.area && !!base,
    staleTime: Infinity,
  });
  const v = q.data ?? { idx: null, error: null };
  // 실패는 캐시에 남는다 — 지금 보이는 행에 기준 사본이 필요할 때만 실패로 알린다(F-772: was만 있는 행 · 비교 창을 가리지 않게)
  return on ? v : { idx: v.idx, error: null };
}

const CLS: Readonly<Partial<Record<CellKey, string>>> = { column: 'mono', type: 'mono', len: 'num', scale: 'num', desc: 'si-d' };

export function SnapItemsTab({ d, info }: { d: ApprovalDetail; info: ModelDocInfo }) {
  const api = useApi();
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);
  const iq = useInfiniteQuery({
    queryKey: ['snap-items', d.id, q.trim(), only],
    queryFn: async ({ pageParam }): Promise<SnapshotItemPage> => {
      const r = await listSnapshotItems(api, d.id, { q: q.trim(), changed: only, cursor: pageParam });
      if (!r.ok) throw r.status === 404 ? new Gone() : new Error(r.error.message);
      return r.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: Infinity,
    placeholderData: (prev) => prev,
  });
  const pages = iq.data?.pages ?? [];
  const first = pages[0];
  const rows: SnapshotItemRow[] = pages.flatMap((p) => p.items);
  const base = first ? first.baseVer : info.base;
  const bq = useBaseIndex(d, base, first?.baseHash ?? info.baseHash, needsBase(rows));
  const idx = bq.idx;
  // 재추가 판정은 찾기 · 변경분만 · 페이지 나누기 전 전체 행으로(TP3023-02 · 목업 566 ~ 591). 지금 보이는 행이 전체면(찾기 없음 · 다음 쪽 없음) 그대로 쓴다
  const partial = !!q.trim() || only || iq.hasNextPage;
  const aq = useQuery({
    queryKey: ['snap-items-all', d.id],
    queryFn: async () => {
      const all: SnapshotItemRow[] = [];
      let cursor: string | null = null;
      do {
        const r = await listSnapshotItems(api, d.id, { cursor, limit: 200 });
        if (!r.ok) return null;
        all.push(...r.data.items);
        cursor = r.data.nextCursor;
      } while (cursor);
      return reIndex(all);
    },
    enabled: partial && !!base && !info.legacy && !info.gone,
    retry: false,
    staleTime: Infinity,
  });
  if (iq.error instanceof Gone || info.gone) return <div className="caption muted">볼 수 없는 문서입니다 — 제출 사본 항목을 보여 주지 않습니다.</div>;
  if (info.legacy) return <div className="caption muted">제출 사본 없음(이전 판)</div>;
  const filtered = !!q.trim() || only;
  const groups = groupRows(rows, idx);
  // 전체 색인을 읽기 전 · 못 읽으면 보이는 행으로(보이는 행 안의 짝은 맞다)
  const reI = (partial && aq.data) || reIndex(rows);
  const nE = new Set(rows.map((r) => r.entityId)).size;
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && q) {
      e.stopPropagation();
      setQ('');
    }
  };
  const cell = (r: SnapshotItemRow, k: CellKey, re = false) => {
    const v = cellText(r[k]);
    // 앞 값 = 서버 was(바뀐 칸만, F-748) — 없으면 직전 확정본 사본(목업 approvals.html 588)
    const b = r.change === 'change' ? (wasAttr(r) ?? idx?.get(r.attrId)) : undefined;
    const ov = b ? cellText(b[k]) : v;
    const ch = !!b && ov !== v;
    const badge = k === 'attr' && CHANGE_BADGE[r.change];
    return (
      <td key={k} className={`${CLS[k] ?? ''}${ch ? ' si-chg' : ''}`} title={ch ? `v${base}: ${ov || '(빈 값)'}` : undefined}>
        {badge && (
          <>
            <span className={`badge ${badge[0]}`}>{badge[1]}</span>{' '}
          </>
        )}
        {k === 'attr' && re && (
          <>
            <span className="badge b-warning" title="같은 컬럼명을 지우고 다시 추가 — 운영 데이터 확인 필요">
              재추가
            </span>{' '}
          </>
        )}
        {ch ? (
          <>
            <b className="diff-new">{v || '(빈 값)'}</b>
            <span className="si-old diff-old">{ov || '(빈 값)'}</span>
            <span className="sr-only"> — v{base} 값</span>
          </>
        ) : (
          v || <span className="faint">—</span>
        )}
      </td>
    );
  };
  return (
    <>
      <div className="caption muted u-mb-8">
        {d.step === 'done' ? '확정본' : '제출 사본'}({fmtAt(info.at ?? d.createdAt)})의 항목입니다 — 조회 전용.{' '}
        {base ? `바뀐 칸은 강조하고 아래에 v${base} 확정본 값을 보입니다.` : '직전 확정본 사본이 없어 변경 표시는 하지 않습니다.'}
        {bq.error && <span className="u-warning"> v{base} 확정본 사본을 읽지 못해 앞 값을 보이지 않습니다 — {bq.error}</span>}
      </div>
      <div className="itf">
        <div className="search">
          <input className="input" id="si-q" placeholder="엔터티 · 테이블 · 속성 · 컬럼 찾기" aria-label="엔터티, 테이블, 속성, 컬럼으로 찾기" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
        </div>
        <button
          type="button"
          className={`chip${only ? ' on' : ''}`}
          id="si-only"
          aria-pressed={only}
          disabled={!base}
          title={base ? undefined : '직전 확정본 사본이 없어 비교할 수 없습니다'}
          onClick={() => setOnly(!only)}
        >
          변경분만 <span className="n">{info.changed ?? '—'}</span>
        </button>
      </div>
      <div className="listhead u-p-0 u-mb-8" id="si-m">
        엔터티 <b>{nE}</b> · 속성 <b>{first && !filtered ? first.total : rows.length}</b> · 변경 <b>{info.changed ?? '—'}</b>
        {filtered && (
          <>
            {' '}
            · 보이는 행 <b>{first ? first.total : 0}</b>
            {q.trim() ? ` · 검색: ${q.trim()}` : ''}
            {only ? ' · 변경분만' : ''}
          </>
        )}
      </div>
      <div className="si-wrap" aria-busy={iq.isFetching || undefined}>
        <table className="tbl si-tbl" aria-label="제출 사본 항목">
          <thead>
            <tr>
              <th>속성</th>
              <th>컬럼</th>
              <th>타입</th>
              <th className="r">길이</th>
              <th className="r">소수점</th>
              <th>설명</th>
            </tr>
          </thead>
          {groups.map((g) => {
            const gb = g.change ? CHANGE_BADGE[g.change] : undefined;
            const reSet = reI.attrs;
            return (
              <tbody key={`${g.entityId}-${g.rows[0]!.attrId}`} data-si-g={g.change ?? 'mixed'}>
                <tr className={`si-e${g.change === 'del' ? ' si-del' : ''}`}>
                  <td colSpan={6}>
                    {gb && (
                      <>
                        <span className={`badge ${gb[0]}`}>{gb[1]}</span>{' '}
                      </>
                    )}
                    <b>{g.entity}</b> <span className="mono">{g.table}</span>
                    {g.was && (
                      <>
                        {' '}
                        <span className="caption u-warning">
                          {[g.was.entity !== undefined && '엔터티명', g.was.table !== undefined && '테이블명'].filter(Boolean).join(' · ')} 바뀜 (v{base}:{' '}
                          {[g.was.entity, g.was.table].filter((x) => x !== undefined).map((x) => x || '(빈 값)').join(' · ')})
                        </span>
                      </>
                    )}
                    {reI.ents.has(g.entityId) && (
                      <>
                        {' '}
                        <span className="caption u-warning">같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요</span>
                      </>
                    )}
                  </td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.attrId} className={r.change === 'del' ? 'si-del' : ''} data-st={r.change}>
                    {CELL_KEYS.map((k) => cell(r, k, reSet.has(reKey(g.entityId, r.attrId))))}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
      {first && !rows.length && <div className="caption muted u-mt-8 u-tc">조건에 맞는 항목이 없습니다</div>}
      {iq.hasNextPage && (
        <div className="u-mt-8 u-tc">
          <button type="button" className="btn sm" disabled={iq.isFetchingNextPage} onClick={() => void iq.fetchNextPage()}>
            더 보기
          </button>
        </div>
      )}
    </>
  );
}
