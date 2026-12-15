/**
 * ‘<엔터티>’ 다른 영역으로 옮기기 창(T-P5-105 · BH-model-419 ~ 425 · 510 — 목업 model.html askMove 3427 ~ 3497).
 * - 같은 시스템의 다른 업무 영역 목록(서버 move-plan targets — 편집 권한 없음 · 결재 중 · 확정본 · 작업 완료는 ‘(불가)’로 비활성, 첫 가능 영역 기본).
 *   가능한 영역이 하나도 없으면 첫 영역을 보이고 그 이유를 아래에 띄운다(421). 다른 영역이 없으면 안내 + [옮기기] 비활성 + 포커스 [취소](420).
 * - 영향 목록 = move-plan?to=(함께 옮길 속성 · 자기 참조, 끊길 관계, 일반 속성으로 남을 FK, 이 엔터티를 참조하는 영역, 결재 · 감사, Ctrl+Z 안내).
 * - [옮기기]: 연결이 끊겼거나 서버에 저장되지 않은 편집이 있으면 서버에 보내지 않는다(510). 실행 직전 계획을 다시 읽어 baseSeq(원본 저장 확인)와 대상 판정을 새로 받고,
 *   결과 불명은 같은 Idempotency-Key로 다시 보낸다(movePort.runMove).
 * - [취소] · Esc = 닫고 연 곳으로 포커스(425 — 부르는 쪽 onCancel). 실행 직전 계획을 다시 읽는 중이면 그 요청을 중단해 보내지 않고,
 *   옮기기 요청을 보낸 뒤에는 결과를 확인할 때까지 [취소] · Esc를 막는다(TP5105-01).
 * - 현재 대상의 영향 목록을 읽을 때까지 [옮기기]를 막고, 대상을 바꾸면 이전 영향을 지우며, 읽기 실패는 이유를 띄운다(TP5105-02).
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { ApiClient, EntityMovePlan, EntityMoveResult } from '@neodb/api-client';
import { failureSentence } from '../../../session/failure';
import { getMovePlan, MOVE_NO_OTHER, MOVE_UNSAVED, runMove } from './movePort';

export interface MoveEntityDialogProps {
  api: ApiClient;
  /** 원본 영역 id */
  from: string;
  entity: { id: string; name: string };
  /** 행위자 id(쓰기 요청 X-NeoDB-Actor) */
  actor: string;
  /** 지금 이 영역을 편집할 수 있나(실행 순간 — 막히면 화면이 안내) */
  canWrite(): boolean;
  /** 서버 저장이 확인됐나 — 연결이 끊겼거나 저장 대기 편집이 있으면 false(510) */
  saved(): boolean;
  onCancel(): void;
  onMoved(r: EntityMoveResult, toName: string): void;
  onFail(text: string): void;
  /** 결과 불명 재시도 사이 기다림(시험에서 줄임) */
  waits?: readonly number[];
}

const newKey = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `mv-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function MoveEntityDialog(p: MoveEntityDialogProps) {
  const id = useId();
  const [plan, setPlan] = useState<EntityMovePlan | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [to, setTo] = useState<string>('');
  /** 영향 — 어느 대상의 것인지 함께(TP5105-02: 대상을 바꾸면 이전 대상의 영향은 쓰지 않는다) */
  const [imp, setImp] = useState<{ to: string; data: EntityMovePlan['impact']; err: string | null } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  /** 'plan' = 실행 직전 계획 다시 읽는 중(취소하면 중단) · 'post' = 옮기기 요청을 보냄(결과까지 취소 막음) — TP5105-01 */
  const [busy, setBusy] = useState<false | 'plan' | 'post'>(false);
  // 실행 단계의 동기 값 — 화면이 busy='post'를 그리기 전에 들어온 [취소] · Esc도 이 값으로 막는다(TP5105-01 · BH-model-425)
  const stage = useRef<false | 'plan' | 'post'>(false);
  const run = useRef<AbortController | null>(null);
  const sel = useRef<HTMLSelectElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  const P = useRef(p);
  P.current = p;

  // 처음: 대상 목록 — 첫 가능 영역 기본(없으면 첫 영역)
  useEffect(() => {
    let off = false;
    void getMovePlan(p.api, p.from, p.entity.id).then((r) => {
      if (off) return;
      if (!r.ok) return setPlanErr(failureSentence("옮길 영역을 읽지 못했습니다", r.error));
      setPlan(r.data);
      const first = r.data.targets.find((t) => t.ok) ?? r.data.targets[0];
      setTo(first?.areaId ?? '');
    });
    return () => {
      off = true;
    };
  }, [p.api, p.from, p.entity.id]);
  // 고른 대상의 영향
  useEffect(() => {
    setImp(null);
    if (!to) return;
    const ctl = new AbortController();
    void getMovePlan(p.api, p.from, p.entity.id, to, ctl.signal)
      .then((r) => {
        if (ctl.signal.aborted) return;
        setImp(r.ok ? { to, data: r.data.impact, err: null } : { to, data: null, err: failureSentence('옮길 때의 영향을 읽지 못했습니다', r.error) });
      })
      .catch(() => {
        if (!ctl.signal.aborted) setImp({ to, data: null, err: failureSentence('옮길 때의 영향을 읽지 못했습니다') });
      });
    return () => ctl.abort();
  }, [p.api, p.from, p.entity.id, to]);
  // 닫히면(언마운트) 진행 중인 계획 다시 읽기를 멈춘다
  useEffect(() => () => run.current?.abort(), []);

  const targets = plan?.targets ?? [];
  const cur = targets.find((t) => t.areaId === to) ?? null;
  const mine = imp && imp.to === to ? imp : null;
  const impact = mine?.data ?? null;
  const reason = planErr ?? why ?? (!plan ? null : !targets.length ? MOVE_NO_OTHER : cur && !cur.ok ? (cur.msg ?? '이 영역으로는 옮길 수 없습니다') : (mine?.err ?? null));
  // 현재 대상의 영향 목록이 준비될 때까지 실행을 막는다(TP5105-02 — 목업 3444 ~ 3454는 열 때 이미 계산돼 있다)
  const blocked = !plan || !!reason || !!busy || (!!cur && cur.ok && !mine?.data);
  const cancel = () => {
    if (stage.current === 'post') return; // 보낸 뒤엔 결과 확인까지 닫지 않는다
    run.current?.abort();
    p.onCancel();
  };
  // 열면 대상 칸(못 옮기면 [취소])에 포커스(목업 3462)
  // 읽는 동안은 [취소]에 두어 Esc가 먹게 하고, 다 읽으면 옮길 수 있을 때만 대상 칸으로(목업 3462 — 못 옮기면 [취소] 그대로)
  const ready = !!plan || !!planErr;
  const canGo = useRef(false);
  // 포커스는 대상이 옮길 수 있는 영역인지로만 정한다(영향 목록은 뒤따라 읽힌다)
  canGo.current = !!plan && !planErr && !!cur?.ok;
  useEffect(() => {
    no.current?.focus();
  }, []);
  useEffect(() => {
    if (ready && canGo.current) sel.current?.focus();
  }, [ready]);

  const go = async () => {
    const x = P.current;
    if (!to) return setWhy('대상 영역을 고르세요');
    if (!x.canWrite()) return setWhy('이 영역을 지금 편집할 수 없습니다');
    if (!x.saved()) return setWhy(MOVE_UNSAVED);
    const ctl = new AbortController();
    run.current = ctl;
    stage.current = 'plan';
    setBusy('plan');
    try {
      // 실행 직전 다시 판정 — 그사이 모델 · 대상 상태가 바뀌었을 수 있다(목업 3467 plan()). 이 사이 [취소] · Esc면 중단하고 보내지 않는다(TP5105-01)
      const fresh = await getMovePlan(x.api, x.from, x.entity.id, to, ctl.signal).catch(() => null);
      if (ctl.signal.aborted) return;
      if (!fresh) return setWhy(failureSentence('옮기지 않았습니다'));
      if (!fresh.ok) return setWhy(failureSentence("옮기지 않았습니다", fresh.error));
      setPlan(fresh.data);
      setImp({ to, data: fresh.data.impact, err: null });
      const t = fresh.data.targets.find((y) => y.areaId === to);
      if (!t || !t.ok) return setWhy(t?.msg ?? '이 영역으로는 옮길 수 없습니다');
      if (!P.current.saved()) return setWhy(MOVE_UNSAVED);
      if (ctl.signal.aborted) return;
      stage.current = 'post';
      setBusy('post');
      const o = await runMove({ api: x.api, from: x.from, entityId: x.entity.id, to, baseSeq: fresh.data.baseSeq, actor: x.actor, key: newKey() }, undefined, x.waits);
      if (o.kind === 'ok') return P.current.onMoved(o.data, t.name);
      if (o.kind === 'deny') return setWhy(o.msg);
      P.current.onFail(o.text);
    } finally {
      if (run.current === ctl) run.current = null;
      if (!ctl.signal.aborted) {
        stage.current = false;
        setBusy(false);
      }
    }
  };

  const names = (xs: ReadonlyArray<{ name: string }>) => xs.map((x) => x.name).join(', ');
  const refAreas = impact ? [...(impact.targetRef && cur ? [{ name: cur.name }] : []), ...impact.refsFollow, ...impact.refsLater] : [];
  const nAttrs = impact?.attrs ?? plan?.entity.attrs ?? 0;
  return (
    <div
      className="overlay open"
      id="mo-entmove"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-t`}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') cancel();
      }}
    >
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>‘{p.entity.name}’ 다른 영역으로 옮기기</h3>
        </div>
        <div className="m-body">
          <div className="field">
            <label htmlFor={`${id}-to`}>옮길 업무 영역</label>
            <select className="input" id={`${id}-to`} ref={sel} aria-describedby={`${id}-why`} value={to} disabled={!plan || !!busy} onChange={(ev) => (setWhy(null), setTo(ev.target.value))}>
              {targets.map((t) => (
                <option key={t.areaId} value={t.areaId} disabled={!t.ok}>
                  {t.name}
                  {t.ok ? '' : ' (불가)'}
                </option>
              ))}
            </select>
            <div className="caption u-danger" id={`${id}-why`} role="status">
              {reason ?? ''}
            </div>
          </div>
          {plan && !targets.length && (
            <div className="banner info">
              <div>{MOVE_NO_OTHER}</div>
            </div>
          )}
          {!plan && !planErr && <div className="caption muted">옮길 수 있는 영역을 확인하는 중…</div>}
          <ul className="caption" style={{ margin: '8px 0 0', paddingLeft: 16, lineHeight: '20px' }}>
            <li>
              속성 <b>{nAttrs}</b>개{impact?.selfRelations ? ` · 자기 참조 관계 ${impact.selfRelations}개` : ''}가 함께 옮겨집니다
            </li>
            {impact &&
              (impact.cutRelations.length ? (
                <li className="u-danger">
                  이 영역에 남는 엔터티와의 관계 <b>{impact.cutRelations.length}</b>개는 끊깁니다: {impact.cutRelations.map((r) => `${r.from.name} → ${r.to.name}`).join(', ')}
                </li>
              ) : (
                <li>이 영역에 남는 엔터티와의 관계는 없습니다</li>
              ))}
            {impact && impact.fkToPlain.length > 0 && (
              <li>
                끊기는 관계의 FK 속성 <b>{impact.fkToPlain.length}</b>개는 일반 속성으로 남습니다: {impact.fkToPlain.map((f) => `${f.entityName}.${f.attrName}`).join(', ')} — 대상 영역이 확정된 뒤 참조로 다시 이으면 FK가 됩니다
              </li>
            )}
            {refAreas.length > 0 && <li>이 엔터티를 참조하는 영역 {names(refAreas)} — 옮기는 영역의 참조는 실체로 바뀌고, 다른 작업 중 영역의 참조는 새 원본을 가리킵니다(잠긴 영역은 다음 버전에서)</li>}
            <li>
              두 영역의 다음 확정 결재 변경 내역에 <b>이동</b>으로 보이고 DA가 확인합니다 · 감사 로그에 남습니다
            </li>
            <li>Ctrl+Z로 되돌릴 수 없습니다 — 되돌리려면 대상 영역에서 다시 옮깁니다</li>
          </ul>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" ref={no} disabled={busy === 'post'} title={busy === 'post' ? '옮기는 중입니다 — 결과를 확인한 뒤 닫힙니다' : undefined} onClick={cancel}>
            취소
          </button>
          <button type="button" className="btn primary" disabled={blocked} onClick={() => void go()}>
            {busy ? '옮기는 중…' : '옮기기'}
          </button>
        </div>
      </div>
    </div>
  );
}
