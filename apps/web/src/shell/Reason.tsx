/**
 * 흐린 항목의 이유 — 화면 낭독기는 aria-describedby로, 마우스는 title(툴팁)로 읽는다 (01 §8 · 29 R-17).
 * DimLink: 지금만 못 하는 링크 — href가 없어 따라가지 않고, 초점은 받아 이유를 읽을 수 있다.
 */
import { useId, type ReactNode } from 'react';

export function Reason({ id, text }: { id: string; text: string }) {
  return (
    <span className="sr-only" id={id}>
      {text}
    </span>
  );
}

export function DimLink({ className, reason, label, children }: { className: string; reason: string; label?: string; children: ReactNode }) {
  const id = `${useId()}-why`;
  return (
    <>
      <a className={`${className} dim`} role="link" tabIndex={0} aria-label={label} aria-disabled="true" aria-describedby={id} title={reason}>
        {children}
      </a>
      <Reason id={id} text={reason} />
    </>
  );
}
