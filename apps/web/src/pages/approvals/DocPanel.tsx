/**
 * 결재 문서 상세(PN-21) — 목업 approvals.html panel() 683 ~ 820줄.
 * - 머리: 신청번호 · 유형 · 상태 배지 · 제목 · 요약 줄 · 신청 · 참조, 결재선(lineView) · 신청 사유
 * - 탭: 항목(항목별 반려 표시 · 의존 · 거르기) · 검사 결과(checkPort — D-036) · 처리 이력. 영향 탭은 계약에 사용처 칸이 없어 그리지 않는다
 * - 바닥: footView — 서버 actions 그대로(숨김), 지금 차례가 아니면 이유 문구
 * - 항목 반려 표시는 승인 전까지 이 화면에만 — 같은 탭 새로고침에도 남게 sessionStorage(계정 · 문서 · 단계별, 목업 A3)
 *   키에 계정 ID를 넣어 같은 탭에서 계정을 바꾸면 앞 계정의 초안이 보이지 않는다(TP2205-08)
 * 없거나 볼 수 없는 문서(404 — §13.2)는 ‘문서를 찾을 수 없습니다’ + 신청번호 찾기(BH-approvals-039 · 042 · 043).
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ApprovalDetail, ApprovalItem, Me } from '@neodb/api-client';
import { apprActLabel, apprProxySuffix } from '@neodb/domain';
import { BASKET_KIND_NAME, type BasketKind } from '../dictionary/request/basket';
import { useGroupName } from '../domain-groups/useDomainGroups';
import { useCurSystemEdit } from '../system/curSystem';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import {
  STEP_NAME,
  STEP_ROLE,
  SELF_OFF_TIP,
  STEP_STATE,
  TYPE_NAME,
  allRejected,
  changedFields,
  depsOf,
  docAge,
  docLate,
  fmtAt,
  footView,
  isLive,
  itemTotal,
  lineView,
  newMarks,
  rejTotal,
  stepTag,
  type Box,
  type Keeps,
  type Marks,
  batchLines,
  batchOf,
  canSeeBatch,
} from './apprRules';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apprKeys } from './useAppr';
import { canUser } from '@neodb/rules';
import { useApi } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { STD_UNJUDGED, modelRecheckFails, modelStdUnjudged, useDictCheck, type DictCheckView } from './checkPort';
import { ImpactTab, OP_CLS, OP_NAME, hasImpact } from './impact';
import { CommonBand } from './common';
import { DiffDialog } from './model/DiffDialog';
import { ModelChecksTab, ModelDoneLinks, ModelItemsTab, ModelLinkRow } from './model/ModelDocParts';
import { SnapItemsTab } from './model/SnapItemsTab';
import { useModelDocInfo } from './model/useModelDocInfo';

/* ---------- 항목 반려 표시 보관(같은 탭 · 계정 + 문서 + 단계) ---------- */
type Stored = { m: Marks; keep: Keeps };
type DocKey = Pick<ApprovalDetail, 'id' | 'step'>;
export const mkKey = (d: DocKey, who: string) => `apr-marks:${who}:${d.id}:${d.step}`;
export function readStored(d: DocKey, who: string): Stored | null {
  try {
    const o = JSON.parse(sessionStorage.getItem(mkKey(d, who)) ?? 'null') as Stored | null;
    return o && o.m && Object.keys(o.m).length ? o : null;
  } catch {
    return null;
  }
}
export function writeStored(d: DocKey, who: string, s: Stored) {
  try {
    if (Object.keys(s.m).length) sessionStorage.setItem(mkKey(d, who), JSON.stringify(s));
    else sessionStorage.removeItem(mkKey(d, who));
  } catch {
    /* 저장소를 못 쓰면 이 화면에만 */
  }
}
export const dropStored = (d: DocKey, who: string) => writeStored(d, who, { m: {}, keep: {} });

const opKey = (it: ApprovalItem) => (it.op === 'add' ? 'add' : it.op === 'change' ? 'chg' : 'off');
const IFS = [
  ['all', '전체'],
  ['add', '추가'],
  ['chg', '변경'],
  ['off', '사용 중지/삭제'],
  ['fail', '검사 실패'],
  ['rjm', '반려 표시'],
] as const;
type IfKey = (typeof IFS)[number][0];
const NO_MARK = '지금 역할로는 이 문서의 항목을 반려할 수 없습니다';
const MARK_FAIL = '문서 상태를 확인하지 못해 반려 표시하지 않았습니다. 잠시 뒤 다시 시도하세요';
const show = (v: unknown): string => (v === null || v === undefined || v === '' ? '' : Array.isArray(v) ? v.map(show).join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));

/* ---------- 막다른 곳 ---------- */
function DeadEnd(p: { id: string; hq: boolean; onClose: () => void; onFind: (id: string) => Promise<boolean>; onBox: (b: Box) => void }) {
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const inRef = useRef<HTMLInputElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = q.trim().toUpperCase();
    if (!v) return inRef.current?.focus();
    if (!(await p.onFind(v))) {
      setMsg(`${v} 신청을 찾을 수 없거나 볼 수 없습니다.`);
      inRef.current?.select();
    }
  };
  return (
    <>
      <div className="rp-head">
        <div className="t">
          <span className="mono">{p.id}</span>
          <button type="button" className="iconbtn close u-w-28 u-h-28 u-r-md" id="pn-x" aria-label="닫기" onClick={p.onClose}>
            <Icon name="x" />
          </button>
        </div>
        <h2 className="u-mt-8">문서를 찾을 수 없습니다</h2>
      </div>
      <div className="rp-body">
        <div className="banner">
          <Icon name="info" />
          <div>{p.id} 결재 문서가 없거나 볼 수 없습니다. 신청번호로 다시 찾거나 목록으로 돌아가세요.</div>
        </div>
        <form className="u-flex u-gap-8 u-mt-16" id="de-f" autoComplete="off" onSubmit={(e) => void submit(e)}>
          <input className="input u-flex-1" id="de-q" ref={inRef} placeholder="신청번호 (예: REQ-2026-0001)" aria-label="신청번호로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" type="submit">
            <Icon name="search" size={14} /> 찾기
          </button>
        </form>
        <div className="caption u-danger" id="de-m" role="status">
          {msg}
        </div>
        <div className="u-flex u-gap-8 u-mt-8">
          <button type="button" className="btn sm" id="de-mine" onClick={() => p.onBox('mine')}>
            내 신청으로
          </button>
          {p.hq && (
            <button type="button" className="btn sm ghost" id="de-list" onClick={() => p.onBox('queue')}>
              결재함 목록으로
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------- 결재선 ---------- */
function Line({ d }: { d: ApprovalDetail }) {
  const v = lineView(d);
  return (
    <>
      <ol className="approval-line h" aria-label={`결재선 ${v.steps.length}단계`}>
        {v.steps.map((s) => (
          <li key={s.key} className={`al-step ${s.cls}`} aria-current={s.cls === 'cur' ? 'step' : undefined}>
            <span className="pt">{s.cls === 'done' ? <Icon name="check" size={12} /> : s.cls === 'rej' ? <Icon name="x" size={12} /> : null}</span>
            <div className="al-t">
              <span className="sr-only">{STEP_STATE[s.cls]}: </span>
              <b>{s.label}</b>
              {s.self && <span className="badge b-violet sm"> 자기 승인</span>}
              <div className="caption muted">
                {s.rej ? (
                  <>
                    <b className="u-danger">반려</b>
                    {s.sub.slice('반려'.length)}
                  </>
                ) : s.mine ? (
                  <b className="u-accent">{s.sub}</b>
                ) : (
                  s.sub
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="caption faint al-note">
        <Icon name="info" size={12} />
        {v.note}
      </div>
    </>
  );
}

/* ---------- 항목 ---------- */
interface ItemsProps {
  d: ApprovalDetail;
  canMk: boolean;
  marks: Marks;
  keep: Keeps;
  fails: ReadonlySet<string>;
  resume: Stored | null;
  onMark: (key: string, why: string) => void;
  onUnmark: (key: string) => void;
  onDepRej: (key: string) => void;
  onDepKeep: (key: string) => void;
  onResume: () => void;
  onClear: () => void;
  focusKey: string | null;
  /** 검사 결과 탭의 이름 버튼 — 그 항목으로(거르기 풀고 · 강조 · [이 항목 반려] 포커스, 목업 goItem 795줄). ‘key|순번’ */
  goKey: string | null;
}
function ItemCard({ it, i, p, editing, setEditing, flash, onCancel }: { it: ApprovalItem; i: number; p: ItemsProps; editing: boolean; setEditing: (k: string | null) => void; flash: boolean; onCancel: () => void }) {
  const toast = useToast();
  const [why, setWhy] = useState('');
  const inRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) inRef.current?.focus();
  }, [editing]);
  const marked = p.marks[it.key] != null;
  const rej = it.status === 'rejected';
  const isClass = (it.kind as BasketKind) === 'class';
  const kind = BASKET_KIND_NAME[it.kind] ?? '항목';
  const groupName = useGroupName(isClass);
  const confirm = () => {
    const w = why.trim();
    if (!w) {
      toast('반려 사유를 입력해야 합니다', 'danger');
      inRef.current?.focus();
      return;
    }
    p.onMark(it.key, w);
    setWhy('');
    setEditing(null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirm();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };
  // 바뀐 칸 이름은 목업 칸 이름(한글 — F-820)
  const fields = changedFields(it, isClass ? groupName : undefined).map((c) => (
    <div key={c.label}>
      <span className="fk">{c.label}</span> <span className="diff-old">{c.before || '(빈 값)'}</span> → <b className="diff-new">{c.after}</b>
    </div>
  ));
  // 도메인분류 추가는 연결 형식단어 · 그룹 · 설명, 사용 중지는 그 항목의 사유
  const g = show(it.after?.groupId);
  const spec = isClass ? [show(it.after?.fw), g && groupName(g), show(it.after?.description)].filter(Boolean).join(' · ') : [it.abbr, show(it.after?.dom ?? it.after?.domain), show(it.after?.eng)].filter(Boolean).join(' · ');
  // 반려자 · 단계 — 서버 칸을 따로 두지 않고 처리 이력의 항목 반려 행에서 만든다(목업 447 rejBy · rejStep, BH-approvals-057)
  const rejH = rej ? [...p.d.history].reverse().find((h) => h.act === 'reject_items' && h.items.includes(it.key)) : undefined;
  const rejBy = rejH ? `${rejH.whoName || rejH.who}${isLive(rejH.step) ? ` · ${STEP_ROLE[rejH.step]}` : ''}` : '';
  const cancel = () => {
    setEditing(null);
    onCancel();
  };
  const deps = marked && p.canMk ? depsOf(p.d, it.key, p.marks, p.keep) : [];
  const no = i + 1;
  return (
    <div className={`it-row${rej || marked ? ' rej' : ''}${flash ? ' flash' : ''}`} role="listitem" data-i={i} data-key={it.key}>
      <div className="it-l1">
        <span className="no mono">{no}</span>
        <span className={`badge ${OP_CLS[it.op]}`}>
          {kind} {OP_NAME[it.op]}
        </span>
        <span className="it-nm">{it.name}</span>
        {it.itemId && (
          <Link className="mono faint caption" to={`${isClass ? '/domain-groups' : '/dictionary'}?sel=${encodeURIComponent(it.itemId)}`}>
            {it.itemId}
          </Link>
        )}
        {p.fails.has(it.key) && <span className="badge b-danger">검사 실패</span>}
        {it.dep.length > 0 && <span className="caption muted">함께 신청한 단어 {it.dep.join(' · ')}에 의존</span>}
        <span className="grow" />
        {p.canMk && !rej && !marked && !editing && (
          <button type="button" className="btn sm ghost" data-rej={it.key} aria-label={`${no}행 ${kind} ${it.name} 항목 반려`} onClick={() => setEditing(it.key)}>
            <Icon name="x" size={12} /> 이 항목 반려
          </button>
        )}
        {p.canMk && marked && (
          <button type="button" className="btn sm ghost" data-unrej={it.key} aria-label={`${no}행 ${it.name} 반려 취소`} onClick={() => p.onUnmark(it.key)}>
            반려 취소
          </button>
        )}
      </div>
      {it.why ? (
        <div className="it-l2">
          <span className="fk">사유</span> {it.why}
        </div>
      ) : (
        (fields.length > 0 || spec) && <div className="it-l2">{fields.length ? fields : <div className="mono">{spec}</div>}</div>
      )}
      {rej ? (
        <div className="it-l3 caption">
          <span className="badge b-danger">반려</span> <span className="rej-why">{it.rejectWhy ?? ''}</span>
          {rejBy && (
            <>
              {' '}
              <span className="faint">{rejBy}</span>
            </>
          )}
        </div>
      ) : marked ? (
        <div className="it-l3 caption">
          <span className="badge b-danger">반려 표시</span> <span className="rej-why">{p.marks[it.key]}</span>
        </div>
      ) : editing ? (
        <div className="it-l3 rej-f">
          <input className="input" id="rej-in" ref={inRef} maxLength={80} placeholder="반려 사유 (필수 · Enter 반려 · Esc 취소)" aria-label={`${no}행 ${it.name} 반려 사유`} value={why} onChange={(e) => setWhy(e.target.value)} onKeyDown={onKey} />
          <button type="button" className="btn sm danger" data-rej-ok={it.key} onClick={confirm}>
            반려
          </button>
          <button type="button" className="btn sm ghost" data-rej-no={it.key} onClick={cancel}>
            취소
          </button>
        </div>
      ) : null}
      {deps.length > 0 && (
        <div className="banner warning dep-ban" role="status">
          <Icon name="warn" />
          <div className="grow">
            이 {kind}에 기대는 <b>{deps.length}건</b>({deps.map((x) => x.name).join(', ')}) — 함께 반려하지 않으면 승인 재검사에서 걸립니다
          </div>
          <button type="button" className="btn sm danger" data-dep-rej={it.key} onClick={() => p.onDepRej(it.key)}>
            함께 반려 {deps.length}건
          </button>
          <button type="button" className="btn sm ghost" data-dep-keep={it.key} onClick={() => p.onDepKeep(it.key)}>
            그대로 둠
          </button>
        </div>
      )}
    </div>
  );
}

/** 엑셀 일괄 문서 머리의 업로드 링크(목업 721줄 · BH-approvals-049) — 묶음을 볼 수 없는 사람에게는 이유만 */
function BatchLink({ d, me, today }: { d: ApprovalDetail; me: Me; today: string }) {
  const b = batchOf(d);
  if (!b) return null;
  return (
    <div className="linkrow">
      {canSeeBatch(d, me, today) ? (
        <Link to={`/uploads?sel=${encodeURIComponent(b.id)}`}>
          <Icon name="upload" />
          업로드 {b.no}
        </Link>
      ) : (
        <span className="caption muted">업로드 {b.no}: 원본 파일은 올린 사람과 DA만 볼 수 있습니다</span>
      )}
    </div>
  );
}

/** 엑셀 일괄 문서 항목 탭 머리 두 줄(목업 512 ~ 513줄) — 신청 때 얼린 행 숫자 · 업로드 묶음 연결. 바구니 문서는 그리지 않는다 */
function BatchSum({ d, me, today }: { d: ApprovalDetail; me: Me; today: string }) {
  const b = batchOf(d);
  if (!b) return null;
  const L = batchLines(b);
  // 머리(BatchLink)와 같은 조건 — 묶음을 볼 수 없는 사람에게는 번호만(링크 · 파일 이름 없음)
  const see = canSeeBatch(d, me, today);
  return (
    <div id="batch-sum">
      <div className="mline">
        {L.top.map(([n, l]) => (
          <span key={l}>
            <b>{n}</b>
            {l}
          </span>
        ))}
      </div>
      <div className="mline" style={{ marginTop: -4 }}>
        {L.bottom.map(([n, l]) => (
          <span key={l}>
            <b>{n}</b>
            {l}
          </span>
        ))}
        <span>업로드 {see ? <Link to={`/uploads?sel=${encodeURIComponent(b.id)}`}>{b.no}</Link> : b.no}</span>
        <span>기준본 {b.baselineId ?? '없음'}</span>
        {see && b.fileName !== null && <span className="caption muted">{b.fileName}</span>}
      </div>
    </div>
  );
}

function Items(p: ItemsProps) {
  const { d } = p;
  const [f, setF] = useState<IfKey>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // 사유 칸을 취소 · Esc로 닫으면 [이 항목 반려]로 포커스(BH-approvals-066) — 버튼이 다시 그려진 뒤에
  const [back, setBack] = useState<string | null>(null);
  const backSeq = useRef(0);
  useEffect(() => {
    if (!back) return;
    listRef.current?.querySelector<HTMLElement>(`[data-rej="${CSS.escape(back.split('|')[0]!)}"]`)?.focus();
  }, [back]);
  // 표시 · 취소 뒤 포커스(목업 repaint) — 반려 표시 → [반려 취소](의존이 있으면 [함께 반려]), 취소 → [이 항목 반려]
  useEffect(() => {
    if (!p.focusKey) return;
    const [k, what] = p.focusKey.split('|');
    listRef.current?.querySelector<HTMLElement>(`[${what}="${CSS.escape(k!)}"]`)?.focus();
  }, [p.focusKey]);
  // 검사 결과 탭에서 온 항목 — 거르기를 풀어 행을 보이고 강조한다(2.4초), 포커스는 [이 항목 반려](없으면 행)
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!p.goKey) return;
    const k = p.goKey.split('|')[0]!;
    setF('all');
    setQ('');
    setFlash(k);
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [p.goKey]);
  useEffect(() => {
    if (!flash) return;
    const row = listRef.current?.querySelector<HTMLElement>(`.it-row[data-key="${CSS.escape(flash)}"]`);
    if (!row) return;
    row.scrollIntoView?.({ block: 'center' });
    (row.querySelector<HTMLElement>('[data-rej]') ?? row).focus();
  }, [flash]);
  if (!d.items.length)
    return (
      <div className="banner danger">
        <Icon name="err" />
        <div>이 문서에는 반영할 항목이 없습니다. 승인해도 사전이 바뀌지 않습니다. 반려 후 항목을 담아 다시 신청해야 합니다.</div>
      </div>
    );
  const prior = d.items.filter((it) => it.status === 'rejected').length;
  const cnt: Record<IfKey, number> = { all: d.items.length, add: 0, chg: 0, off: 0, fail: p.fails.size, rjm: 0 };
  for (const it of d.items) {
    cnt[opKey(it)] += 1;
    if (it.status === 'rejected' || p.marks[it.key] != null) cnt.rjm += 1;
  }
  const qq = q.trim().toLowerCase();
  const hit = (it: ApprovalItem) =>
    (f === 'all' || (f === 'fail' ? p.fails.has(it.key) : f === 'rjm' ? it.status === 'rejected' || p.marks[it.key] != null : opKey(it) === f)) && (!qq || it.name.toLowerCase().includes(qq) || it.abbr.toLowerCase().includes(qq));
  const rows = d.items.map((it, i) => [it, i] as const).filter(([it]) => hit(it));
  const filtered = f !== 'all' || !!qq;
  const fName = IFS.find((x) => x[0] === f)![1];
  const clear = () => {
    setF('all');
    setQ('');
  };
  return (
    <>
      {p.resume && (
        <div className="banner warning u-mb-8" role="status">
          <Icon name="warn" />
          <div className="grow">
            이 문서에 저장되지 않은 <b>반려 표시 {Object.keys(p.resume.m).length}건</b>이 남아 있습니다 (
            {Object.keys(p.resume.m)
              .map((k) => d.items.find((x) => x.key === k)?.name ?? '')
              .join(', ')}
            ).
          </div>
          <button type="button" className="btn sm" id="mk-resume" onClick={p.onResume}>
            이어서
          </button>
          <button type="button" className="btn sm ghost" id="mk-clear" onClick={p.onClear}>
            지우기
          </button>
        </div>
      )}
      {p.canMk ? (
        <div className="caption muted u-mb-8">
          일부 항목만 문제가 있으면 항목마다 <b>[이 항목 반려]</b>로 빼고 나머지를 승인할 수 있습니다. 반려한 항목은 반영하지 않고 신청자 바구니로 돌려보냅니다.
        </div>
      ) : prior ? (
        <div className="caption muted u-mb-8">항목 {prior}건은 결재 중 반려돼 반영하지 않습니다(신청자 바구니로 돌아감).</div>
      ) : null}
      <div className="itf">
        <div className="search">
          <Icon name="search" size={14} />
          <input
            className="input"
            id="itf-q"
            placeholder="항목 이름 · 약어 찾기"
            aria-label="항목 이름, 약어로 찾기"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && q) {
                e.stopPropagation();
                setQ('');
              }
            }}
          />
        </div>
        <span className="flex u-gap-8" role="group" aria-label="항목 거르기">
          {IFS.map(([k, l]) => (
            <button key={k} type="button" className={`chip${f === k ? ' on' : ''}`} data-itf={k} aria-pressed={f === k} onClick={() => setF(k)}>
              {l} <span className="n">{cnt[k]}</span>
            </button>
          ))}
        </span>
      </div>
      <div className="listhead u-p-0 u-mb-8" id="itf-m">
        <b className="u-fg">{filtered ? `${d.items.length}건 중 ${rows.length}건` : `항목 ${d.items.length}건`}</b> · 신청 순
        {filtered && (
          <span className="fchips">
            {qq && (
              <button type="button" className="fchip" aria-label="검색어 지우기" onClick={() => setQ('')}>
                검색: {q.trim()}
                <Icon name="x" size={12} />
              </button>
            )}
            {f !== 'all' && (
              <button type="button" className="fchip" aria-label={`${fName} 필터 지우기`} onClick={() => setF('all')}>
                {fName}
                <Icon name="x" size={12} />
              </button>
            )}
          </span>
        )}
      </div>
      <div className="itl" role="list" aria-label="신청 항목" ref={listRef}>
        {rows.map(([it, i]) => (
          <ItemCard key={it.key} it={it} i={i} p={p} editing={editing === it.key} setEditing={setEditing} flash={flash === it.key} onCancel={() => setBack(`${it.key}|${(backSeq.current += 1)}`)} />
        ))}
        {!rows.length && (
          <div className="caption muted u-mt-8 u-tc" id="itf-empty">
            <span className="et">필터에 맞는 항목이 없습니다</span>
            <button type="button" className="btn sm ghost" id="itf-clr" onClick={clear}>
              모두 지우기
            </button>
          </div>
        )}
      </div>
      <ItemCount text={`${rows.length}건`} />
    </>
  );
}

/** 거른 항목 건수를 화면 낭독기에(BH-_shell-073 — 목업 408줄 liveCount) — 숨은 status 칸, 바뀐 뒤 500ms에 한 번 */
function ItemCount({ text }: { text: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSaid(text), 500);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="sr-only" id="itf-live" role="status">
      {said}
    </div>
  );
}

/* ---------- 검사 결과(D-036 포트 — 목업 checks() 470 ~ 479줄) ---------- */
function Checks({ d, marks, ck, onGoItem }: { d: ApprovalDetail; marks: Marks; ck: DictCheckView; onGoItem: (key: string) => void }) {
  if (d.step === 'done') {
    const applied = d.items.filter((it) => it.status === 'applied').length;
    return (
      <div className="banner">
        <Icon name="check" />
        <div>
          최종 승인 때 검사를 통과해 반영했습니다. 반영 {applied}건. 반영 뒤 바뀐 내용은 <Link to="/dict-history">표준 사전 변경 내역</Link>에서 확인하세요.
        </div>
      </div>
    );
  }
  const live = d.items.filter((it) => it.status !== 'rejected' && marks[it.key] == null);
  if (!live.length) return <div className="caption muted">검사할 항목이 없습니다.</div>;
  const rejected = new Set(d.items.filter((it) => !live.includes(it)).map((it) => it.key));
  const R = ck.R;
  const n = R ? R.filter((r) => r.problems.length).length : 0;
  // 신청 시점 검수 기준 판 — 기록이 없는 옛 문서는 ‘기록 없음’. 승인은 현재 기준으로 다시 판정한다
  const atV = d.rulesVerAtSubmit ?? null;
  const curV = ck.policyVer;
  return (
    <>
      <div className="caption muted u-mb-8">
        검수 기준: 신청 시점 {atV ? `v${atV}` : '기록 없음'} · 현재 {curV ? `v${curV}` : '—'}
        {atV && curV && atV !== curV ? (
          <>
            . <b className="u-warning">신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다</b>{' '}
            <Link className="rule-ref" to={`/rules?from=${atV}`}>
              무엇이 바뀌었나
            </Link>
          </>
        ) : null}{' '}
        ·{' '}
        <Link className="rule-ref" to="/rules">
          기준 보기
        </Link>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>항목</th>
            <th>구분</th>
            <th>현재 사전 기준</th>
          </tr>
        </thead>
        <tbody>
          {d.items.map((it, i) => {
            const r = R?.[i];
            return (
              <tr key={it.key}>
                <td>
                  {r && r.problems.length ? (
                    <button type="button" className="sumlink err" data-goitem={i} aria-label={`${it.name} — 항목 탭에서 보기`} onClick={() => onGoItem(it.key)}>
                      {it.name}
                    </button>
                  ) : (
                    it.name
                  )}
                </td>
                <td>{OP_NAME[it.op]}</td>
                <td>
                  {rejected.has(it.key) ? (
                    <span className="caption muted">검사 제외 · 반려</span>
                  ) : !r ? (
                    <span className="caption muted">{ck.loading ? '검사하는 중' : '검사 제외 · 검사 결과를 불러오지 못했습니다 — 승인할 때 서버가 다시 검사합니다'}</span>
                  ) : r.missing ? (
                    <span className="caption muted">검사 결과 없음</span>
                  ) : r.problems.length ? (
                    <>
                      <span className="badge b-danger">{r.problems.length}건</span> <span className="caption">{r.problems.join(' / ')}</span>
                    </>
                  ) : (
                    <span className="badge b-success">통과</span>
                  )}
                  {r && r.warns.length > 0 && (
                    <span className="caption u-warning">
                      {' '}
                      경고 {r.warns.length} · {r.warns.join(' / ')}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={`caption${n ? '' : ' muted'} u-mt-8`}>
        {n ? (
          <>
            <b className="u-danger">{n}건 실패</b>. DA 승인과 최종 승인 모두 이 검사를 다시 하며, 실패가 있으면 승인하지 않고 이력에 남깁니다. 반려해 보완을 요청하세요.
          </>
        ) : (
          '승인할 때마다(DA·최종) 현재 사전 기준으로 다시 검사합니다.'
        )}
      </div>
    </>
  );
}

/* ---------- 처리 이력 ---------- */
function History({ d, me }: { d: ApprovalDetail; me: Me }) {
  const rows = d.history.some((h) => h.act === 'submit') ? d.history : [{ act: 'submit' as const, at: d.createdAt, who: d.req, whoName: d.reqName, why: d.why, step: 'da' as const, self: false, label: '신청', items: [], forId: null }, ...d.history];
  return (
    <>
      <HistTable rows={rows} />
      {d.type === 'dict' && isLive(d.step) && <CommentForm d={d} me={me} />}
    </>
  );
}

/** 의견(목업 approvals.html 732 · 767 ~ 777 — DX-11): 결재 중 사전 문서만. 결재에 영향 없음 — 저장하면 이력에 붙고 처리 이력 탭 · 입력 칸 포커스 */
function CommentForm({ d, me }: { d: ApprovalDetail; me: Me }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = txt.trim();
    if (!text) return void ref.current?.focus();
    if (busy) return;
    setBusy(true);
    const r = await api.call('approvalsComment', { path: { id: d.id }, body: { text } });
    setBusy(false);
    if (!r.ok) return void toast(r.error.message, 'danger');
    qc.setQueryData<ApprovalDetail>(apprKeys.doc(me.id, d.id), (o) => (o ? { ...o, history: [...o.history, r.data] } : o));
    setTxt('');
    toast('의견을 남겼습니다. 처리 이력에 보이며 결재에는 영향이 없습니다', 'success');
    ref.current?.focus();
  };
  return (
    <form className="u-flex u-gap-8 u-mt-12" id="cm-f" autoComplete="off" onSubmit={(e) => void submit(e)}>
      <input ref={ref} className="input u-flex-1" id="cm-in" maxLength={200} placeholder="의견 (결재에는 영향 없음 · 신청자에게 알림)" aria-label="의견" value={txt} onChange={(e) => setTxt(e.target.value)} />
      <button className="btn sm" type="submit">
        의견 남기기
      </button>
    </form>
  );
}

function HistTable({ rows }: { rows: ApprovalDetail['history'] }) {
  return (
    <table className="tbl">
      <tbody>
        {rows.map((h, i) => (
          <tr key={i}>
            <td className="mono u-nowrap">{fmtAt(h.at)}</td>
            <td>{h.whoName || h.who}</td>
            <td>
              {h.act === 'submit' ? '신청' : h.act === 'reject_items' && h.items.length ? `항목 ${h.items.length}건 반려` : h.label || apprActLabel(h.step, h.act)}
              {/* 대리 처리(R-08 · BH-approvals-089 · 124 — 목업 905 · 940줄) — 서버가 준 원 담당자 이름(처리 당시) */}
              {h.forId ? apprProxySuffix(h.forName ?? h.forId) : ''}
              {h.self && <span className="muted"> (자기 승인)</span>}
            </td>
            <td className="caption">{h.why}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 문서의 업무 영역을 지금 편집할 수 있나(목업 679줄 can('model.edit', { area })) — 영역의 시스템을 읽어 canUser로 판정한다.
 * 영역을 읽지 못하면(범위 밖 403 · 없음 · 통신) false — 띠의 동작을 보이지 않는다(TPG6F05-10).
 * anyStep = 끝나지 않은 문서도(새 신청 띠의 다음 단계 — BH-approvals-162). 기본은 완료 문서만
 */
export const AREA_FRESH_MS = 5 * 60_000;
export function useAreaEdit(d: ApprovalDetail | null | undefined, me: Me, today: string, anyStep = false): boolean {
  const api = useApi();
  const areaId = d && d.type === 'dict' && (anyStep || d.step === 'done') && d.area && d.req === me.id && canNow(me, 'model.edit', today) ? d.area : null;
  const q = useQuery({
    queryKey: ['approvals', 'area', me.id, areaId ?? ''],
    enabled: !!areaId,
    // 영역의 시스템은 거의 바뀌지 않는다 — 상세를 다시 열 때마다 조회하지 않게 5분 신선(F-702 낮음)
    staleTime: AREA_FRESH_MS,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('areasGet', { path: { areaId: areaId! }, signal });
      return r.ok ? r.data.systemCode : null;
    },
  });
  if (!areaId || !q.data) return false;
  const actor = meToActor(me);
  return canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: q.data });
}

/* ---------- 패널 ---------- */
/** 반려 표시 직전 확인 결과 — ok 표시 가능 · no 지금은 반려할 수 없음 · fail 상세를 받지 못함(403 · 통신 · 5xx) · stale 그사이 다른 문서로 옮김 */
export type MarkCheck = 'ok' | 'no' | 'fail' | 'stale';
export type PanelAct = { kind: 'approve' | 'self' | 'reject' | 'withdraw'; prefill?: string };
export interface DocPanelProps {
  id: string;
  doc: ApprovalDetail | null | undefined;
  loading: boolean;
  failText: string | null;
  onRetry: () => void;
  me: Me;
  today: string;
  /** 결재 날짜(KST) — 머문 일 · 기한 넘김에만(TP4107-R05). 권한 판정은 today */
  apprDay: string;
  hq: boolean;
  marks: Marks;
  keep: Keeps;
  resume: Stored | null;
  setMarks: (m: Marks, keep: Keeps, focus?: string) => void;
  onResume: () => void;
  onClearStored: () => void;
  focusKey: string | null;
  onClose: () => void;
  onFind: (id: string) => Promise<boolean>;
  onBox: (b: Box) => void;
  onAct: (a: PanelAct) => void;
  /** 반려 표시 직전 확인 — 서버 상세를 다시 받아 지금도 이 단계의 항목을 반려할 수 있는지(다른 결재자가 먼저 처리했으면 false, BH-approvals-071) */
  verifyMark: (key: string) => Promise<MarkCheck>;
  /** 지금(저장 시점) 표시 상태 — 늦게 온 확인 응답이 옛 표시로 덮지 않게 */
  getMarks: () => { m: Marks; keep: Keeps };
  headRef: React.RefObject<HTMLHeadingElement | null>;
}
type TabKey = 'items' | 'snapitems' | 'check' | 'impact' | 'hist';

export function DocPanel(p: DocPanelProps) {
  const [tab, setTab] = useState<TabKey>('items');
  const toast = useToast();
  const [diffOpen, setDiffOpen] = useState(false);
  useEffect(() => {
    setTab('items');
    setDiffOpen(false);
  }, [p.id]);
  // 모델 확정 문서(T-P2-603) — 사본 정보(버전 · 비교 기준 · 해시 · 변경 수). 사전 문서는 null
  const info = useModelDocInfo(p.doc);
  // 현재 사전 기준 검사(D-036 포트) — 반려 표시한 항목은 뺀다. 진행 중 사전 문서가 아니면 결과 없음
  const mkOn = !!p.doc && p.doc.type === 'dict' && p.doc.actions.rejectItems && p.doc.items.length > 0;
  const ck = useDictCheck(p.doc, mkOn ? p.marks : {});
  const [goKey, setGoKey] = useState<string | null>(null);
  const goSeq = useRef(0);
  const live = useRef(p);
  live.current = p;
  const areaEdit = useAreaEdit(p.doc, p.me, p.today);
  const batchDone = p.doc?.type === 'dict' && p.doc.step === 'done' && p.doc.req === p.me.id && !!batchOf(p.doc);
  const sysEdit = useCurSystemEdit(p.me, p.today, batchDone);
  const d = p.doc;
  if (d === null) return <DeadEnd id={p.id} hq={p.hq} onClose={p.onClose} onFind={p.onFind} onBox={p.onBox} />;
  if (!d) {
    return (
      <div className="rp-body" aria-busy={p.loading || undefined}>
        {p.failText && (
          <div className="caption u-danger">
            {p.failText}{' '}
            <button type="button" className="btn sm ghost" onClick={p.onRetry}>
              다시 시도
            </button>
          </div>
        )}
      </div>
    );
  }
  const canMk = d.type === 'dict' && d.actions.rejectItems && d.items.length > 0;
  const m = canMk ? p.marks : {};
  const fv = footView(d, p.me, p.today, m, p.keep);
  const tag = stepTag(d);
  const R = ck.R;
  const fails = new Set(R ? d.items.filter((_, i) => R[i]?.problems.length).map((it) => it.key) : []);
  const guard = (run: () => void) => () => {
    // 권한이 바뀐 뒤 들어온 조작(다른 탭 등) — 화면은 서버 actions로 다시 그려지지만 남은 버튼은 막는다(BH-approvals-071)
    if (!canMk) return toast(NO_MARK, 'danger');
    run();
  };
  // 확인 응답이 온 시점의 표시 상태에 합친다 — 연달아 표시해도 앞 표시를 덮지 않는다(TPG6F05-03). 저장 함수도 그때의 것
  const mark = (key: string, why: string) => {
    const c = live.current;
    const cur = c.getMarks();
    const nm = { ...cur.m, [key]: why };
    c.setMarks(nm, cur.keep, `${key}|${depsOf(d, key, nm, cur.keep).length ? 'data-dep-rej' : 'data-unrej'}`);
  };
  const unmark = (key: string) => {
    const nm = { ...p.marks };
    delete nm[key];
    const nk = Object.fromEntries(Object.entries(p.keep).filter(([k]) => !k.startsWith(`${key}>`))) as Keeps;
    p.setMarks(nm, nk, `${key}|data-rej`);
  };
  const depRej = (key: string) => {
    const base = d.items.find((x) => x.key === key)!;
    const L = depsOf(d, key, p.marks, p.keep);
    const nm = { ...p.marks };
    for (const x of L) nm[x.key] = `‘${base.name}’ 반려에 따름 — ${p.marks[key] ?? ''}`;
    p.setMarks(nm, p.keep, `${key}|data-unrej`);
    toast(`‘${base.name}’에 기대는 ${L.length}건(${L.map((x) => x.name).join(', ')})을 함께 반려 표시했습니다`, 'info');
  };
  const depKeep = (key: string) => {
    const nk: Record<string, true> = { ...p.keep };
    for (const x of depsOf(d, key, p.marks, p.keep)) nk[`${key}>${x.key}`] = true;
    p.setMarks(p.marks, nk, `${key}|data-unrej`);
  };
  const age = docAge(d, p.apprDay);
  const rj = rejTotal(d, m);
  const mFail = modelRecheckFails(d);
  const tabs: Array<[TabKey, ReactNode]> = [
    [
      'items',
      <>
        항목 {d.type === 'model' ? null : <span className="n">{d.items.length}</span>}
      </>,
    ],
    ...(d.type === 'model' ? ([['snapitems', '제출 사본 항목']] as Array<[TabKey, ReactNode]>) : []),
    ['check', '검사 결과'],
    // 영향 — 항목이 있는 사전 문서만(목업 726줄)
    ...(hasImpact(d) ? ([['impact', '영향']] as Array<[TabKey, ReactNode]>) : []),
    [
      'hist',
      <>
        처리 이력 <span className="n">{d.history.length + (d.history.some((h) => h.act === 'submit') ? 0 : 1)}</span>
      </>,
    ],
  ];
  const r = fv.right;
  return (
    <>
      <div className="rp-head">
        <div className="t">
          <span className="mono">{d.id}</span>
          <span className="muted">{TYPE_NAME[d.type]}</span>
          <span className={`badge ${tag.cls}`}>{tag.label}</span>
          <button type="button" className="iconbtn close u-w-28 u-h-28 u-r-md" id="pn-x" aria-label="닫기" onClick={p.onClose}>
            <Icon name="x" />
          </button>
        </div>
        <h2 className="u-mt-8" ref={p.headRef} tabIndex={-1}>
          {d.title}
        </h2>
        {isLive(d.step) && (
          <div className="sumline">
            <span className={`badge ${d.myTurn ? 'b-info' : ''}`}>{d.myTurn ? '내 차례' : `${STEP_NAME[d.step]} 대기`}</span>
            <span className="sep" aria-hidden="true" />
            {info ? (
              <span>
                확인할 변경 <b>{info.changed ?? '—'}</b>건
              </span>
            ) : (
              <span>
                확인할 항목 <b>{d.items.length}</b>건{rj ? <span className="muted"> · 반려 {rj}</span> : null}
              </span>
            )}
            {info && mFail !== null && (
              // 모델 확정 — 제출 사본 조회 재검사의 막음 수(목업 sumLine 640줄)
              <>
                <span className="sep" aria-hidden="true" />
                {mFail ? (
                  <button type="button" className="sumlink err" onClick={() => setTab('check')}>
                    검사 실패 {mFail}건
                  </button>
                ) : modelStdUnjudged(d) ? (
                  <button type="button" className="sumlink err" onClick={() => setTab('check')}>
                    {STD_UNJUDGED}
                  </button>
                ) : (
                  <span>검사 통과</span>
                )}
              </>
            )}
            {R && (
              <>
                <span className="sep" aria-hidden="true" />
                {fails.size ? (
                  <button type="button" className="sumlink err" onClick={() => setTab('check')}>
                    검사 실패 {fails.size}건
                  </button>
                ) : R.some((x) => x.missing) ? (
                  // 응답에 빠진 항목이 있으면 통과라고 쓰지 않는다(TPG6F05-06)
                  <span className="muted">검사 결과 없음</span>
                ) : (
                  <span>검사 통과</span>
                )}
              </>
            )}
            <span className="sep" aria-hidden="true" />
            <span>
              {age}일째{docLate(d, p.apprDay) && <b className="u-danger"> · 기한 넘김</b>}
            </span>
          </div>
        )}
        <div className="caption muted">
          신청 {d.reqName || d.req} · {fmtAt(d.createdAt)}
          {d.cc.length > 0 && ` · 참조 ${d.cc.join(', ')}`}
        </div>
        {info && <ModelLinkRow d={d} info={info} onDiff={() => setDiffOpen(true)} />}
        <BatchLink d={d} me={p.me} today={p.today} />
      </div>
      <div className="rp-body">
        {d.type === 'dict' && d.step === 'done' && d.area && areaEdit && (
          // 업무 영역에서 낸 용어 신청이 끝남 — 신청자 본인에게만 다음 할 일(목업 nextStepHtml 679 ~ 681줄 · 722줄 d.req === ME.id, BH-approvals-163)
          <div className="banner success u-mb-12">
            <Icon name="check" />
            <div className="grow">승인된 용어를 모델에 반영하세요.</div>
            <Link className="btn sm primary" to={`/standardize?area=${encodeURIComponent(d.area)}&f=todo`}>
              표준 맞추기에서 반영
            </Link>
          </div>
        )}
        {batchDone && sysEdit && (
          // 엑셀 일괄 문서가 끝남 — 지금 보는 시스템의 모델을 고칠 수 있는 신청자에게 다음 할 일(목업 nextStepHtml 678 ~ 680줄 · 724줄)
          <div className="banner success u-mb-12" id="batch-next">
            <Icon name="check" />
            <div className="grow">사전이 준비됐습니다 — 이제 모델을 가져오세요.</div>
            <Link className="btn sm primary" to="/import-excel">
              모델 엑셀 가져오기
            </Link>
          </div>
        )}
        <CommonBand d={d} />
        <Line d={d} />
        <div className="section-t">신청 사유</div>
        <div>{d.why}</div>
        <div className="tabs u-mt-12" role="tablist" aria-label="문서 내용">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" id={`dt-${k}`} aria-selected={tab === k} aria-controls={`dp-${k}`} className={tab === k ? 'on' : ''} data-tab={k} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="pane on" role="tabpanel" id={`dp-${tab}`} aria-labelledby={`dt-${tab}`}>
          {tab === 'items' && info && <ModelItemsTab d={d} info={info} />}
          {tab === 'snapitems' && info && <SnapItemsTab d={d} info={info} />}
          {tab === 'items' && !info && <BatchSum d={d} me={p.me} today={p.today} />}
          {tab === 'items' && !info && (
            <Items
              d={d}
              canMk={canMk}
              marks={m}
              keep={p.keep}
              fails={fails}
              resume={canMk ? p.resume : null}
              onMark={(k, w) =>
                guard(() => {
                  void p.verifyMark(k).then((v) => {
                    if (v === 'ok') mark(k, w);
                    else if (v === 'no') toast(NO_MARK, 'danger');
                    else if (v === 'fail') toast(MARK_FAIL, 'danger');
                    // stale = 그사이 다른 문서로 옮김 — 옛 응답은 버린다
                  });
                })()
              }
              onUnmark={(k) => guard(() => unmark(k))()}
              onDepRej={(k) => guard(() => depRej(k))()}
              onDepKeep={(k) => guard(() => depKeep(k))()}
              onResume={p.onResume}
              onClear={p.onClearStored}
              focusKey={p.focusKey}
              goKey={goKey}
            />
          )}
          {tab === 'check' && (info ? <ModelChecksTab d={d} info={info} /> : <Checks
                d={d}
                marks={m}
                ck={ck}
                onGoItem={(k) => {
                  goSeq.current += 1;
                  setGoKey(`${k}|${goSeq.current}`);
                  setTab('items');
                }}
              />)}
          {tab === 'impact' && hasImpact(d) && <ImpactTab d={d} />}
          {tab === 'hist' && <History d={d} me={p.me} />}
        </div>
      </div>
      <div className="rp-foot">
        {fv.left?.kind === 'withdraw' ? (
          <div className="foot-zone">
            <span className="zl">신청자로서</span>
            <button type="button" className="btn sm" id="btn-wd" onClick={() => p.onAct({ kind: 'withdraw' })}>
              회수
            </button>
          </div>
        ) : fv.left?.kind === 'redo' ? (
          <div className="foot-zone">
            <span className="zl">신청자로서</span>
            <Link className="btn sm primary" to={fv.left.href}>
              보완해서 다시 신청
            </Link>
            <span className="caption muted">새 신청번호로 만들어집니다</span>
          </div>
        ) : fv.kbd ? (
          <span className="caption muted kbdh">
            <kbd>J</kbd>
            <kbd>K</kbd> 이동 <kbd>A</kbd> 승인 <kbd>R</kbd> 반려
          </span>
        ) : null}
        <span className="grow" />
        {r.kind === 'decide' ? (
          <div className="foot-zone">
            <span className="zl">{r.zone}</span>
            {r.depN > 0 && (
              <span className="caption u-warning" id="dep-warn">
                <Icon name="warn" size={12} /> 의존 미처리 {r.depN}
              </span>
            )}
            {r.reject && (
              <button type="button" className="btn danger" data-open="mo-reject" onClick={() => p.onAct({ kind: 'reject' })}>
                {r.reject}
              </button>
            )}
            {r.approve && (
              <button type="button" className="btn primary" id="btn-apr" onClick={() => p.onAct({ kind: r.self ? 'self' : 'approve' })}>
                {r.approve}
              </button>
            )}
          </div>
        ) : r.kind === 'blocked' ? (
          <div className="foot-zone">
            <span className="caption u-danger">
              <Icon name="err" size={12} /> {r.text}
            </span>
            {r.reject && (
              <button type="button" className="btn danger" data-open="mo-reject" onClick={() => p.onAct({ kind: 'reject' })}>
                {r.reject}
              </button>
            )}
            <button type="button" className="btn primary" disabled aria-disabled="true" title={r.tip}>
              {r.approve}
            </button>
          </div>
        ) : r.kind === 'selfoff' ? (
          <div className="foot-zone">
            <span className="zl">{r.zone}</span>
            {r.reject && (
              <button type="button" className="btn danger" data-open="mo-reject" onClick={() => p.onAct({ kind: 'reject' })}>
                {r.reject}
              </button>
            )}
            <button type="button" className="btn primary" aria-disabled="true" title={SELF_OFF_TIP} aria-describedby="self-off-t" onClick={() => toast(SELF_OFF_TIP, 'danger')}>
              자기 승인
            </button>
            <span className="sr-only" id="self-off-t">
              자기 승인 비허용 — 다른 결재자가 승인합니다
            </span>
          </div>
        ) : r.kind === 'rejall' ? (
          <div className="foot-zone">
            <span className="caption muted">{r.text}</span>
            <button type="button" className="btn danger" data-open="mo-reject" id="btn-rejall" onClick={() => p.onAct({ kind: 'reject', prefill: r.prefill })}>
              {r.button}
            </button>
          </div>
        ) : info && d.step === 'done' ? (
          <div className="foot-zone">
            <span className="caption muted" id="foot-note">
              {r.text}
            </span>
            <ModelDoneLinks d={d} info={info} />
          </div>
        ) : (
          <span className="caption muted" id="foot-note">
            {r.text}
          </span>
        )}
      </div>
      {diffOpen && info && <DiffDialog d={d} info={info} onClose={() => setDiffOpen(false)} />}
    </>
  );
}

/** 승인 · 자기 승인 창 문구에 쓸 단계 글(목업 751줄 — ‘ID · DA (항목 n건 반려 · N건 승인)’) */
export function selfStepText(d: ApprovalDetail, marks: Marks): string {
  const nm = newMarks(d, marks);
  const okN = itemTotal(d) - rejTotal(d, marks);
  const role = isLive(d.step) ? STEP_ROLE[d.step] : STEP_NAME[d.step];
  return `${d.id} · ${role}${nm ? ` (항목 ${nm}건 반려 · ${okN}건 승인)` : ''}`;
}
export { allRejected };
