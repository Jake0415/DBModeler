/**
 * 엔터티 탭 W2 칸(T-P5-405) — 목업 model.html entClsRows · w2Wire · openSubPrev(1226 ~ 1286) · 1414(엔터티 탭) · assets/w2.js w2Dlg · w2Dim.
 * - 분류 · 단계 · 유형(LG-R09 · BH-model-539 ~ 543): 편집할 수 있고 참조가 아니면 고르기 칸, 아니면 글자로만. 분류 → 단계 연동은 model-doc setEntityClassLevel
 *   (rules setEntityClass와 같은 규칙 — 화면에서 계산하지 않는다). 유형이 설정의 ‘제외할 테이블 유형’에 들면 ‘시스템 컬럼 제외’ 배지(systemLifeGetColumns excl).
 * - 서브타입(LG-R08 · BH-model-297 · 298 · 544 ~ 547): 종류 · 구분 · 하위 목록 + ‘물리 변환: <전략>’ · [분할 미리보기] → 창.
 *   미리보기는 rules subtypePlan(entityW2.subtypePreview), [이 전략으로 정하기]는 model.edit — 역할 없음 · 참조 엔터티 = 버튼 없음,
 *   지금 막힘(확정본 · 결재 중 · 담당 아님 · 사용 중지) = 흐리게 + 이유(R-17), 같은 전략 = ‘지금 전략과 같습니다’. 저장은 공동 편집 문서(setEntitySubtype — collab이 서버에서 다시 검사).
 * - 창 공통(BH-model-562): shell Dialog(Esc · [닫기] = 닫고 [분할 미리보기]로, Tab 가둠), 처음 포커스는 지금 전략 단추(목업 data-first).
 */
import { Fragment, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ENTITY_TYPES, ENTITY_TYPE_NAME, ENTITY_LEVELS, ENTITY_LEVEL_NAME, SUBTYPE_STRATEGIES, SUBTYPE_STRATEGY_INFO, subtypeStrategyOf, isEntityClass, type EntityLevel, type EntityType, type SubtypeStrategy } from '@neodb/domain';
import { entityLevelOf, entityTypeOf } from '@neodb/rules';
import { entitiesMap, setEntityClassLevel, setEntityLevel, setEntitySubtype, setEntityType, type EntitySnap } from '@neodb/model-doc';
import { useApi } from '../../../context';
import { Dialog } from '../../../shell/Dialog';
import { sysColumnsQuery } from '../../settings/system/SysLife';
import { LOCAL } from '../collabPort';
import type { ModelCtx } from '../registry';
import {
  CLS_HELP,
  TYPE_EXCL_BADGE_TITLE,
  classToast,
  clsName,
  clsOptions,
  levelName,
  levelToast,
  stratGoWhy,
  stratLine,
  stratNextDef,
  stratSaveWhy,
  stratSaveKids,
  stratToast,
  subtypePreview,
  subtypeView,
  sysExcluded,
  typeName,
  typeToast,
} from './entityW2';

/** 지금 이 엔터티를 고칠 수 있나 — 편집 가능 · 참조 아님(목업 canEdit() && !e.ref) */
export const w2Editable = (ctx: ModelCtx, e: EntitySnap): boolean => ctx.access.state === 'show' && !e.ref;

/** 설정의 ‘제외할 테이블 유형’(읽지 못하면 없음 — 배지만 안 보인다) */
function useSysExcl(): readonly string[] {
  const api = useApi();
  const q = useQuery({ ...sysColumnsQuery(api), retry: false });
  return q.data?.excl ?? [];
}

/** 분류 · 단계 · 유형 줄(<dl class="kv"> 안 — dt/dd 쌍) */
export function EntityClsRows({ ctx, e }: { ctx: ModelCtx; e: EntitySnap }) {
  const excl = useSysExcl();
  // 막힌 편집 뒤 고르기 칸을 문서 값으로 되돌려 그린다(목업 cs.value = e.c)
  const [, redraw] = useState(0);
  const xBadge = sysExcluded(e, excl) ? (
    <>
      {' '}
      <span className="badge" id="ent-ty-x" title={TYPE_EXCL_BADGE_TITLE}>
        시스템 컬럼 제외
      </span>
    </>
  ) : null;
  if (!w2Editable(ctx, e))
    return (
      <>
        <dt>분류</dt>
        <dd id="ent-cls-v">{clsName(e.cls)}</dd>
        <dt>단계</dt>
        <dd>{levelName(e) || '—'}</dd>
        <dt>유형</dt>
        <dd>
          {typeName(e)}
          {xBadge}
        </dd>
      </>
    );
  const guarded = (fn: () => void) => {
    if (!ctx.actions.guard()) return redraw((n) => n + 1);
    fn();
  };
  const onCls = (v: string) =>
    guarded(() => {
      const c = isEntityClass(v) ? v : '';
      const r = setEntityClassLevel(ctx.doc, e.id, c || null, LOCAL);
      if (r.changed) ctx.actions.edited(classToast(c, r.levelChanged));
    });
  const onLv = (v: string) =>
    guarded(() => {
      const lv = (ENTITY_LEVELS as readonly string[]).includes(v) ? (v as EntityLevel) : null;
      if (setEntityLevel(ctx.doc, e.id, lv, LOCAL)) ctx.actions.edited(levelToast({ cls: e.cls, ...(lv ? { lv } : {}) }));
    });
  const onTy = (v: string) =>
    guarded(() => {
      const ty = (ENTITY_TYPES as readonly string[]).includes(v) ? (v as EntityType) : 'normal';
      if (setEntityType(ctx.doc, e.id, ty, LOCAL)) ctx.actions.edited(typeToast(ty, sysExcluded({ ty: ty === 'normal' ? undefined : ty }, excl)));
    });
  const lv = entityLevelOf(e);
  return (
    <>
      <dt>
        <label htmlFor="ent-cls">분류</label>
      </dt>
      <dd>
        <select className="input" id="ent-cls" aria-describedby="ent-cls-h" value={e.cls ?? ''} onChange={(ev) => onCls(ev.target.value)}>
          {clsOptions(e.cls).map((c) => (
            <option key={c} value={c}>
              {clsName(c)}
            </option>
          ))}
        </select>
      </dd>
      <dt>
        <label htmlFor="ent-lv">단계</label>
      </dt>
      <dd>
        <select className="input" id="ent-lv" aria-describedby="ent-cls-h" value={lv ?? ''} onChange={(ev) => onLv(ev.target.value)}>
          <option value="">정하지 않음</option>
          {ENTITY_LEVELS.map((v) => (
            <option key={v} value={v}>
              {ENTITY_LEVEL_NAME[v]}
            </option>
          ))}
        </select>
        <span className="help" id="ent-cls-h">
          {CLS_HELP}
        </span>
      </dd>
      <dt>
        <label htmlFor="ent-ty">유형</label>
      </dt>
      <dd>
        <select className="input" id="ent-ty" value={entityTypeOf(e)} onChange={(ev) => onTy(ev.target.value)}>
          {ENTITY_TYPES.map((v) => (
            <option key={v} value={v}>
              {ENTITY_TYPE_NAME[v]}
            </option>
          ))}
        </select>
        {xBadge}
      </dd>
    </>
  );
}

/** 서브타입 줄(서브타입 정의가 있을 때만) + [분할 미리보기] 창 */
export function SubtypeRows({ ctx, e }: { ctx: ModelCtx; e: EntitySnap }) {
  const [open, setOpen] = useState(false);
  const v = subtypeView(e, ctx.items.entities);
  if (!v) return null;
  return (
    <>
      <dt>서브타입</dt>
      <dd id="ent-sub">
        {v.kind} · 구분 {v.disc} · {v.kids.join(', ')}
        <br />
        <span className="caption muted" id="sub-strat">
          {stratLine(v.strat)} ·{' '}
          <button type="button" className="linkbtn" id="sub-prev" onClick={() => setOpen(true)}>
            분할 미리보기
          </button>
        </span>
        {open && createPortal(<SubtypeDialog ctx={ctx} id={e.id} onClose={() => setOpen(false)} />, document.body)}
      </dd>
    </>
  );
}

/** 서브타입 물리 변환 창(BH-model-298 · 544 ~ 547 · 562) — 엔터티는 지금 문서에서 다시 읽는다(창이 열린 동안 다른 편집 반영) */
export function SubtypeDialog({ ctx, id, onClose }: { ctx: ModelCtx; id: string; onClose(): void }) {
  const uid = useId();
  const e = ctx.items.entities.find((x) => x.id === id);
  const cur = subtypeStrategyOf(e?.sub);
  const [pick, setPick] = useState<SubtypeStrategy>(cur);
  const [msg, setMsg] = useState('');
  // 처음 포커스 = 지금 전략 단추(목업 data-first — Dialog는 첫 입력에 둔다)
  useEffect(() => {
    document.querySelector<HTMLInputElement>('#mo-subp input[name="subp-s"]:checked')?.focus();
  }, []);
  // 창이 열린 동안 엔터티가 지워졌거나 서브타입이 없어지면 닫는다
  useEffect(() => {
    if (!e?.sub) onClose();
  }, [e?.sub, onClose]);
  if (!e?.sub) return null;
  const v = subtypeView(e, ctx.items.entities)!;
  const P = subtypePreview(e, ctx.items.entities, ctx.items.relations, pick);
  /** 역할 없음 · 참조 엔터티 = 버튼 없음(33 §2 · §3-5), 지금 막힘 = 흐리게 + 이유 */
  const showGo = ctx.access.state !== 'hidden' && !e.ref;
  const blocked = ctx.access.state === 'dim' ? ctx.access.reason : null;
  // TP5405-02: 서버(collab)가 거부할 정의면 흐리게 + 이유 — 공용 저장 검증(rules subtypeSaveBlock)을 그대로 부른다
  // F-1679: 하위 목록은 서버와 같이 — 문서에 없는 id는 남기고 지운 하위만 뺀다
  const saveWhy = () => {
    const ents = entitiesMap(ctx.doc);
    const kids = stratSaveKids(ents.get(e.id)?.get('sub'), (k) => ents.has(k), (k) => ctx.items.entities.some((x) => x.id === k));
    return stratSaveWhy(e, ctx.items.entities, pick, kids);
  };
  const why = stratGoWhy(blocked, cur, pick, showGo && !blocked && pick !== cur ? saveWhy() : null);
  const go = () => {
    if (why) return setMsg(why);
    if (!ctx.actions.guard()) return;
    // TP5405-01: 문서에 저장된 정의(지운 하위 포함)에서 전략만 바꾼다
    const next = stratNextDef(entitiesMap(ctx.doc).get(e.id)?.get('sub'), pick);
    if (!next) return onClose();
    setEntitySubtype(ctx.doc, e.id, next, LOCAL);
    onClose();
    ctx.actions.edited(stratToast(e.name, pick));
  };
  const tid = `subp-t${uid}`;
  return (
    <div id="mo-subp">
      <Dialog
        labelledBy={tid}
        width={760}
        onClose={onClose}
        back={() => document.getElementById('sub-prev')}
        head={<h3 id={tid}>서브타입 물리 변환 — {e.name}</h3>}
        foot={
          <>
            <button type="button" className="btn" onClick={onClose}>
              닫기
            </button>
            {showGo && (
              <button type="button" className={`btn primary${why ? ' disabled' : ''}`} id="subp-go" aria-disabled={why ? 'true' : undefined} title={why ?? undefined} onClick={go}>
                이 전략으로 정하기
              </button>
            )}
          </>
        }
      >
        <div className="caption muted u-mb-8">
          {v.kind} 서브타입 · 구분 {v.disc} · {v.kids.join(', ')}. 고른 전략으로 물리 보기 · DDL에 만들어질 테이블을 미리 봅니다 — 논리 모델은 바뀌지 않습니다.
        </div>
        <div role="radiogroup" aria-label="물리 변환 전략" className="u-mb-8">
          {SUBTYPE_STRATEGIES.map((s) => (
            <label key={s} className="flex caption u-mb-4">
              <input type="radio" name="subp-s" value={s} checked={pick === s} onChange={() => {
                  setPick(s);
                  setMsg('');
                }}
              /> <b>{SUBTYPE_STRATEGY_INFO[s].name}</b>
              {s === cur && (
                <>
                  {' '}
                  <span className="badge">지금</span>
                </>
              )}{' '}
              <span className="muted">— {SUBTYPE_STRATEGY_INFO[s].desc}</span>
            </label>
          ))}
        </div>
        <div id="subp-prev">
          {P.warn && (
            <div className="banner warning u-mb-8">
              <div>{P.warn}</div>
            </div>
          )}
          <div className="caption u-mb-4" id="subp-sum">
            <b>테이블 {P.tables.length}개</b> · 컬럼 {P.cols}개 (시스템 컬럼 제외)
          </div>
          {P.tables.map((t) => (
            <Fragment key={t.phys}>
              <div className="caption u-mt-8 subp-t">
                <b className="mono">{t.phys}</b> {t.name}
              </div>
              <table className="tbl u-mb-8">
                <thead>
                  <tr>
                    <th>컬럼</th>
                    <th>속성</th>
                    <th>타입</th>
                    <th>키</th>
                    <th>출처</th>
                  </tr>
                </thead>
                <tbody>
                  {t.cols.length ? (
                    t.cols.map((c, i) => (
                      <tr key={i}>
                        <td className="mono">{c.phys}</td>
                        <td>{c.name}</td>
                        <td className="mono">{c.type}</td>
                        <td>{c.key}</td>
                        <td className="caption">{c.from}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="caption muted">
                        컬럼 없음
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Fragment>
          ))}
        </div>
        <div className="caption u-mt-8" id="subp-msg" role="status" aria-live="polite">
          {msg}
        </div>
      </Dialog>
    </div>
  );
}
