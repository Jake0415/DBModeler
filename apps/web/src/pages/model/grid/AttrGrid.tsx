/**
 * 속성 표 보기(PN-31G · T-P2-406g) — 목업 model.html renderGrid 1546 ~ 1582 · 일괄 편집 1592 ~ 1631 · gRefind 1632.
 * - 캔버스 위를 덮는다(여는 쪽이 body.gridmode · 사전 칸 접힘 · 초점 복원을 맡음). 300행씩 그리고 [다음 n개 보기](BH-model-375).
 * - 찾기 칸은 비제어 입력 — 한글 조합 중에는 다시 그리지 않고 조합이 끝나면 거른다(BH-model-373).
 * - 편집(바꾸기 · 일괄)은 406 edits.setAttrs 한 번(한 갱신 · 한 되돌리기) · 실행 순간 guard. 조회 전용이면 확인란 · 바꾸기 · 일괄 줄을 그리지 않는다(386).
 * - 표준 상태 = 서버 판정(std-align 목록 — 영역 · 버전을 받았을 때) 우선, 없으면 문서 표시(AttrSnap.s). 거르기 칩 넷 모두 누를 수 있다(G6F08 · 목업 1567).
 * - 일괄 편집의 ‘표준’(대상 · 비대상 + 사유 — 목업 1575 · 1613 · 1618)은 문서 표시 s · naReason에 쓴다. 보안 = 최종 구분 · 암호화 배지(T-P3-803).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Transaction } from 'yjs';
import type * as Y from 'yjs';
import { isMine } from '../collabPort';
import { snapshotExtraOf, type LiveItems } from '@neodb/model-doc';
import type { ApiClient, DictSearchItem } from '@neodb/api-client';
import type { Layout } from '../canvas/toFlow';
import * as ed from '../edits';
import { logicalOf } from '../dictPort';
import { usePrivacy } from '../privacy/domainSecurity';
import { encText, hasPrivacy, kindText, lockLabel, privacyOf } from '../privacy/privacyView';
import { useQuery } from '@tanstack/react-query';
import { JUDGE_NAMES_MAX } from '@neodb/domain';
import { judgeNames, listStdAll } from '../../standardize/port';
import { GRID_PAGE, JUDGE_POLL_MS, NA_WHY, applySig, bulkPlan, docSigs, freshJudge, scopeJudge, nameJudge, gridCount, trackStd, gridRows, marks, pollNext, polling, replacePlan, sigWait, stdOf, waitSig, type BulkValues, type GridFilter, type JudgeData, type Poll, type SaveSeq, type StdMarks, type StdOf } from './gridModel';

export interface AttrGridProps {
  items: LiveItems;
  layout: Layout;
  doc: Y.Doc;
  api: ApiClient;
  canEdit: boolean;
  guard(): boolean;
  toast(text: string, type?: 'success' | 'info' | 'danger'): void;
  edited(text: string): void;
  onClose(): void;
  /** 서버 표준 판정을 읽을 영역 · 버전(없으면 문서 표시만) */
  areaId?: string;
  ver?: number;
  /** 저장 상태(공동 편집 ACK 순번 · 확인 대기) — 판정 갱신 여부를 판정 기준 순번과 비교한다 */
  save?: SaveSeq;
}
const NO_SAVE: SaveSeq = { seq: 0, waiting: false };
/** 판정 조회 결과 — 목록 판정(byId · 행 지문 sigs · 행 엔터티 ent) 또는 이름 즉시 판정(byName) */
type JudgeQ = {
  byId: Map<string, string> | null;
  sigs: Map<string, string> | null;
  ent: Map<string, string> | null;
  src: number | null;
  no: number;
  byName: Map<string, string> | null;
};

const CHIPS: Array<[GridFilter, string]> = [['all', '전체'], ['bad', '미준수 속성'], ['sec', '보안'], ['na', '비대상']];
/** 이름 판정 상태 → 표준 상태 점(목업 s) — 사전 용어와 같은 이름(okapply — 연결만 남음)은 표준, 규칙 위반(rule)은 미등록 */
export const JUDGE_TO_S: Record<string, string> = { ok: 'ok', okapply: 'ok', comb: 'comb', unreg: 'unreg', rule: 'unreg', req: 'req', ex: 'ex', na: 'na' };
const ST_NAME: Record<string, string> = { ok: '표준', comb: '조합 가능', unreg: '미등록 단어', ex: '예외', na: '비대상', req: '용어 신청 중' };

function Hl({ text, q }: { text: string; q: string }): ReactNode {
  return marks(text, q).map((p, i) => (p.m ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>));
}

export function AttrGrid(p: AttrGridProps) {
  const { items, layout, canEdit } = p;
  const [find, setFind] = useState('');
  const [rep, setRep] = useState('');
  const [repOpen, setRepOpen] = useState(false);
  const [filter, setFilter] = useState<GridFilter>('all');
  const [limit, setLimit] = useState(GRID_PAGE);
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [vals, setVals] = useState<BulkValues>({ dom: '', nn: '', std: '', why: '' });
  const whyRef = useRef<HTMLInputElement>(null);
  // 서버 표준 판정(속성 행만) — 미준수 · 비대상 거르기와 ‘상태’ 열. 판정 목록이 아직 없으면(worker가 만드는 중) 이름 즉시 판정(50개씩)으로 —
  // 문서에 표준 표시(s)가 없는 속성만 이름으로 판정한다(표시가 있으면 그 표시가 먼저)
  const unmarked = useMemo(() => [...new Set(items.entities.filter((e) => !e.ref).flatMap((e) => e.attrs.filter((a) => !a.s).map((a) => a.name)))].sort(), [items]);
  const canJudge = !!p.areaId && typeof p.ver === 'number';
  // 시작한 판정 조회 수(JudgeData.no) · 이 탭 편집 수(origin LOCAL · 되돌리기/다시 실행 = UndoManager — 내 편집과 다른 편집자 변경을 가른다).
  // 편집은 transactAtomic이 applyUpdate로 넣어 Yjs tr.local이 거짓이므로 origin으로 본다(edits.ts 46 · 289)
  const fetchNo = useRef(0);
  const localNo = useRef(0);
  useEffect(() => {
    const on = (tr: Transaction) => {
      if (isMine(tr.origin)) localNo.current += 1;
    };
    p.doc.on('afterTransaction', on);
    return () => p.doc.off('afterTransaction', on);
  }, [p.doc]);
  // 판정을 기다리는 행이 있으면(기다림 열쇠) 판정 worker가 따라올 때까지 3초마다 다시 조회 — 같은 열쇠로 최대 5번(F-769), 다음 편집 · 포커스 때 다시
  const [poll, setPoll] = useState<Poll | null>(null);
  // 마지막으로 받은 목록 판정 · 지금 기다림 열쇠 — 기다리는 중 빈 목록 · 조회 실패가 와도 판정 · 기다림을 잃지 않게(TPG6F26-04)
  const lastList = useRef<JudgeQ | null>(null);
  const waitRef = useRef('');
  /** 끝난 목록 조회 수(성공 · 실패 응답) */
  const done = useRef(0);
  const jq = useQuery<JudgeQ>({
    queryKey: ['std-align', 'grid', p.areaId ?? '', p.ver ?? 0, unmarked.join('|')],
    enabled: canJudge,
    staleTime: 10_000,
    refetchInterval: polling(poll) ? JUDGE_POLL_MS : false,
    queryFn: async ({ signal }) => {
      const no = (fetchNo.current += 1);
      const r = await listStdAll(p.api, p.areaId!, p.ver!, {}, signal);
      done.current += 1;
      const listed = r.ok ? r.data.items.filter((x) => x.kind === 'attr') : [];
      if (listed.length) {
        // 판정 기준 순번(head.basis.srcSeq) · 조회 번호 — 표를 연 뒤 표시가 바뀐 행은 이 판정이 그 변경을 반영해야 쓴다(TPG6F08-05 · R2-01)
        const byId = new Map(listed.map((x) => [x.itemId, x.s] as const));
        // 행 판정 입력 지문(T-P2-G6F26) — 있는 행은 지문이 지금 문서와 같을 때만 쓴다
        const sigs = new Map(listed.flatMap((x) => { const s = (x as { sig?: string }).sig; return s ? [[x.itemId, s] as const] : []; })); // 조각 StdAlignRow.sig(선택 칸 — standardize/port 손 타입에는 아직 없음)
        // 행의 엔터티(TPG6F26-02) — 같은 속성 id가 여러 엔터티에 있어도 서버 행은 그 엔터티 행에만 붙인다(scopeJudge)
        const ent = new Map(listed.map((x) => [x.itemId, x.entityId] as const));
        return (lastList.current = { byId, sigs, ent, src: r.ok ? (r.data.head.basis?.srcSeq ?? null) : null, no, byName: null });
      }
      // 조회 실패 · 기다리는 중 빈 목록(투영을 다시 짓는 중) — 앞 판정을 그대로 두어 기다림 · 시도 수를 잇는다(TPG6F26-04). 같은 값이라 조회 한 번 끝남으로만 센다
      if (lastList.current && (!r.ok || waitRef.current)) return lastList.current;
      const byName = new Map<string, string>();
      for (let i = 0; i < unmarked.length && i < JUDGE_NAMES_MAX * 40; i += JUDGE_NAMES_MAX) {
        const j = await judgeNames(p.api, p.areaId!, p.ver!, unmarked.slice(i, i + JUDGE_NAMES_MAX).map((name) => ({ name })), signal);
        if (!j.ok) break;
        for (const x of j.data.items) byName.set(x.name, JUDGE_TO_S[x.st] ?? x.st);
      }
      lastList.current = null;
      return { byId: null, sigs: null, ent: null, src: null, no, byName };
    },
  });
  // 표를 연 뒤 표준 표시가 바뀐 속성(내 편집 = ACK 순번 하한 · 다른 편집자 변경 = 본 뒤 시작한 조회) — 같은 입력이면 같은 결과
  const marksRef = useRef<StdMarks | null>(null);
  const save = p.save ?? NO_SAVE;
  const jd: JudgeData | null = jq.data?.byId ? { byId: jq.data.byId, src: jq.data.src, no: jq.data.no, ...(jq.data.sigs?.size ? { sigs: jq.data.sigs } : {}) } : null;
  // 지금 문서 행의 판정 입력 지문(서버 투영과 같은 함수 · 사본이면 본문 extra를 worker와 같은 우선순위로 — TPG6F26-03)
  const sigNow = useMemo(() => docSigs(items, snapshotExtraOf(p.doc)), [items, p.doc]);
  const stdMarks = useMemo(
    () => (marksRef.current = trackStd(marksRef.current, items, { save: { seq: save.seq, waiting: save.waiting }, jd, fetchNo: fetchNo.current, localNo: localNo.current })),
    // jd는 jq.data에서 나온다 · 편집 수(localNo)는 편집이 바꾼 items와 함께 읽는다
    [items, save.seq, save.waiting, jq.data],
  );
  // 기다림 열쇠 = 지문이 다른 행(sig 있는 행) + 수정 3 규칙으로 기다리는 행(sig 없는 행)
  const waitKey = jd ? [sigWait(jd, sigNow), waitSig(stdMarks)].filter(Boolean).join('#') : '';
  waitRef.current = waitKey;
  // 끝난 조회 수(성공 · 실패) — 기다림을 시작한 뒤 끝난 재조회만 센다(TPG6F26-05: 기다림을 만든 첫 응답은 세지 않는다)
  const pollFrom = useRef(0);
  useEffect(() => {
    // 열쇠가 바뀔 때만 — 상한을 다시 세고 곧바로 한 번 다시 조회
    pollFrom.current = done.current;
    setPoll((x) => pollNext(x, waitKey, 'focus'));
    if (waitKey && canJudge) void jq.refetch();
  }, [waitKey]);
  // 기다림 시작 뒤 조회 한 번 끝날 때마다 같은 열쇠의 횟수 +1(상한에 닿으면 refetchInterval이 멈춘다)
  useEffect(() => {
    if (done.current <= pollFrom.current) return;
    pollFrom.current = done.current;
    setPoll((x) => (x && x.key === waitKey ? pollNext(x, waitKey, 'fetched') : x));
  }, [jq.dataUpdatedAt, jq.errorUpdatedAt]);
  useEffect(() => {
    const on = () => {
      pollFrom.current = done.current;
      setPoll((x) => pollNext(x, waitKey, 'focus'));
      if (waitKey && canJudge) void jq.refetch();
    };
    window.addEventListener('focus', on);
    return () => window.removeEventListener('focus', on);
  }, [waitKey, canJudge]);
  const judge: StdOf | undefined = useMemo(() => {
    const d = jq.data;
    if (!d) return undefined;
    if (jd) return scopeJudge(freshJudge(jd, stdMarks, sigNow), items, d.ent ?? undefined);
    return nameJudge(items, d.byName ?? new Map());
  }, [jq.data, items, stdMarks, sigNow]);
  const [arm, setArm] = useState<string | null>(null);
  const [doms, setDoms] = useState<DictSearchItem[]>([]);
  const findRef = useRef<HTMLInputElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => findRef.current?.focus(), []);
  useEffect(() => {
    if (!canEdit) return;
    let live = true;
    void p.api
      .call('dictionarySearchItems', { query: { kind: 'domain', limit: 200 } })
      .then((r) => live && r.ok && setDoms(r.data.items))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [canEdit]);

  const { look } = usePrivacy();
  const all = useMemo(() => gridRows(items, { filter, find, layout, look, ...(judge ? { judge } : {}) }), [items, filter, find, layout, judge, look]);
  const total = useMemo(() => items.entities.reduce((n, e) => n + e.attrs.length, 0), [items]);
  const rows = all.slice(0, limit);
  const more = all.length - rows.length;
  const live = useMemo(() => new Set(items.entities.flatMap((e) => e.attrs.map((a) => a.id))), [items]);
  // 지운 속성은 선택에서 빠진다
  const selLive = [...sel].filter((id) => live.has(id));
  const vis = new Set(rows.map((r) => r.a.id));
  const selVis = selLive.filter((id) => vis.has(id));
  const selHid = selLive.length - selVis.length;
  const nameOf = useMemo(() => new Map(items.entities.flatMap((e) => e.attrs.map((a) => [a.id, `${e.name}.${a.name}`] as const))), [items]);
  const selNames = selLive.map((id) => nameOf.get(id)!);
  const hits = find ? rows.filter((r) => r.a.name.includes(find)).length : 0;
  const nVisSel = rows.filter((r) => sel.has(r.a.id)).length;

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = nVisSel > 0 && nVisSel < rows.length;
  });

  const refind = (v: string) => {
    setFind(v);
    setLimit(GRID_PAGE);
  };
  const setValue = (k: keyof BulkValues, v: string) => {
    setVals((o) => ({ ...o, [k]: v }));
    setArm(null);
  };
  const toggle = (id: string, on: boolean) => {
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
    setArm(null);
  };

  const replace = () => {
    if (!p.guard()) return;
    const plan = replacePlan(rows, find, rep);
    const n = ed.setAttrs(p.doc, plan.map((x) => ({ eid: x.eid, aid: x.aid, patch: { name: x.name, s: x.s } })));
    p.edited(`보이는 행 ${n}건에서 ‘${find}’ → ‘${rep}’로 바꿨습니다(숨긴 행은 그대로) — 표준 매칭을 다시 확인합니다`);
  };

  const apply = async (withHidden: boolean) => {
    if (withHidden && arm !== applySig(selLive, vals)) return setArm(applySig(selLive, vals));
    if (!p.guard()) return;
    const scope = withHidden ? selLive : selVis;
    setArm(null);
    if (!vals.dom && !vals.nn && !vals.std) return p.toast('바꿀 항목을 고르세요', 'info');
    if (vals.std === 'na' && !(vals.why ?? '').trim()) {
      p.toast(NA_WHY, 'danger');
      return whyRef.current?.focus();
    }
    // 도메인을 고르면 그 도메인의 타입 · 길이 · 소수점까지(도메인 상세)
    let dt: { type: string | null; len: number | null; scale: number | null } | null = null;
    if (vals.dom) {
      const d = doms.find((x) => x.name === vals.dom);
      const r = d ? await p.api.call('dictionaryGetItem', { path: { kind: 'domain', id: d.id } }).catch(() => null) : null;
      const f = r && r.ok ? r.data.domain : null;
      if (!f) return p.toast(`‘${vals.dom}’ 도메인을 읽지 못해 적용하지 않았습니다 — 다시 시도하세요`, 'danger');
      dt = { type: logicalOf(f.dataType), len: f.length, scale: f.scale };
      if (!p.guard()) return; // 기다리는 사이 잠겼거나 권한이 회수됐으면 쓰지 않는다
    }
    const plan = bulkPlan(scope, items, vals, dt);
    if ('error' in plan) return p.toast(plan.error, 'info');
    ed.setAttrs(p.doc, plan.targets);
    setSel((s) => new Set([...s].filter((id) => !scope.includes(id))));
    const names = plan.targets.map((t) => t.label);
    p.edited(`${names.length}개 속성에 일괄 적용했습니다(${names.slice(0, 3).join(', ')}${names.length > 3 ? ` 외 ${names.length - 3}개` : ''})${plan.skipRef ? ` · 참조 엔터티 속성 ${plan.skipRef}개는 제외` : ''}${vals.std === 'na' ? ' — 비대상은 준수율 계산에서 빠지고 사유가 남습니다' : ''}`);
  };

  const ph = layout === 'A' ? '찾기 (논리명 · 물리명)' : '찾기 (논리명)';
  return (
    <div
      id="grid"
      className="open"
      role="region"
      aria-label="속성 표 보기"
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.nativeEvent.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Escape') p.onClose();
      }}
    >
      <div className="gbar">
        <h2 className="u-fs-14 g-title" tabIndex={-1}>
          속성 표 보기
        </h2>
        <span className="caption muted" aria-live="polite" id="g-count">
          {gridCount(all.length, total, filter)}
          {more > 0 ? ` · ${rows.length}개 표시` : ''}
        </span>
        <span className="flex u-gap-8" role="group" aria-label="속성 거르기">
          {CHIPS.map(([k, l]) => {
            return (
              <button
                key={k}
                type="button"
                className={`chip${filter === k ? ' on' : ''}`}
                data-gf={k}
                aria-pressed={filter === k}
                onClick={() => {
                  setFilter(k);
                  setArm(null);
                  setLimit(GRID_PAGE);
                }}
              >
                {l}
              </button>
            );
          })}
        </span>
        <span className="grow" />
        <input
          ref={findRef}
          className="input u-w-150"
          id="g-find"
          placeholder={ph}
          aria-label={ph}
          defaultValue=""
          onInput={(ev) => {
            if ((ev.nativeEvent as InputEvent).isComposing) return;
            refind(ev.currentTarget.value);
          }}
          onCompositionEnd={(ev) => refind(ev.currentTarget.value)}
        />
        {canEdit &&
          (repOpen ? (
            <input className="input u-w-130" id="g-rep" placeholder="바꿀 말" aria-label="바꿀 말" value={rep} onChange={(ev) => setRep(ev.target.value)} autoFocus />
          ) : (
            <button type="button" className="btn sm ghost" id="g-rep-open" onClick={() => setRepOpen(true)}>
              바꾸기…
            </button>
          ))}
        <span className="caption muted g-hits" id="g-hits">
          {find ? `찾은 행 ${all.length}건${layout === 'A' && all.length !== all.filter((r) => r.a.name.includes(find)).length ? ` · 논리명 ${all.filter((r) => r.a.name.includes(find)).length}건` : ''}` : ''}
        </span>
        {canEdit && repOpen && (
          <button type="button" className="btn sm" id="g-replace" disabled={!(hits && rep)} onClick={replace}>
            보이는 행 논리명 바꾸기
          </button>
        )}
        <button type="button" className="btn sm ghost" id="g-close" onClick={p.onClose}>
          다이어그램으로 (Esc)
        </button>
      </div>
      {canEdit && selLive.length > 0 && (
        <div className="gbulk on">
          <span className="gscope has-tip" tabIndex={0} title={selNames.slice(0, 8).join(', ') + (selNames.length > 8 ? ` 외 ${selNames.length - 8}개` : '')} aria-label={`선택한 속성: ${selNames.join(', ')}`}>
            표시된 선택 <b>{selVis.length}</b>
            {selHid > 0 && (
              <>
                {' '}
                · 숨겨진 선택 <b>{selHid}</b>
              </>
            )}
          </span>
          <span className="caption muted">도메인</span>
          <select className="input u-w-130" id="g-dom" aria-label="도메인" value={vals.dom} onChange={(ev) => setValue('dom', ev.target.value)}>
            <option value="">유지</option>
            {doms.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <span className="caption muted">필수</span>
          <select className="input" id="g-nn" aria-label="필수" value={vals.nn} onChange={(ev) => setValue('nn', ev.target.value)}>
            <option value="">유지</option>
            <option value="1">예</option>
            <option value="0">아니오</option>
          </select>
          <span className="caption muted">표준</span>
          <select
            className="input"
            id="g-std"
            aria-label="표준"
            value={vals.std ?? ''}
            onChange={(ev) => {
              setValue('std', ev.target.value);
              if (ev.target.value === 'na') requestAnimationFrame(() => whyRef.current?.focus());
            }}
          >
            <option value="">유지</option>
            <option value="in">대상</option>
            <option value="na">비대상</option>
          </select>
          <input ref={whyRef} className="input" id="g-why" placeholder="비대상 사유 *" aria-label="비대상 사유" value={vals.why ?? ''} hidden={vals.std !== 'na'} onChange={(ev) => setValue('why', ev.target.value)} />
          <span className="grow" />
          <button
            type="button"
            className="btn sm"
            id="g-clear"
            onClick={() => {
              setSel(new Set());
              setArm(null);
            }}
          >
            선택 해제
          </button>
          {selHid > 0 && (
            <button type="button" className="btn sm" id="g-apply-all" onClick={() => void apply(true)}>
              {arm === applySig(selLive, vals) ? `한 번 더 눌러 숨겨진 ${selHid}개 포함 적용` : `숨겨진 ${selHid}개 포함…`}
            </button>
          )}
          <button type="button" className="btn sm primary" id="g-apply" disabled={!selVis.length} onClick={() => void apply(false)}>
            표시된 {selVis.length}개 적용
          </button>
        </div>
      )}
      <div className="gbody">
        <table className="tbl">
          <thead>
            <tr>
              <th className="u-w-32">
                {canEdit && (
                  <input
                    ref={allRef}
                    type="checkbox"
                    id="g-all"
                    aria-label="보이는 행 모두 선택"
                    checked={rows.length > 0 && nVisSel === rows.length}
                    onChange={(ev) => {
                      const on = ev.target.checked;
                      setSel((s) => {
                        const n = new Set(s);
                        rows.forEach((r) => (on ? n.add(r.a.id) : n.delete(r.a.id)));
                        return n;
                      });
                      setArm(null);
                    }}
                  />
                )}
              </th>
              <th>상태</th>
              <th>엔터티</th>
              <th>속성명</th>
              <th>물리명</th>
              <th>타입</th>
              <th>길이</th>
              <th>소수점</th>
              <th>필수</th>
              <th>보안</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.e.id}/${r.a.id}`} data-a={r.a.id}>
                <td>{canEdit && <input type="checkbox" data-k={r.a.id} aria-label={`${r.e.name}.${r.a.name} 선택`} checked={sel.has(r.a.id)} onChange={(ev) => toggle(r.a.id, ev.target.checked)} />}</td>
                <td>
                  {(() => {
                    const s = stdOf(r.a, judge, r.e.id);
                    return s ? (
                      <span className={`dot-i s-${s}`} title={ST_NAME[s] ?? s}>
                        <span className="sr-only">{ST_NAME[s] ?? s}</span>
                      </span>
                    ) : (
                      <span className="faint">—</span>
                    );
                  })()}
                </td>
                <td>
                  {r.e.name}
                  {r.e.ref && <span className="muted"> · 참조</span>}
                </td>
                <td>
                  {r.a.pk && <span className="kc">PK</span>}
                  <Hl text={r.a.name} q={find} />
                  {r.fk && <span className="faint"> (FK)</span>}
                </td>
                <td className="mono">{layout === 'A' && find ? <Hl text={r.a.phys} q={find.toUpperCase()} /> : r.a.phys}</td>
                <td className="mono">{r.a.type ?? ''}</td>
                <td className="mono">{r.a.len ?? ''}</td>
                <td className="mono">{r.a.scale ?? ''}</td>
                <td>{r.a.nn || r.a.pk ? '예' : <span className="faint">아니오</span>}</td>
                <td>{(() => {
                  const s = privacyOf(r.a, look);
                  return hasPrivacy(s) && <span className="badge b-danger" title={lockLabel(s)}>{[s.security.kind === 'none' ? '' : kindText(s), s.security.enc === 'none' ? '' : `암호화 ${encText(s)}`].filter(Boolean).join(' · ')}</span>;
                })()}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="none">
                <td colSpan={10} className="caption muted">
                  조건에 맞는 속성이 없습니다.{' '}
                  <button
                    type="button"
                    className="linkbtn"
                    data-gf="all"
                    onClick={() => {
                      setFilter('all');
                      setLimit(GRID_PAGE);
                      if (findRef.current) findRef.current.value = '';
                      refind('');
                    }}
                  >
                    거르기 해제
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {more > 0 && (
          <div className="g-more">
            <button
              ref={moreRef}
              type="button"
              className="btn sm"
              id="g-more"
              onClick={() => {
                setLimit((l) => l + GRID_PAGE);
                requestAnimationFrame(() => moreRef.current?.focus());
              }}
            >
              다음 {Math.min(GRID_PAGE, more)}개 보기
            </button>
            <span className="caption muted">남은 {more}개 · 찾기나 거르기로 좁히면 빠릅니다</span>
          </div>
        )}
      </div>
    </div>
  );
}
