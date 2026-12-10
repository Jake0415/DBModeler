/**
 * 관계 패널(T-P2-406c) — 목업 relPanel 2990 ~ 3034 · relSetKind/relSetCard/relSetOpt/relSetDel/relMap 3037 ~ 3104 · relDelete/doRelDel 3105 ~ 3141 · relExtras 2151.
 * 모델(관계명 · 유형 · 카디널리티 · 선택성 · FK 짝) · M:N 해소 · DB 반영(ON DELETE · FK 제약 이름 · 1:1 보장 UK) · 모델에서 관계 삭제.
 * 조회 전용(편집 판정 · 참조 엔터티)이면 입력을 모두 막고 이유 한 줄(301). 배타 관계 묶음(xg)은 안내 한 줄 + [배타 해제](T-P2-G6F01).
 */
import { useEffect, useRef, useState } from 'react';
import { liveItems, newId, type RelationSnap } from '@neodb/model-doc';
import { xorGroups } from '../canvas/toFlow';
import type { ModelCtx } from '../registry';
import { dropLeft, eul, focusRel, startDup, xorOff } from '../relations/flows';
import * as re from '../relations/relEdits';
import { cascadeBlockers, cascadeChain, childRelsOf, DELS, fkMissing, idLoop, KCARD, KOPT, loopMsg, mnPlan, nullable, pkReach, relCols, relOf, ukOf, type PlanRow } from '../relations/relOps';
import { setRel, useRel } from '../relations/relStore';
import { fkNameOf, physFkMissing } from '../phys/physView';
import { usePhysCtx } from '../phys/usePhys';

const CHILD_END: Record<string, string> = { '0n': 'url(#m-many0)', '1n': 'url(#m-many)', '01': 'url(#m-one0)', '1': 'url(#m-one)' };
const ga = (w: string) => {
  const c = w.charCodeAt(w.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 ? `${w}${(c - 0xac00) % 28 ? '이' : '가'}` : `${w}이(가)`;
};

export const relTitle = (ctx: ModelCtx) => {
  const r = ctx.items.relations.find((x) => x.id === ctx.selected);
  return r && r.from === r.to ? '관계 · 재귀' : '관계';
};

/** 조회 전용 이유(301) — null이면 고칠 수 있음 */
function roWhy(ctx: ModelCtx, childRef: boolean): string | null {
  if (childRef) return '참조 엔터티의 관계는 원본 영역에서 고칩니다';
  if (ctx.access.state === 'show') return null;
  const lk = ctx.state.lock?.reason;
  if (lk === 'review') return '결재 중인 제출본이라 고칠 수 없습니다';
  if (lk === 'confirmed') return '확정본이라 고칠 수 없습니다 · 새 버전에서 고치세요';
  return '이 영역을 고칠 권한이 없습니다';
}

export function RelationPanel({ ctx }: { ctx: ModelCtx }) {
  const r = ctx.items.relations.find((x) => x.id === ctx.selected);
  if (!r) return null;
  return <RelBody key={r.id} ctx={ctx} r={r} />;
}

function RelBody({ ctx, r }: { ctx: ModelCtx; r: RelationSnap }) {
  const st = useRel();
  const pc = usePhysCtx(ctx);
  const items = ctx.items;
  const p = items.entities.find((e) => e.id === r.from), c = items.entities.find((e) => e.id === r.to);
  const [name, setName] = useState(r.name);
  const [kindPend, setKindPend] = useState<'id' | 'nonid' | null>(null);
  const [delPend, setDelPend] = useState(false);
  useEffect(() => setName(r.name), [r.name]);
  useEffect(() => {
    if (st.relDel === r.id) {
      setRel({ relDel: null });
      askDelete();
    }
  });
  if (!p || !c) return null;
  const why = roWhy(ctx, !!c.ref);
  const ro = !!why;
  const s = relOf(items, r), cols = relCols(items, r), self = r.from === r.to, ident = r.kind === 'id';
  const pN = self ? `상위 ${p.name}` : p.name, cN = self ? `하위 ${c.name}` : c.name;
  const pk = p.attrs.filter((a) => a.pk);
  // FK 반영 · 누락은 물리 성립 판정을 제약 탭과 함께 쓴다(목업 fkOf — TP2406c-09)
  const miss = physFkMissing(items, r);
  const fkName = fkNameOf(items, r, pc);
  const uk = ukOf(items, r);
  const guard = () => !ro && ctx.actions.guard();
  const after = (msg: string) => ctx.actions.edited(msg);

  const commitName = () => {
    const v = name.trim();
    if (v === r.name) return;
    if (!guard()) return setName(r.name);
    re.setRelField(ctx.doc, r.id, { name: v });
    after('관계명을 바꿨습니다');
  };
  const onCard = (v: string) => {
    if (!guard()) return;
    const u0 = !!ukOf(items, r);
    re.setCard(ctx.doc, r, v);
    const it2 = liveItems(ctx.doc);
    const r2 = it2.relations.find((x) => x.id === r.id)!;
    const u1 = !!ukOf(it2, r2);
    after(`${self ? '상위 ' : ''}${p.name} 1개는 ${self ? '하위 ' : ''}${eul(c.name)} ${KCARD[v]} 가집니다${u1 && !u0 ? ' · 1:1 보장 UK를 붙였습니다' : !u1 && u0 ? ' · 1:1 보장 UK를 지웠습니다' : ''}`);
  };
  const onOpt = (v: string) => {
    if (ident) return ctx.actions.toast('식별 관계는 부모가 반드시 있습니다', 'info');
    if (!guard()) return;
    const ch = re.setOpt(ctx.doc, items, r, v);
    after(`${self ? '하위 ' : ''}${c.name}에는 ${ga(`${self ? '상위 ' : ''}${p.name}`)} ${KOPT[v]} — FK ${v === 'must' ? '필수' : '비워 둘 수 있음'}${ch ? ' · FK가 필수라 ON DELETE를 ‘막기’로 바꿨습니다' : ''}`);
  };
  const onDel = (v: string) => {
    if (!guard()) return;
    if (v === 'setnull' && !nullable(items, r)) return ctx.actions.toast('FK가 필수라 비울 수 없습니다 — 선택성을 ‘없어도 된다’로 바꾸세요', 'info');
    re.setRelField(ctx.doc, r.id, { onDelete: v });
    after(`부모 행을 지울 때: ${DELS[v]} — DDL에만 반영됩니다`);
  };
  const onMap = (pkId: string, child: string) => {
    if (!guard()) return;
    const x = c.attrs.find((a) => a.id === child);
    if (x) {
      const other = items.relations.find((y) => y.id !== r.id && y.to === c.id && y.fk.some((f) => f.child === x.id));
      if (other) return ctx.actions.toast(`${x.name}은(는) ${items.entities.find((e) => e.id === other.from)?.name ?? '다른'} → ${c.name} 관계의 FK입니다 — 그 관계에서 짝을 먼저 푸세요`, 'info');
      if (x.pk && (r.kind !== 'id' || self)) return ctx.actions.toast(`${c.name}의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다`, 'info');
      const twin = r.fk.find((f) => f.child === x.id && f.parent !== pkId);
      if (twin) return ctx.actions.toast(`${x.name}은(는) 이미 ${p.attrs.find((a) => a.id === twin.parent)?.phys ?? ''}의 짝입니다 — 한 컬럼은 부모 키 하나만 받습니다`, 'info');
    }
    /* 식별 관계 = 새 짝이 키가 되므로 손자 전파를 해소 계획으로(겹침이 있으면 해소 창) — 확정 때 새 짝과 한 트랜잭션 */
    const run = (rows: PlanRow[]) => {
      if (!ctx.actions.guard()) return null;
      const cur = liveItems(ctx.doc);
      const cr = cur.relations.find((y) => y.id === r.id);
      if (!cr) return null;
      const res = re.remap(ctx.doc, cur, cr, pkId, child, ctx.me.id, rows);
      if (!res.ok) return res.issues;
      const it2 = liveItems(ctx.doc);
      const r2 = it2.relations.find((y) => y.id === r.id)!;
      const m2 = fkMissing(it2, r2);
      if (res.gn) ctx.actions.toast(`손자 엔터티의 FK ${res.gn}개도 함께 맞췄습니다`, 'info');
      after(
        (m2 ? `FK 짝을 바꿨습니다 — 아직 ${m2}` : `FK 짝을 맞췄습니다 · ${relCols(it2, r2).map((a) => a.phys || a.name).join(', ')} → ${p.phys}`) +
          (res.fit ? ' · 타입 · 도메인을 부모 키에 맞춤' : '') +
          (res.dropped ? ` · 자동으로 만든 ${res.dropped} 컬럼은 지웠습니다` : ''),
      );
      return null;
    };
    startDup(ctx, {
      seeds: re.remapSeeds(items, r, child, pkId),
      opts: {},
      twin: null,
      anchor: c.id,
      back: `#rp-body [data-rmap="${pkId}"]`,
      cancelLabel: 'FK 짝 변경 취소',
      cancelMsg: 'FK 짝 변경을 취소했습니다 — 모델은 그대로입니다',
      done: run,
    });
  };
  /* 유형 바꾸기 누름 — 식별로 바꾸면 고리가 닫히면 미리보기 없이 바로 위험 토스트(목업 model.html 3043 relSetKind · BH-model-470) */
  const askKind = (k: 'id' | 'nonid') => {
    if (k === 'id' && idLoop(items.relations, r.from, r.to)) return ctx.actions.toast(loopMsg(p.name, c.name), 'danger');
    setKindPend(k);
  };
  /* 유형 바꾸기 — 미리보기 → [적용](0.3초 뒤) → 손자에 겹침이 있으면 해소 창(446) */
  const applyKind = (k: 'id' | 'nonid') => {
    setKindPend(null);
    if (!guard()) return;
    const toId = k === 'id';
    if (toId && idLoop(items.relations, r.from, r.to)) return ctx.actions.toast(loopMsg(p.name, c.name), 'danger');
    const run = (rows: PlanRow[]) => {
      if (!ctx.actions.guard()) return null;
      const cur = liveItems(ctx.doc);
      const res = re.setKind(ctx.doc, cur, cur.relations.find((x) => x.id === r.id) ?? r, toId, rows, ctx.me.id);
      if (!res.ok) return res.issues;
      // 목업 3062: 식별 = 손자(바로 아래 한 단계 — 계획의 depth 0 행)에 붙인 FK 수(G6F08 BH-model-304), 비식별 = 정리한 손자 FK 수
      const down = toId ? rows.filter((x) => x.depth === 0).length : (res.down ?? 0);
      after(
        toId
          ? `식별 관계로 바꿨습니다 — FK ${cols.length}개가 식별자 · 필수가 됐습니다${down ? ` · 손자 엔터티에 FK ${down}개` : ''}`
          : `비식별 관계로 바꿨습니다 — FK ${cols.length}개를 식별자에서 뺐습니다${down ? ` · 손자 엔터티의 FK ${down}개 정리` : ''}`,
      );
      return null;
    };
    if (!toId) return void run([]);
    startDup(ctx, {
      seeds: cols.flatMap((a) => childRelsOf(items.relations, c.id).filter((r2) => r2.id !== r.id).map((rel) => ({ rel, key: { ...a, pk: true } }))),
      opts: {},
      twin: null,
      anchor: c.id,
      back: `#rp-body [data-rk="id"]`,
      cancelLabel: '유형 변경 취소',
      cancelMsg: '유형 변경을 취소했습니다 — 관계는 그대로입니다',
      done: run,
    });
  };
  const mn = r.kind === 'mn' ? mnPlan(items, r) : null;
  const resolve = () => {
    if (!guard() || !mn) return;
    if (mn.wait.length) return ctx.actions.toast(`${mn.wait.join(', ')}에 식별자가 없어 해소할 수 없습니다 — 식별자를 먼저 정하세요`, 'info');
    const id = newId();
    const pos = new Map((ctx.items.views.find((v) => v.id === ctx.viewId)?.pos ?? []).map((x) => [x.entity, x]));
    const a = pos.get(r.from) ?? { x: 40, y: 40 }, b = pos.get(r.to) ?? { x: 400, y: 40 };
    const cross = { id, name: mn.name, phys: mn.phys, x: Math.round((a.x + b.x) / 2 + 300), y: Math.round((a.y + b.y) / 2), view: ctx.viewId };
    const rels = [r.from, r.to].map((pid) => ({ id: newId(), from: pid, to: id, kind: 'id' as const, name: '', card: '0n', opt: 'must', onDelete: 'none', fk: [] }));
    const ents = { [id]: { id, name: mn.name, phys: mn.phys, desc: '', ref: null, imp: null, attrs: [] } };
    startDup(ctx, {
      seeds: rels.flatMap((nr) => items.entities.find((e) => e.id === nr.from)!.attrs.filter((k) => k.pk).map((key) => ({ rel: nr, key }))),
      opts: { ents, rels, drop: [r.id] },
      twin: null,
      anchor: r.to,
      back: '#mn-go',
      cancelLabel: '해소 취소',
      cancelMsg: 'M:N 해소를 취소했습니다 — 관계는 그대로입니다',
      done: (rows) => {
        if (!ctx.actions.guard()) return null;
        const res = re.resolveMn(ctx.doc, r, cross, rels, rows, ctx.me.id);
        if (!res.ok) return res.issues;
        ctx.actions.select(id);
        after(`M:N을 해소했습니다 — 교차 엔터티 ‘${mn.name}’ · 식별 관계 2개 · PK ${rows.filter((w) => w.depth === 0).length}개`);
        return null;
      },
    });
  };
  /* 관계 삭제 — 컬럼이 없거나 M:N이면 바로(320), 있으면 확인 띠(321) */
  const doDelete = (opt: 'del' | 'keep' | 'plain') => {
    setDelPend(false);
    if (!ctx.actions.guard()) return;
    const cur = liveItems(ctx.doc);
    const res = re.deleteRel(ctx.doc, cur, cur.relations.find((x) => x.id === r.id) ?? r, opt, ctx.me.id);
    ctx.actions.select(null);
    const left = res.cols && opt !== 'del' && !(ident && opt === 'keep') ? cols.map((a) => ({ eid: c.id, aid: a.id })) : [];
    ctx.actions.editedActs(
      `${p.name} → ${c.name} 관계를 삭제했습니다${res.cols ? (opt === 'del' ? ` · 컬럼 ${res.n + res.gn}개 정리${res.gn ? `(손자 ${res.gn}개 포함)` : ''}` : ident && opt === 'keep' ? ` · 컬럼 ${res.cols}개는 자식의 식별자로 남김` : ` · 컬럼 ${res.cols}개는 일반 컬럼으로 남김`) : ''}`,
      [left.length ? { label: '이 컬럼도 지우기', fn: () => dropLeft(ctx, left) } : null],
    );
  };
  function askDelete() {
    if (!guard()) return;
    if (r.kind === 'mn' || !relCols(ctx.items, r).length) return doDelete('del');
    setDelPend(true);
  }

  const D = ro || undefined;
  return (
    <div className="relpanel">
      <div className="rp-sub" id="rp-sub">
        {self ? `${p.name} — 상위 → 하위` : `${p.name} → ${c.name}`}
      </div>
      <div className="relhd">
        <b>{p.name}</b>
        <svg width="96" height="14" aria-hidden="true">
          <path d="M2,7 H94" stroke="var(--fg-2)" strokeWidth={1.2} strokeDasharray={ident ? undefined : '5 4'} markerStart={s.opt === 'may' ? 'url(#m-one0)' : 'url(#m-one)'} markerEnd={r.kind === 'mn' ? 'url(#m-many)' : CHILD_END[s.card]} />
        </svg>
        <b>{c.name}</b>
      </div>
      {why && <div className="caption muted u-mb-8" id="rel-ro">조회 전용 — {why}.</div>}
      {/* 배타 관계 묶음(목업 3018 · 2154줄 — BH-model-313) */}
      {r.xg && xorGroups(items.relations).has(r.xg) && (
        <div className="flex u-mb-8" id="rel-xor">
          <span className="caption muted">배타 관계 묶음 — 한 행은 둘 중 하나와만 관계를 가집니다</span>
          <span className="grow" />
          <button type="button" className="btn sm" id="xor-off" disabled={D} onClick={() => !ro && xorOff(ctx, r.xg!)}>
            배타 해제
          </button>
        </div>
      )}
      <div className="section-t">모델</div>
      <div className="field">
        <label htmlFor="rel-name">관계명</label>
        <input className="input" id="rel-name" value={name} placeholder="예: 소속 · 담당 · 포함 · 주문" aria-describedby="rel-name-h" disabled={D} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => e.key === 'Enter' && commitName()} />
        <span className="help" id="rel-name-h">
          명사로 짧게 — 두 엔터티가 어떤 관계인지(소속 · 담당 · 포함). 같은 두 엔터티 사이 관계가 둘 이상이면 역할로 구분(출발 · 도착)
        </span>
      </div>
      {r.kind !== 'mn' && (
        <>
          <div className="field">
            <label id="rel-k-l">유형</label>
            <div className="seg" role="group" aria-labelledby="rel-k-l">
              {(['nonid', 'id'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  data-rk={k}
                  aria-pressed={(k === 'id') === ident}
                  className={(k === 'id') === ident ? 'on' : undefined}
                  disabled={ro || self}
                  title={self ? '재귀 관계는 비식별입니다' : undefined}
                  onClick={() => (k === 'id') !== ident && guard() && askKind(k)}
                >
                  {k === 'id' ? '식별' : '비식별'}
                </button>
              ))}
            </div>
            <span className="help">식별: FK가 {c.name}의 식별자(PK)에 들어가고 손자까지 이어집니다</span>
          </div>
          {kindPend && <KindBand ctx={ctx} r={r} toId={kindPend === 'id'} onCancel={() => setKindPend(null)} onGo={() => applyKind(kindPend)} />}
          <div className="field">
            <label id="rel-cs-l">카디널리티 · 선택성</label>
            <div className="relsent" aria-labelledby="rel-cs-l">
              {pN} 1개는 {eul(cN)}{' '}
              <select className="input" data-rcard="" aria-label="자식 쪽 개수" value={s.card} disabled={D} onChange={(e) => onCard(e.target.value)}>
                {Object.entries(KCARD).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>{' '}
              가진다
            </div>
            <div className="relsent">
              {cN} 1개는 {ga(pN)}{' '}
              <select className="input" data-ropt="" aria-label="부모 쪽 필수 여부" value={s.opt} disabled={ro || ident} title={ident ? '식별 관계는 부모가 반드시 있습니다' : undefined} onChange={(e) => onOpt(e.target.value)}>
                {Object.entries(KOPT).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <span className="help">
              부모 쪽 값이 FK 컬럼의 필수 여부를 정합니다{ident ? ' · 식별 관계는 반드시 있음으로 고정' : ''}
              {uk ? ' · 자식 쪽 최대 1개는 FK에 UK를 붙여 보장합니다' : ''}
              {['1', '1n'].includes(s.card) ? ' · 자식 쪽 ‘최소 1개’는 FK로 강제할 수 없는 업무 규칙입니다' : ''}
            </span>
          </div>
          <div className="field">
            <label>
              FK 짝 <span className="faint">— 부모 식별자 → {c.name} 컬럼</span>
            </label>
            {pk.length ? (
              <table className="tbl box" id="rel-pairs">
                <tbody>
                  {pk.map((k) => {
                    const pair = r.fk.find((f) => f.parent === k.id);
                    const x = pair ? c.attrs.find((a) => a.id === pair.child) : undefined;
                    return (
                      <tr key={k.id}>
                        <td>
                          <span className="mono">{k.phys}</span>
                          <span className="sub2">{k.name}</span>
                        </td>
                        <td className="faint">→</td>
                        <td>
                          {/* 조회 전용도 같은 목록을 비활성으로(목업 3013줄 — BH-model-301, T-P2-G6F01) */}
                          {(
                            <select className="input mono" data-rmap={k.id} aria-label={`${eul(k.name)} 받을 ${c.name} 컬럼`} value={x?.id ?? ''} disabled={D} onChange={(e) => !ro && onMap(k.id, e.target.value)}>
                              <option value="">(없음 — FK 누락)</option>
                              {c.attrs
                                .filter((a) => !(self && a.id === k.id))
                                .map((a) => {
                                  const other = items.relations.find((y) => y.id !== r.id && y.to === c.id && y.fk.some((f) => f.child === a.id));
                                  const twinPair = r.fk.find((f) => f.child === a.id && f.parent !== k.id);
                                  const dis = (!!other || !!twinPair) && x?.id !== a.id;
                                  return (
                                    <option key={a.id} value={a.id} disabled={dis}>
                                      {a.phys} · {a.name}
                                      {other ? ` (${items.entities.find((e) => e.id === other.from)?.name ?? ''} 관계의 FK)` : twinPair ? ` (${p.attrs.find((z) => z.id === twinPair.parent)?.phys ?? ''}의 짝)` : ''}
                                    </option>
                                  );
                                })}
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="banner warning" id="rel-wait">
                <div className="grow">
                  <b>FK 대기</b> — {p.name}에 식별자가 없습니다. 식별자를 정하면 FK가 채워집니다.
                  {!ro && (
                    <>
                      {' '}
                      <a
                        href="#"
                        id="rel-gopk"
                        onClick={(e) => {
                          e.preventDefault();
                          ctx.actions.select(p.id);
                        }}
                      >
                        식별자 지정
                      </a>
                    </>
                  )}
                </div>
              </div>
            )}
            <span className="help">{!pk.length ? '' : !miss && fkName ? `FK 반영 · ${fkName}` : miss ? <span className="u-warning">FK 누락 · {miss}</span> : ''}</span>
          </div>
        </>
      )}
      {mn && (
        <>
          <div className="banner warning" id="mn-ban">
            <div className="grow">
              <b>M:N 해소 필요</b>
              <div className="caption">
                교차 엔터티 제안: <b>{mn.name}</b> <span className="mono">{mn.phys}</span> · 식별 관계 2개 · PK = {mn.cols.join(', ') || '—'}
                {mn.wait.length > 0 && (
                  <>
                    <br />
                    <span className="u-warning">{mn.wait.join(', ')}에 식별자가 없어 아직 해소할 수 없습니다</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex u-mt-8 u-mb-8">
            <span className="grow" />
            <button type="button" className="btn primary sm" id="mn-go" disabled={ro || mn.wait.length > 0} onClick={resolve}>
              교차 엔터티로 해소
            </button>
          </div>
        </>
      )}
      {r.kind !== 'mn' && (
        <details className="reldb" open={ctx.layout !== 'L' || s.del !== 'none'}>
          <summary>
            <b>DB 반영 (물리)</b> <span className="caption muted">{s.del === 'none' ? '부모 행을 지울 때: 막기' : DELS[s.del]}</span>
          </summary>
          <div className="field u-mt-8">
            <label htmlFor="rel-ondel">부모 행을 지울 때 (ON DELETE)</label>
            <select className="input" id="rel-ondel" value={s.del} disabled={D} onChange={(e) => onDel(e.target.value)}>
              {Object.entries(DELS).map(([v, l]) => (
                <option key={v} value={v} disabled={v === 'setnull' && !nullable(items, r) && s.del !== 'setnull'}>
                  {l}
                  {v === 'setnull' && !nullable(items, r) ? ' — FK가 필수라 쓸 수 없음' : ''}
                </option>
              ))}
            </select>
            <span className="help">
              운영 DB에서 {p.name} 행을 지울 때 {c.name} 행을 어떻게 할지입니다. DDL의 FOREIGN KEY … ON DELETE에만 들어가고, 모델 편집에는 영향이 없습니다. Oracle은 ‘막기’를 따로 쓰지 않습니다(NO ACTION).
            </span>
          </div>
          {s.del === 'cascade' && <CascadeNote ctx={ctx} r={r} />}
          <dl className="kv">
            <dt>FK 제약 이름</dt>
            <dd className="mono" id="rel-fkname">
              {fkName ?? '—'}
            </dd>
            <dt>FK 인덱스</dt>
            <dd>{fkName ? '자동으로 만듦' : '—'}</dd>
            {uk && (
              <>
                <dt>1:1 보장</dt>
                <dd className="mono">UK ({uk.join(', ')})</dd>
              </>
            )}
          </dl>
        </details>
      )}
      <div className="reldanger">
        <button type="button" className="btn sm danger" id="rel-del" disabled={D} onClick={askDelete}>
          모델에서 관계 삭제
        </button>
        <span className="caption muted">Delete · 컬럼을 남길지 고릅니다 · DB 행은 바뀌지 않음</span>
      </div>
      {delPend && <DelBand ctx={ctx} r={r} onCancel={() => setDelPend(false)} onPick={doDelete} />}
    </div>
  );
}

function CascadeNote({ ctx, r }: { ctx: ModelCtx; r: RelationSnap }) {
  const nm = (id: string) => ctx.items.entities.find((e) => e.id === id)?.name ?? id;
  const p = nm(r.from);
  const chain = cascadeChain(ctx.items, r), bl = cascadeBlockers(ctx.items, r);
  if (!chain.length) return null;
  return (
    <div className="banner warning u-mb-8" id="rel-cascade">
      <div className="grow">
        {p} 1행을 지우면 <b>{chain.length}개 테이블</b>의 참조 행이 함께 지워집니다: {chain.map(nm).join(', ')}
        {bl.under.length > 0 && <div className="caption u-mt-4">그 아래 {bl.under.map(nm).join(', ')}은(는) ‘막기’라 참조 행이 남아 있으면 삭제 전체가 실패할 수 있습니다.</div>}
        {bl.sib.length > 0 && (
          <div className="caption u-mt-4">
            이 관계와 별도로 {p} 행 삭제를 막는 관계: {bl.sib.map((id) => `${p} → ${nm(id)}`).join(', ')} (막기)
          </div>
        )}
      </div>
    </div>
  );
}

/** 유형 변경 미리보기 띠(303) — [적용]은 0.3초 뒤, 초점은 [취소] */
function KindBand({ ctx, r, toId, onCancel, onGo }: { ctx: ModelCtx; r: RelationSnap; toId: boolean; onCancel(): void; onGo(): void }) {
  const [armed, setArmed] = useState(false);
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    no.current?.focus();
    const t = setTimeout(() => setArmed(true), 300);
    return () => clearTimeout(t);
  }, []);
  const items = ctx.items;
  const c = items.entities.find((e) => e.id === r.to)!;
  const cols = relCols(items, r);
  const idKids = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    return items.relations.filter((x) => x.from === id && x.to !== id && x.kind === 'id').flatMap((x) => [items.entities.find((e) => e.id === x.to)?.name ?? '', ...idKids(x.to, seen)]);
  };
  const grand = toId ? [...new Set(idKids(r.to))] : [...new Set(cols.flatMap((a) => pkReach(items, c.id, a.id)).map((g) => g.ent.name))];
  const leftPk = c.attrs.filter((a) => a.pk && !cols.includes(a)).length;
  const cancel = () => {
    onCancel();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`#rp-body [data-rk="${r.kind === 'id' ? 'id' : 'nonid'}"]`)?.focus());
  };
  return (
    <div className="banner info ag-pend" role="group" aria-label="유형 변경 미리보기" id="rel-kind-pend" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), cancel())}>
      <div className="grow">
        <b>{toId ? '식별 관계로 바꾸면' : '비식별 관계로 바꾸면'}</b>
        <ul className="ag-imp">
          <li>
            {c.name} · FK {cols.length}개 ({cols.map((a) => a.name).join(', ')})가 {toId ? '식별자(PK) · 필수가 됩니다' : '식별자에서 빠집니다'}
          </li>
          {grand.length > 0 && (
            <li>
              손자 {grand.length}개 테이블의 FK가 {toId ? '늘어납니다' : '줄어듭니다'} ({grand.join(', ')})
            </li>
          )}
          {!toId && !leftPk && <li className="u-warning">{c.name}에 식별자가 남지 않습니다 — 적용 후 식별자를 정하세요</li>}
          {!toId && relOf(items, r).card === '1' && <li>1:1을 지키도록 FK에 UK를 붙입니다</li>}
          {toId && r.onDelete === 'setnull' && <li>FK가 PK가 되어 비울 수 없으므로 ON DELETE를 ‘막기’로 바꿉니다</li>}
        </ul>
        <div className="flex u-mt-8">
          <button type="button" className="btn sm ghost" ref={no} data-rk-no="" onClick={cancel}>
            취소 (Esc)
          </button>
          <span className="grow" />
          <button type="button" className="btn sm primary" data-rk-go="" disabled={!armed} onClick={onGo}>
            적용
          </button>
        </div>
      </div>
    </div>
  );
}

/** 관계 삭제 확인 띠(321) — 선택 버튼은 유형별, 0.3초 뒤 눌림, 초점은 [취소] */
function DelBand({ ctx, r, onCancel, onPick }: { ctx: ModelCtx; r: RelationSnap; onCancel(): void; onPick(o: 'del' | 'keep' | 'plain'): void }) {
  const [armed, setArmed] = useState(false);
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    no.current?.focus();
    const t = setTimeout(() => setArmed(true), 300);
    return () => clearTimeout(t);
  }, []);
  const items = ctx.items;
  const c = items.entities.find((e) => e.id === r.to)!, p = items.entities.find((e) => e.id === r.from)!;
  const cols = relCols(items, r), self = r.from === r.to, ident = r.kind === 'id';
  const grand = ident ? cols.flatMap((a) => pkReach(items, c.id, a.id)) : [];
  const role = self || cols.some((a) => /^(ORG_|UPR_)/.test(a.phys));
  const otherPk = c.attrs.filter((a) => a.pk && !cols.includes(a)).length;
  const O: Array<['del' | 'keep' | 'plain', string]> = ident
    ? [['keep', grand.length ? '자식 식별자(PK)로 남김 · 손자 유지' : '자식 식별자(PK)로 남김'], ...(otherPk && !grand.length ? [['plain', 'PK에서 빼고 일반 컬럼으로 남김'] as ['plain', string]] : []), ['del', grand.length ? '컬럼도 삭제 · 손자 FK까지 정리' : '컬럼도 삭제']]
    : role
      ? [['keep', '일반 컬럼으로 남김'], ['del', '이 관계의 역할 컬럼만 삭제']]
      : [['keep', '일반 컬럼으로 남김'], ['del', 'FK 컬럼도 삭제']];
  const gt = [...new Set(grand.map((g) => g.ent.name))];
  const miss = physFkMissing(items, r);
  const cancel = () => {
    onCancel();
    requestAnimationFrame(() => document.getElementById('rel-del')?.focus());
  };
  return (
    <div className="banner warning ag-pend" role="group" aria-label="관계 삭제 확인" id="rel-pend" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), cancel())}>
      <div className="grow">
        <b>
          모델에서 {p.name} → {c.name} 관계를 삭제합니다
        </b>
        <div className="caption muted">관계와 FK 제약을 모델에서 뺍니다. 운영 DB의 행은 바뀌지 않습니다(ON DELETE와 다름).</div>
        <ul className="ag-imp">
          <li>
            {c.name} · 이 관계의 컬럼 {cols.length}개 ({cols.map((a) => a.name + (a.pk ? ' PK' : '')).join(', ')})
          </li>
          {gt.length > 0 && (
            <li>
              컬럼을 지우면 손자 {gt.length}개 테이블 · 컬럼 {grand.length}개도 정리 ({gt.join(', ')})
            </li>
          )}
          <li>
            DDL: {!miss ? 'FK 제약 1개 줄어듦' : 'FK 제약 변화 없음(지금 FK가 누락 상태)'}
            {ukOf(items, r) ? ' · 보장 UK 1개 줄어듦' : ''}
          </li>
          {ident && !otherPk && <li className="u-warning">컬럼을 지우면 {c.name}에 식별자가 남지 않습니다</li>}
        </ul>
        <details className="u-mt-4">
          <summary className="caption">자세히</summary>
          <div className="caption">
            {[...cols.map((a) => `${c.name}.${a.name} ${a.phys}`), ...grand.map((g) => `${g.ent.name}.${g.attr.name} ${g.attr.phys}`)].map((t) => (
              <div key={t}>{t}</div>
            ))}
          </div>
        </details>
        <div className="caption u-mt-8">컬럼을 어떻게 할까요?</div>
        <div className="flex u-col u-mt-4">
          {O.map(([v, l], i) => (
            <button key={v} type="button" className={`btn sm u-w-full${v === 'del' ? ' danger' : i === 0 ? ' primary' : ''}`} data-rd={v} disabled={!armed} onClick={() => onPick(v)}>
              {l}
            </button>
          ))}
          <button type="button" className="btn sm ghost u-w-full" data-rd="cancel" ref={no} onClick={cancel}>
            취소 (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}

export { focusRel };
