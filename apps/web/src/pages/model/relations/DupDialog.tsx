/**
 * 중복 속성 해소 창(M-1 · LG-R07) — 목업 dupFlow 907 ~ 968. 열린 동안 문서는 그대로(아무것도 쓰지 않음 — BH-model-036).
 * 1건 = 자식 옆 팝오버(노드를 가리지 않게 오른쪽 — F-012), 2건 이상 = 모달. Enter 확정 · Esc 취소.
 * 행마다 [기존 속성을 FK로 사용](전 → 후) / [새 이름으로 만들기](즉시 검사 — aria-invalid + aria-describedby, F-011).
 * 확정 = spec.done(rows) → applyFkPlan 한 번. 문서와 어긋나면(PlanIssue) 그 행에 오류.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { liveItems, type PlanIssue } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';
import { focusNode, focusRel } from './flows';
import { changeText, cloneDoc, issueText, needRows, planFk, rebaseSeeds, staleRows, type Choice, type PlanRow } from './relOps';
import { setRel, useRel, withoutHold, type DupSpec } from './relStore';

export function DupOverlay({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  if (!st.dup) return null;
  return <DupDialog key={st.dup.anchor + st.dup.cancelLabel} ctx={ctx} spec={st.dup} />;
}

function DupDialog({ ctx, spec }: { ctx: ModelCtx; spec: DupSpec }) {
  const uid = useId();
  const [ch, setCh] = useState<Map<string, Choice>>(new Map());
  const [rowErr, setRowErr] = useState<Map<string, string>>(new Map());
  const [msg, setMsg] = useState('');
  const box = useRef<HTMLDivElement>(null);
  /* 사용자가 본 미리보기 기준(TP2406c-03) — 창을 연 때의 문서 사본과 씨앗. 확정 때 지금 문서와 다르면 문서는 그대로 두고 행 오류 · 기준을 새로 맞춤 */
  const [base, setBase] = useState(() => cloneDoc(ctx.doc));
  const [seeds, setSeeds] = useState(spec.seeds);
  useEffect(() => () => base.destroy(), [base]);
  const plan = useMemo(() => planFk(ctx.items, seeds, ch, spec.opts), [ctx.items, seeds, spec, ch]);
  const N = needRows(plan.rows);
  const [shown, setShown] = useState(() => new Set(N.map((w) => w.key)));
  const modal = shown.size > 1;
  const allSelf = N.length > 0 && N.every((w) => w.self);
  // 묻지 않고 FK로 쓰는 후보(모델 검증 [관계 한 번에 만들기]) · 새로 추가하는 FK
  const fxN = plan.rows.filter((w) => !w.clash && w.choice === 'use').length;
  const autoN = plan.rows.length - N.length - fxN;

  useLayoutEffect(() => {
    box.current?.querySelector<HTMLInputElement>('.dw-row input[type=radio]:checked')?.focus();
  }, []);
  useEffect(() => {
    // 창 밖 Esc도 취소(목업 closePops)
    const f = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented && !box.current?.contains(ev.target as Node)) cancel();
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  });

  const pick = (key: string, v: Choice) => {
    setCh((m) => new Map(m).set(key, { ...m.get(key), ...v }));
    setRowErr(new Map());
  };
  const close = () => setRel({ dup: null });
  const cancel = (silent = false) => {
    close();
    spec.cancel?.();
    if (silent) return;
    ctx.actions.toast(spec.cancelMsg, 'info');
    focusNode(spec.back);
  };
  const ok = () => {
    if (plan.fail) return setMsg(plan.fail);
    const st = staleRows(base, ctx.doc, plan.rows);
    if (st.size) {
      setRowErr(st);
      setBase(cloneDoc(ctx.doc));
      setSeeds(rebaseSeeds(liveItems(ctx.doc), seeds));
      return setMsg(issueText({ code: 'stale' } as PlanIssue));
    }
    if (!N.length) {
      close();
      spec.done(plan.rows);
      return;
    }
    if (N.length !== shown.size || N.some((w) => !shown.has(w.key))) {
      setShown(new Set(N.map((w) => w.key)));
      return setMsg('모델이 바뀌어 항목을 다시 보여 드립니다 — 확인하고 확정하세요');
    }
    const bad = N.find((w) => w.choice === 'new' && w.err);
    if (bad) {
      box.current?.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(bad.key)}"] [data-newn]`)?.focus();
      return setMsg('새 이름을 확인하세요 — 겹치는 이름이 있습니다');
    }
    const issues: PlanIssue[] | null = withoutHold(() => spec.done(plan.rows));
    if (!issues?.length) return close();
    const m = new Map<string, string>();
    for (const i of issues) {
      const w = i.row === null ? undefined : plan.rows[i.row];
      if (w) m.set(w.key, issueText(i));
    }
    setRowErr(m);
    setMsg(issueText(issues[0]!));
  };
  const onKey = (ev: KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.nativeEvent.isComposing) return;
    if (ev.key === 'Enter' && (ev.target as HTMLElement).tagName === 'INPUT') {
      ev.preventDefault();
      ok();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      cancel();
    }
  };
  const all = (v: 'use' | 'new') => {
    const m = new Map(ch);
    for (const w of N) m.set(w.key, { ...m.get(w.key), choice: v === 'use' && w.canUse ? 'use' : 'new' });
    setCh(m);
  };
  const twin = spec.twin;
  const title = allSelf ? '재귀 관계 — 역할명을 정하세요' : twin ? '같은 두 엔터티의 두 번째 관계 — 역할명을 정하세요' : `자식 엔터티에 같은 이름의 속성이 있습니다 (${N.length}건)`;
  const body = (
    <div ref={box} className="m-body" onKeyDown={onKey}>
      <b id={`${uid}-t`}>{title}</b>
      <div className="caption muted u-mt-4">
        {allSelf ? '예: 상위부서 · 최상위 행은 상위가 없어 FK를 비워 둘 수 있습니다.' : '기존 속성을 FK로 쓰거나 새 이름(역할명)으로 따로 만듭니다.'} 확정하기 전에는 모델이 바뀌지 않습니다.
      </div>
      {twin && (
        <div className="caption u-mt-4">
          이미 {twin.from === twin.to ? '재귀 관계' : '같은 방향의 관계'}가 있습니다{twin.name ? ` (${twin.name})` : ''}. 다른 역할일 때만 확정하세요.{' '}
          <a
            href="#"
            data-twin=""
            onClick={(ev) => {
              ev.preventDefault();
              cancel(true);
              focusRel(ctx, twin.id);
            }}
          >
            기존 관계 열기
          </a>
        </div>
      )}
      {N.length > 1 && (
        <div className="dw-bulk u-mt-8">
          <span className="caption muted">한꺼번에</span>
          <button type="button" className="btn sm" data-all="use" disabled={!N.some((w) => w.canUse)} onClick={() => all('use')}>
            모두 기존 속성 사용
          </button>
          <button type="button" className="btn sm" data-all="new" onClick={() => all('new')}>
            모두 새 이름
          </button>
        </div>
      )}
      <div className="dw-rows">
        {N.map((w, i) => (
          <Row key={w.key} w={w} i={i} uid={uid} err={rowErr.get(w.key) ?? ''} onPick={pick} />
        ))}
      </div>
      {fxN > 0 && <div className="caption muted">FK 후보 {fxN}개는 그 속성을 FK로 씁니다.</div>}
      {autoN > 0 && <div className="caption muted">겹치지 않는 FK {autoN}개는 부모 키와 같은 이름으로 추가합니다.</div>}
      <div className="dw-err" id="dw-msg" role="status" aria-live="polite">
        {msg}
      </div>
      <div className="dw-foot u-mt-8">
        <button type="button" className="btn sm ghost" data-no="" onClick={() => cancel()}>
          {spec.cancelLabel} (Esc)
        </button>
        <span className="grow" />
        <button type="button" className="btn sm primary" data-ok="" disabled={N.some((w) => w.choice === 'new' && !!w.err)} onClick={ok}>
          확정 (Enter)
        </button>
      </div>
    </div>
  );
  if (modal)
    return (
      <div className="overlay open">
        <div className="modal wide dw" role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} id="dw">
          {body}
        </div>
      </div>
    );
  return (
    <div className="pop dw" role="dialog" aria-labelledby={`${uid}-t`} id="dw" style={popPos(spec.anchor)}>
      {body}
    </div>
  );
}

/** 팝오버 자리 — 자식 노드 오른쪽 빈 곳(노드를 가리지 않게, F-012) */
function popPos(anchor: string): { left: number; top: number } {
  const cv = document.getElementById('cv'), n = document.getElementById(`n-${anchor}`);
  if (!cv || !n) return { left: 16, top: 56 };
  const cr = cv.getBoundingClientRect(), b = n.getBoundingClientRect();
  return { left: Math.max(8, Math.min(b.right - cr.left + 8, cv.clientWidth - 416)), top: Math.max(Math.min(b.top - cr.top, cv.clientHeight - 340), 56) };
}

function Row({ w, i, uid, err, onPick }: { w: PlanRow; i: number; uid: string; err: string; onPick(key: string, v: Choice): void }) {
  const errId = `${uid}-e${i}`;
  const e = w.choice === 'new' ? w.err : '';
  const shownErr = e || err;
  return (
    <div className="dw-row" data-key={w.key} role="group" aria-label={`${w.child.name} · 부모 키 ${w.k.name}`}>
      <div className="dw-h">
        <b>{w.child.name}</b>
        <span className="faint">←</span>
        <span>{w.k.name}</span>
        <span className="mono faint">{w.k.phys}</span>
        <span className="caption muted">
          {w.parent.name}의 키{w.self ? ' · 재귀' : ''}
          {w.depth ? ' · 식별 관계로 이어짐' : ''}
          {w.rel.name ? ` · ${w.rel.name}` : ''}
        </span>
      </div>
      <label className={`dw-opt${w.canUse ? '' : ' dis'}`}>
        <input type="radio" name={`${uid}-r${i}`} value="use" checked={w.choice === 'use'} disabled={!w.canUse} onChange={() => onPick(w.key, { choice: 'use' })} />
        <span className="dw-b">
          기존 속성을 FK로 사용
          {w.x && (
            <>
              {' — '}
              <b>{w.x.name}</b> <span className="mono faint">{w.x.phys}</span>
            </>
          )}
          {w.canUse ? <span className="dw-chg">이름 · 정의는 그대로 · {changeText(w)}</span> : <span className="dw-why">{w.why}</span>}
        </span>
      </label>
      <label className="dw-opt">
        <input type="radio" name={`${uid}-r${i}`} value="new" checked={w.choice === 'new'} onChange={() => onPick(w.key, { choice: 'new' })} />
        <span className="dw-b">
          새 이름으로 만들기
          <span className="dw-new">
            <input
              className="input"
              type="text"
              data-newn=""
              aria-label={`${w.child.name}에 만들 새 컬럼 이름`}
              aria-invalid={shownErr ? true : undefined}
              aria-describedby={shownErr ? errId : undefined}
              value={w.newN}
              onChange={(ev) => onPick(w.key, { choice: 'new', newN: ev.target.value })}
            />
            <span className="mono faint">{w.newP}</span>
          </span>
          <span className="dw-err" id={errId} data-err="">
            {shownErr}
          </span>
        </span>
      </label>
    </div>
  );
}
