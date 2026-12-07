/**
 * 바구니 · 신청 패널(PN-12 — 목업 dictionary.html 104줄 ~ #pn-request): 새 항목 폼(단어 · 도메인 · 용어 · 엔터티 용어) · 변경 폼 ·
 * 바구니 목록 · 신청 사유 · 결재선 · [n건 신청하기](approvalsCreate) · 초안. 코드 · 코드값 폼은 P3.
 * - 바구니는 사용자별 브라우저 저장(basketStore) — 다른 화면 · 탭에서 담은 것도 모인다
 * - 규칙 검사는 포트(check.ts — D-036). 제출 실패는 submitFailure로 항목별 표시
 * - Idempotency-Key(F-318): 결과가 불명확한 재시도는 같은 키 · 같은 본문(바구니 ID가 본문에 있어 같은 바구니 = 같은 본문)
 */
import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { useNavigate, useLocation } from 'react-router';
import type { DictItemDetail } from '@neodb/api-client';
import { DICT_KIND_NAME } from '@neodb/domain';
import { useApi } from '../../../context';
import { useIdempotency } from '../../../lib/idempotency';
import { authRedirect } from '../../../session/authRedirect';
import { exitState } from '../../../session/sessionExit';
import { safeReturnTo } from '../../../session/returnTo';
import { Icon } from '../../../shell/icons';
import { Reason } from '../../../shell/Reason';
import { useToast } from '../../../shell/Toast';
import { eulReul } from '../fail';
import { addRows, basketBlock, EMPTY_BASKET, newRowKey, OP_LABEL, orderRows, removeRow, type Basket, type BasketRow } from './basket';
import { basketSnapshot, updateBasketNow, useBasket } from './basketStore';
import { chgFields, chgOf, opRow, SEC_OPTIONS, valuesOfRow } from './change';
import { blocking, CHECK_READ_FAIL, checkBody, checkSig, DEFAULT_CHECK, problemsByKey, readCheckResult, warnings, type CheckProblem, type DictCheckPort } from './check';
import { addDraft, readDrafts, removeDraft, writeDrafts, type Draft } from './drafts';
import type { RedoBanner } from './redo';
import { domainName, domainRow, domGuess, DOMAIN_TYPES, entityRow, termRow, TERM_DOMAINS, wordRow, type FormResult } from './forms';
import { basketRequest, bodySig, checkReason, FORBIDDEN_TEXT, requestSig, submitFailure, type SubmitSnap } from './submit';

export type FormKind = 'word' | 'domain' | 'term' | 'entity-term';
export const FORM_KINDS: ReadonlyArray<[FormKind, string]> = [
  ['word', '단어'],
  ['domain', '도메인'],
  ['term', '용어'],
  ['entity-term', '엔터티 용어'],
];
/** 주소 ?req=<종류> — screen-manifest(dictionary ?req=domain 등) */
export const REQ_PARAM: Readonly<Record<string, FormKind>> = { word: 'word', domain: 'domain', term: 'term', entity: 'entity-term', 'entity-term': 'entity-term' };

/** 패널을 여는 사람이 정하는 것 — 어떤 폼, 변경 대상, 복사해서 신규 값. nonce가 바뀌면 다시 적용 */
export interface PanelOpen {
  kind: FormKind;
  chg?: DictItemDetail;
  copy?: DictItemDetail;
  /** 검색어로 용어 신청 시작(목업 req-q) */
  name?: string;
  /** ?redo= 다시 신청 띠(목업 dictionary.html 832줄) */
  redo?: RedoBanner;
  nonce: number;
}

const selAll = (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => e.currentTarget.select();

/** 흐린 버튼 — 지금만 못 함(R-17): aria-disabled + 이유(title · 낭독) */
export function DimButton(props: { id?: string; className: string; reason: string | null; onClick: () => void; children: ReactNode; label?: string }) {
  const rid = `${useId()}-why`;
  const dim = !!props.reason;
  return (
    <>
      <button
        type="button"
        id={props.id}
        className={dim ? `${props.className} dim` : props.className}
        aria-disabled={dim || undefined}
        aria-describedby={dim ? rid : undefined}
        aria-label={props.label}
        title={props.reason ?? undefined}
        onClick={dim ? undefined : props.onClick}
      >
        {props.children}
      </button>
      {dim ? <Reason id={rid} text={props.reason!} /> : null}
    </>
  );
}

const W0 = { name: '', abbr: '', eng: '', fmt: 'N', syn: '', forbid: '', desc: '' };
const D0 = { group: '', cls: '', type: 'C', len: '3', scale: '', allow: '', sec: '없음', desc: '' };
const T0 = { name: '', abbr: '', dom: '', desc: '' };
const E0 = { name: '', abbr: '', desc: '' };

export function RequestPanel(props: { uid: string; open: PanelOpen; onClose: () => void; check?: DictCheckPort }) {
  const api = useApi();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const check = props.check ?? DEFAULT_CHECK;
  const [b, , update] = useBasket(props.uid);
  const [kind, setKind] = useState<FormKind>(props.open.kind);
  const [chg, setChg] = useState<DictItemDetail | null>(props.open.chg ?? null);
  const [cv, setCv] = useState<Record<string, string>>({});
  const [w, setW] = useState(W0);
  const [dm, setDm] = useState(D0);
  const [tm, setTm] = useState(T0);
  const [en, setEn] = useState(E0);
  const [err, setErr] = useState<{ field: string; text: string } | null>(null);
  /** 담기 때 단어 폼 오류가 생긴 그때의 폼 값 — 값을 고치면 그 필수 입력 오류는 지난 것(F-382) */
  const [errW, setErrW] = useState<typeof w | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [drOpen, setDrOpen] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>(() => readDrafts(localStorage, props.uid));
  const [whyErr, setWhyErr] = useState('');
  const idem = useIdempotency();
  const bodyRef = useRef<HTMLDivElement>(null);

  // 여는 쪽이 바꾼 것(폼 종류 · 변경 대상 · 복사 값) 적용 — 복사는 이름 칸을 골라 둔다(DG-R05 · 목업 copyNew)
  const { nonce } = props.open;
  useEffect(() => {
    const o = props.open;
    setKind(o.kind);
    setChg(o.chg ?? null);
    // 이미 담긴 같은 항목의 변경 행이 있으면 그 값으로(TP2204-06)
    setCv(o.chg ? valuesOfRow(basketSnapshot(props.uid).items.find((x) => x.id === o.chg!.id && x.op === 'change')) : {});
    setErr(null);
    // 여는 쪽이 초안을 보관했을 수 있다(?redo= 자동 보관)
    setDrafts(readDrafts(localStorage, props.uid));
    const c = o.copy;
    if (c) {
      if (o.kind === 'word') setW({ ...W0, name: c.name, abbr: c.abbr, eng: c.eng });
      if (o.kind === 'term') setTm({ ...T0, name: c.name, abbr: c.abbr, dom: c.relations.domain?.name ?? domGuess(c.name), desc: c.description });
      if (o.kind === 'entity-term') setEn({ ...E0, name: c.name, abbr: c.abbr, desc: c.description });
      if (o.kind === 'domain' && c.domain) setDm({ ...D0, group: c.domain.group ?? '', cls: c.domain.domainClass ?? '', type: 'C', len: String(c.domain.length ?? ''), scale: c.domain.scale == null ? '' : String(c.domain.scale), allow: c.domain.allowed, desc: c.description });
      toast(`‘${c.name}’ 값으로 새 신청을 시작합니다 — 이름을 바꾸고 [바구니에 담기]를 누르세요`, 'info');
    } else if (o.name) setTm({ ...T0, name: o.name, dom: domGuess(o.name) });
    setTimeout(() => {
      const f = bodyRef.current?.querySelector<HTMLInputElement>('.rq-form:not([hidden]) input:not([readonly])');
      if (f) {
        f.focus();
        if (c) f.select();
      }
    }, 0);
  }, [nonce]);

  // 이탈 방지(DX-15) — 폼에 쓰고 담지 않은 채 떠나면 브라우저가 묻는다
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const rows = useMemo(() => orderRows(b.items), [b.items]);
  /** 바구니 고침은 모두 지금 저장된 바구니 위에(TP2204-01) */
  const upd = (fn: (cur: Basket) => Basket) => {
    update(fn);
    setMarks({});
  };
  /** 401 — 공통 세션 종료 흐름(표지 + 로그인, SessionGate와 같은 갈래) */
  const goLogin = (status: number, error: { code: string; message: string }) => {
    const to = authRedirect(status, error, safeReturnTo(loc.pathname + loc.search));
    void nav(to ? to.to : '/login', { replace: true, state: exitState((to?.state as object | null) ?? null) });
  };

  /**
   * 서버 미리 검사(dictionaryCheckItems) — probs = 항목 키별 문제. 401 · 403은 일시 장애가 아니다(TP2204-04): auth · forbidden으로 돌려 막는다.
   * 일시 장애(네트워크 · 5xx · 501 껍데기 — 아래 목록)만 null — 화면 결과로 진행하고 신청 때 서버 재검사에 맡긴다.
   * 그 밖의 상태(400 · 409 · 422 …)는 막고 응답 문구를 보인다(R1-03). 2xx인데 결과 꼴이 아니면 막고 다시 시도 안내(R2-03).
   */
  type ServerAnswer = { probs: Record<string, CheckProblem[]> } | { stop: 'auth'; status: number; error: { code: string; message: string } } | { stop: 'forbidden' } | { stop: 'error'; text: string } | null;
  const serverCheck = async (list: readonly BasketRow[]): Promise<ServerAnswer> => {
    if (!list.length) return { probs: {} };
    const r = await api.call('dictionaryCheckItems', { body: checkBody(list) });
    if (r.ok) {
      const res = readCheckResult(r.data);
      return res ? { probs: problemsByKey(res) } : { stop: 'error', text: CHECK_READ_FAIL };
    }
    if (r.status === 401) return { stop: 'auth', status: r.status, error: r.error };
    if (r.status === 403) return r.error.code === 'SESSION_PASSWORD_CHANGE_REQUIRED' ? { stop: 'auth', status: r.status, error: r.error } : { stop: 'forbidden' };
    if (r.status === 0 || r.status >= 500) return null; // 네트워크 · 5xx(501 포함)만 일시 장애
    return { stop: 'error', text: r.error.message || '미리 검사를 하지 못했습니다' };
  };
  /** 막는 답이면 처리하고 true */
  const stopped = (a: ServerAnswer): boolean => {
    if (!a || !('stop' in a)) return false;
    if (a.stop === 'auth') goLogin(a.status, a.error);
    else if (a.stop === 'forbidden') toast(FORBIDDEN_TEXT, 'danger');
    else toast(a.text, 'danger');
    return true;
  };
  const add = async (r: FormResult, reset: () => void) => {
    if ('error' in r) {
      setErr({ field: r.field, text: r.error });
      setErrW(w);
      toast(r.error, 'danger');
      document.getElementById(r.field)?.focus();
      return;
    }
    const probs = check.check(r.row, b.items).filter((p) => p.lvl === 'block');
    if (probs.length) {
      setErr({ field: '', text: probs[0]!.msg });
      toast(probs[0]!.msg, 'danger');
      return;
    }
    // 담을 때 서버 검사(사전 · 열린 신청까지) — 답하지 못하면 담고 신청 때 서버 재검사에 맡긴다
    const row = r.row;
    const sv = await serverCheck([...b.items, row]);
    if (stopped(sv)) return;
    const sb = blocking(sv && 'probs' in sv ? (sv.probs[row.key] ?? []) : []);
    if (sb.length) {
      setErr({ field: '', text: sb[0]!.msg });
      toast(sb[0]!.msg, 'danger');
      return;
    }
    // 응답 시점의 바구니에 이 행만 더한다 — 기다리는 사이 다른 탭 · 화면이 담고 뺀 것은 그대로(TP2204-01)
    let skipped = 0;
    upd((cur) => {
      const res = addRows({ ...cur, id: cur.id ?? newRowKey() }, [row]);
      skipped = res.skipped;
      return res.basket;
    });
    if (skipped) {
      toast(`‘${row.name}’${row.name ? '은(는)' : ''} 이미 바구니에 있습니다`, 'info');
      return;
    }
    setErr(null);
    setDirty(false);
    reset();
    toast(`‘${row.name}’${eulReul(row.name)} 바구니에 담았습니다`, 'success');
    setTimeout(() => bodyRef.current?.querySelector<HTMLInputElement>('.rq-form:not([hidden]) input:not([readonly])')?.focus(), 0);
  };

  const analysis = kind === 'term' && tm.name.trim() ? check.analyze(tm.name.trim(), 'term', b.items) : null;
  const enAnalysis = kind === 'entity-term' && en.name.trim() ? check.analyze(en.name.trim(), 'entity-term', b.items) : null;
  // 단어 폼 칸 오류는 그때 값 그대로일 때만(F-382 — 고치면 사라진다)
  const wdErr = err && err.field.startsWith('wd-') && errW === w ? err : null;
  const inv = (id: string) => ((id.startsWith('wd-') ? wdErr : err)?.field === id ? true : undefined);
  // 입력하는 동안 칸 규칙(rules — 검수 기준)을 폼 아래에 바로(TP2204-10 · BH-dictionary-137). 담기 때의 판정과 같은 포트
  const wordLive = useMemo(() => {
    const name = w.name.trim();
    const abbr = w.abbr.trim();
    if (!name && !abbr) return [] as CheckProblem[];
    return check.check({ key: '_live', kind: 'word', op: 'add', name: name || '_', abbr, vals: { eng: w.eng.trim(), desc: w.desc.trim() } }, b.items).filter((p) => p.f !== 'name' || !!name);
  }, [w, b.items, check]);

  // 변경 폼
  const fields = chg ? chgFields(chg) : [];
  const changed = chg ? chgOf(fields, cv) : {};
  const nChanged = Object.keys(changed).length;
  const chgOk = () => {
    if (!chg) return;
    if (!nChanged) {
      toast('바뀐 칸이 없습니다', 'info');
      return;
    }
    const other = b.items.find((x) => x.id === chg.id && x.op !== 'change');
    if (other) {
      toast(`‘${chg.name}’은(는) 이미 바구니에 ${OP_LABEL[other.op]}(으)로 있습니다 — 먼저 빼세요`, 'info');
      return;
    }
    const nrow = opRow({ ...chg, domainName: chg.relations.domain?.name ?? null }, 'change', changed);
    upd((now) => {
      const cur = now.items.find((x) => x.id === chg.id && x.op === 'change');
      const items = cur ? now.items.map((x) => (x === cur ? { ...x, chg: changed } : x)) : [...now.items, nrow];
      return { ...now, id: now.id ?? newRowKey(), items };
    });
    toast(`‘${chg.name}’ 변경 — 칸 ${nChanged}개를 바구니에 반영했습니다`, 'success');
    setChg(null);
    setDirty(false);
  };

  // 바구니 줄 작업
  const editRow = async (r: BasketRow) => {
    if (r.op === 'change' && r.id) {
      // 변경 행 [고치기] — 항목 상세를 읽어 변경 폼을 앞서 담은 값으로 연다(TP2204-06 · BH-dictionary-180)
      const d = await api.call('dictionaryGetItem', { path: { kind: r.kind, id: r.id } });
      if (!d.ok) {
        if (d.status === 401) goLogin(d.status, d.error);
        else toast(`‘${r.name}’을(를) 불러오지 못했습니다 — 다시 시도하세요`, 'danger');
        return;
      }
      setChg(d.data);
      setCv(valuesOfRow(r));
      return;
    }
    if (r.op !== 'add') return;
    upd((cur) => removeRow(cur, r.key));
    const k = r.kind as FormKind;
    setKind(k);
    setChg(null);
    const v = r.vals ?? {};
    if (k === 'word') setW({ name: r.name, abbr: r.abbr ?? '', eng: v.eng ?? '', fmt: v.fmt ?? 'N', syn: v.syn ?? '', forbid: v.forbid ?? '', desc: v.desc ?? '' });
    if (k === 'term') setTm({ name: r.name, abbr: r.abbr ?? '', dom: r.dom ?? '', desc: v.desc ?? '' });
    if (k === 'entity-term') setEn({ name: r.name, abbr: r.abbr ?? '', desc: v.desc ?? '' });
    if (k === 'domain') setDm({ group: v.group ?? '', cls: v.cls ?? '', type: v.dataType ?? 'C', len: v.len ?? '', scale: v.scale ?? '', allow: v.allow ?? '', sec: v.sec || '없음', desc: v.desc ?? '' });
    setDirty(true);
    toast(`‘${r.name}’${eulReul(r.name)} 폼으로 불러왔습니다 — 고친 뒤 [바구니에 담기]`, 'info');
  };
  const setWhy = (key: string, why: string) => update((cur) => ({ ...cur, items: cur.items.map((x) => (x.key === key ? { ...x, why } : x)) }));

  // 항목 검사(rules checkItem — check.ts 포트). 약어 중복 사유가 있으면 ‘비슷한 약어’ 경고는 답한 것으로 본다(목업 B3)
  const local = useMemo(() => Object.fromEntries(rows.map((r) => [r.key, check.check(r, rows)])) as Record<string, CheckProblem[]>, [rows, check]);
  // 서버 결과(같은 바구니 서명일 때만)가 있으면 그것이 기준, 없으면 화면 결과(즉시 표시)
  const sig = useMemo(() => checkSig(rows), [rows]);
  const [server, setServer] = useState<{ sig: string; probs: Record<string, CheckProblem[]> } | null>(null);
  const probs = server && server.sig === sig ? server.probs : local;
  useEffect(() => {
    if (!rows.length) return;
    let live = true;
    // 입력이 멈춘 뒤(사유 · 바구니 줄 고침) 한 번
    const t = setTimeout(() => {
      void serverCheck(rows).then((p) => {
        if (!live || !p) return;
        if ('probs' in p) setServer({ sig, probs: p.probs });
        // 401 · 403은 누르기를 기다리지 않고 같은 처리(R1-03) — 그 밖의 상태는 누를 때 막는다
        else if (p.stop !== 'error') stopped(p);
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint 규칙 없음 — rows는 sig로 대신 본다
  }, [sig]);
  const isDupWarn = (p: CheckProblem) => p.lvl === 'warn' && p.f === 'abbr' && /비슷한 약어/.test(p.msg);
  const needDup = rows.some((r) => (probs[r.key] ?? []).some(isDupWarn));
  const [warn, setWarn] = useState<{ kind: 'block' | 'warn'; lines: Array<readonly [string, string[]]> } | null>(null);
  const warnShown = useRef('');
  // 초기화 기준 = 바구니 행 내용 서명(requestSig와 같은 직렬화, 바구니 ID · 신청 사유 제외 — 행 사유는 행에 들어 있다).
  // 첫 누름이 바구니 ID만 저장하며 바구니를 다시 읽어 items 참조가 바뀌어도 같은 누름이 세운 경고 · 확인 상태를 지우지 않는다(R4-01 · BH-dictionary-195)
  const rowsSig = useMemo(() => requestSig({ items: b.items, reason: '', dupWhy: '' }), [b.items]);
  useEffect(() => {
    setWarn(null);
    warnShown.current = '';
  }, [rowsSig]);

  // 신청
  const block = basketBlock(rows) ?? checkReason(b.reason) ?? (needDup && !b.dupWhy.trim() ? '신청 사유·중복 사유를 입력해야 올릴 수 있습니다' : null);
  const submitting = useRef(false);
  const submit = async () => {
    // 잠금(TP2204-02) — 검사 · 신청을 기다리는 동안 두 번째 누름은 무시한다(버튼도 비활성)
    if (busy || submitting.current) return;
    if (block) {
      toast(block, 'danger');
      if (checkReason(b.reason)) {
        setWhyErr(checkReason(b.reason)!);
        document.getElementById('rq-why')?.focus();
      }
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      await submitLocked();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const submitLocked = async () => {
    const startSig = sig;
    // 바구니 ID는 첫 제출 때 정해 바로 저장한다 — 서명 · 보낼 본문이 같은 ID를 싣는다(R3-01)
    const start: SubmitSnap = b.id ? b : { ...b, id: updateBasketNow(props.uid, (cur) => (cur.id ? cur : { ...cur, id: newRowKey() })).id };
    // 제출 서명 = 이 누름이 올릴 본문 그대로(바구니 ID 포함, R2-02 · R3-01) — 대기마다 최신 바구니로 같은 함수를 다시 계산해 비교한다
    const startReq = requestSig(start);
    // 제출 검사 = 결재 재검사와 같은 규칙: 막는 문제는 올릴 수 없고, 경고는 한 번 더 누르면 올린다(목업 rq-go 686 ~ 700줄)
    // 제출 전 서버 결과가 기준 — 지금 바구니의 결과가 없으면 새로 묻고, 일시 장애면 화면 결과로(신청 때 서버가 다시 막음)
    let P = server && server.sig === startSig ? server.probs : null;
    if (!P) {
      const a = await serverCheck(rows);
      if (stopped(a)) return;
      if (a && 'probs' in a) {
        P = a.probs;
        setServer({ sig: startSig, probs: a.probs });
      }
    }
    // 응답 뒤 최신 바구니로 다시 본다 — 그사이 바구니가 바뀌었으면 이번 누름은 올리지 않는다(TP2204-02)
    const latest = basketSnapshot(props.uid);
    const lrows = orderRows(latest.items);
    if (requestSig(latest) !== startReq) {
      toast('바구니가 바뀌었습니다 — 확인하고 다시 누르세요', 'info');
      return;
    }
    const probsNow = P ?? local;
    const needDupNow = lrows.some((r) => (probsNow[r.key] ?? []).some(isDupWarn));
    const blockNow = basketBlock(lrows) ?? checkReason(latest.reason) ?? (needDupNow && !latest.dupWhy.trim() ? '신청 사유·중복 사유를 입력해야 올릴 수 있습니다' : null);
    if (blockNow) {
      toast(blockNow, 'danger');
      return;
    }
    const bad = lrows.map((r) => [r.name, blocking(probsNow[r.key] ?? []).map((x) => x.msg)] as const).filter(([, m]) => m.length);
    if (bad.length) {
      warnShown.current = '';
      setWarn({ kind: 'block', lines: bad });
      return;
    }
    const ws = lrows
      .filter((r) => r.op === 'add')
      .map((r) => [r.name, warnings(probsNow[r.key] ?? []).filter((x) => !(latest.dupWhy.trim() && isDupWarn(x))).map((x) => x.msg)] as const)
      .filter(([, m]) => m.length);
    const wsig = JSON.stringify(ws);
    // 경고 확인은 그 경고를 보여 준 뒤의 새 누름만(BH-dictionary-187 · TP2204-02)
    if (ws.length && warnShown.current !== wsig) {
      warnShown.current = wsig;
      setWarn({ kind: 'warn', lines: ws });
      return;
    }
    // BH-dictionary-012: 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 처리하지 않는다
    const who = await api.call('authGetMe', {});
    if (who.ok && who.data.id !== props.uid) {
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger');
      return;
    }
    // 모든 대기가 끝난 뒤 본문을 만들기 직전에 최신 바구니로 다시 비교 — 바뀌었으면 올리지 않고 새 누름을 기다린다(R1-02 · BH-dictionary-195)
    // 보낼 본문 = 최신 바구니로 만든 본문 그대로, 그 직렬화가 누를 때 바구니로 같은 dupKeys로 만든 본문과 같아야 올린다
    const dupKeys = new Set(lrows.filter((r) => (probsNow[r.key] ?? []).some(isDupWarn)).map((r) => r.key));
    const body = basketRequest(basketSnapshot(props.uid), dupKeys);
    if (!body.basket || bodySig(body) !== requestSig(start, dupKeys)) {
      toast('바구니가 바뀌었습니다 — 확인하고 다시 누르세요', 'info');
      return;
    }
    const r = await api.call('approvalsCreate', { body, headers: { 'Idempotency-Key': idem.key(JSON.stringify(body)) } });
    idem.settle(r);
    if (r.ok) {
      // 최신 바구니에서 실제로 올린 행 키만 뺀다 — 기다리는 사이 담은 행 · 고친 사유 칸은 남는다(TP2204-01 · R1-01)
      const sent = new Set(body.items.map((x) => x.key));
      upd((cur) => {
        const left = cur.items.filter((x) => !sent.has(x.key));
        return left.length ? { ...EMPTY_BASKET, items: left, reason: cur.reason, dupWhy: cur.dupWhy } : { ...EMPTY_BASKET };
      });
      setDirty(false);
      void nav(`/approvals?new=1&doc=${encodeURIComponent(r.data.id)}`);
      return;
    }
    const f = submitFailure(r.status, r.error, lrows);
    if (f.auth) {
      goLogin(r.status, r.error);
      return;
    }
    setMarks(f.marks);
    toast(f.text, 'danger');
    if (f.field === 'why') {
      setWhyErr(f.text);
      document.getElementById('rq-why')?.focus();
    }
  };

  // 초안(MD-18)
  const drSave = () => {
    if (!b.items.length) {
      toast('바구니가 비어 있습니다', 'info');
      return;
    }
    const L = addDraft(drafts, '', b, new Date(), newRowKey());
    writeDrafts(localStorage, props.uid, L);
    setDrafts(L);
    upd(() => ({ ...EMPTY_BASKET }));
    toast(`초안 ‘${L[0]!.name}’(으)로 보관했습니다 — 바구니를 비웠습니다`, 'success');
  };
  const drLoad = (d: Draft, merge: boolean) => {
    upd((cur) => (merge ? addRows(cur, d.items).basket : { ...EMPTY_BASKET, items: d.items, reason: d.reason }));
    setDrOpen(false);
    toast(merge ? `초안 ‘${d.name}’을(를) 바구니에 합쳤습니다` : `초안 ‘${d.name}’을(를) 불러왔습니다`, 'success');
  };
  const drDel = (d: Draft) => {
    const L = removeDraft(drafts, d.id);
    writeDrafts(localStorage, props.uid, L);
    setDrafts(L);
  };

  const showForm = (k: FormKind) => !chg && kind === k;
  const dmName = domainName(dm);
  const onForm = () => setDirty(true);

  return (
    <aside className="rpanel wide open" id="pn-request" aria-label="바구니 · 신청하기">
      <div className="rp-head">
        <div className="t">
          <h2>바구니 · 신청하기</h2>
          <button className="iconbtn close u-w-28 u-h-28" type="button" aria-label="바구니 닫기 — 담은 항목은 그대로" title="바구니 닫기 — 담은 항목은 그대로" onClick={props.onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="u-mt-4 u-flex u-gap-8 u-ai-c">
          <span className="caption muted" id="bk-saved">
            {rows.length ? `자동 저장됨 · ${b.at ? new Date(b.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : ''} · 다른 화면에서 담은 항목도 여기 모입니다` : '바구니가 비어 있습니다'}
          </span>
          <span className="grow" />
          <button className="btn ghost sm" type="button" id="dr-save" onClick={drSave}>
            초안으로 보관
          </button>
          <span className="u-rel">
            <button className="btn ghost sm" type="button" id="dr-open" aria-haspopup="true" aria-expanded={drOpen} onClick={() => setDrOpen((x) => !x)}>
              초안 <span className="num" id="dr-n">{drafts.length || ''}</span>
            </button>
            <div className={drOpen ? 'menu open' : 'menu'} id="dr-menu" role="menu" hidden={!drOpen}>
              {drafts.map((d) => (
                <div className="mi u-col u-ai-c" role="menuitem" key={d.id}>
                  <div className="u-w-full">
                    <b>{d.name}</b>
                    <div className="caption muted">
                      {d.items.length}건 · {d.at.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  <div className="flex u-w-full u-gap-4 u-mb-8">
                    <button className="btn sm" type="button" onClick={() => drLoad(d, false)}>
                      불러오기
                    </button>
                    <button className="btn sm" type="button" onClick={() => drLoad(d, true)}>
                      바구니에 합치기
                    </button>
                    <span className="grow" />
                    <button className="btn sm ghost" type="button" aria-label={`${d.name} 지우기`} onClick={() => drDel(d)}>
                      지우기
                    </button>
                  </div>
                </div>
              ))}
              <div className="caption muted u-p-8">{drafts.length ? '이 브라우저에 계정별로 저장됩니다' : '보관한 초안이 없습니다'}</div>
            </div>
          </span>
        </div>
        <div className="u-mt-8 u-flex u-gap-8 rq-kinds" role="group" aria-label="새 항목 종류">
          {FORM_KINDS.map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={!chg && kind === k ? 'chip on' : 'chip'}
              aria-pressed={!chg && kind === k}
              data-rq={k === 'entity-term' ? 'entity' : k}
              onClick={() => {
                setKind(k);
                setChg(null);
                setErr(null);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="rp-body" ref={bodyRef}>
        {props.open.redo ? (
          <div className="banner warning u-mb-12" id="rq-redo">
            <Icon name="warn" size={14} />
            <div>
              <b>{props.open.redo.id} 보완해서 다시 신청</b> — {props.open.redo.stepName}
              {props.open.redo.why ? ` · 의견: ${props.open.redo.why}` : ''}. 아래 바구니는 그 문서의 항목입니다. 고친 뒤 신청하면 <b>새 신청번호</b>가 만들어집니다.
            </div>
          </div>
        ) : null}
        {chg ? (
          <div className="rq-form" data-rq="chg">
            <div id="chg-body">
              <div className="banner info u-mb-12">
                <Icon name="info" size={14} />
                <div className="grow">
                  <b>{chg.name}</b>{' '}
                  <span className="caption muted">
                    {DICT_KIND_NAME[chg.kind]} · {chg.id} · V{chg.ver}
                  </span>
                  <div className="caption">바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.</div>
                </div>
              </div>
              {fields.map((f, i) => {
                const v = cv[f.l] ?? f.cur;
                const mod = !!changed[f.l];
                const on = (val: string) => {
                  setCv((x) => ({ ...x, [f.l]: val }));
                  setDirty(true);
                };
                return (
                  <div className={mod ? 'chgrow mod' : 'chgrow'} data-l={f.l} key={f.l}>
                    <label htmlFor={`cf-${i}`} className="caption">
                      {f.l}
                    </label>
                    {f.ui === 'area' ? (
                      <textarea className="input" id={`cf-${i}`} rows={2} value={v} onFocus={selAll} onChange={(e) => on(e.target.value)} />
                    ) : f.ui === 'sec' ? (
                      <select className="input" id={`cf-${i}`} value={v} onChange={(e) => on(e.target.value)}>
                        {SEC_OPTIONS.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : f.ui === 'yn' ? (
                      <select className="input" id={`cf-${i}`} value={v} onChange={(e) => on(e.target.value)}>
                        <option value="N">아니오</option>
                        <option value="Y">예</option>
                      </select>
                    ) : (
                      <input className={/영문약어명|도메인명/.test(f.l) ? 'input mono' : 'input'} id={`cf-${i}`} value={v} onFocus={selAll} onChange={(e) => on(e.target.value)} />
                    )}
                    <div className="cur">지금: {f.cur || '(빈 값)'}</div>
                  </div>
                );
              })}
              <div className="flex">
                <button className="btn ghost sm" type="button" id="cf-cancel" onClick={() => (setChg(null), setDirty(false))}>
                  닫기
                </button>
                <span className="grow" />
                <span className="caption muted" id="cf-n">
                  {nChanged ? `바뀐 칸 ${nChanged}개` : '바뀐 칸 없음'}
                </span>
                <button className="btn" type="button" id="cf-ok" onClick={chgOk}>
                  바구니에 반영
                </button>
              </div>
            </div>
          </div>
        ) : null}
        <div className="rq-form" data-rq="entity" hidden={!showForm('entity-term')} onInput={onForm}>
          <div className="field">
            <label htmlFor="en-name">엔터티명 *</label>
            <input className="input" id="en-name" aria-invalid={inv('en-name')} value={en.name} onFocus={selAll} onChange={(e) => setEn({ ...en, name: e.target.value })} />
            <span className="help">마지막 단어가 엔터티 분류어(기본 · 내역 · 이력 · 관계)이면 물리명 접미가 정해집니다 — 예: 산출물기본 → DLVRBL_M</span>
          </div>
          <div className="card u-bg2 u-mb-12">
            <div className="caption muted">분석 결과</div>
            <div id="en-res" className="u-mt-4">
              {enAnalysis ? enAnalysis.parts.map((p) => p.w).join(' + ') : '—'}
            </div>
          </div>
          <div className="field">
            <label htmlFor="en-abbr">영문약어명 *</label>
            <input className="input mono" id="en-abbr" aria-invalid={inv('en-abbr')} value={enAnalysis?.abbr ?? en.abbr} readOnly={!!enAnalysis} onFocus={selAll} onChange={(e) => setEn({ ...en, abbr: e.target.value })} />
            {!check.ready ? <span className="help">자동 분석 준비 중 — 영문약어명을 직접 쓰세요(신청 때 서버가 검사합니다)</span> : null}
          </div>
          <div className="field">
            <label htmlFor="en-desc">설명</label>
            <textarea className="input" id="en-desc" rows={2} value={en.desc} onChange={(e) => setEn({ ...en, desc: e.target.value })} />
          </div>
          <div className="flex">
            <span className="grow" />
            <button className="btn" type="button" id="add-entity" onClick={() => void add(entityRow({ ...en, abbr: enAnalysis?.abbr ?? en.abbr, ...(enAnalysis ? { parts: enAnalysis.parts.map((p) => p.w) } : {}) }), () => setEn(E0))}>
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="rq-form" data-rq="domain" hidden={!showForm('domain')} onInput={onForm}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-grp">도메인 그룹 *</label>
              <input className="input" id="dm-grp" aria-invalid={inv('dm-grp')} value={dm.group} onFocus={selAll} onChange={(e) => setDm({ ...dm, group: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dm-fw">
                도메인분류 * <span className="faint">도메인 이름의 앞부분 · 연결 형식단어</span>
              </label>
              <input className="input" id="dm-fw" aria-invalid={inv('dm-fw')} value={dm.cls} onFocus={selAll} onChange={(e) => setDm({ ...dm, cls: e.target.value })} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-type">논리 타입 *</label>
              <select className="input" id="dm-type" value={dm.type} onChange={(e) => setDm({ ...dm, type: e.target.value })}>
                {DOMAIN_TYPES.map((t) => (
                  <option key={t.ab} value={t.ab}>
                    {t.ab} · {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="dm-len">길이 *</label>
              <input className="input mono" id="dm-len" aria-invalid={inv('dm-len')} value={dm.len} onFocus={selAll} onChange={(e) => setDm({ ...dm, len: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dm-sc">
                소수점 <span className="faint">정밀도 타입만</span>
              </label>
              <input className="input mono" id="dm-sc" placeholder="—" value={dm.scale} onFocus={selAll} onChange={(e) => setDm({ ...dm, scale: e.target.value })} />
            </div>
          </div>
          <div className="card u-bg2 u-mb-12">
            <div className="caption muted">자동 생성 · 형식단어 + 축약명 + 길이</div>
            <div className="flex">
              <b className="mono" id="dm-name" style={{ fontSize: 15 }}>
                {dmName}
              </b>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-allow">허용 값 범위 · 포맷</label>
              <input className="input mono" id="dm-allow" value={dm.allow} onFocus={selAll} onChange={(e) => setDm({ ...dm, allow: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dm-sec">보안 속성</label>
              <select className="input" id="dm-sec" value={dm.sec} onChange={(e) => setDm({ ...dm, sec: e.target.value })}>
                {['없음', '개인정보', '개인정보 · 암호화(양방향)', '개인정보 · 암호화(단방향)'].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <span className="help">이 도메인을 쓰는 속성이 상속합니다</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="dm-desc">설명</label>
            <textarea className="input" id="dm-desc" rows={2} value={dm.desc} onChange={(e) => setDm({ ...dm, desc: e.target.value })} />
          </div>
          <div className="caption u-danger u-mb-8" id="dm-err">
            {err && err.field.startsWith('dm-') ? err.text : ''}
          </div>
          <div className="flex">
            <span className="grow" />
            <button className="btn" type="button" id="add-domain" onClick={() => void add(domainRow(dm), () => setDm(D0))}>
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="rq-form" data-rq="word" hidden={!showForm('word')} onInput={onForm}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-name">단어명 *</label>
              <input className="input" id="wd-name" aria-invalid={inv('wd-name')} value={w.name} onFocus={selAll} onChange={(e) => setW({ ...w, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="wd-abbr">영문약어명 *</label>
              <input className="input mono" id="wd-abbr" aria-invalid={inv('wd-abbr')} value={w.abbr} onFocus={selAll} onChange={(e) => setW({ ...w, abbr: e.target.value })} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-eng">영문명</label>
              <input className="input" id="wd-eng" value={w.eng} onFocus={selAll} onChange={(e) => setW({ ...w, eng: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="wd-fmt">형식단어</label>
              <select className="input" id="wd-fmt" value={w.fmt} onChange={(e) => setW({ ...w, fmt: e.target.value })}>
                <option value="N">아니오</option>
                <option value="Y">예 — 용어의 끝에 오는 분류어</option>
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-syn">
                이음동의어 <span className="faint">쉼표로 구분 · 검색하면 이 단어로 안내</span>
              </label>
              <input className="input" id="wd-syn" value={w.syn} onChange={(e) => setW({ ...w, syn: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="wd-forbid">
                금칙어 <span className="faint">쓰면 안 되는 표기</span>
              </label>
              <input className="input" id="wd-forbid" value={w.forbid} onChange={(e) => setW({ ...w, forbid: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="wd-desc">설명</label>
            <input className="input" id="wd-desc" value={w.desc} onChange={(e) => setW({ ...w, desc: e.target.value })} />
          </div>
          <div className="caption u-danger u-mb-8" id="wd-err" role="status">
            {/* 실시간 칸 규칙이 먼저, 없을 때만 담기 때의 필수 입력 오류(F-382) */}
            {wordLive.length ? wordLive.map((p) => p.msg).join(' · ') : (wdErr?.text ?? '')}
          </div>
          <div className="flex u-mt-8">
            <span className="grow" />
            <button className="btn" type="button" id="add-word" onClick={() => void add(wordRow(w), () => setW(W0))}>
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="rq-form" data-rq="term" hidden={!showForm('term')} onInput={onForm}>
          <div className="field">
            <label htmlFor="tm-name">용어명 *</label>
            <input
              className="input"
              id="tm-name"
              placeholder="예: 산출물제출일자"
              aria-invalid={inv('tm-name')}
              value={tm.name}
              onFocus={selAll}
              onChange={(e) => setTm({ ...tm, name: e.target.value, dom: tm.dom && tm.dom !== domGuess(tm.name) ? tm.dom : domGuess(e.target.value) })}
            />
            <span className="help">입력을 멈추면 자동으로 분석합니다</span>
          </div>
          <div className="section-t">
            분석 결과 <span className="badge" id="tm-n">{analysis ? (analysis.ok ? '후보 1' : '확인 필요') : '—'}</span>
          </div>
          <div id="tm-cands">{analysis ? <div className="cand on">{analysis.parts.map((p) => (p.unknown ? `${p.w}?` : p.w)).join(' + ')}</div> : null}</div>
          <div className="field-row u-mt-12">
            <div className="field">
              <label htmlFor="tm-abbr">용어 영문약어명 *</label>
              <input className="input mono" id="tm-abbr" aria-invalid={inv('tm-abbr')} value={analysis?.ok ? analysis.abbr : tm.abbr} readOnly={!!analysis?.ok} onFocus={selAll} onChange={(e) => setTm({ ...tm, abbr: e.target.value })} />
              <span className="help" id="tm-abbr-h">
                {check.ready ? '구성 단어 약어를 _로 결합' : '자동 분석 준비 중 — 영문약어명을 직접 쓰세요(신청 때 서버가 검사합니다)'}
              </span>
            </div>
            <div className="field">
              <label htmlFor="tm-dom">
                도메인 * <span className="faint">마지막 형식단어 기준 추천</span>
              </label>
              <select className="input mono" id="tm-dom" aria-invalid={inv('tm-dom')} value={tm.dom} onChange={(e) => setTm({ ...tm, dom: e.target.value })}>
                <option value="">(고르세요)</option>
                {[...TERM_DOMAINS, ...(tm.dom && !(TERM_DOMAINS as readonly string[]).includes(tm.dom) ? [tm.dom] : [])].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="tm-desc">설명</label>
            <textarea className="input" id="tm-desc" rows={2} placeholder="예: 산출물을 발주처에 제출한 날짜" value={tm.desc} onChange={(e) => setTm({ ...tm, desc: e.target.value })} />
          </div>
          <div className="flex">
            <span className="grow" />
            <button
              className="btn"
              type="button"
              id="add-term"
              onClick={() =>
                void add(
                  termRow({
                    ...tm,
                    abbr: analysis?.ok ? analysis.abbr : tm.abbr,
                    ...(analysis ? { parts: analysis.parts.map((p) => p.w), from: `분해: ${analysis.parts.map((p) => p.w).join(' + ')}` } : {}),
                  }),
                  () => setTm(T0),
                )
              }
            >
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="hr" />
        <div className="caption muted u-mt-8">
          여러 건을 한 번에 쓰려면{' '}
          <a
            href="/dict-grid"
            onClick={(e) => {
              e.preventDefault();
              void nav('/dict-grid');
            }}
          >
            직접 등록
          </a>{' '}
          — 표에서 쓰고 정상 행만 이 바구니로 보냅니다.
        </div>
        <div className="section-t">
          바구니 <span className="badge" id="q-n">{rows.length}</span> <span className="caption muted">자동 저장 · 신청하면 이 목록 그대로 결재 문서가 됩니다 · 단어 → 도메인 → 용어 순으로 정렬</span>
        </div>
        <table className="tbl qtbl">
          <thead>
            <tr>
              <th>항목</th>
              <th className="qst">상태</th>
              <th className="qact">
                <span className="sr-only">작업</span>
              </th>
            </tr>
          </thead>
          <tbody id="q-body">
            {rows.length ? (
              rows.map((r) => <QueueRow key={r.key} r={r} mark={marks[r.key]} problems={probs[r.key] ?? []} onDel={() => upd((cur) => removeRow(cur, r.key))} onEdit={() => void editRow(r)} onWhy={(v) => setWhy(r.key, v)} />)
            ) : (
              <tr className="er">
                <td colSpan={3} className="caption muted u-tc u-p-16">
                  위에서 입력하고 [바구니에 담기]를 누르거나, 목록에서 항목을 골라 담으세요
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {needDup ? (
          <div className="field u-mt-8">
            <label htmlFor="dup-why" className="caption">
              약어 중복 허용 사유 * <span className="faint">비슷한 기존 약어가 있습니다</span>
            </label>
            <textarea className="input" id="dup-why" rows={2} value={b.dupWhy} onChange={(e) => {
                const v = e.target.value;
                update((cur) => ({ ...cur, dupWhy: v }));
              }} />
          </div>
        ) : null}
        {warn ? (
          <div className={warn.kind === 'block' ? 'banner danger u-mt-8' : 'banner warning u-mt-8'} id="rq-warn" role="alert">
            <Icon name="warn" size={14} />
            <div className="grow" id="rq-warn-t">
              {warn.kind === 'block' ? (
                <>
                  <b>고쳐야 올릴 수 있습니다 — {warn.lines.length}건</b> (결재 단계에서도 같은 검사로 막힙니다)
                </>
              ) : (
                <>
                  <b>경고 {warn.lines.length}건 — 확인했으면 한 번 더 누르세요</b> (결재 문서에 ‘올릴 때 경고’로 남습니다)
                </>
              )}
              <ul className="ag-imp">
                {warn.lines.map(([n, m]) => (
                  <li key={n}>
                    {n}: {m.join(' · ')}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        <div className="field u-mt-12">
          <label htmlFor="rq-why">
            신청 사유 * <span className="faint">1~1,000자</span>
          </label>
          <textarea
            className="input"
            id="rq-why"
            rows={2}
            placeholder="예: 요구사항관리 산출물 제출 관리 기능 추가"
            aria-invalid={whyErr ? true : undefined}
            aria-describedby={whyErr ? 'rq-why-err' : undefined}
            value={b.reason}
            onChange={(e) => {
              const v = e.target.value;
              update((cur) => ({ ...cur, reason: v }));
              setWhyErr('');
            }}
          />
          {whyErr ? (
            <span className="help u-danger" id="rq-why-err">
              {whyErr}
            </span>
          ) : null}
        </div>
        <div className="section-t">결재선</div>
        <div className="approval-line">
          <div className="al-step">
            <span className="pt" />
            <div>
              <b>DA 승인</b> <span className="caption faint">필수 · 템플릿</span>
              <div className="caption muted" id="da-cnt">
                처리할 DA는 신청 뒤 결재함에서 확인합니다
              </div>
            </div>
          </div>
          <div className="al-step" id="rq-final">
            <span className="pt" />
            <div>
              <b>최종 승인 (기관 담당자)</b> <span className="caption faint">기관 설정 사용 중</span>
              <div className="caption muted" id="ow-cnt">
                기관 결재 정책대로 — 신청 뒤 결재함에서 확인합니다
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="rp-foot">
        {/* 목업 updateNeeds(app.js 3742줄): 막는 이유는 발 영역 앞 글자(role=status), [신청하기]는 비활성 */}
        {block && !busy ? (
          <span className="needs-msg" data-btn="rq-go" role="status">
            {block}
          </span>
        ) : null}
        <span className="grow" />
        <button className="btn" type="button" onClick={props.onClose}>
          취소
        </button>
        <button className="btn primary" type="button" id="rq-go" disabled={!!block || busy} aria-disabled={block || busy ? true : undefined} aria-busy={busy || undefined} title={block ?? undefined} onClick={() => void submit()}>
          {warn?.kind === 'warn' ? '경고 확인 후 신청하기' : rows.length ? `${rows.length}건 신청하기` : '신청하기'}
        </button>
      </div>
    </aside>
  );
}

function QueueRow({ r, mark, problems, onDel, onEdit, onWhy }: { r: BasketRow; mark?: string; problems: CheckProblem[]; onDel: () => void; onEdit: () => void; onWhy: (v: string) => void }) {
  const bad = blocking(problems);
  const ws = warnings(problems);
  const tag = `${OP_LABEL[r.op]} · ${DICT_KIND_NAME[r.kind]}`;
  const ks = Object.keys(r.chg ?? {});
  let sub: ReactNode;
  let st: ReactNode;
  if (r.op === 'retire' || r.op === 'delete') {
    sub = <input className="input u-mt-4" data-why={r.key} aria-label={`${r.name} ${OP_LABEL[r.op]} 사유`} placeholder={`${OP_LABEL[r.op]} 사유 *`} value={r.why ?? ''} onChange={(e) => onWhy(e.target.value)} />;
    st = <span className="caption muted">사유 필수</span>;
  } else if (r.op === 'change') {
    sub = ks.length ? (
      ks.map((k) => (
        <div className="caption" key={k}>
          <b>{k}</b> <span className="old-v">{r.chg![k]![0] || '(빈 값)'}</span> → {r.chg![k]![1] || '(빈 값)'}
        </div>
      ))
    ) : (
      <span className="caption u-warning">바꾼 칸이 없습니다 — [고치기]</span>
    );
    st = ks.length ? <span className="badge b-success">칸 {ks.length}</span> : <span className="badge b-warning">확인</span>;
  } else {
    sub = (
      <>
        <div className="caption">
          <span className="mono">{r.abbr ?? ''}</span>
          {r.dom ? (
            <>
              {' '}
              · <span className="mono">{r.dom}</span>
            </>
          ) : null}
        </div>
        {r.dep?.length ? <div className="caption muted">함께 올린 {r.dep.join(' · ')} 다음에 판정</div> : null}
        {r.from ? <div className="caption faint">{r.from}</div> : null}
      </>
    );
    st = <span className="caption muted">통과</span>;
  }
  if (bad.length || ws.length) {
    st = bad.length ? <span className="badge b-danger">막힘</span> : <span className="badge b-warning">경고</span>;
  }
  return (
    <tr data-key={r.key} className={mark ? 'sel' : undefined}>
      <td className="qitem">
        <div className="qline">
          <span className="badge">{tag}</span>
          <b>{r.name}</b>
        </div>
        {sub}
        {bad.map((p, i) => (
          <div className="caption u-danger" key={`b${i}`}>
            {p.msg}
          </div>
        ))}
        {ws.map((p, i) => (
          <div className="caption u-warning" key={`w${i}`}>
            {p.msg}
          </div>
        ))}
        {mark ? <div className="caption u-danger">{mark}</div> : null}
      </td>
      <td className="qst">{mark ? <span className="badge b-danger">{mark === '다른 신청이 진행 중' ? '진행 중' : '확인'}</span> : st}</td>
      <td className="qact">
        {r.op === 'change' ? (
          <button className="iconbtn sm" type="button" data-edit={r.key} aria-label={`${r.name} 고치기`} title="고치기" onClick={onEdit}>
            <Icon name="edit" size={14} />
          </button>
        ) : null}
        {r.op === 'add' ? (
          <button className="iconbtn sm" type="button" data-edit={r.key} aria-label={`${r.name} 폼으로 불러와 고치기`} title="폼으로 불러와 고치기" onClick={onEdit}>
            <Icon name="edit" size={14} />
          </button>
        ) : null}
        <button className="iconbtn sm" type="button" data-del={r.key} aria-label={`${r.name} 바구니에서 빼기`} title="바구니에서 빼기" onClick={onDel}>
          <Icon name="x" size={14} />
        </button>
      </td>
    </tr>
  );
}
