/**
 * 엔터티 지움 확인 창 — 목업 askDelete 1779 ~ 1835줄(BH-model-216 · 219 · 512).
 * 함께 지워질 관계 수 · 자식 FK 속성 목록 + ‘일반 속성으로 남기기 · 기본’ / ‘FK 속성도 삭제’ · 다른 사람이 편집 중이면 경고 · 되돌리기 범위 안내. 포커스는 [삭제], Esc = 취소.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { EntitySnap, LiveItems } from '@neodb/model-doc';
import { josa } from '../system/areaRules';
import type { Participant } from './collabPort';

export function DeleteEntityDialog({ entity: e, items, editor, onOk, onCancel }: { entity: EntitySnap; items: LiveItems; editor: Participant | null; onOk(childFk: 'keep' | 'delete'): void; onCancel(): void }) {
  const id = useId();
  const ok = useRef<HTMLButtonElement>(null);
  const [fk, setFk] = useState<'keep' | 'delete'>('keep');
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ok.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const rels = items.relations.filter((r) => r.from === e.id || r.to === e.id);
  const kids = items.relations
    .filter((r) => r.from === e.id && r.to !== e.id)
    .flatMap((r) => {
      const c = items.entities.find((x) => x.id === r.to);
      return r.fk.map((p) => ({ ent: c?.name ?? r.to, attr: c?.attrs.find((a) => a.id === p.child) }));
    })
    .filter((k) => k.attr);
  const ref = !!e.ref;
  return (
    <div
      className="overlay open"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-t`}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') onCancel();
      }}
    >
      <div className="modal del-dlg">
        <div className="m-head">
          <h3 id={`${id}-t`}>‘{e.name}’{josa(e.name, '을/를').slice(e.name.length)} 삭제할까요?</h3>
        </div>
        <div className="m-body">
          <p>함께 지워질 관계 {rels.length}개</p>
          {editor && <p className="u-danger">{josa(editor.name, '이/가')} 이 엔터티를 편집 중입니다 — 지우면 그 편집도 사라집니다.</p>}
          {kids.length > 0 && (
            <>
              <p>자식의 FK 속성 {kids.length}개</p>
              <ul className="del-list">
                {kids.map((k) => (
                  <li key={k.attr!.id}>
                    {k.ent}.{k.attr!.name}
                    {k.attr!.pk ? ' (자식 PK)' : ''}
                  </li>
                ))}
              </ul>
              <label className="del-opt">
                <input type="radio" name={`${id}-fk`} checked={fk === 'keep'} onChange={() => setFk('keep')} /> 일반 속성으로 남기기 · 기본
              </label>
              <label className="del-opt">
                <input type="radio" name={`${id}-fk`} checked={fk === 'delete'} onChange={() => setFk('delete')} /> FK 속성도 삭제
              </label>
            </>
          )}
          <p className="caption muted u-mt-8">되돌리기 — 이 버전을 확정하기 전까지 지운 항목(트리 · 더 보기)에서 같은 id로 되살릴 수 있습니다</p>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" onClick={onCancel}>
            취소
          </button>
          <button type="button" className="btn danger" ref={ok} onClick={() => onOk(fk)}>
            {ref ? '참조 해제' : '삭제'}
          </button>
        </div>
      </div>
    </div>
  );
}
