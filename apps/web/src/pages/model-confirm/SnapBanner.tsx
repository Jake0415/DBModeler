/**
 * 버전 배지 · 잠금 띠 자리(목업 model.html #ver 18줄 · #ban-lock 104줄 · 2821 ~ 2850줄) — 판정은 useSnapView, 글은 confirmRules.snapBadge · snapBanner.
 * 사본 본문(ctl.view.snapshot.body)은 406 캔버스가 조회 전용으로 그린다(fromSnapshot).
 */
import { Link } from 'react-router';
import { Icon } from '../../shell/icons';
import { snapBadge, snapBanner } from './confirmRules';
import type { ConfirmCtl } from './useConfirmCtl';

/** 머리 버전 배지 글 — 작업본이면 fallback(406의 ‘v<n> 작업 중’) */
export function SnapBadge({ ctl, fallback }: { ctl: ConfirmCtl; fallback: string }) {
  return <>{snapBadge(ctl.view) ?? fallback}</>;
}

export function SnapBanner({ ctl }: { ctl: ConfirmCtl }) {
  const b = snapBanner(ctl.view);
  if (!b) return null;
  return (
    <div className={`banner ${b.tone}`} id="ban-lock" style={{ display: 'flex' }}>
      <Icon name={b.tone === 'danger' ? 'err' : 'info'} />
      <div className="grow" id="ban-lock-t">
        <b>{b.head}</b>
        {b.text}
      </div>
      {b.link && (
        <Link className="btn sm" id="ban-lock-a" to={b.link.to}>
          {b.link.label}
        </Link>
      )}
    </div>
  );
}
