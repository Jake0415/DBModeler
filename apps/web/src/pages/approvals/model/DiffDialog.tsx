/**
 * MO-26 직전 확정본 대비 변경(목업 approvals.html #mo-diff 169 ~ 180 · drawDiff 605 ~ 632줄 — BH-approvals-133 ~ 136).
 * 줄 = 제출 사본 항목의 변경분(서버 change — changed=true, 쪽마다 커서로 이어 읽기) + 앞 값은 직전 확정본 사본(ver = baseVer · hash = baseHash).
 * TP2603-04: 기준 사본을 못 읽으면 ‘비교할 수 없음’ + 이유(정상 비교처럼 보이지 않게), 변경분이 남아 있으면 ‘변경 N건 중 n건’ + [더 보기].
 * 관계 · DB 동작(ON DELETE) · 배치만 바뀜 줄은 비교 계약에 없어 그리지 않는다.
 */
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ApprovalDetail } from '@neodb/api-client';
import { useApi } from '../../../context';
import { Icon } from '../../../shell/icons';
import { inertOutside, trapTab } from '../../../shell/modal';
import { listSnapshotItems, type SnapshotItemPage } from '../../model-confirm/modelVersionsPort';
import { diffRows, modelHref, needsBase } from './modelDocRules';
import { useBaseIndex } from './SnapItemsTab';
import type { ModelDocInfo } from './useModelDocInfo';

class ItemsFail extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}

export function DiffDialog({ d, info, onClose }: { d: ApprovalDetail; info: ModelDocInfo; onClose: () => void }) {
  const api = useApi();
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const a = document.activeElement;
    const opener = a instanceof HTMLElement && a !== document.body ? a : null;
    titleRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  const q = useInfiniteQuery({
    queryKey: ['snap-diff', d.id],
    queryFn: async ({ pageParam }): Promise<SnapshotItemPage> => {
      const r = await listSnapshotItems(api, d.id, { changed: true, cursor: pageParam });
      if (!r.ok) throw new ItemsFail(r.status);
      return r.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const pages = q.data?.pages ?? [];
  const first = pages[0];
  const rows = pages.flatMap((p) => p.items);
  const base = first ? first.baseVer : info.base;
  const bq = useBaseIndex(d, base, first ? first.baseHash : info.baseHash, needsBase(rows));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const ver = info.ver;
  const banner = (text: string) => (
    <div className="banner">
      <Icon name="info" />
      <div>{text}</div>
    </div>
  );
  const body = () => {
    if (q.error) return banner('이 문서에는 볼 수 있는 제출 모델 사본이 없습니다. 비교는 사본이 있는 문서에서만 보여 줍니다.');
    if (!first) return <div className="caption muted">불러오는 중…</div>;
    if (!base) return banner('직전 확정본 사본이 없어 비교할 수 없습니다. 제출 사본은 [ERD로 보기]에서 확인하세요.');
    if (bq.error) return banner(`v${base} 확정본 사본을 읽지 못해 비교할 수 없습니다 — ${bq.error}. 제출 사본은 [ERD로 보기]에서 확인하세요.`);
    // 앞 값(직전 확정본 사본)을 읽기 전에는 줄을 그리지 않는다 — ‘—’로 잘못 보이지 않게. change 행이 모두 서버 was를 가지면 사본을 읽지 않는다(F-748)
    if (!bq.idx && needsBase(rows)) return <div className="caption muted">불러오는 중…</div>;
    const R = diffRows(rows, bq.idx ?? new Map());
    return (
      <>
        {q.hasNextPage && (
          <div className="caption u-warning u-mb-8">
            변경 {first.total}건 중 {rows.length}건을 보였습니다 — [더 보기]로 이어서 봅니다.
          </div>
        )}
        <table className="tbl">
          <thead>
            <tr>
              <th>구분</th>
              <th>대상</th>
              <th>v{base}</th>
              <th>{ver ? `v${ver}` : '제출 사본'}</th>
            </tr>
          </thead>
          <tbody>
            {R.length ? (
              R.map((r) => (
                <tr key={`${r[0]}-${r[1]}`}>
                  <td>{r[0] === '삭제' ? <span className="badge b-danger">삭제</span> : <span className="muted">{r[0]}</span>}</td>
                  <td>{r[1]}</td>
                  <td className={`mono ${r[0] === '변경' ? 'diff-old' : 'faint'}`}>{r[2]}</td>
                  <td className={`mono ${r[0] === '변경' ? 'diff-new' : ''}`}>{r[3]}</td>
                </tr>
              ))
            ) : (
              <tr className="er">
                <td colSpan={4} className="caption muted">
                  구조(엔터티 · 속성 · 관계 · 참조) 변경이 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {q.hasNextPage && (
          <div className="u-mt-8 u-tc">
            <button type="button" className="btn sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              더 보기
            </button>
          </div>
        )}
      </>
    );
  };
  return (
    <div className="overlay open" id="mo-diff" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="diff-t" onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <div className="flex">
            <h3 id="diff-t" ref={titleRef} tabIndex={-1}>
              {base ? `v${base} 확정본 대비 변경` : '직전 확정본 대비 변경'}
              {ver ? ` · v${ver} (${d.id})` : ` · ${d.id}`}
            </h3>
            <span className="grow" />
            <button type="button" className="iconbtn u-w-28 u-h-28 u-r-md" aria-label="닫기" onClick={onClose}>
              <Icon name="x" />
            </button>
          </div>
        </div>
        <div className="m-body" style={{ maxHeight: '60vh', overflow: 'auto' }} id="diff-body">
          {body()}
        </div>
        <div className="m-foot">
          <Link className="btn" id="diff-erd" to={modelHref(d)}>
            ERD로 보기
          </Link>
          <button type="button" className="btn primary" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
