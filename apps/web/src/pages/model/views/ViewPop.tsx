/**
 * 캔버스 위 작은 창(목업 model.html askPop 3150 · vNew/vRen/vDel 3162 ~ 3179 · placeIn 3180) — 새 보기 · 복제 · 이름 바꾸기 · 보기 삭제 · 보기에 배치.
 * Esc 닫기(초점은 연 곳으로) · 글 칸에서 Enter 확정. 이름 오류는 칸에 aria-invalid + 문구 + 위험 토스트(BH-model-412).
 * 편집 판정은 열 때(여는 쪽)와 확정할 때(guard) 두 번. 쓰기는 views 맵만(viewOps).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import type { LiveItems } from '@neodb/model-doc';
import { ALL_VIEW } from '../edits';
import type { ViewAsk } from './gApi';
import { nameError, newViewName, viewDelToast, viewList } from './viewModel';
import type { ToastAction } from '../../../shell/Toast';
import * as vo from './viewOps';

export interface ViewPopProps {
  ask: ViewAsk;
  items: LiveItems;
  viewId: string;
  selected: string | null;
  doc: Y.Doc;
  uid: string;
  guard(): boolean;
  toast(text: string, type?: 'success' | 'info' | 'danger', actions?: ToastAction[]): void;
  edited(text: string): void;
  /** 방금 한 편집의 [실행 취소] */
  undoAct(): ToastAction;
  /** 지운 항목 패널 열기(보기 삭제 토스트 [지운 항목 보기] — 목업 model.html 3182) */
  openTrash(): void;
  setView(id: string): void;
  onClose(): void;
}

function Pop({ label, children, onOk, onClose }: { label: string; children: ReactNode; onOk(): void; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => {
    const f = ref.current?.querySelector<HTMLInputElement>('input[type=text], input[type=checkbox], [data-no]');
    f?.focus();
    f?.select?.();
    const b = back.current;
    return () => {
      if (b instanceof HTMLElement && b.isConnected) b.focus();
    };
  }, []);
  return (
    <div
      ref={ref}
      className="pop"
      role="dialog"
      aria-label={label}
      style={{ width: 300, left: 16, top: 52 }}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.nativeEvent.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Escape') onClose();
        else if (ev.key === 'Enter' && (ev.target as HTMLElement).matches('input[type=text]')) {
          ev.preventDefault();
          onOk();
        }
      }}
    >
      {children}
    </div>
  );
}

const Buttons = ({ ok, danger, onOk, onClose }: { ok: string; danger?: boolean; onOk(): void; onClose(): void }) => (
  <div className="flex u-mt-8">
    <button type="button" className="btn sm" data-no="" onClick={onClose}>
      취소
    </button>
    <span className="grow" />
    <button type="button" className={`btn sm ${danger ? 'danger' : 'primary'}`} data-ok="" onClick={onOk}>
      {ok}
    </button>
  </div>
);

export function ViewPop(p: ViewPopProps) {
  const { ask, items } = p;
  const view = (id: string) => items.views.find((v) => v.id === id);
  const src = ask.kind === 'new' && ask.copyOf ? viewList(items).find((v) => v.id === ask.copyOf) : undefined;
  const cur = ask.kind === 'ren' || ask.kind === 'del' ? view(ask.id) : undefined;
  const [name, setName] = useState(() => (ask.kind === 'ren' ? (cur?.name ?? '') : src ? `${src.name} 복사` : newViewName(items)));
  const [err, setErr] = useState<string | null>(null);
  const others = viewList(items).filter((v) => v.id !== ALL_VIEW);
  const ent = ask.kind === 'place' ? items.entities.find((e) => e.id === ask.eid) : undefined;
  const [want, setWant] = useState<ReadonlySet<string>>(() => new Set(ask.kind === 'place' ? items.views.filter((v) => v.pos.some((x) => x.entity === ask.eid)).map((v) => v.id) : []));

  const checkName = (except?: string): string | null => {
    const e = nameError(name, items, except);
    setErr(e);
    if (e) p.toast(e, 'danger');
    return e ? null : name.trim();
  };

  if (ask.kind === 'new') {
    const ok = () => {
      const n = checkName();
      if (!n || !p.guard()) return;
      const one = !!p.selected && items.entities.some((e) => e.id === p.selected);
      const id = src ? vo.duplicateView(p.doc, src.id, n, items) : vo.createView(p.doc, n, one ? [{ entity: p.selected!, x: 40, y: 40 }] : []);
      const cnt = src ? src.count : one ? 1 : 0;
      p.onClose();
      p.setView(id);
      p.edited(`‘${n}’ 보기를 만들었습니다${cnt ? ` · 엔터티 ${cnt}개` : ' — 트리에서 엔터티를 끌어 놓아 배치하세요'}`);
    };
    return (
      <Pop label={src ? `‘${src.name}’ 복제` : '새 보기'} onOk={ok} onClose={p.onClose}>
        <b>{src ? `‘${src.name}’ 복제` : '새 보기'}</b>
        <div className="caption muted u-mt-4">{src ? '배치 · 위치를 그대로 복사합니다' : '같은 영역의 엔터티를 목적별로 나눠 그립니다. 만든 뒤 트리에서 끌어 놓아 배치하세요'}</div>
        <NameInput name={name} err={err} onChange={(v) => (setName(v), setErr(null))} />
        <Buttons ok={src ? '복제' : '만들기'} onOk={ok} onClose={p.onClose} />
      </Pop>
    );
  }
  if (ask.kind === 'ren') {
    if (!cur) return null;
    const ok = () => {
      const n = checkName(cur.id);
      if (!n) return;
      if (n === cur.name) return p.onClose();
      if (!p.guard()) return;
      vo.renameView(p.doc, cur.id, n);
      p.onClose();
      p.edited(`보기 이름을 ‘${n}’(으)로 바꿨습니다`);
    };
    return (
      <Pop label="보기 이름 바꾸기" onOk={ok} onClose={p.onClose}>
        <b>보기 이름 바꾸기</b>
        <NameInput name={name} err={err} onChange={(v) => (setName(v), setErr(null))} />
        <Buttons ok="바꾸기" onOk={ok} onClose={p.onClose} />
      </Pop>
    );
  }
  if (ask.kind === 'del') {
    if (!cur) return null;
    const ok = () => {
      if (!p.guard()) return;
      vo.deleteView(p.doc, cur.id, p.uid);
      p.onClose();
      if (p.viewId === cur.id) p.setView(ALL_VIEW);
      // 안내 토스트 + 두 단추(목업 model.html 3209 — F-816)
      p.toast(viewDelToast(cur.name), 'info', [p.undoAct(), { label: '지운 항목 보기', fn: () => p.openTrash() }]);
    };
    return (
      <Pop label="보기 삭제" onOk={ok} onClose={p.onClose}>
        <b>‘{cur.name}’ 보기를 지울까요?</b>
        <div className="caption u-my-8">엔터티와 관계는 그대로 남고, 이 보기의 배치(엔터티 {cur.pos.length}개 · 위치 · 숨긴 관계선)만 지운 항목으로 갑니다 — 이 버전을 확정하기 전까지 되살릴 수 있습니다.</div>
        <Buttons ok="보기 삭제" danger onOk={ok} onClose={p.onClose} />
      </Pop>
    );
  }
  if (!ent) return null;
  const ok = () => {
    if (!p.guard()) return;
    const r = vo.setPlacement(p.doc, ent.id, want, others.map((v) => v.id));
    p.onClose();
    if (!r.add && !r.del) return;
    p.edited(`‘${ent.name}’ — 보기 ${r.add}곳에 배치${r.del ? ` · ${r.del}곳에서 뺌` : ''}`);
  };
  return (
    <Pop label={`‘${ent.name}’ 배치할 보기`} onOk={ok} onClose={p.onClose}>
      <b>‘{ent.name}’ 배치할 보기</b>
      <div className="vlist">
        {others.map((v) => (
          <label key={v.id}>
            <input
              type="checkbox"
              value={v.id}
              checked={want.has(v.id)}
              onChange={(ev) =>
                setWant((s) => {
                  const n = new Set(s);
                  if (ev.target.checked) n.add(v.id);
                  else n.delete(v.id);
                  return n;
                })
              }
            />{' '}
            {v.name} <span className="faint">· {v.count}</span>
          </label>
        ))}
      </div>
      <div className="caption muted">전체 보기에는 늘 있습니다. 빼도 엔터티는 지워지지 않습니다.</div>
      <Buttons ok="적용" onOk={ok} onClose={p.onClose} />
    </Pop>
  );
}

function NameInput({ name, err, onChange }: { name: string; err: string | null; onChange(v: string): void }) {
  return (
    <>
      <input className="input u-mt-8" type="text" aria-label="보기 이름" value={name} aria-invalid={err ? true : undefined} aria-describedby={err ? 'vpop-err' : undefined} onChange={(ev) => onChange(ev.target.value)} />
      {err && (
        <div className="caption u-mt-4" id="vpop-err" role="alert" style={{ color: 'var(--danger)' }}>
          {err}
        </div>
      )}
    </>
  );
}
