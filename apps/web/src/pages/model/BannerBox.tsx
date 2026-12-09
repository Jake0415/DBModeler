/**
 * 캔버스 위 안내 띠 묶음 #cv-banner(T-P2-G6F09 — 목업 model.html 2638 ~ 2653, BH-model-121 · 122 · U-08 · ERD P2-14).
 * - 접힘(기본 · 사용자별 기억): 맨 위 안내 한 줄만(글이 넘치면 줄임표 — 툴팁에 전체 글). 2건 이상이면 [외 n건 · <접힌 안내 이름>],
 *   1건이라도 글이 잘리면 [자세히]. 펼침: 모두 보이고 [접기].
 */
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** 접힌 띠 이름(목업 BNAME 2638) — 띠 등록 id 기준 */
const BNAME: Record<string, string> = { off: '연결 끊김', rec: '복구 사본', lock: '결재 · 확정', view: '조회 전용', sync: '물리 반영 대기', gate: '게이트 A', left: '단어 승인 대기', imp: '가져오기 취소', big: '영역 크기' };
export const bannerName = (id: string): string => BNAME[id] ?? '안내';

/** 단추 글 · 접근 이름 · 툴팁(목업 2647 ~ 2648) — null = 단추 없음 */
export function bannerToggle(ids: readonly string[], open: boolean, longOne: boolean): { text: string; label: string; title: string } | null {
  const n = ids.length;
  if (!n || (!open && n < 2 && !longOne)) return null;
  if (open) return { text: '접기', label: '안내 접기', title: '' };
  if (n < 2) return { text: '자세히', label: '안내 자세히 보기', title: '' };
  const rest = ids.slice(1).map(bannerName);
  return { text: `외 ${n - 1}건 · ${rest.slice(0, 2).join(' · ')}${rest.length > 2 ? ' …' : ''}`, label: `안내 ${n}건 모두 펼치기 — 접힌 안내: ${rest.join(', ')}`, title: `접힌 안내: ${rest.join(' · ')}` };
}

export function BannerBox({ banners, open, setOpen }: { banners: ReadonlyArray<{ id: string; el: ReactNode }>; open: boolean; setOpen(v: boolean): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [longOne, setLongOne] = useState(false);
  // 접힌 줄은 툴팁에 전체 글 · 1건이 잘리는지 잰다(글 · 폭이 바뀔 때마다)
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const measure = () => {
      const g = b.querySelector<HTMLElement>('.banner .grow');
      if (!g) return setLongOne(false);
      if (!open) g.title = (g.textContent ?? '').trim();
      else g.removeAttribute('title');
      setLongOne(!open && banners.length === 1 && g.scrollWidth > g.clientWidth + 1);
    };
    // 접힌 띠(맨 위 다음부터) = .fold — 목업 arrange() 2649줄. 띠 자신의 class가 다시 그려져도(경고 → 성공 등) 다시 붙인다
    const fold = () => [...b.children].filter((c) => c.classList.contains('banner')).forEach((c, i) => c.classList.toggle('fold', !open && i > 0));
    fold();
    measure();
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(fold);
    mo?.observe(b, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(b);
    return () => (mo?.disconnect(), ro?.disconnect());
  });
  if (!banners.length) return null;
  const tg = bannerToggle(
    banners.map((b) => b.id),
    open,
    longOne,
  );
  return (
    <div className={`cv-banner${open ? '' : ' min'}`} id="cv-banner" ref={box}>
      {/* 띠는 상자의 직계 자식(.cv-banner.min > .banner > .grow — 목업 2649 insertBefore). 접힌 띠는 .fold로 숨겨 두기만 한다(글은 남아 있음) */}
      {banners.map((b) => (
        <Fragment key={b.id}>{b.el}</Fragment>
      ))}
      {tg && (
        <div className="ban-ctl">
          <button type="button" className="btn sm ghost ban-more" id="ban-toggle" aria-expanded={open} aria-label={tg.label} title={tg.title || undefined} onClick={() => setOpen(!open)}>
            {tg.text}
          </button>
        </div>
      )}
    </div>
  );
}
