/**
 * MO-26 직전 확정본 대비 변경(목업 approvals.html #mo-diff 169 ~ 180 · drawDiff 605 ~ 632줄 — BH-approvals-133 ~ 136).
 * 줄 = 제출 사본 항목의 변경분(서버 change — changed=true, 쪽을 끝까지) + 앞 값은 직전 확정본 사본(ver = baseVer · hash = baseHash).
 * 관계 · DB 동작(ON DELETE) · 배치만 바뀜 줄은 비교 계약에 없어 그리지 않는다.
 */
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { ApprovalDetail } from '@neodb/api-client';
import { useApi } from '../../../context';
import { Icon } from '../../../shell/icons';
import { inertOutside, trapTab } from '../../../shell/modal';
import { listSnapshotItems, type SnapshotItemRow } from '../../model-confirm/modelVersionsPort';
import { diffRows, modelHref } from './modelDocRules';
import { useBaseIndex } from './SnapItemsTab';
import type { ModelDocInfo } from './useModelDocInfo';

const MAX_PAGES = 20;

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
  const q = useQuery({
    queryKey: ['snap-diff', d.id],
    queryFn: async () => {
      const rows: SnapshotItemRow[] = [];
      const meta: { base: number | null; baseHash: string | null } = { base: null, baseHash: null };
      let cursor: string | null = null;
      for (let i = 0; i < MAX_PAGES; i++) {
        const r = await listSnapshotItems(api, d.id, { changed: true, cursor });
        if (!r.ok) return { ok: false as const, status: r.status };
        rows.push(...r.data.items);
        if (i === 0) Object.assign(meta, { base: r.data.baseVer, baseHash: r.data.baseHash });
        cursor = r.data.nextCursor;
        if (!cursor) break;
      }
      return { ok: true as const, rows, ...meta };
    },
  });
  const data = q.data;
  const base = data?.ok ? data.base : info.base;
  const idx = useBaseIndex(d, base, data?.ok ? data.baseHash : info.baseHash, !!data?.ok && data.rows.length > 0);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const ver = info.ver;
  const body = () => {
    if (!data) return <div className="caption muted">불러오는 중…</div>;
    if (!data.ok)
      return (
        <div className="banner">
          <Icon name="info" />
          <div>이 문서에는 볼 수 있는 제출 모델 사본이 없습니다. 비교는 사본이 있는 문서에서만 보여 줍니다.</div>
        </div>
      );
    if (!base)
      return (
        <div className="banner">
          <Icon name="info" />
          <div>직전 확정본 사본이 없어 비교할 수 없습니다. 제출 사본은 [ERD로 보기]에서 확인하세요.</div>
        </div>
      );
    // 앞 값(직전 확정본 사본)을 읽기 전에는 줄을 그리지 않는다 — ‘—’로 잘못 보이지 않게
    if (!idx && data.rows.length) return <div className="caption muted">불러오는 중…</div>;
    const R = diffRows(data.rows, idx ?? new Map());
    return (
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
