/**
 * PK 확인란 · 지움 흐름(406 AttrTab의 hooks.keyFlow) — PK 켜기 = 자식에 FK 전파(겹치면 해소 창), PK 끄기 · 지움 = FK만 끊기(확인 띠 — [자식 FK도 삭제] 없음).
 * 목업 agPkOff 1112 · agDelAsk/agDel 1093 · 문구 BH-model-255 ~ 258 · 270 ~ 273.
 */
import { useEffect, useRef } from 'react';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import type { KeyFlow, ModelCtx } from '../registry';
import { deleteText, isFkAttr, pkKids, pkOffText } from '../keys';
import { jo, pkTurnOff, pkTurnOn, removeKeyAttr } from './flows';

function Band({ ctx, e, a, kind, close }: { ctx: ModelCtx; e: EntitySnap; a: AttrSnap; kind: 'pkoff' | 'del'; close(): void }) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  const fk = kind === 'del' && isFkAttr(ctx.items, e, a);
  const cancel = () => {
    close();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`#rp-body tr[data-a="${CSS.escape(a.id)}"]`)?.focus());
  };
  const kids = pkKids(ctx.items, e.id, a.id);
  return (
    <div className="banner warning ag-pend" role="alert" id="key-pend" onKeyDown={(ev) => ev.key === 'Escape' && cancel()}>
      <div className="grow">
        <b>
          ‘{a.name}’{jo(a.name)} {kind === 'pkoff' ? '식별자에서 뺄까요?' : '삭제할까요?'}
        </b>
        <div className="caption">{kind === 'pkoff' ? pkOffText(ctx.items, e, a) : deleteText(ctx.items, e, a)}</div>
        {kids.length > 0 && (
          <ul className="ag-imp">
            {kids.map((k) => (
              <li key={k.ent.id + k.attr.id}>
                {k.ent.name}.{k.attr.name} <span className="mono faint">{k.attr.phys}</span>{' '}
                <span className="faint">→ {k.attr.pk ? '자식 식별자(PK)로 남음' : '일반 속성으로 남음'}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex u-mt-8 u-gap-8 u-wrap">
          <button type="button" className="btn sm ghost" ref={no} onClick={cancel}>
            취소 (Esc)
          </button>
          <span className="grow" />
          {kind === 'pkoff' ? (
            <button
              type="button"
              className="btn sm primary"
              onClick={() => {
                close();
                pkTurnOff(ctx, e, a);
              }}
            >
              확인
            </button>
          ) : fk ? (
            <>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  close();
                  removeKeyAttr(ctx, e, a, 'del');
                }}
              >
                속성만 삭제 (관계 유지)
              </button>
              <button
                type="button"
                className="btn sm danger"
                onClick={() => {
                  close();
                  removeKeyAttr(ctx, e, a, 'rel');
                }}
              >
                관계까지 삭제
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn sm danger"
              onClick={() => {
                close();
                removeKeyAttr(ctx, e, a, 'del');
              }}
            >
              확인
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export const keyFlow: KeyFlow = {
  setPk: (ctx, e, a, ask) => {
    if (a.pk) {
      if (pkKids(ctx.items, e.id, a.id).length) ask({ kind: 'pkoff', aid: a.id });
      else pkTurnOff(ctx, e, a);
      return true;
    }
    pkTurnOn(ctx, e, a);
    return true;
  },
  remove: (ctx, e, a, ask) => {
    if (!deleteText(ctx.items, e, a)) return false;
    ask({ kind: 'del', aid: a.id });
    return true;
  },
  Band,
};
