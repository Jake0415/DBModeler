/**
 * 엔터티 패널 ‘속성’ 탭 — 목업 attrGrid 982 ~ 1047줄(LG-R01 · BH-model-251 ~ 290).
 * 표: 상태 점 · PK 확인란 · 속성명(둘째 줄 물리명) · 도메인 · 필수. 행 ↑↓ Home End 선택 · F2 이름(캔버스 입력) · Alt+↑↓ 순서 · Space PK · N 필수 · Enter 상세로 · Delete 지움.
 * PK · 필수 잠김 · 지움 영향은 hooks.keyOps(기본 = 자식 없는 속성의 PK만 — FK가 걸린 경우는 406c가 채움). 영향 없는 속성은 바로 지우고 [실행 취소].
 * G6F08(목업 attrGrid · agDetail · agEdit 1058 ~ 1085):
 * - 상태 점 = 서버 판정(PN-33) 우선, 없으면 문서 표시 s. 캔버스에서 입력 중인 새 속성은 ‘입력 중 …’ 행(254). 후보 연결은 ‘· 후보’.
 * - 도메인 칸 = 목록(사전 표준 도메인). FK · 표준 용어(ok · req)는 고정 글자 + 자물쇠 + 이유(263). 바꾸면 도메인 · 매핑 타입, PK면 자식 FK까지(262).
 * - 상세 = 표준 상태 문장 · 미등록/조합 [표준 맞추기 · 용어 자동분석 · 예외로 유지](276 · 277) · 도메인 고르기(‘표준 도메인’ · ‘표준 외’ 두 묶음 — 278 · 279 · PH-R04)
 *   · 타입 등록 where/back(282) · 길이 · 소수점(dt/dd — 456) · 기본값(DDL DEFAULT — 289, rules normalizeDefault).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canUser } from '@neodb/rules';
import { liveItems, snapshotExtraOf, type AttrSnap, type EntitySnap, type LiveItems } from '@neodb/model-doc';
import type { SystemTypeMap } from '@neodb/api-client';
import { STD_JUDGE_LABEL, STD_REASON_LABEL } from '@neodb/domain';
import { useApi, useToday } from '../../../context';
import { meToActor, rulesCtxFor } from '../../../session/access';
import { josa } from '../../system/areaRules';
import { useTypeMap } from '../../system/useCatalog';
import { ExceptionDialog } from '../../model-confirm/ExceptionDialog';
import { recordException } from '../../model-confirm/checkWrites';
import * as ed from '../edits';
import { AttrCode } from '../code/AttrCode';
import { normalizeDefault, parseLength } from '../modelRules';
import { physTypeOf } from '../phys/physView';
import { hooks, type ModelCtx } from '../registry';
import { logicalOf } from '../dictPort';
import { wizardHref } from '../dict/dictModel';
import { stdUrl, useEntityJudge } from '../../standardize/pn33';
import { docSigs } from '../grid/gridModel';
import { AttrLock } from '../privacy/privacyView';
import { AttrSecLine } from '../privacy/AttrSecLine';
import type { StdAlignRow } from '../../standardize/port';
import { useSysSet } from './useSysSet';
import { sysColsView } from './w2More';

const jr = (w: string, p: '을/를' | '이/가' | '은/는') => josa(w, p).slice(w.length);

/** 표준 상태 이름(목업 ST_NAME) */
export const ST_NAME: Record<string, string> = { ok: '표준', comb: '조합 가능', unreg: '미등록 단어', ex: '예외', na: '비대상', req: '용어 신청 중' };
export const DOM_LOCK_FK = 'FK는 부모 PK의 도메인을 따릅니다';
export const DOM_LOCK_STD = '표준 용어가 도메인을 정합니다 — 바꾸려면 용어를 바꾸거나 예외로 등록하세요';

/** 도메인 칸이 고정인 이유(목업 lockWhy 'dom' 811 ~ 812) — null = 고를 수 있음 */
export function domLock(a: AttrSnap, isFk: boolean, s: string | undefined): string | null {
  if (isFk) return DOM_LOCK_FK;
  if (s === 'ok' || s === 'req') return DOM_LOCK_STD;
  return null;
}

/** 이 PK를 받은 자식 FK(식별 관계로 이어진 손자까지 — 목업 pkReach 821 ~ 824). 참조 사본 자식은 건너뛴다(고치면 collab이 ref-modified로 거부 — TPG6F08-03) */
export function pkReach(items: LiveItems, eid: string, aid: string): Array<{ eid: string; aid: string }> {
  const out: Array<{ eid: string; aid: string }> = [];
  const seen = new Set<string>();
  const walk = (pe: string, pa: string) => {
    for (const r of items.relations) {
      if (r.from !== pe || r.kind === 'mn') continue;
      const ce = items.entities.find((x) => x.id === r.to);
      if (!ce || ce.ref) continue;
      for (const f of r.fk) {
        if (f.parent !== pa || seen.has(`${r.to}:${f.child}`)) continue;
        seen.add(`${r.to}:${f.child}`);
        out.push({ eid: r.to, aid: f.child });
        const c = ce.attrs.find((x) => x.id === f.child);
        if (c?.pk && r.from !== r.to) walk(r.to, f.child);
      }
    }
  };
  walk(eid, aid);
  return out;
}

/** PK가 자식 FK에 물려주는 칸(목업 commitAttr 1695 ~ 1696 · agEdit 1078) */
export type PkInherit = Pick<AttrSnap, 'phys' | 'type' | 'len' | 'scale' | 'dom'>;
const PK_INHERIT = ['phys', 'type', 'len', 'scale', 'dom'] as const;
/**
 * PK 칸이 old → next로 바뀔 때 자식 FK에 보낼 쓰기 — 상속 칸 전체를 비교하고 지움(null)도 그대로 보낸다(TPG6F08-02).
 * 물리명은 자식이 부모 물리명(또는 ORG_)을 따르던 경우만 새 이름으로. 상속 칸이 하나도 안 바뀌면 null.
 * 부모 쓰기와 같은 setAttrs 목록에 넣어 한 편집(실행 취소 한 단위)으로 쓴다(TPG6F08-01).
 */
export function pkFollow(items: LiveItems, eid: string, aid: string, old: PkInherit, next: PkInherit): Array<{ eid: string; aid: string; patch: ed.AttrPatch }> | null {
  if (PK_INHERIT.every((k) => (old[k] ?? null) === (next[k] ?? null))) return null;
  return pkReach(items, eid, aid).map((k) => {
    const c = items.entities.find((x) => x.id === k.eid)?.attrs.find((x) => x.id === k.aid);
    const phys = !c || c.phys === old.phys ? next.phys : c.phys === `ORG_${old.phys}` ? `ORG_${next.phys}` : c.phys;
    return { eid: k.eid, aid: k.aid, patch: { phys, type: next.type ?? null, len: next.len ?? null, scale: next.scale ?? null, dom: next.dom ?? null } as ed.AttrPatch };
  });
}

/**
 * 속성 이름 옆 ‘· 후보’(목업 model.html 1023줄 a.cand · MD-42 · D-129) — 서버 판정이 후보 단어(W-CAND)이거나,
 * 후보가 신청 중으로 바뀐 승인 대기(W-PEND + candSt — 후보에서 온 행, TP4004b-01)이거나,
 * 모델에서 등록해 문서에 표지가 있고 판정이 아직 없거나 미등록(W-UNREG · W-PEND)일 때. 예외 · 표준 등 미등록이 아닌 판정이면 없음(목업 예외 기록 때 delete a.cand)
 */
export function candMark(a: { cand?: boolean | null | undefined }, jrow: Pick<StdAlignRow, 'st' | 'code' | 'candSt'> | undefined): boolean {
  if (jrow?.code === 'W-CAND') return true;
  if (jrow?.code === 'W-PEND' && jrow.candSt) return true;
  return !!a.cand && (!jrow || jrow.st === 'unreg');
}

/** 표준 상태 문장(목업 agDetail 1038) */
export function stdSentence(a: AttrSnap, s: string | undefined): string {
  switch (s) {
    case 'ok':
      return '사전의 표준 용어와 같습니다';
    case 'req':
      return '용어 신청 중';
    case 'ex':
      return `예외 — ${a.exReason || '사유 없음'}`;
    case 'na':
      return `표준 비대상${a.naReason ? ` — ${a.naReason}` : ''}`;
    case 'comb':
      return '단어를 조합하면 표준이 됩니다 — 용어로 등록하거나 맞추세요';
    case 'unreg':
      return '사전에 없는 단어가 있습니다 — 후보로 올리거나 예외로 남기세요';
    default:
      return '';
  }
}

/** 물리 타입 글자(예 VARCHAR2(100))와 범위 경고 — 매핑이 없으면 null */
function physOfAttr(a: AttrSnap, map: SystemTypeMap | null | undefined): { full: string; warn: string } | null {
  if (!map) return null;
  const t = physTypeOf(a, { dbms: map.dbms, naming: {} as never, map });
  return t.missing ? null : t;
}
const physFull = (a: AttrSnap, map: SystemTypeMap | null | undefined): string | null => physOfAttr(a, map)?.full ?? null;

const LockIcon = () => (
  <svg className="lock" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

interface DomItem {
  id: string;
  name: string;
}
/** 사전 표준 도메인 목록(이름 순) */
function useDomains(on: boolean): DomItem[] {
  const api = useApi();
  const q = useQuery({
    queryKey: ['dict', 'domains-for-model'],
    enabled: on,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await api.call('dictionarySearchItems', { query: { kind: 'domain', limit: 200 } }).catch(() => null);
      if (!r || !r.ok) return [];
      return r.data.items
        .filter((x) => x.kind === 'domain')
        .map((x) => ({ id: x.id, name: x.name }))
        .sort((x, y) => x.name.localeCompare(y.name, 'ko'));
    },
  });
  return q.data ?? [];
}

export function AttrTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const today = useToday();
  const api = useApi();
  const sysSet = useSysSet();
  const ro = ctx.access.state !== 'show' || !!e.ref;
  // PN-33 — 열린 엔터티의 서버 판정(속성 상태 점 · 상세의 표준 상태 · [표준 맞추기])
  // 판정 입력 지문(표 보기 · 트리와 같은 함수) — worker가 아직 못 따라온 옛 판정은 쓰지 않고 문서 표시로(T-P5-G6F4 · 저장 직후 ‘비대상’ 등)
  const allSigs = useMemo(() => (e.ref ? null : docSigs(ctx.items, snapshotExtraOf(ctx.doc))), [ctx.items, ctx.doc, e.ref]);
  const sigs = useMemo(() => (allSigs ? new Map(e.attrs.flatMap((a) => { const s = allSigs.get(a.id); return s === undefined ? [] : [[a.id, s] as const]; })) : null), [allSigs, e.attrs]);
  // 판정이 있어야 할 속성(id · 이름) — 행이 아직 없거나(신규 직후) 이름이 다른 행도 기다린다(TP5G6F4-01 · 03)
  const jAttrs = useMemo(() => e.attrs.map((a) => ({ id: a.id, name: a.name })), [e.attrs]);
  const jm = useEntityJudge(ctx.area.id, ctx.area.version.ver, e.ref ? null : e.id, sigs, jAttrs);
  const stOf = (a: AttrSnap): string | undefined => jm.get(a.id)?.s ?? a.s;
  /** 최신 서버 판정 — 조회를 기다린 뒤에는 이것으로 다시 본다(조회 시작 때 판정 jm은 옛 값일 수 있음 — F-759) */
  const jmNow = useRef(jm);
  jmNow.current = jm;
  const fk = new Set(ctx.items.relations.filter((r) => r.to === e.id).flatMap((r) => r.fk.map((p) => p.child)));
  const sel = e.attrs.find((a) => a.id === ctx.selAttr) ?? null;
  const [pend, setPend] = useState<{ aid: string; why: string; kind?: 'pkoff' | 'del' } | null>(null);
  const ask = (p: { kind: 'pkoff' | 'del'; aid: string }) => setPend({ aid: p.aid, why: '', kind: p.kind });
  const [live, setLive] = useState('');
  const tbody = useRef<HTMLTableSectionElement>(null);
  const domRef = useRef<HTMLSelectElement>(null);
  const editing = ctx.state.others.find((o) => o.editing === e.id && o.mode === 'edit');
  const tmap = useTypeMap(ctx.system.code).data;
  const types = tmap?.types ?? [];
  const doms = useDomains(!ro);
  const actor = meToActor(ctx.me);
  const rctx = rulesCtxFor(actor, today);
  const adding = ctx.attrEdit && ctx.attrEdit.eid === e.id && ctx.attrEdit.aid === null;

  useEffect(() => {
    if (ctx.selAttr) tbody.current?.querySelector<HTMLElement>(`tr[data-a="${CSS.escape(ctx.selAttr)}"]`)?.focus();
  }, [ctx.selAttr]);

  const guard = () => !ro && ctx.actions.guard();
  const del = (a: AttrSnap) => {
    if (!guard()) return;
    if (hooks.keyFlow?.remove(ctx, e, a, ask)) return;
    const why = hooks.keyOps.deleteImpact(e, a, ctx.items);
    if (why) return setPend({ aid: a.id, why });
    doDel(a);
  };
  const doDel = (a: AttrSnap) => {
    setPend(null);
    ed.deleteAttr(ctx.doc, e.id, a.id, ctx.me.id);
    ctx.actions.selectAttr(null);
    ctx.actions.edited(`‘${a.name}’${jr(a.name, '을/를')} 삭제했습니다`);
  };
  const togglePk = (a: AttrSnap) => {
    if (!guard()) return;
    const why = hooks.keyOps.pkLock(e, a, ctx.items);
    if (why) return ctx.actions.toast(why, 'info');
    if (hooks.keyFlow?.setPk(ctx, e, a, ask)) return;
    ed.setAttr(ctx.doc, e.id, a.id, a.pk ? { pk: false } : { pk: true, nn: true });
  };
  const toggleNn = (a: AttrSnap) => {
    if (!guard()) return;
    const why = hooks.keyOps.nnLock(e, a, ctx.items);
    if (why) return ctx.actions.toast(why, 'info');
    ed.setAttr(ctx.doc, e.id, a.id, { nn: !a.nn });
    setLive(`${a.name} 필수 ${a.nn ? '끔' : '켬'}`);
  };
  const move = (a: AttrSnap, dir: -1 | 1) => {
    if (!guard()) return;
    if (ed.moveAttr(ctx.doc, e.id, a.id, dir) === 'edge') {
      ctx.actions.toast(`${a.pk ? '식별자는 식별자끼리' : '일반 속성은 일반 속성끼리'} 순서를 바꿉니다 — 맨 ${dir < 0 ? '위' : '아래'}입니다`, 'info');
      return;
    }
    // 목업 1126: 전체 속성 목록에서의 새 자리(1부터) — 같은 묶음의 옆 속성 자리로 간다
    const grp = e.attrs.filter((x) => x.pk === a.pk);
    const other = grp[grp.indexOf(a) + dir];
    setLive(`${a.name} ${(other ? e.attrs.indexOf(other) : e.attrs.indexOf(a)) + 1}번째로 이동`);
  };
  /** 도메인 바꾸기(목업 agEdit 'dom' 1078) — 도메인 · 매핑 타입, PK면 자식 FK도 같이 */
  const setDom = async (a: AttrSnap, name: string) => {
    if (!guard() || name === (a.dom ?? '')) return;
    const why = domLock(a, fk.has(a.id), stOf(a));
    if (why) return ctx.actions.toast(why, 'info');
    // 조회 전 지문 — 응답을 기다리는 사이 이 속성이 바뀌면 쓰지 않는다(TPG6F08-04)
    const stamp = ed.attrStamp(ctx.doc, e.id, a.id);
    let f: { type: string | null; len: number | null; scale: number | null } | null = null;
    if (name) {
      const d = doms.find((x) => x.name === name);
      const r = d ? await api.call('dictionaryGetItem', { path: { kind: 'domain', id: d.id } }).catch(() => null) : null;
      const dd = r && r.ok ? r.data.domain : null;
      if (!dd) return ctx.actions.toast(`‘${name}’ 도메인을 읽지 못해 바꾸지 않았습니다 — 다시 시도하세요`, 'danger');
      f = { type: logicalOf(dd.dataType), len: dd.length, scale: dd.scale };
      if (!guard()) return;
    }
    // 응답 뒤 최신 문서 기준 — 대상 속성 · 편집 가능 상태(FK · 표준 잠금) · 자식 FK 전파 대상을 다시 계산(TPG6F08-04)
    if (ed.attrStamp(ctx.doc, e.id, a.id) !== stamp) return ctx.actions.toast(`그 사이 ‘${a.name}’ 속성이 바뀌어 도메인을 바꾸지 않았습니다 — 다시 고르세요`, 'info');
    const items = liveItems(ctx.doc);
    const cur = items.entities.find((x) => x.id === e.id)?.attrs.find((x) => x.id === a.id);
    if (!cur) return;
    const isFk = items.relations.some((r) => r.to === e.id && r.fk.some((p) => p.child === a.id));
    const why2 = domLock(cur, isFk, jmNow.current.get(a.id)?.s ?? cur.s);
    if (why2) return ctx.actions.toast(why2, 'info');
    const patch: ed.AttrPatch = f ? { dom: name, type: f.type ?? cur.type ?? '', len: f.len, scale: f.scale } : { dom: null as unknown as string };
    if (f && !f.type) delete patch.type;
    const next: PkInherit = { ...cur, ...patch, dom: f ? name : null };
    const kids = cur.pk ? (pkFollow(items, e.id, a.id, cur, next) ?? []) : [];
    ed.setAttrs(ctx.doc, [{ eid: e.id, aid: a.id, patch }, ...kids]);
    ctx.actions.edited(`‘${a.name}’ 도메인을 ${name || '(없음)'}(으)로 바꿨습니다${f?.type ? ` · 타입 ${f.type}` : ''}${kids.length ? ` · 자식 FK ${kids.length}개도 같이` : ''}`);
  };
  const onRowKey = (ev: KeyboardEvent<HTMLTableRowElement>, a: AttrSnap, i: number) => {
    const k = ev.key;
    const go = (j: number) => {
      const b = e.attrs[Math.max(0, Math.min(e.attrs.length - 1, j))];
      if (b) ctx.actions.selectAttr(b.id);
    };
    if (ev.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
      ev.preventDefault();
      return move(a, k === 'ArrowUp' ? -1 : 1);
    }
    if (ev.altKey && k === 'Enter') {
      ev.preventDefault();
      return ctx.actions.startAttr(e.id);
    }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') {
      ev.preventDefault();
      return go(k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : e.attrs.length - 1);
    }
    if (k === 'Enter') {
      ev.preventDefault();
      if (ctx.selAttr !== a.id) return ctx.actions.selectAttr(a.id);
      return domRef.current?.focus();
    }
    if (ro) return;
    if (k === 'F2') {
      ev.preventDefault();
      return ctx.actions.renameAttr(e.id, a.id);
    }
    if (k === ' ') {
      ev.preventDefault();
      return togglePk(a);
    }
    if (k === 'n' || k === 'N') {
      ev.preventDefault();
      return toggleNn(a);
    }
    if (k === 'Delete') {
      ev.preventDefault();
      return del(a);
    }
    if (k === 'Insert') {
      ev.preventDefault();
      return ctx.actions.startAttr(e.id);
    }
  };
  const L = ctx.layout !== 'P';
  const sys = sysColsView(e, sysSet, ctx.layout);
  return (
    <div onKeyDown={(ev) => ev.stopPropagation()}>
      {editing && (
        <div className="banner info u-mb-8" role="status">
          {josa(editing.name, '이/가')} 이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.
        </div>
      )}
      <table className="tbl ag" aria-label={`${L ? '속성' : '컬럼'} 편집 — ↑↓ 행 이동`}>
        <thead>
          <tr>
            <th className="ag-st">
              <span className="sr-only">상태</span>
            </th>
            <th className="ag-c" title="식별자(Primary Key)">
              PK
            </th>
            <th>
              {L ? '속성명' : '컬럼명'} <span className="faint u-fw-400">{L ? '/ 물리명' : '/ 논리명 · 타입'}</span>
            </th>
            <th className="ag-d">도메인</th>
            <th className="ag-c" title="필수">
              필수
            </th>
          </tr>
        </thead>
        <tbody ref={tbody}>
          {e.attrs.map((a, i) => {
            const on = a.id === ctx.selAttr;
            const lp = hooks.keyOps.pkLock(e, a, ctx.items), ln = hooks.keyOps.nnLock(e, a, ctx.items);
            const isFk = fk.has(a.id);
            const s = stOf(a);
            const jrow = jm.get(a.id);
            const stName = jrow ? STD_JUDGE_LABEL[jrow.st] : s ? (ST_NAME[s] ?? '') : '';
            const ld = domLock(a, isFk, s);
            return (
              <tr
                key={a.id}
                data-a={a.id}
                tabIndex={(ctx.selAttr ? on : i === 0) ? 0 : -1}
                aria-selected={on}
                className={on ? 'hl' : undefined}
                aria-label={`${a.name}${a.pk ? ', PK' : ''}${isFk ? ', FK' : ''}${stName ? `, ${stName}` : ''}`}
                onClick={() => ctx.actions.selectAttr(a.id)}
                // 두 번 클릭의 첫 클릭이 행을 고르면 그 뒤 효과가 행에 초점을 옮긴다 — 이름 칸은 그다음에 연다(BH-model-265, 열리자마자 초점을 잃어 닫히지 않게)
                onDoubleClick={() => !ro && setTimeout(() => ctx.actions.renameAttr(e.id, a.id), 0)}
                onKeyDown={(ev) => onRowKey(ev, a, i)}
              >
                <td className="ag-st">
                  {s && (
                    <span className={`dot-i s-${s}`} title={`${stName}${jrow?.reason ? ` — ${STD_REASON_LABEL[jrow.reason]}` : ''}`} data-st={jrow?.st}>
                      <span className="sr-only">{stName}</span>
                    </span>
                  )}
                </td>
                <td className="ag-c">
                  <input type="checkbox" tabIndex={-1} aria-label={`${a.name} 식별자(PK)`} checked={a.pk} disabled={ro || !!lp} title={lp ?? '식별자(PK)'} onChange={() => togglePk(a)} />
                </td>
                <td className="ag-n">
                  <span className={isFk ? 'fkm' : ''}>{L ? a.name : a.phys}</span>
                  {isFk && <span className="faint"> (FK)</span>} <AttrLock a={a} />
                  {candMark(a, jrow) && <span className="caption muted"> · 후보</span>}
                  <span className="s2">{L ? a.phys : `${a.name} · ${physFull(a, tmap) ?? a.type ?? ''}`}</span>
                </td>
                <td className="ag-d">
                  {ro || ld ? (
                    <span className="ag-fix" title={ld ?? ''}>
                      {a.dom ?? '—'}
                      {ld && !ro && <LockIcon />}
                    </span>
                  ) : (
                    <select className="ag-sel" tabIndex={-1} aria-label={`${a.name} 도메인`} value={a.dom ?? ''} onClick={(ev) => ev.stopPropagation()} onChange={(ev) => void setDom(a, ev.target.value)}>
                      <option value="">{a.dom ? '' : '선택'}</option>
                      {a.dom && !doms.some((d) => d.name === a.dom) && <option value={a.dom}>{a.dom}</option>}
                      {doms.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="ag-c">
                  <input type="checkbox" tabIndex={-1} aria-label={`${a.name} 필수`} checked={a.nn || a.pk} disabled={ro || !!ln} title={ln ?? '필수'} onChange={() => toggleNn(a)} />
                </td>
              </tr>
            );
          })}
          {/* T-P5-406 · BH-model-561: 물리 · 통합 보기의 시스템 컬럼 행(설정 › 시스템 컬럼 세트 — 목업 1404 ag-sys) */}
          {sys?.cols.map((c) => (
            <tr className="ag-sys" key={`sys-${c.name}`}>
              <td colSpan={2}>
                <span className="badge">시스템</span>
              </td>
              <td className="ag-n">
                {c.name}
                <span className="s2">
                  {c.term} · {c.type}
                </span>
              </td>
              <td className="faint">—</td>
              <td />
            </tr>
          ))}
          {adding && (
            <tr className="ag-new">
              <td className="ag-st">
                <span className="dot-i s-na" />
              </td>
              <td className="ag-c" />
              <td className="ag-n" colSpan={3}>
                <span className="caption">입력 중 — 캔버스의 입력 칸에서 용어를 고르세요 · Enter 저장 · Esc 취소</span>
              </td>
            </tr>
          )}
          {!e.attrs.length && !adding && (
            <tr>
              <td colSpan={5} className="muted">
                {L ? '속성' : '컬럼'}이 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!ro && (
        <div className="flex u-mt-8">
          <button type="button" className="btn sm" id="rp-add" onClick={() => ctx.actions.startAttr(e.id)}>
            {L ? '속성' : '컬럼'} 추가 (Alt+Enter)
          </button>
          <span className="grow" />
          <span className="caption muted">입력하면 표준 용어를 바로 제안합니다</span>
        </div>
      )}
      {pend && (() => {
        const a = e.attrs.find((x) => x.id === pend.aid);
        if (!a) return null;
        const KB = hooks.keyFlow?.Band;
        if (pend.kind && KB) return <KB ctx={ctx} e={e} a={a} kind={pend.kind} close={() => setPend(null)} />;
        const cancel = () => {
          setPend(null);
          tbody.current?.querySelector<HTMLElement>(`tr[data-a="${CSS.escape(a.id)}"]`)?.focus();
        };
        return (
          <div className="banner warning ag-pend" role="alert" onKeyDown={(ev) => ev.key === 'Escape' && cancel()}>
            <div className="grow">
              <b>
                ‘{a.name}’{jr(a.name, '을/를')} 삭제할까요?
              </b>
              <div className="caption">{pend.why}</div>
              <div className="flex u-mt-8 u-gap-8 u-wrap">
                <button type="button" className="btn sm ghost" onClick={cancel}>
                  취소 (Esc)
                </button>
                <span className="grow" />
                <button type="button" className="btn sm danger" onClick={() => doDel(a)}>
                  삭제
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {sel && !pend && (
        <AttrDetail
          key={sel.id}
          ctx={ctx}
          e={e}
          a={sel}
          ro={ro}
          s={stOf(sel)}
          std={jm.get(sel.id)}
          isFk={fk.has(sel.id)}
          domRef={domRef}
          types={types}
          tmap={tmap}
          doms={doms}
          setDom={(n) => void setDom(sel, n)}
          canAdd={canUser(rctx, actor, 'type.add')}
          canReq={canUser(rctx, actor, 'type.request', { system: ctx.system.code })}
          onDel={() => del(sel)}
          onMove={(d) => move(sel, d)}
          onLive={setLive}
        />
      )}
      <div className="sr-only" id="ag-live" aria-live="polite">
        {live}
      </div>
    </div>
  );
}

/**
 * 기본값 칸(#ag-def) — 칸을 떠나면 저장, Esc는 되돌림, Enter는 저장.
 * 검사 실패(save가 null) → 기존 값 복원 + aria-invalid="true" + 포커스를 돌려준다(목업 model.html 1097),
 * 저장에 성공하면 aria-invalid를 푼다(목업 1111). 다른 속성을 고르면 새로 그려져 풀린다(AttrDetail key).
 */
export function DefInput({ saved, save }: { saved: string; save(raw: string): string | null }) {
  const [def, setDef] = useState(saved);
  const [bad, setBad] = useState(false);
  const skip = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="field">
      <label htmlFor="ag-def">
        기본값 <span className="faint">— DDL DEFAULT</span>
      </label>
      <input
        ref={ref}
        className="input mono"
        id="ag-def"
        placeholder="예: 'N' · SYSDATE · 0"
        value={def}
        aria-invalid={bad || undefined}
        onChange={(ev) => setDef(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Escape') {
            skip.current = true;
            setDef(saved);
            ev.currentTarget.blur();
          }
          if (ev.key === 'Enter') ev.currentTarget.blur();
        }}
        onBlur={() => {
          if (skip.current) {
            skip.current = false;
            return;
          }
          const v = save(def);
          if (v === null) {
            setDef(saved);
            setBad(true);
            // 칸을 떠나는 포커스 이동(Tab · 클릭)이 끝난 뒤에 돌려준다
            setTimeout(() => ref.current?.focus(), 0);
            return;
          }
          setDef(v);
          setBad(false);
        }}
      />
    </div>
  );
}

function AttrDetail(p: {
  ctx: ModelCtx;
  e: EntitySnap;
  a: AttrSnap;
  ro: boolean;
  s: string | undefined;
  std?: StdAlignRow | undefined;
  isFk: boolean;
  domRef: React.RefObject<HTMLSelectElement | null>;
  types: ReadonlyArray<{ ab: string; name: string; kind: string; arg?: string; dbms?: string | null; scope?: string }>;
  tmap: SystemTypeMap | null | undefined;
  doms: DomItem[];
  setDom(name: string): void;
  canAdd: boolean;
  canReq: boolean;
  onDel(): void;
  onMove(d: -1 | 1): void;
  onLive(t: string): void;
}) {
  const { ctx, e, a, ro } = p;
  const [desc, setDesc] = useState(a.desc);
  const [len, setLen] = useState(a.len === null ? '' : String(a.len));
  const [scale, setScale] = useState(a.scale === null ? '' : String(a.scale));
  const [exOpen, setExOpen] = useState(false);
  const skipDesc = useRef(false);
  const grp = e.attrs.filter((x) => x.pk === a.pk);
  const gi = grp.indexOf(a);
  const ln = hooks.keyOps.nnLock(e, a, ctx.items);
  const ld = domLock(a, p.isFk, p.s);
  const L = ctx.layout !== 'P';
  const xt = a.type ? p.types.find((t) => t.ab === a.type && t.kind !== 'std') : undefined;
  /** 길이 칸 이름 — 인자가 초 아래 자릿수(f)인 표준 외 타입은 다르다(BH-model-279 · 목업 1071) */
  const lenLabel = xt?.arg === 'f' ? '초 아래 자릿수' : '길이';
  const saveLen = (f: 'len' | 'scale', raw: string, reset: () => void) => {
    const r = parseLength(raw);
    if (!r.ok) {
      ctx.actions.toast(r.toast, 'danger');
      return reset();
    }
    if (r.value === a[f] || !ctx.actions.guard()) return;
    ed.setAttr(ctx.doc, e.id, a.id, { [f]: r.value });
    const t = physOfAttr({ ...a, [f]: r.value }, p.tmap);
    // 범위 경고(‘DBMS 상한 4000(으)로 줄임’ 등) — 화면 읽기에도 알림에도(BH-model-281 · 목업 model.html 1104)
    p.onLive(`${f === 'scale' ? '소수점' : lenLabel} ${r.value ?? '없음'} · ${t?.full ?? a.type ?? ''}${t?.warn ? ` · ${t.warn}` : ''}`);
    if (t?.warn && (xt || r.value !== null)) ctx.actions.toast(t.warn, 'info');
  };
  /** 기본값 저장 — 실패면 위험 토스트 뒤 null(칸 복원 · 오류 표시는 DefInput), 성공이면 칸에 보일 값 */
  const saveDef = (raw: string): string | null => {
    const r = normalizeDefault(raw, a.type);
    if (!r.ok) {
      ctx.actions.toast(r.toast, 'danger');
      return null;
    }
    if (r.toast) ctx.actions.toast(r.toast, 'info');
    if (r.value === (a.defaultValue ?? '') || !ctx.actions.guard()) return r.value;
    ed.setAttr(ctx.doc, e.id, a.id, { defaultValue: r.value });
    p.onLive('기본값 저장됨');
    return r.value;
  };
  /** 도메인 칸 — 표준 도메인 이름, 또는 ‘@<약어>’ 표준 외 타입(목업 agEdit 27 · 1074) */
  const pick = (v: string) => {
    if (!v.startsWith('@')) return p.setDom(v);
    const ab = v.slice(1);
    if (ab === a.type || !ctx.actions.guard()) return;
    const t = p.types.find((x) => x.ab === ab);
    ed.setAttr(ctx.doc, e.id, a.id, { type: ab, dom: null as unknown as string });
    const phys = physFull({ ...a, type: ab }, p.tmap);
    ctx.actions.edited(`‘${a.name}’ 타입을 ${ab}(${t?.name ?? ''})로 골랐습니다 — 표준 외 타입 · ${phys ?? '매핑 없음'}${t?.arg && a.len === null ? ' · 길이를 입력하세요' : ''}`);
  };
  const saveEx = (why: string) => {
    setExOpen(false);
    if (!ctx.actions.guard()) return;
    if (!recordException(ctx.doc, e.id, a.name, why)) return ctx.actions.toast(`예외로 둘 속성을 찾지 못했습니다(${a.name}) — 이름이 바뀌었거나 삭제됐습니다`, 'danger');
    ctx.actions.edited(`‘${e.name}.${a.name}’${jr(a.name, '을/를')} 예외로 기록했습니다 — 확정 결재에서 DA가 검토합니다`);
  };
  const parents = p.isFk
    ? ctx.items.relations.filter((r) => r.to === e.id && r.fk.some((f) => f.child === a.id)).map((r) => ctx.items.entities.find((x) => x.id === r.from)?.name ?? r.from)
    : [];
  const area = ctx.area;
  const typeHref = (k: 'add' | 'req') => {
    const here = typeof window === 'undefined' ? '' : window.location.search;
    return `/datatypes?${k}=1&sys=${encodeURIComponent(ctx.system.code)}&where=${encodeURIComponent(`${area.name} · ${e.name}.${a.name}`)}&back=${encodeURIComponent(`/model${here}`)}`;
  };
  const dash = <span className="faint">—</span>;
  // 사전에서 삭제된 용어(BH-model-536 · 537 — 목업 1060줄)
  const broken = a.s === 'ok' && !!ctx.gone?.terms.has(a.name);
  const stdTxt = broken
    ? ctx.gone!.locked
      ? '확정 · 제출 당시의 표준 용어 — 지금 사전에서는 삭제됨'
      : '표준 연결 끊김(재검토) — 사전에서 삭제된 용어입니다. 표준 맞추기에서 다른 용어로 다시 연결하거나 예외로 둡니다'
    : stdSentence(a, p.s);
  return (
    <div className="ag-det" aria-label={`선택한 ${L ? '속성' : '컬럼'}`}>
      <div className="ag-h">
        <span>{L ? a.name : a.phys}</span>
        <span className="grow" />
        {!ro && (
          <>
            <button type="button" className="btn sm ghost" title="위로 (Alt+↑)" aria-label="위로" disabled={gi <= 0} onClick={() => p.onMove(-1)}>
              ↑
            </button>
            <button type="button" className="btn sm ghost" title="아래로 (Alt+↓)" aria-label="아래로" disabled={gi >= grp.length - 1} onClick={() => p.onMove(1)}>
              ↓
            </button>
            <button type="button" className="btn sm ghost" title="이름 바꾸기 (F2)" onClick={() => ctx.actions.renameAttr(e.id, a.id)}>
              이름
            </button>
            <button type="button" className="btn sm ghost u-danger" title="삭제 (Delete)" onClick={p.onDel}>
              삭제
            </button>
          </>
        )}
      </div>
      <dl className="kv">
        <dt>{L ? '물리명' : '논리명'}</dt>
        <dd className={L ? 'mono' : ''}>{L ? a.phys : a.name}</dd>
        <dt>타입</dt>
        <dd className="mono">
          {a.type ?? '—'}
          {a.dom && <span className="faint"> · {a.dom}</span>}
          {xt && (
            <span className="badge b-warning" title="추가 · DBMS 전용 타입을 직접 골랐습니다 — 위반은 아니고 검수 보고서에서 따로 셉니다">
              {' '}
              표준 외 타입 · {xt.ab}
            </span>
          )}
        </dd>
        <dt>길이 · 소수점</dt>
        <dd className="mono">
          {a.len ?? dash} · {a.scale ?? dash}
        </dd>
        {(stdTxt || p.std) && (
          <>
            <dt>표준</dt>
            <dd>
              <span id="ag-std">
                {broken && <><span className="stw comb">{ctx.gone!.locked ? '당시 표준 · 지금 삭제됨' : '연결 끊김'}</span> </>}
                {p.s === 'req' && a.reqDoc ? (
                  <>
                    용어 신청 중 — <a className="mono" href={`/approvals?doc=${encodeURIComponent(a.reqDoc)}`}>{a.reqDoc}</a>
                  </>
                ) : (
                  stdTxt || (p.std ? STD_JUDGE_LABEL[p.std.st] : '')
                )}
              </span>
              {p.std?.reason && <span className="faint"> · {STD_REASON_LABEL[p.std.reason]}</span>}
              {!ro && (broken || p.s === 'unreg' || p.s === 'comb') && (
                <div className="flex u-gap-8 u-mt-4 u-wrap">
                  <Link className="btn sm" id="ag-to-std" to={stdUrl(area.id, e.id, a.id)}>
                    표준 맞추기
                  </Link>
                  <Link className="btn sm ghost" to={wizardHref(area.id, e.id, a.id)}>
                    용어 자동분석
                  </Link>
                  <button type="button" className="btn sm ghost" onClick={() => setExOpen(true)}>
                    예외로 유지
                  </button>
                </div>
              )}
            </dd>
          </>
        )}
        {p.isFk && (
          <>
            <dt>관계</dt>
            <dd>{parents.length ? parents.map((n) => `${n}에서 받은 FK`).join(', ') : <span className="faint">연결된 관계 없음</span>}</dd>
          </>
        )}
        <AttrSecLine a={a} />
        {ro && a.desc && (
          <>
            <dt>정의</dt>
            <dd>{a.desc}</dd>
          </>
        )}
        {ro && a.defaultValue && (
          <>
            <dt>기본값</dt>
            <dd>{a.defaultValue}</dd>
          </>
        )}
      </dl>
      {!ro && (
        <>
          <div className="ag-two">
            <div className="field">
              <label htmlFor="ag-dom">도메인</label>
              {ld ? (
                <div className="ag-fix" id="ag-dom-why">
                  {a.dom ?? '—'} <LockIcon /> <span className="caption muted">{ld}</span>
                </div>
              ) : (
                <select className="input mono" id="ag-dom" ref={p.domRef} value={xt ? `@${xt.ab}` : (a.dom ?? '')} onChange={(ev) => pick(ev.target.value)}>
                  <option value="">{a.dom || xt ? '(없음)' : '선택'}</option>
                  <optgroup label="표준 도메인">
                    {a.dom && !p.doms.some((d) => d.name === a.dom) && <option value={a.dom}>{a.dom}</option>}
                    {p.doms.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                  {p.types.some((t) => t.kind !== 'std') && (
                    <optgroup label="추가 · DBMS 전용 타입 — 표준 외">
                      {p.types
                        .filter((t) => t.kind !== 'std')
                        .map((t) => (
                          <option key={t.ab} value={`@${t.ab}`}>
                            {t.ab} · {t.name}
                            {t.kind === 'dbms' ? ` (${t.dbms ?? 'DBMS'} 전용)` : t.scope && t.scope !== '공통' ? ' (시스템 전용)' : ''}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              )}
              {!ld && (
                <div className="caption muted u-mt-4">
                  맞는 타입이 없으면{' '}
                  {p.canAdd ? (
                    <a href={typeHref('add')}>타입 등록</a>
                  ) : p.canReq ? (
                    <>
                      <a href={typeHref('req')}>타입 추가 요청</a> · 그동안 예외(사유)로 둘 수 있습니다
                    </>
                  ) : (
                    'DA에게 타입 추가를 요청하세요'
                  )}
                </div>
              )}
            </div>
            <label className="ag-nn">
              <input type="checkbox" id="ag-nn" checked={a.nn || a.pk} disabled={!!ln} aria-describedby={ln ? 'ag-nn-why' : undefined} onChange={() => ctx.actions.guard() && ed.setAttr(ctx.doc, e.id, a.id, { nn: !a.nn })} /> 필수
              {ln && (
                <span className="caption muted" id="ag-nn-why">
                  {' '}
                  — {ln}
                </span>
              )}
            </label>
          </div>
          {(!xt || !!xt.arg) && (
            <div className="flex u-gap-8 u-mt-4">
              <label className="caption" htmlFor="ag-len">
                {lenLabel}
              </label>
              <input className="input mono u-w-130" id="ag-len" value={len} onChange={(ev) => setLen(ev.target.value)} onBlur={() => saveLen('len', len, () => setLen(a.len === null ? '' : String(a.len)))} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} />
              {!xt && (
                <>
                  <label className="caption" htmlFor="ag-scale">
                    소수점
                  </label>
                  <input className="input mono u-w-130" id="ag-scale" value={scale} onChange={(ev) => setScale(ev.target.value)} onBlur={() => saveLen('scale', scale, () => setScale(a.scale === null ? '' : String(a.scale)))} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} />
                </>
              )}
            </div>
          )}
          <div className="field">
            <label htmlFor="ag-desc">
              정의 <span className="faint">— 테이블 정의서와 컬럼 주석(COMMENT)에 들어갑니다</span>
            </label>
            <textarea
              className="input"
              id="ag-desc"
              rows={2}
              placeholder="예: 이 자금이 들어오거나 나간 날짜"
              value={desc}
              onChange={(ev) => setDesc(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') {
                  skipDesc.current = true;
                  setDesc(a.desc);
                  ev.currentTarget.blur();
                }
              }}
              onBlur={() => {
                if (skipDesc.current) {
                  skipDesc.current = false;
                  return;
                }
                if (desc !== a.desc && ctx.actions.guard()) {
                  ed.setAttr(ctx.doc, e.id, a.id, { desc });
                  p.onLive('정의 저장됨');
                }
              }}
            />
          </div>
          <DefInput saved={a.defaultValue ?? ''} save={saveDef} />
        </>
      )}
      <AttrCode ctx={ctx} e={e} a={a} ro={ro} />
      {exOpen && <ExceptionDialog target={{ entityId: e.id, entityName: e.name, attrName: a.name }} onClose={() => setExOpen(false)} onSave={saveEx} />}
    </div>
  );
}
