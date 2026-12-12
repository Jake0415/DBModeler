/**
 * 바구니 · 신청 패널(PN-12 — 목업 dictionary.html 104줄 ~ #pn-request): 새 항목 폼(단어 · 도메인 · 용어 · 엔터티 용어) · 변경 폼 ·
 * 바구니 목록 · 신청 사유 · 결재선 · [n건 신청하기](approvalsCreate) · 초안. 코드 · 코드값 폼은 CodeFields(T-P3-903).
 * - 바구니는 사용자별 브라우저 저장(basketStore) — 다른 화면 · 탭에서 담은 것도 모인다
 * - 규칙 검사는 포트(check.ts — D-036). 제출 실패는 submitFailure로 항목별 표시
 * - Idempotency-Key(F-318): 결과가 불명확한 재시도는 같은 키 · 같은 본문(바구니 ID가 본문에 있어 같은 바구니 = 같은 본문)
 */
import { Fragment, useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { useNavigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { DictItemDetail } from '@neodb/api-client';
import { DICT_KIND_NAME, defaultCheckPolicy, type CheckPolicy } from '@neodb/domain';
import { lateGuard } from './late';
import { useApi } from '../../../context';
import { CAND_KEY } from '../../candidates/candPort';
import { useCheckPolicy } from '../../rules/policyPort';
import { CAND_REFUSED, candBannerHead, candBannerRest, candLinkBlock, candReason, candRefused, dropCand, markCand, withCandLinks, type CandOpen } from './candLink';
import { useIdempotency } from '../../../lib/idempotency';
import { authRedirect } from '../../../session/authRedirect';
import { exitState } from '../../../session/sessionExit';
import { safeReturnTo } from '../../../session/returnTo';
import { Icon } from '../../../shell/icons';
import { Reason } from '../../../shell/Reason';
import { useToast } from '../../../shell/Toast';
import { eulReul } from '../fail';
import { addRows, BASKET_KIND_NAME, basketBlock, EMPTY_BASKET, newRowKey, OP_LABEL, orderRows, removeRow, replaceChg, type Basket, type BasketRow } from './basket';
import { basketSnapshot, updateBasketNow, useBasket } from './basketStore';
import { CodeDiff, CodeDomField, codeDomWhy, CodeFormFields, codeFormDefaults } from './CodeFields';
import { C0, codeChange, codeDomains, codeFormOf, codeFormOfItem, codeRow, VALS_LABEL } from './codeForm';
import { BASIS_LABEL, chgFields, chgOf, delWarn, noPrivacy, opRow, SCOPE_COMMON, SEC_LABEL, scopeOptions, secTextOf, sysOptions, valuesOfRow, withGroupId, withSortOnly } from './change';
import { BasisInput, EncSelect, KindSelect } from './SecFields';
import { josa, ruleCharsText } from '@neodb/rules';
import { TERM_AN0, termAddBlock, termAnStep, termAnView } from './termAnalysis';
import { SUS_ADD, SUS_HELP, abbrCase, addBlockText, autoAbbr, renameAbbr, blocking, CHECK_FAIL_TEXT, CHECK_READ_FAIL, checkBody, checkSig, decompAbbr, decompAnalysis, problemsByKey, readCheckResult, rulesCheckPort, warnings, withBasketDomains, type Analysis, type CheckProblem, type DictCheckPort } from './check';
import { cascadeOf, chgNote, manualText, type CascadeRow, type TermRef } from './cascade';
import { abbrOwner, ensureDictCtx, invalidateDictCtx, lineView, similarWord, srcName, useDictCtx } from './ctx';
import { addDraft, draftBasket, nowStr, readDrafts, removeDraft, writeDrafts, type Draft } from './drafts';
import { DEL_BLOCK, useDelStates, type DelState } from './delState';
import type { RedoBanner } from './redo';
import { pendingDoc } from './sel';
import { basisError, domainName, domainPhys, domainRow, domGuess, entityRow, groupsOf, onlySystem, termRow, TERM_DOMAINS, typeLabel, typeSpec, wordRow, type FormResult } from './forms';
import { useDomainTypes } from './domainTypes';
import { useGroupName } from '../../domain-groups/useDomainGroups';
import { basketRequest, bodySig, checkReason, requestDenyText, requestSig, submitFailure, type SubmitSnap } from './submit';

export type FormKind = 'word' | 'domain' | 'term' | 'entity-term' | 'code';
export const FORM_KINDS: ReadonlyArray<[FormKind, string]> = [
  ['word', '단어'],
  ['domain', '도메인'],
  ['term', '용어'],
  ['entity-term', '엔터티 용어'],
  ['code', '코드 · 코드값'],
];
/** 주소 ?req=<종류> — screen-manifest(dictionary ?req=domain 등) */
export const REQ_PARAM: Readonly<Record<string, FormKind>> = { word: 'word', domain: 'domain', term: 'term', entity: 'entity-term', 'entity-term': 'entity-term', code: 'code' };

/** 패널을 여는 사람이 정하는 것 — 어떤 폼, 변경 대상, 복사해서 신규 값. nonce가 바뀌면 다시 적용 */
export interface PanelOpen {
  kind: FormKind;
  chg?: DictItemDetail;
  copy?: DictItemDetail;
  /** 검색어로 용어 신청 시작(목업 req-q) */
  name?: string;
  /** ?redo= 다시 신청 띠(목업 dictionary.html 832줄) */
  redo?: RedoBanner;
  /** ?cand= 후보 전환(BH-dictionary-200) */
  cand?: CandOpen;
  /** 바구니 먼저 보기(목업 basketFirst — ?basket=1 · [바구니 · 신청]): 바구니에 항목이 있으면 폼 · 종류 칩을 접고 [＋ 새 항목 쓰기] */
  first?: boolean;
  nonce: number;
  /** 이 여는 값을 만든 계정 id — 여는 쪽이 만들 때 적는다. 패널은 이 값으로 소유자를 판정한다(TPG6F03-R4-01 · D-056) */
  by: string;
}

const selAll = (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => e.currentTarget.select();

/** 흐린 버튼 — 지금만 못 함(R-17): aria-disabled + 이유(title · 낭독) */
/** hint = 흐리지 않을 때의 풍선(누를 수 있는 알림 — 예: 모델에서 쓰는 용어의 삭제 담기) */
export function DimButton(props: { id?: string; className: string; reason: string | null; hint?: string | null; onClick: () => void; children: ReactNode; label?: string }) {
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
        title={props.reason ?? props.hint ?? undefined}
        onClick={dim ? undefined : props.onClick}
      >
        {props.children}
      </button>
      {dim ? <Reason id={rid} text={props.reason!} /> : null}
    </>
  );
}

const W0 = { name: '', abbr: '', eng: '', fmt: 'N', syn: '', forbid: '', desc: '' };
const D0 = { group: '코드', cls: '코드', type: 'C', len: '3', scale: '', allow: '', sec: '없음', basis: '', desc: '' };
const T0 = { name: '', abbr: '', dom: '', desc: '' };
const E0 = { name: '', abbr: '', desc: '' };

interface PanelProps {
  uid: string;
  /** 후보를 처리할 수 있는가(cand.decide) — 전환한 후보를 신청에 연결한다(D-109 1). 서버가 다시 검사 */
  canLink?: boolean;
  open: PanelOpen;
  onClose: () => void;
  check?: DictCheckPort;
}

/**
 * 여는 값 가운데 그것을 연 계정의 것(변경 대상 · 복사 값 · 검색어 · 다시 신청 띠)을 다른 계정에는 넘기지 않는다(TPG6F03-R3-01 · D-056).
 * 소유자는 여는 값에 적힌 ‘만든 계정’(o.by)이다 — 패널이 그 값을 받은 때의 계정이 아니다(TPG6F03-R4-01: 앞 계정의 늦은 응답이 만든 값 · 상위 화면에 남은 값을 다음 계정이 자기 것으로 받던 길).
 * uid = 지금 계정. 주소가 정하는 열기(폼 종류 · 바구니 먼저 보기)는 계정과 상관없으므로 그대로 둔다.
 */
export const openForAccount = (o: PanelOpen, uid: string): PanelOpen => (o.by === uid || !(o.chg || o.copy || o.name || o.redo || o.cand) ? o : { kind: 'term', nonce: o.nonce, by: o.by });

function PanelBody(props: PanelProps) {
  const api = useApi();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  // 사전 문맥(ctx.ts — 202b)이 오면 rules 전체 판정 · 분해, 오기 전 · 못 읽으면 정책 칸 규칙만
  const qc = useQueryClient();
  const dctx = useDictCtx();
  // 검수 기준 — 저장된 지금 판, 읽기 전이면 문맥에 실려 온 판, 둘 다 없으면 기본값
  const saved = useCheckPolicy();
  const pol = saved ?? (dctx?.policy as CheckPolicy | undefined) ?? defaultCheckPolicy();
  // 결재선 미리보기(check-context linePreview — DA · 최종 승인 처리 가능 인원, 최종 승인 사용)
  const lv = lineView(dctx?.linePreview);
  /**
   * 이 패널이 화면에 살아 있나(TPG6F03-R2-01) — 사라질 때(바구니 닫기 · 다른 화면으로 이동 · 계정이 바뀌어 다시 그려짐) 내린다.
   * 기다리던 응답(담기 · 변경 반영 · 줄 고치기)은 반영 직전에 이것을 본다: 사라진 패널의 폼 서명은 더 갱신되지 않아 서명 비교만으로는 걸러지지 않는다.
   * 버리는 조건(살아 있음 + 계정 epoch + 폼 서명)은 late.ts lateGuard 한 곳 — 세 길이 모두 그것을 쓴다(TPG6F03-R3-01).
   */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const check = useMemo(() => props.check ?? rulesCheckPort(dctx, saved), [props.check, dctx, saved]);
  const [b, , update] = useBasket(props.uid);
  // 변경 폼은 종류 폼을 바꾸지 않는다 — 닫으면 이전에 보던 종류 폼(처음 = 용어 · 목업 lastKind)
  const [kind, setKind] = useState<FormKind>(props.open.chg ? 'term' : props.open.kind);
  const [chg, setChg] = useState<DictItemDetail | null>(props.open.chg ?? null);
  const [cv, setCv] = useState<Record<string, string>>({});
  const [w, setW] = useState(W0);
  const [dm, setDm] = useState(D0);
  const [tm, setTm] = useState(T0);
  const [en, setEn] = useState(E0);
  const [cd, setCd] = useState(C0);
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
  /**
   * [고치기] 뒤 첫 편집 칸 — 폼이 실제로 그려진 뒤(커밋 뒤 효과)에 옮긴다. setTimeout(0)은 부하에서 커밋보다 먼저 돌아 칸을 못 찾았다(F-370).
   * 찾을 때까지 남겨 두고 찾으면 지운다
   */
  const focusSel = useRef<string | null>(null);
  const [, focusNow] = useState(0);
  useEffect(() => {
    const s = focusSel.current;
    if (!s) return;
    const el = bodyRef.current?.querySelector<HTMLElement>(s) ?? document.querySelector<HTMLElement>(s);
    if (!el) return;
    focusSel.current = null;
    el.focus();
  });

  // 여는 쪽이 바꾼 것(폼 종류 · 변경 대상 · 복사 값) 적용 — 복사는 이름 칸을 골라 둔다(DG-R05 · 목업 copyNew)
  const { nonce } = props.open;
  // 바구니 먼저 보기(목업 841 ~ 844줄)
  const [first, setFirst] = useState(false);
  // 새 항목 적용 범위(목업 rq-scope · SCOPES) — 기관 공통 + 시스템 목록
  const [scope, setScope] = useState('');
  const [systems, setSystems] = useState<Array<{ code: string; name: string }>>([]);
  useEffect(() => {
    let live = true;
    void api.call('catalogListSystems', { query: { limit: 100 } }).then((r) => {
      if (live && r.ok) setSystems(r.data.items.map((s) => ({ code: s.code, name: s.name })));
    });
    return () => {
      live = false;
    };
  }, [api]);
  useEffect(() => {
    const o = props.open;
    setFirst(!!o.first && !o.chg && !o.copy && basketSnapshot(props.uid).items.length > 0);
    if (!o.chg) setKind(o.kind);
    setChg(o.chg ?? null);
    // 이미 담긴 같은 항목의 변경 행이 있으면 그 값으로(TP2204-06)
    setCv(o.chg ? valuesOfRow(basketSnapshot(props.uid).items.find((x) => x.id === o.chg!.id && x.op === 'change'), o.chg) : {});
    setErr(null);
    // 여는 쪽이 초안을 보관했을 수 있다(?redo= 자동 보관)
    setDrafts(readDrafts(localStorage, props.uid));
    const c = o.copy;
    if (c) {
      if (o.kind === 'word') setW({ ...W0, name: c.name, abbr: c.abbr, eng: c.eng });
      // 원본의 도메인은 분석이 끝나도 지킨다(목업 573줄 `analyse(); if (d.dom) setTmDom(d.dom)`)
      if (o.kind === 'term') putTm({ ...T0, name: c.name, abbr: c.abbr, dom: c.relations.domain?.name ?? domGuess(c.name), desc: c.description }, !!c.relations.domain?.name);
      if (o.kind === 'entity-term') setEn({ ...E0, name: c.name, abbr: c.abbr, desc: c.description });
      if (o.kind === 'code') setCd(codeFormOfItem(c));
      if (o.kind === 'domain' && c.domain) setDm({ ...D0, group: c.domain.group ?? '', cls: c.domain.domainClass ?? '', type: 'C', len: String(c.domain.length ?? ''), scale: c.domain.scale == null ? '' : String(c.domain.scale), allow: c.domain.allowed, sec: secTextOf(c.domain.security ?? {}), basis: c.domain.security?.privacyBasis ?? '', desc: c.description });
      toast(`‘${c.name}’ 값으로 새 신청을 시작합니다 — 이름을 바꾸고 [바구니에 담기]를 누르세요`, 'info');
    } else if (o.cand) {
      const x = o.cand;
      if (x.kind === 'word') setW({ ...W0, name: x.name, abbr: x.abbr });
      else putTm({ ...T0, name: x.name, abbr: x.abbr, dom: domGuess(x.name) });
      // 신청 사유 기본값 — 이미 쓴 사유는 덮지 않는다
      upd((cur) => (cur.reason.trim() ? cur : { ...cur, reason: candReason(x) }));
    } else if (o.name) putTm({ ...T0, name: o.name, dom: domGuess(o.name) });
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
    const body = checkBody(list);
    if (!body.items.length) return { probs: {} };
    const r = await api.call('dictionaryCheckItems', { body });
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
    else if (a.stop === 'forbidden') toast(requestDenyText(), 'danger');
    else toast(a.text, 'danger');
    return true;
  };
  /** 담기 실패 — 알림 + 칸 오류 표시 · 포커스(목업 add fail) */
  const fail = (text: string, field = '') => {
    setErr({ field, text });
    setErrW(w);
    toast(text, 'danger');
    if (field) document.getElementById(field)?.focus();
  };
  /** 사전에 이미 있는 같은 이름(목업 add — 종류가 같거나, 엔터티 용어는 용어도) — 검색 API 정확 일치 */
  const dictSame = async (row: BasketRow) => {
    const r = await api.call('dictionarySearchItems', { query: { q: row.name, limit: 20 } });
    if (!r.ok) return null;
    return r.data.items.find((x) => x.name === row.name && x.ver > 0 && (x.kind === row.kind || (row.kind === 'entity-term' && x.kind === 'term'))) ?? null;
  };
  // 담기 실행은 한 번만(TPG6F03-04) — 기다리는 동안 다시 누르면 무시. 응답을 반영하기 전에 폼 · 계정이 요청 때와 같은지 본다
  const formSig = useRef('');
  formSig.current = JSON.stringify([kind, w, dm, tm, en, cd, scope]);
  const addBusy = useRef(false);
  const add = async (r: FormResult, reset: () => void) => {
    if (addBusy.current) return;
    addBusy.current = true;
    try {
      await addRun(r, reset);
    } finally {
      addBusy.current = false;
    }
  };
  const addRun = async (r: FormResult, reset: () => void) => {
    /** 기다리는 사이 패널이 사라졌거나 · 계정이 바뀌었거나 · 폼을 고쳤으면 false — 그 결과는 버린다(고친 입력을 지우지 않는다) */
    const fresh = lateGuard(alive, () => formSig.current);
    if ('error' in r) {
      fail(r.error, r.field);
      return;
    }
    const sysPick = systems.find((s) => s.code === scope);
    // 시스템 전용 타입의 도메인은 이미 그 시스템으로 정해져 있다(domainRow). 코드는 폼의 적용 범위 칸이 정한다(목업 596줄)
    const row: BasketRow = markCand(sysPick && !r.row.scope && r.row.kind !== 'code' ? { ...r.row, scope: { code: sysPick.code, name: sysPick.name } } : r.row, props.open.cand);
    const nameField = ({ word: 'wd-name', term: 'tm-name', 'entity-term': 'en-name', domain: 'dm-len', code: 'cd-name' } as Record<string, string>)[row.kind] ?? '';
    // 같은 종류 · 이름이 이미 바구니에(목업 add — 막는 검사보다 먼저, 알림만)
    if (b.items.some((q) => q.name === row.name && q.kind === row.kind)) {
      toast(`‘${row.name}’${eunNeun(row.name)} 이미 바구니에 있습니다`, 'info');
      return;
    }
    // 문맥을 아직 읽는 중이면 기다린다 — 읽기 전에 누른 담기도 같은 판정 · 같은 문구(못 읽으면 서버 검사가 막는다)
    const cx = props.check ? null : (dctx ?? (await ensureDictCtx(qc, api)));
    if (!fresh()) return;
    const ck = props.check ?? (cx ? rulesCheckPort(cx, saved) : check);
    /** 완전한 문맥(또는 넣어 준 검사 포트)으로 판정했나 — 아니면 서버 검사가 답해야 담는다(TPG6F03-03) */
    const judged = !!props.check || !!cx;
    // 다른 단어가 쓰는 약어(목업 add — 사전 단어)
    if (row.kind === 'word') {
      const own = abbrOwner(cx, row.name, row.abbr ?? '');
      if (own) return fail(`영문약어명 ${row.abbr}는 다른 단어(${own.name})가 씁니다 — 다른 약어를 쓰세요`, 'wd-abbr');
    }
    // 같은 이름이 공통 · 기관 사전에(목업 add — ‘이미 {출처} 사전에 있습니다({ID})’)
    const ex = await dictSame(row);
    if (!fresh()) return;
    if (ex) {
      const src = ex.src === 'org' ? '기관' : '공통';
      return fail(`‘${row.name}’${eunNeun(row.name)} 이미 ${src} 사전에 있습니다(${ex.id}) — ${src === '기관' ? '[변경 담기]를 쓰세요' : '공통 표준을 쓰세요'}`, nameField);
    }
    const probs = ck.check(row, b.items).filter((p) => p.lvl === 'block');
    if (probs.length) {
      const pf = probs[0]!.f;
      const codeField = row.kind === 'code' ? ({ abbr: 'cd-abbr', dom: 'cd-dom', vals: 'cd-vals' } as Record<string, string>)[pf] : undefined;
      fail(addBlockText(row.name, probs[0]!.msg), codeField ?? (pf === 'abbr' && row.kind === 'word' ? 'wd-abbr' : nameField));
      return;
    }
    // 담을 때 서버 검사(사전 · 열린 신청까지) — 답하지 못해도 문맥으로 판정했으면 담고 신청 때 서버 재검사에 맡긴다
    const sv = await serverCheck([...basketSnapshot(props.uid).items, row]);
    if (!fresh()) return;
    if (stopped(sv)) return;
    // 문맥도 못 읽고 서버 검사도 답하지 못했다(네트워크 · 5xx) — 판정 없이 담지 않는다
    if (!judged && sv === null) {
      toast('사전을 검사하지 못해 담지 않았습니다 — 잠시 뒤 다시 시도하세요', 'danger');
      return;
    }
    const sb = blocking(sv && 'probs' in sv ? (sv.probs[row.key] ?? []) : []);
    if (sb.length) {
      // 진행 중인 다른 신청(목업 add 593줄 문구) — 문맥이 쪽 넘김 문맥이면 열린 신청이 없어 서버 검사 답에서 만든다
      fail(addBlockText(row.name, sb[0]!.msg), nameField);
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
    toast(`‘${row.name}’${eulReul(row.name)} 바구니에 담았습니다${row.scope ? ` · 적용 범위 ${row.scope.name}` : ''}`, 'success');
    setTimeout(() => bodyRef.current?.querySelector<HTMLInputElement>('.rq-form:not([hidden]) input:not([readonly])')?.focus(), 0);
  };

  // 용어 분석(목업 analyse — 입력이 0.5초 멈춘 뒤, 그 사이는 ‘분석 중…’ · 약어 빈칸). 끝나면 끝 단어로 도메인 추천(setTmDom(domGuess))
  // 상태 모델 하나(termAnalysis.ts — G6F5-R3-02): 이름이 바뀌는 모든 경로는 startAnalysis(putTm)를 거쳐 요청 회차를 올리고 분석 완료 · 서버 분해 · 1음절 확인값을 비운다.
  // 완료 · 응답 · 확인은 보낼 때의 회차를 싣고 오고 지금 회차와 같을 때만 반영한다 — 같은 이름으로 돌아와도 새 요청(옛 응답으로 담기 대기를 풀지 않는다)
  const [an, anDo] = useReducer(termAnStep, TERM_AN0);
  /** 지금 요청 회차 — startAnalysis에서 곧바로 올린다(응답이 그리기 전에 와도 옛 회차를 알아본다) */
  const anReq = useRef(TERM_AN0.req);
  const startAnalysis = useCallback((name: string) => {
    anReq.current += 1;
    anDo({ t: 'start', name });
  }, []);
  /** 도메인을 지킬 분석 회차 — 불러온 값에 도메인이 있으면 그 회차의 분석이 끝나도 추천값으로 덮지 않는다(G6F5-R4-01) */
  const keepDomReq = useRef(-1);
  /**
   * 용어 폼 값을 통째로 바꾼다(되돌림 · 바구니 [고치기] · 다른 이름 불러오기 · 담은 뒤 비우기) — 이름이 같아도 분석을 새로 시작한다.
   * keepDom이면 불러온 도메인을 지킨다(목업 dictionary.html 573 · 674줄 `analyse(); if (d.dom) setTmDom(d.dom)`) — 이름을 다시 입력하면 새 회차라 추천한다.
   */
  const putTm = useCallback(
    (next: typeof T0, keepDom = false) => {
      setTm(next);
      startAnalysis(next.name);
      keepDomReq.current = keepDom && next.dom ? anReq.current : -1;
    },
    [startAnalysis],
  );
  const anName = an.name;
  const anId = an.req;
  const anDone = an.done;
  useEffect(() => {
    if (!anName) return;
    const t = setTimeout(() => {
      anDo({ t: 'done', req: anId });
      if (keepDomReq.current === anId) return;
      setTm((x) => (x.name.trim() === anName ? { ...x, dom: domGuess(anName) } : x));
    }, 500);
    return () => clearTimeout(t);
  }, [anName, anId]);
  /** 분석 판정 — 분석 중 · 서버 분해 기다림 · 보일 분석 결과 · 1음절 의심 미확인(목업 susHold 648 · 660줄 · G6F5-05) */
  const tv = termAnView(an, tm.name, check.ready, (n) => check.analyze(n, 'term', b.items));
  const { name: tmName, busy: tmBusy, analysis, hold: susHold } = tv;
  // F-373: 사전 문맥을 못 읽어 화면 분석이 없으면(check.ready false) 서버 미리 검사의 분해 결과(decomp)로 약어를 채운다 —
  // 약어 칸이 비었거나 앞서 자동으로 채운 값 그대로일 때만, 이름을 고치면 지금 이름의 분해로 다시(TP3009-05 · autoAbbr).
  // 1음절 의심이면 채우지 않는다(앞서 자동으로 채운 값은 비운다) — 분해 결과를 눌러 확인하면 채운다(F-798 · G6F5-05)
  const tmAuto = useRef('');
  useEffect(() => {
    if (check.ready || !anName || !anDone) return;
    let live = true;
    void api
      .call('dictionaryCheckItems', { body: { items: [{ key: '_tm', kind: 'term', op: 'add', name: anName, abbr: '' }] } })
      .then((r) => {
        if (!live || anReq.current !== anId) return;
        const sa = r.ok ? decompAnalysis(r.data, '_tm') : null;
        anDo({ t: 'srv', req: anId, a: sa });
        const a = sa?.ok && !sa.sus ? sa.abbr : null;
        setTm((x) => {
          if (x.name.trim() !== anName) return x;
          const n = autoAbbr(x.abbr, tmAuto.current, a);
          tmAuto.current = n.auto;
          return n.abbr === x.abbr ? x : { ...x, abbr: n.abbr };
        });
      })
      // 못 받아도 ‘받음(분해 없음)’으로 둔다 — 기다림이 끝나야 직접 쓴 약어로 담을 수 있다(G6F5-R1-05)
      .catch(() => {
        if (live) anDo({ t: 'srv', req: anId, a: null });
      });
    return () => {
      live = false;
    };
  }, [anName, anId, anDone, check.ready, api]);
  // 엔터티 용어 분석(목업 anEntity — 0.4초)
  const [enDone, setEnDone] = useState('');
  const enName = en.name.trim();
  useEffect(() => {
    const t = setTimeout(() => setEnDone(enName), enName ? 400 : 0);
    return () => clearTimeout(t);
  }, [enName]);
  // 엔터티 용어도 같은 미리 검사 자동 채움(목업 anEntity 615줄 · TP3009-05)
  const enAuto = useRef('');
  useEffect(() => {
    if (check.ready || !enDone) return;
    let live = true;
    void api
      .call('dictionaryCheckItems', { body: { items: [{ key: '_en', kind: 'entity-term', op: 'add', name: enDone, abbr: '' }] } })
      .then((r) => {
        if (!live) return;
        const a = r.ok ? decompAbbr(r.data, '_en') : null;
        setEn((x) => {
          if (x.name.trim() !== enDone) return x;
          const n = autoAbbr(x.abbr, enAuto.current, a);
          enAuto.current = n.auto;
          return n.abbr === x.abbr ? x : { ...x, abbr: n.abbr };
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enDone, check.ready, api]);
  const enAnalysis = enName && enDone === enName ? check.analyze(enName, 'entity-term', b.items) : null;
  // 비슷한 표준(목업 wd-sim)
  const sim = kind === 'word' ? similarWord(dctx, w.abbr) : null;
  // 단어 폼 칸 오류는 그 칸 값이 그때 그대로일 때만(F-382 — 고치면 사라진다 · F-407 — 다른 칸을 고쳐도 남는다)
  const errKey = err?.field.startsWith('wd-') ? (err.field.slice(3) as keyof typeof w) : null;
  const wdErr = err && errKey && errW && errW[errKey] === w[errKey] ? err : null;
  /** 단어 폼 칸을 사용자가 고치면 그 칸의 담기 오류는 그 순간 지운다(F-1007 — 값을 채웠다 다시 비워도 지난 오류가 돌아오지 않게). 다른 칸 오류는 남긴다(F-407) */
  const setWf = (k: keyof typeof w, v: string) => {
    setW((x) => ({ ...x, [k]: v }));
    if (err?.field === `wd-${k}`) setErr(null);
  };
  const inv = (id: string) => ((id.startsWith('wd-') ? wdErr : err)?.field === id ? true : undefined);
  // 입력하는 동안 칸 규칙(rules — 검수 기준)을 폼 아래에 바로(TP2204-10 · BH-dictionary-137). 담기 때의 판정과 같은 포트
  const wordLive = useMemo(() => {
    const name = w.name.trim();
    const abbr = w.abbr.trim();
    if (!name && !abbr) return [] as CheckProblem[];
    // 목업 819줄: 단어명이 있을 때만, 막는 규칙만(비슷한 약어 같은 경고는 wd-sim 띠)
    if (!name) return [] as CheckProblem[];
    const r = wordRow(w);
    const vals = 'row' in r ? (r.row.vals ?? {}) : { eng: w.eng.trim(), desc: w.desc.trim() };
    return check.check({ key: '_live', kind: 'word', op: 'add', name, abbr, vals }, b.items).filter((p) => p.lvl === 'block');
  }, [w, b.items, check]);

  // 변경 폼
  const fields = chg ? chgFields(chg) : [];
  const changed = chg ? withSortOnly(chgOf(fields, cv), cv, b.items.find((x) => x.id === chg.id && x.op === 'change')) : {};
  const nChanged = Object.keys(changed).length;
  const cascOpts = { sep: pol.naming.sep, ...(check.ready ? { analyze: (n: string, k: 'term' | 'entity-term') => check.analyze(n, k, []) } : {}) };
  const chgBusy = useRef(false);
  // 지금 열린 변경 폼의 대상 · 입력값 — 반영 응답을 적용하기 전에 요청 때와 같은지 본다(TPG6F03-R1-10)
  const chgSig = useRef('');
  chgSig.current = chg ? JSON.stringify([chg.kind, chg.id, chg.ver, cv]) : '';
  const chgOk = async () => {
    if (!chg || chgBusy.current) return;
    chgBusy.current = true;
    try {
      await chgRun(chg);
    } finally {
      chgBusy.current = false;
    }
  };
  const chgRun = async (d0: DictItemDetail) => {
    if (!nChanged) {
      toast('바뀐 칸이 없습니다', 'info');
      return;
    }
    const long = basisError(changed[BASIS_LABEL]?.[1] ?? '');
    if (long) {
      toast(long, 'danger');
      return;
    }
    const other = b.items.find((x) => x.id === d0.id && x.op !== 'change');
    if (other) {
      toast(`‘${d0.name}’은(는) 이미 바구니에 ${OP_LABEL[other.op]}(으)로 있습니다 — 먼저 빼세요`, 'info');
      return;
    }
    // 코드 — 규격 · 코드값을 담기 전에 본다(rules). 고치기 전 목록을 넘겨 줄에 없는 상위 값 · 유효기간을 지킨다(T-P3-903)
    const code = d0.kind === 'code' ? codeChange(d0, Object.fromEntries(Object.entries(changed).map(([l, x]) => [l, x[1]])), withBasketDomains(dctx?.dict ?? [], b.items), b.items.find((x) => x.id === d0.id)?.codeVals) : null;
    const codeBad = code && ((changed['도메인'] && codeDomWhy(changed['도메인'][1])) || code.problems[0]);
    if (codeBad) {
      toast(codeBad, 'danger');
      return;
    }
    // 도메인그룹을 바꾸면 고른 그룹 id도(after.groupId — F-398 · TP3009-04)
    const nrow: BasketRow = { ...withGroupId(opRow({ ...d0, domainName: d0.relations.domain?.name ?? null }, 'change', changed), groupsOf(dctx).groups), ...(code?.codeVals ? { codeVals: code.codeVals } : {}) };
    // 단어 이름 · 약어 변경 → 쓰는 용어 변경 행 자동(목업 wordCascade · syncCascade — ‘변경 · 자동’). 구성 단어 기준이라 문맥을 기다린다
    let casc: CascadeRow[] = [];
    let manual: TermRef[] = [];
    const vers = new Map<string, number>();
    // 자동 행의 지금 도메인(용어 상세 연관) — 없으면 검사가 ‘도메인이 비어 있음’으로 막는다(BH-dictionary-177, T-P2-G6F34)
    const doms = new Map<string, string>();
    const pends = new Map<string, string>();
    /**
     * 응답을 반영해도 되나 — 패널이 살아 있고 · 계정이 같고 · 열린 폼의 대상 · 입력값이 요청 때와 같을 때만.
     * 폼을 닫는 길: 폼 [닫기](서명 '') · 다른 항목 [고치기] / 다른 변경 담기(서명 다름) · [바구니 닫기] / 다른 화면으로 이동(패널 사라짐) · 계정 바뀜(epoch).
     * 아니면 이전 응답을 버린다(바구니 · 지금 폼 · 입력은 그대로, 알림 없음).
     */
    const fresh = lateGuard(alive, () => chgSig.current);
    // 따라 바뀔 용어가 있을 때만 기다린다 — 그 밖의 변경은 누른 그 자리에서 담긴다(뒤이은 동작과 순서가 뒤바뀌지 않게)
    if (d0.kind === 'word' && d0.relations.terms.items.length && (changed['단어명'] || changed['영문약어명'])) {
      const cx = props.check ? null : (dctx ?? (await ensureDictCtx(qc, api)));
      if (!fresh()) return;
      const port = props.check ?? (cx ? rulesCheckPort(cx, saved) : check);
      const cr = cascadeOf(d0, d0.relations.terms.items, changed['단어명']?.[1] ?? d0.name, changed['영문약어명']?.[1] ?? d0.abbr, {
        sep: pol.naming.sep,
        ...(port.ready ? { analyze: (n: string, k: 'term' | 'entity-term') => port.analyze(n, k, []) } : {}),
      });
      casc = cr.rows;
      manual = cr.manual;
      // 자동 행은 읽을 때 버전(신청 itemVer)을 확인한 뒤에만 담는다(TPG6F03-06) — 하나라도 못 읽으면 아무것도 담지 않는다
      const got = await Promise.all(casc.map((c) => api.call('dictionaryGetItem', { path: { kind: c.ref.kind, id: c.ref.id } })));
      if (!fresh()) return;
      const auth = got.find((r) => !r.ok && r.status === 401);
      if (auth && !auth.ok) return goLogin(auth.status, auth.error);
      const bad = got.filter((r) => !r.ok).length;
      if (bad) {
        toast(`이 단어를 쓰는 용어 ${bad}건의 지금 버전을 확인하지 못해 담지 않았습니다 — 다시 [바구니에 반영]을 누르세요`, 'danger');
        return;
      }
      got.forEach((r, i) => {
        if (!r.ok) return;
        vers.set(casc[i]!.ref.id, r.data.ver);
        const dn = r.data.relations.domain?.name;
        if (dn) doms.set(casc[i]!.ref.id, dn);
        const pd = r.data.pending[0];
        if (pd) pends.set(casc[i]!.ref.id, pendingDoc(pd) ?? '다른 신청');
      });
    }
    // 반영 직전 한 번 더 — 기다림이 없던 길도 같은 판정(사라진 패널 · 바뀐 폼이면 담지 않는다)
    if (!fresh()) return;
    upd((now) => {
      const cur = now.items.find((x) => x.id === d0.id && x.op === 'change');
      // 기존 행을 고치면 바뀐 칸과 함께 그룹 id도 새 값으로(R1-02)
      let items = cur ? now.items.map((x) => (x === cur ? replaceChg(x, nrow) : x)) : [...now.items, nrow];
      // 이 단어가 만든 자동 행은 새 계산으로 바꾼다(손으로 고친 행 — auto 없음 — 은 그대로)
      items = items.filter((x) => x.auto !== d0.id || casc.some((c) => c.ref.id === x.id));
      for (const c of casc) {
        const ex = items.find((x) => x.id === c.ref.id);
        const row: BasketRow = { key: ex?.key ?? newRowKey(), kind: c.ref.kind, op: 'change', id: c.ref.id, ver: vers.get(c.ref.id)!, name: c.ref.name, abbr: c.ref.abbr, ...(doms.has(c.ref.id) ? { dom: doms.get(c.ref.id)! } : {}), ...(pends.has(c.ref.id) ? { pend: pends.get(c.ref.id)! } : {}), chg: c.chg, auto: d0.id, from: `단어 ‘${d0.name}’ 변경에 따름` };
        if (!ex) items.push(row);
        else if (ex.auto === d0.id) items = items.map((x) => (x === ex ? row : x));
      }
      return { ...now, id: now.id ?? newRowKey(), items };
    });
    // 참조 목록이 잘렸으면(상세는 앞 일부만 준다) 다 담았다고 알리지 않는다(TPG6F03-05)
    const refs = d0.relations.terms;
    const cut = d0.kind === 'word' && refs.total > refs.items.length;
    // 분해하지 못한 용어 안내와 참조 잘림 안내는 서로 다른 사실 — 둘 다 해당하면 둘 다 알린다(TPG6F03-R2-02)
    const man = manualText(manual, '않았습니다');
    const cutText = cut ? `이 단어를 쓰는 용어 ${refs.total}건 중 읽은 ${refs.items.length}건만 확인했습니다 — 나머지 용어는 직접 변경을 담으세요` : '';
    if (man)
      toast(`‘${d0.name}’ 변경 — 칸 ${nChanged}개를 바구니에 반영했습니다${casc.length && !cut ? ` · 이 단어를 쓰는 용어 ${casc.length}건도 함께 담김` : ''} · ${man}${cutText ? ` · ${cutText}` : ''}`, 'info');
    else if (cut) toast(`‘${d0.name}’ 변경 — 칸 ${nChanged}개를 바구니에 반영했습니다 · 이 단어를 쓰는 용어 ${refs.total}건 중 읽은 ${refs.items.length}건만 확인했습니다 — 나머지 용어는 직접 변경을 담으세요`, 'info');
    else toast(`‘${d0.name}’ 변경 — 칸 ${nChanged}개를 바구니에 반영했습니다${casc.length ? ` · 이 단어를 쓰는 용어 ${casc.length}건도 함께 담김` : ''}`, 'success');
    setChg(null);
    setDirty(false);
  };

  // 바구니 줄 작업
  const editRow = async (r: BasketRow) => {
    // 도메인분류 행은 도메인 그룹 · 분류 화면에서 고친다
    if (r.kind === 'class') {
      void nav(r.id ? `/domain-groups?sel=${encodeURIComponent(r.id)}` : '/domain-groups');
      return;
    }
    if (r.op === 'change' && r.id) {
      // 변경 행 [고치기] — 항목 상세를 읽어 변경 폼을 앞서 담은 값으로 연다(TP2204-06 · BH-dictionary-180)
      // 기다리는 사이 패널이 사라졌거나 계정이 바뀌었으면 버린다 — 앞 계정이 담아 둔 변경값을 새 계정의 폼에 채우지 않는다(TPG6F03-R3-01 · D-056)
      const fresh = lateGuard(alive);
      const d = await api.call('dictionaryGetItem', { path: { kind: r.kind, id: r.id } });
      if (!fresh()) return;
      if (!d.ok) {
        if (d.status === 401) goLogin(d.status, d.error);
        else toast(`‘${r.name}’을(를) 불러오지 못했습니다 — 다시 시도하세요`, 'danger');
        return;
      }
      setChg(d.data);
      setCv(valuesOfRow(r, d.data));
      // 바구니 먼저 보기에서 접힌 폼을 펼치고 첫 편집 칸으로(목업 840 ~ 842줄)
      setFirst(false);
      focusSel.current = '#chg-body input, #chg-body textarea, #chg-body select';
      focusNow((n) => n + 1);
      return;
    }
    if (r.op !== 'add') return;
    setFirst(false);
    const k = r.kind as FormKind;
    // F-1004: 커밋 뒤 효과로 첫 편집 칸에 — 바구니 저장(바깥 저장소)이 종류를 바꾸기 전 한 번 따로 그려질 수 있어, 그 종류의 폼으로 좁혀 옛 폼 칸을 잡지 않는다
    const f = `.rq-form[data-rq="${k === 'entity-term' ? 'entity' : k}"]:not([hidden])`;
    focusSel.current = `${f} input:not([readonly]):not([disabled]), ${f} select`;
    focusNow((n) => n + 1);
    upd((cur) => removeRow(cur, r.key));
    setKind(k);
    setChg(null);
    const v = r.vals ?? {};
    if (k === 'word') setW({ name: r.name, abbr: r.abbr ?? '', eng: v.eng ?? '', fmt: v.fmt ?? 'N', syn: v.syn ?? '', forbid: v.forbid ?? '', desc: v.desc ?? '' });
    if (k === 'term') {
      // 이름이 폼과 같아도 분석을 새로 시작한다 — 앞서 확인한 의심 후보는 풀리고(G6F5-R1-04) 옛 응답으로 담기 대기가 풀리지 않는다(G6F5-R3-02)
      // 행의 도메인은 분석이 끝나도 지킨다(목업 674줄 · G6F5-R4-01)
      putTm({ name: r.name, abbr: r.abbr ?? '', dom: r.dom ?? '', desc: v.desc ?? '' }, true);
    }
    if (k === 'entity-term') setEn({ name: r.name, abbr: r.abbr ?? '', desc: v.desc ?? '' });
    if (k === 'code') setCd(codeFormOf(r));
    if (k === 'domain') setDm({ group: v.group ?? '', cls: v.cls ?? '', type: v.dataType ?? 'C', len: v.len ?? '', scale: v.scale ?? '', allow: v.allow ?? '', sec: v.sec || '없음', basis: v.basis ?? '', desc: v.desc ?? '' });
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
  const dels = useDelStates(rows);
  const delWhy = [...dels.values()].some((x) => x.block) ? DEL_BLOCK : null;
  const block = basketBlock(rows) ?? delWhy ?? candLinkBlock(rows, !!props.canLink) ?? checkReason(b.reason) ?? (needDup && !b.dupWhy.trim() ? '신청 사유·중복 사유를 입력해야 올릴 수 있습니다' : null);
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
    // 제출 전 서버 결과가 기준 — 지금 바구니의 결과가 없으면 새로 묻는다. 답을 받지 못하면(네트워크 · 5xx) 올리지 않는다 — 바구니 · 사유는 그대로(TP3054-02 · F-1219)
    let P = server && server.sig === startSig ? server.probs : null;
    if (!P) {
      const a = await serverCheck(rows);
      if (stopped(a)) return;
      if (!a || !('probs' in a)) {
        toast(CHECK_FAIL_TEXT, 'danger');
        return;
      }
      P = a.probs;
      setServer({ sig: startSig, probs: a.probs });
    }
    // 응답 뒤 최신 바구니로 다시 본다 — 그사이 바구니가 바뀌었으면 이번 누름은 올리지 않는다(TP2204-02)
    const latest = basketSnapshot(props.uid);
    const lrows = orderRows(latest.items);
    if (requestSig(latest) !== startReq) {
      toast('바구니가 바뀌었습니다 — 확인하고 다시 누르세요', 'info');
      return;
    }
    const probsNow = P;
    const needDupNow = lrows.some((r) => (probsNow[r.key] ?? []).some(isDupWarn));
    const blockNow = basketBlock(lrows) ?? candLinkBlock(lrows, !!props.canLink) ?? checkReason(latest.reason) ?? (needDupNow && !latest.dupWhy.trim() ? '신청 사유·중복 사유를 입력해야 올릴 수 있습니다' : null);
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
      // 목업 app.js 사용자 바뀜 알림 — [새로고침] 단추(BH-dictionary-012)
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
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
    // 후보 연결(candLinks)은 후보를 처리할 수 있는 사람이 이름을 바꾸지 않은 항목에만(D-109 1)
    const send = withCandLinks(body, lrows, !!props.canLink);
    const r = await api.call('approvalsCreate', { body: send, headers: { 'Idempotency-Key': idem.key(JSON.stringify(send)) } });
    idem.settle(r);
    // 신청이 끝났거나 사전 · 다른 신청과 부딪혔으면 문맥을 다음에 다시 읽는다(세션 동안 한 번만 읽는 캐시)
    if (r.ok || r.status === 409) invalidateDictCtx(qc);
    if (r.ok) {
      if (send.candLinks) void qc.invalidateQueries({ queryKey: CAND_KEY });
      // 최신 바구니에서 실제로 올린 행 키만 뺀다 — 기다리는 사이 담은 행 · 고친 사유 칸은 남는다(TP2204-01 · R1-01)
      // 도메인분류 항목은 본문에 키가 없어 올린 바구니 행(lrows — 본문과 같은 행)의 키로 뺀다
      const sent = new Set(lrows.map((x) => x.key));
      upd((cur) => {
        const left = cur.items.filter((x) => !sent.has(x.key));
        return left.length ? { ...EMPTY_BASKET, items: left, reason: cur.reason, dupWhy: cur.dupWhy } : { ...EMPTY_BASKET };
      });
      setDirty(false);
      void nav(`/approvals?new=1&doc=${encodeURIComponent(r.data.id)}`);
      return;
    }
    const badCand = send.candLinks ? candRefused(r.status, r.error) : null;
    if (badCand) {
      upd((cur) => dropCand(cur, badCand));
      toast(CAND_REFUSED, 'danger');
      return;
    }
    const f = submitFailure(r.status, r.error, lrows);
    if (f.auth) {
      goLogin(r.status, r.error);
      return;
    }
    if (f.quiet) return; // 행위자 거절 — 셸이 다시 확인 · 안내(TP3003-02)
    setMarks(f.marks);
    toast(f.text, 'danger');
    if (f.field === 'why') {
      setWhyErr(f.text);
      document.getElementById('rq-why')?.focus();
    }
  };

  // 초안(MD-18)
  // [초안으로 보관] → ‘초안 이름’ 상자(목업 dr-box 727 ~ 734줄) — 기본 이름 ‘{첫 항목} 외 {n}건 · {시각}’ 선택
  const [drBox, setDrBox] = useState<string | null>(null);
  const drNameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (drBox !== null) drNameRef.current?.select();
    // 상자를 열 때 한 번만
  }, [drBox !== null]);
  /** 초안 목록 저장 — 성공했을 때만 true(저장 공간 부족 등). 부른 쪽은 true를 확인한 뒤에만 바구니를 바꾼다(TPG6F03-01) */
  const saveList = (L: Draft[]): boolean => {
    if (!writeDrafts(localStorage, props.uid, L)) return false;
    setDrafts(L);
    return true;
  };
  const drSave = () => {
    if (!b.items.length) {
      toast('바구니가 비어 있어 보관할 것이 없습니다', 'info');
      return;
    }
    setDrBox(`${b.items[0]!.name} 외 ${b.items.length - 1}건 · ${nowStr(new Date())}`);
  };
  const drOk = () => {
    const now = basketSnapshot(props.uid);
    if (!saveList(addDraft(readDrafts(localStorage, props.uid), (drBox ?? '').trim() || '이름 없는 초안', now, new Date(), newRowKey()))) {
      toast('초안으로 보관하지 못했습니다 — 저장 공간이 부족합니다. 초안을 정리한 뒤 다시 보관하세요(바구니는 그대로입니다)', 'danger');
      return;
    }
    upd(() => ({ ...EMPTY_BASKET }));
    setDrBox(null);
    toast('초안으로 보관했습니다 — [초안]에서 다시 불러옵니다', 'success');
  };
  const drLoad = (d: Draft, merge: boolean) => {
    setDrOpen(false);
    if (merge) {
      let n = 0;
      let s = 0;
      upd((cur) => {
        const res = addRows(cur, d.items);
        n = res.added + res.merged;
        s = res.skipped;
        return res.basket;
      });
      toast(`초안 ‘${d.name}’에서 ${n}건을 합쳤습니다${s ? ` · 중복 ${s}건 제외` : ''}`, 'info');
      return;
    }
    // 불러오기: 지금 바구니는 ‘자동 보관 · {시각}’ 초안으로, 고른 초안은 목록에서 뺀다(목업 dr-load)
    const cur = basketSnapshot(props.uid);
    const had = cur.items.length > 0;
    let L = removeDraft(readDrafts(localStorage, props.uid), d.id);
    if (had) L = addDraft(L, `자동 보관 · ${nowStr(new Date())}`, cur, new Date(), newRowKey());
    if (!saveList(L)) {
      toast(`초안 ‘${d.name}’${eulReul(d.name)} 불러오지 않았습니다 — ${had ? '지금 바구니를 초안으로 보관하지 못했습니다' : '초안 목록을 저장하지 못했습니다'}(저장 공간 부족). 초안을 정리한 뒤 다시 불러오세요`, 'danger');
      return;
    }
    upd(() => ({ ...EMPTY_BASKET, ...draftBasket(d) }));
    toast(`초안 ‘${d.name}’${eulReul(d.name)} 불러왔습니다${had ? ' — 지금 바구니는 초안으로 보관했습니다' : ''}`, 'info');
  };
  const drDel = (d: Draft) => {
    if (!saveList(removeDraft(readDrafts(localStorage, props.uid), d.id))) {
      toast('초안을 지우지 못했습니다 — 다시 시도하세요', 'danger');
      return;
    }
    toast('초안을 지웠습니다', 'info');
  };
  // [초안] 메뉴는 바깥을 누르면 닫힌다(목업 document click)
  useEffect(() => {
    if (!drOpen) return;
    const h = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest('#dr-menu, #dr-open')) setDrOpen(false);
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [drOpen]);

  const showForm = (k: FormKind) => !chg && kind === k;
  const gc = groupsOf(dctx);
  // 그 그룹의 사용 분류 + 내 바구니의 새 분류(목업 fillCls 797줄)
  const clsOf = (gname: string): Array<{ name: string; fw: string; bk?: true }> => {
    const g = gc.groups.find((x) => x.name === gname);
    if (!g) return [];
    const mine = b.items.filter((r) => r.kind === 'class' && r.op === 'add' && r.vals?.gid === g.id);
    return [...gc.classes.filter((c) => c.group === g.id), ...mine.map((r) => ({ name: r.name, fw: r.vals?.fw ?? '', bk: true as const }))];
  };
  const dty = useDomainTypes(kind === 'domain', dctx?.types);
  const tspec = typeSpec(dm.type, dty.all, dty.sysName);
  /** 불러온 항목의 타입이 고를 수 있는 목록에 없으면(사용 중지 등) 그것도 보인다 — 첫 타입을 고른 것처럼 보이지 않게 */
  const dmOff = dty.types.some((x) => x.ab === dm.type) ? null : (dty.all.find((x) => x.ab === dm.type) ?? { ab: dm.type });
  const dmLen = tspec.lenOn ? dm.len : '';
  const dmSc = tspec.scOn ? dm.scale : '';
  const dmName = domainName({ ...dm, len: dmLen, scale: dmSc }, pol, dty.all);
  // 코드 폼 — 고를 수 있는 도메인 · 처음 값(T-P3-903)
  const cdDoms = useMemo(() => codeDomains(dctx?.dict ?? [], b.items), [dctx, b.items]);
  /** 코드값이 지킬 도메인 규격 — 사전 값 위에 바구니의 도메인(T-P3-902) */
  const cdDict = useMemo(() => withBasketDomains(dctx?.dict ?? [], b.items), [dctx, b.items]);
  const cdv = codeFormDefaults(cd, cdDoms, systems);
  const onForm = () => setDirty(true);
  // 배너의 항목 이름 링크(목업 rq-warn data-goq 683줄) — 그 바구니 줄로 스크롤 · 1.8초 강조 · [고치기](없으면 사유 칸)에 포커스
  const [flash, setFlash] = useState('');
  const goRow = (name: string) => {
    const r = rows.find((x) => x.name === name);
    const tr = r ? [...document.querySelectorAll<HTMLElement>('#q-body tr[data-key]')].find((x) => x.dataset.key === r.key) : null;
    if (!r || !tr) return;
    tr.scrollIntoView({ block: 'center' });
    setFlash(r.key);
    setTimeout(() => setFlash((k) => (k === r.key ? '' : k)), 1800);
    tr.querySelector<HTMLElement>('[data-edit], input')?.focus();
  };
  // 도메인 입력 중 검사(목업 chkDom 806 ~ 810줄) — 막는 문제만, 문맥이 있을 때만. 배지: 통과 · 이미 있음 · 규칙 확인
  const dmProbs = useMemo(() => {
    if (!check.ready || kind !== 'domain') return null;
    if (dmName === '—') return null;
    const sys = onlySystem(dty.all.find((x) => x.ab === dm.type));
    return check.check({ key: '_live', kind: 'domain', op: 'add', name: dmName, abbr: '', vals: { group: dm.group, sec: dm.sec }, ...(sys ? { scope: { code: sys, name: dty.sysName(sys) ?? sys } } : {}) }, b.items);
  }, [check, kind, dm, dmName, dty, b.items]);
  const dmLive = useMemo(() => dmProbs?.filter((p) => p.lvl === 'block') ?? null, [dmProbs]);
  /** 보안 속성 경고(고유식별 · 민감인데 암호화 없음 — T-P3-803). 막음이면 dm-err에 나온다 */
  const dmSecWarn = dmProbs?.find((p) => p.f === 'security' && p.lvl === 'warn')?.msg ?? '';
  const dmDup = !!dmLive?.some((p) => /사전에 있음|신청 중/.test(p.msg));

  return (
    <aside className={first ? 'rpanel wide open bk-first' : 'rpanel wide open'} id="pn-request" aria-label="바구니 · 신청하기">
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
                      {d.items.length}건 · {nowStr(new Date(d.at))}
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
                    <button className="btn sm ghost" type="button" aria-label={`${d.name} 초안 지우기`} onClick={() => drDel(d)}>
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
        <div className="u-mt-8 u-flex u-gap-8 u-ai-c rq-kinds">
          <label htmlFor="rq-scope" className="caption">
            새 항목 적용 범위
          </label>
          <select className="input u-w-200" id="rq-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">기관 공통</option>
            {systems.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
          <span className="caption muted">기관 사전은 하나 — 시스템 전용 항목도 이름 · 약어는 기관 전체에서 겹칠 수 없습니다</span>
        </div>
      </div>
      <div className="rp-body" ref={bodyRef}>
        {drBox !== null ? (
          <div className="banner info u-mb-12" id="dr-box">
            <Icon name="info" size={14} />
            <div className="grow">
              <label htmlFor="dr-name" className="caption">
                초안 이름
              </label>
              <input
                className="input u-mt-4"
                id="dr-name"
                ref={drNameRef}
                value={drBox}
                onChange={(e) => setDrBox(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') drOk();
                }}
              />
              <div className="flex u-mt-8">
                <span className="caption muted">보관하면 바구니는 비워집니다</span>
                <span className="grow" />
                <button className="btn ghost sm" type="button" id="dr-x" onClick={() => setDrBox(null)}>
                  취소
                </button>
                <button className="btn sm primary" type="button" id="dr-ok" onClick={drOk}>
                  보관
                </button>
              </div>
            </div>
          </div>
        ) : null}
        <button
          className="btn sm u-w-full u-mb-12"
          type="button"
          id="bk-newform"
          hidden={!first}
          onClick={() => {
            setFirst(false);
            setTimeout(() => bodyRef.current?.querySelector<HTMLElement>('.rq-form:not([hidden]) input:not([readonly]), .rq-form:not([hidden]) textarea')?.focus(), 0);
          }}
        >
          <Icon name="plus" size={14} />새 항목 쓰기 (단어 · 도메인 · 용어 · 엔터티 용어 · 코드)
        </button>
        {props.open.cand ? (
          <div className="banner info u-mb-12" id="cand-band">
            <Icon name="info" size={14} />
            <div className="grow">
              <b>{candBannerHead(props.open.cand, eulReul)}</b>
              {candBannerRest(props.open.cand, !!props.canLink)}
            </div>
          </div>
        ) : null}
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
                    {f.ui === 'codedom' ? (
                      <CodeDomField id={`cf-${i}`} value={v} doms={cdDoms} onChange={on} />
                    ) : f.ui === 'codevals' ? (
                      <textarea className="input mono" id={`cf-${i}`} rows={5} value={v} onChange={(e) => on(e.target.value)} />
                    ) : f.ui === 'area' ? (
                      <textarea className="input" id={`cf-${i}`} rows={2} value={v} onFocus={selAll} onChange={(e) => on(e.target.value)} />
                    ) : f.ui === 'sec' ? (
                      <div className="field-row">
                        <KindSelect id={`cf-${i}`} value={v} onChange={on} />
                        <EncSelect id={`cf-${i}-e`} label="암호화" value={v} onChange={on} />
                      </div>
                    ) : f.l === BASIS_LABEL ? (
                      <BasisInput id={`cf-${i}`} value={v} off={noPrivacy(cv[SEC_LABEL] ?? fields.find((x) => x.l === SEC_LABEL)?.cur ?? '')} onChange={on} />
                    ) : f.ui === 'scope' ? (
                      <select className="input" id={`cf-${i}`} value={v} onChange={(e) => on(e.target.value)}>
                        {(systems.some((s) => s.code === v) || v === SCOPE_COMMON ? scopeOptions(systems) : [...scopeOptions(systems), [v, v] as [string, string]]).map(([val, t]) => (
                          <option key={val} value={val}>
                            {t}
                          </option>
                        ))}
                      </select>
                    ) : f.ui === 'sys' ? (
                      <select className="input" id={`cf-${i}`} value={v} onChange={(e) => on(e.target.value)}>
                        {(v === '' || systems.some((s) => s.code === v) ? sysOptions(systems) : [...sysOptions(systems), [v, v] as [string, string]]).map(([val, t]) => (
                          <option key={val} value={val}>
                            {t}
                          </option>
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
                    <div className="cur">지금: {f.cur.replace(/\n/g, ' · ') || '(빈 값)'}</div>
                    <div className="cur u-warning" data-msg={i}>
                      {mod && f.ui === 'codevals' ? (
                        <CodeDiff before={f.cur} after={v} />
                      ) : mod
                        ? chgNote(chg, f.l, v.trim(), {
                            clash: !!dctx?.dict.some((x) => x.id !== chg.id && x.kind === chg.kind && x.name === v.trim() && x.ver > 0),
                            terms: chg.relations.terms.items,
                            total: chg.relations.terms.total,
                            use: chg.usageTotal,
                            cascade: cascOpts,
                            eunNeun,
                          })
                        : ''}
                    </div>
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
        <div className="rq-form" data-rq="code" hidden={!showForm('code')} onInput={onForm}>
          <CodeFormFields v={cdv} set={setCd} doms={cdDoms} systems={systems} dict={cdDict} inv={inv} onAdd={() => void add(codeRow(cdv, systems, cdDict), () => setCd(C0))} />
        </div>
        <div className="rq-form" data-rq="entity" hidden={!showForm('entity-term')} onInput={onForm}>
          <div className="field">
            <label htmlFor="en-name">엔터티명 *</label>
            <input className="input" id="en-name" aria-invalid={inv('en-name')} value={en.name}
              onFocus={selAll}
              onChange={(e) => {
                // 공백만 바뀌면(정규화한 이름이 같으면) 분석 · 자동 약어를 그대로 둔다 — 다시 분석하지 않으니 지우면 담기가 막힌다(R2-02)
                if (e.target.value.trim() === enName) {
                  setEn({ ...en, name: e.target.value });
                  return;
                }
                // 이름이 바뀌는 즉시 이전 자동 약어를 비운다(목업 625 · 644 · R1-04)
                const n = renameAbbr(en.abbr, enAuto.current);
                enAuto.current = n.auto;
                setEn({ ...en, name: e.target.value, abbr: n.abbr });
                setEnDone(''); // 분석을 처음부터(같은 이름으로 돌아와도 다시 채운다 — 목업 analysed = '')
              }}
            />
            <span className="help">마지막 단어가 엔터티 분류어(기본 · 내역 · 이력 · 관계)이면 물리명 접미가 정해집니다 — 예: 산출물기본 → DLVRBL_M</span>
          </div>
          <div className="card u-bg2 u-mb-12">
            <div className="caption muted">분석 결과</div>
            <div id="en-res" className="u-mt-4">
              {enAnalysis ? <EntityRes a={enAnalysis} /> : '—'}
            </div>
          </div>
          {!check.ready ? (
            <div className="field">
              <label htmlFor="en-abbr">영문약어명 *</label>
              <input className="input mono" id="en-abbr" aria-invalid={inv('en-abbr')} value={en.abbr} onFocus={selAll} onChange={(e) => setEn({ ...en, abbr: e.target.value })} />
              <span className="help">자동 분석 준비 중 — 영문약어명을 직접 쓰세요(신청 때 서버가 검사합니다)</span>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="en-desc">설명</label>
            <textarea className="input" id="en-desc" rows={2} value={en.desc} onChange={(e) => setEn({ ...en, desc: e.target.value })} />
          </div>
          <div className="flex">
            <span className="grow" />
            <button
              className="btn"
              type="button"
              id="add-entity"
              onClick={() => {
                // 목업 add-entity: 모르는 단어가 있으면 담지 않는다
                const a = check.ready && enName ? check.analyze(enName, 'entity-term', b.items) : null;
                if (a && a.unknown.length) {
                  toast('모르는 단어가 있습니다 — 단어를 먼저 바구니에 담으세요', 'danger');
                  return;
                }
                void add(entityRow({ ...en, abbr: a ? a.abbr : en.abbr, ...(a ? { parts: a.parts.map((p) => p.w) } : {}) }), () => setEn(E0));
              }}
            >
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="rq-form" data-rq="domain" hidden={!showForm('domain')} onInput={onForm}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-grp">도메인 그룹 *</label>
              <select className="input" id="dm-grp" aria-invalid={inv('dm-grp')} value={dm.group} onChange={(e) => setDm({ ...dm, group: e.target.value, cls: clsOf(e.target.value)[0]?.name ?? '' })}>
                {gc.groups.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="dm-fw">
                도메인분류 * <span className="faint">도메인 이름의 앞부분 · 연결 형식단어</span>
              </label>
              <select className="input" id="dm-fw" aria-invalid={inv('dm-fw')} value={dm.cls} onChange={(e) => setDm({ ...dm, cls: e.target.value })}>
                {clsOf(dm.group).length ? (
                  clsOf(dm.group).map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} · 형식단어 {c.fw}
                      {c.bk ? ' (바구니)' : ''}
                    </option>
                  ))
                ) : (
                  <option value="">(이 그룹에 분류 없음)</option>
                )}
              </select>
              <span className="help">
                분류가 없으면{' '}
                <a
                  href="/domain-groups"
                  onClick={(e) => {
                    e.preventDefault();
                    void nav('/domain-groups');
                  }}
                >
                  도메인 그룹 · 분류
                </a>
                에서 신청
              </span>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-type">논리 타입 *</label>
              <select className="input" id="dm-type" value={dm.type} onChange={(e) => setDm({ ...dm, type: e.target.value })}>
                {dmOff ? <option value={dmOff.ab}>{'name' in dmOff ? `${typeLabel(dmOff, dty.sysName)}${dmOff.status === '중지' ? ' — 사용 중지' : ''}` : dmOff.ab}</option> : null}
                {dty.types.map((t) => (
                  <option key={t.ab} value={t.ab}>
                    {typeLabel(t, dty.sysName)}
                  </option>
                ))}
              </select>
              <span className="help" id="dm-type-h">
                {tspec.help}
              </span>
            </div>
            <div className="field">
              <label htmlFor="dm-len" id="dm-len-l">
                {tspec.lenLabel}
              </label>
              <input className="input mono" id="dm-len" aria-invalid={inv('dm-len')} disabled={!tspec.lenOn} value={tspec.lenOn ? dm.len : ''} onFocus={selAll} onChange={(e) => setDm({ ...dm, len: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dm-sc">
                소수점 <span className="faint">정밀도 타입만</span>
              </label>
              <input className="input mono" id="dm-sc" placeholder="—" disabled={!tspec.scOn} value={tspec.scOn ? dm.scale : ''} onFocus={selAll} onChange={(e) => setDm({ ...dm, scale: e.target.value })} />
            </div>
          </div>
          <div className="card u-bg2 u-mb-12">
            <div className="caption muted">자동 생성 · 형식단어 + 축약명 + 길이</div>
            <div className="flex">
              <b className="mono" id="dm-name" style={{ fontSize: 15 }}>
                {dmName}
              </b>
              <span className="caption faint">
                {dty.sysLabel ? (
                  <>
                    · <span id="dm-sysn">{dty.sysLabel}</span>{' '}
                    <span className="mono" id="dm-phys">
                      {dty.phys(dm.type, dmLen, dmSc)}
                    </span>{' '}
                  </>
                ) : null}
                · PostgreSQL 기본{' '}
                <span className="mono" id="dm-pg">
                  {dty.pg(dm.type, dmLen, dmSc)}
                </span>
              </span>
              <span className="grow" />
              {dmLive ? (
                <span className={`badge ${dmLive.length ? (dmDup ? 'b-warning' : 'b-danger') : 'b-success'}`} id="dm-dup">
                  {dmLive.length ? (dmDup ? '이미 있음 · 기존 도메인 사용' : '규칙 확인') : '중복 없음 · 규칙 통과'}
                </span>
              ) : null}
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="dm-allow">허용 값 범위 · 포맷</label>
              <input className="input mono" id="dm-allow" value={dm.allow} onFocus={selAll} onChange={(e) => setDm({ ...dm, allow: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dm-sec">보안 속성</label>
              <KindSelect id="dm-sec" value={dm.sec} onChange={(sec) => setDm({ ...dm, sec })} />
              <span className="help">이 도메인을 쓰는 속성이 상속합니다</span>
            </div>
            <div className="field">
              <label htmlFor="dm-enc">암호화</label>
              <EncSelect id="dm-enc" value={dm.sec} onChange={(sec) => setDm({ ...dm, sec })} />
              <span className="help u-warning" id="dm-sec-w" role="status">
                {dmSecWarn}
              </span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="dm-basis">법정 근거</label>
            <BasisInput id="dm-basis" invalid={inv('dm-basis')} value={dm.basis} off={noPrivacy(dm.sec)} onChange={(basis) => setDm({ ...dm, basis })} />
          </div>
          <div className="field">
            <label htmlFor="dm-desc">설명</label>
            <textarea className="input" id="dm-desc" rows={2} value={dm.desc} onChange={(e) => setDm({ ...dm, desc: e.target.value })} />
          </div>
          <div className="caption u-danger u-mb-8" id="dm-err">
            {dmLive?.length ? dmLive.map((p) => p.msg).join(' · ') : err && err.field.startsWith('dm-') ? err.text : ''}
          </div>
          <div className="flex">
            <span className="grow" />
            <button className="btn" type="button" id="add-domain" onClick={() => void add(domainRow({ ...dm, gid: gc.groups.find((g) => g.name === dm.group)?.id ?? '', len: dmLen, scale: dmSc }, pol, dty.all, dty.sysName, dty.types), () => setDm(D0))}>
              바구니에 담기
            </button>
          </div>
        </div>
        <div className="rq-form" data-rq="word" hidden={!showForm('word')} onInput={onForm}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-name">단어명 *</label>
              <input className="input" id="wd-name" aria-invalid={inv('wd-name')} value={w.name} onFocus={selAll} onChange={(e) => setWf('name', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wd-abbr">
                영문약어명 * <span className="faint" id="wd-lim">{wordAbbrLimit(pol)}</span>
              </label>
              <input className="input mono" id="wd-abbr" aria-invalid={inv('wd-abbr')} value={w.abbr} onFocus={selAll} onChange={(e) => setWf('abbr', e.target.value)} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-eng">영문명</label>
              <input className="input" id="wd-eng" value={w.eng} onFocus={selAll} onChange={(e) => setWf('eng', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wd-fmt">형식단어</label>
              <select className="input" id="wd-fmt" value={w.fmt} onChange={(e) => setWf('fmt', e.target.value)}>
                <option value="N">아니오</option>
                <option value="Y">예 — 용어의 끝에 오는 분류어</option>
              </select>
            </div>
          </div>
          {w.fmt === 'Y' ? (
            <div className="caption muted" id="wd-cls-f">
              형식단어를 도메인분류에 잇는 일은{' '}
              <a
                href="/domain-groups"
                onClick={(e) => {
                  e.preventDefault();
                  void nav('/domain-groups');
                }}
              >
                도메인 그룹 · 분류
              </a>
              에서 분류의 ‘연결 형식단어’로 합니다(같은 신청에 함께 담으면 순서대로 반영)
            </div>
          ) : null}
          <div className="field-row">
            <div className="field">
              <label htmlFor="wd-syn">
                이음동의어 <span className="faint">쉼표로 구분 · 검색하면 이 단어로 안내</span>
              </label>
              <input className="input" id="wd-syn" value={w.syn} onChange={(e) => setWf('syn', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="wd-forbid">
                금칙어 <span className="faint">쓰면 안 되는 표기</span>
              </label>
              <input className="input" id="wd-forbid" value={w.forbid} onChange={(e) => setWf('forbid', e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="wd-desc">설명</label>
            <input className="input" id="wd-desc" value={w.desc} onChange={(e) => setWf('desc', e.target.value)} />
          </div>
          <div className="caption u-danger u-mb-8" id="wd-err" role="status">
            {/* 실시간 칸 규칙이 먼저, 없을 때만 담기 때의 필수 입력 오류(F-382) */}
            {wordLive.length ? wordLive.map((p) => p.msg).join(' · ') : (wdErr?.text ?? '')}
          </div>
          {sim ? (
            <div className="banner warning" id="wd-sim">
              <Icon name="warn" size={14} />
              <div id="wd-sim-t">
                비슷한 표준이 있습니다:{' '}
                <b>
                  {sim.name} {sim.abbr}
                </b>
                ({srcName(sim)}). 같은 뜻이면 기존 단어를 쓰세요. 다르면 바구니에서 중복 허용 사유를 적습니다.
              </div>
            </div>
          ) : null}
          <div className="flex u-mt-8">
            <span className="grow" />
            <button className="btn" type="button" id="add-word" onClick={() => void add(wordRow({ ...w, abbr: abbrCase(w.abbr, pol, 'word') }), () => setW(W0))}>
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
              onChange={(e) => {
                // 공백만 바뀌면(정규화한 이름이 같으면) 분석 완료 상태 · 자동 약어를 그대로 둔다 — 다시 분석하지 않으니 지우면 담기가 막힌다(R2-02)
                if (e.target.value.trim() === tmName) {
                  setTm({ ...tm, name: e.target.value });
                  return;
                }
                // 이름이 바뀌는 즉시 이전 자동 약어를 비운다(목업 656 · R1-04)
                const n = renameAbbr(tm.abbr, tmAuto.current);
                tmAuto.current = n.auto;
                // 분석을 처음부터(같은 이름으로 돌아와도 다시 채운다 — 목업 analysed = '')
                putTm({ ...tm, name: e.target.value, abbr: n.abbr });
              }}
            />
            <span className="help">입력을 멈추면 자동으로 분석합니다</span>
          </div>
          <div className="section-t">
            분석 결과 <span className="badge" id="tm-n">{!tmName ? '—' : tmBusy ? '분석 중…' : analysis ? (analysis.ok ? '후보 1' : '확인 필요') : '—'}</span>
          </div>
          <div id="tm-cands">{analysis ? <TermCand a={analysis} hold={susHold} onPick={() => {
                anDo({ t: 'confirm', req: an.req });
                // 문맥 없을 때(서버 분해) — 확인한 분해의 약어로 채운다(사람이 고쳐 쓴 약어는 둔다 — autoAbbr)
                if (!check.ready && analysis.ok) {
                  const n = autoAbbr(tm.abbr, tmAuto.current, analysis.abbr);
                  tmAuto.current = n.auto;
                  setTm({ ...tm, abbr: n.abbr });
                }
              }} /> : null}</div>
          <div className="field-row u-mt-12">
            <div className="field">
              <label htmlFor="tm-abbr">용어 영문약어명{check.ready ? '' : ' *'}</label>
              <input
                className="input mono"
                id="tm-abbr"
                aria-invalid={inv('tm-abbr')}
                value={check.ready ? (analysis?.ok && !susHold ? analysis.abbr : '') : tm.abbr}
                readOnly={check.ready}
                onFocus={selAll}
                onChange={(e) => setTm({ ...tm, abbr: e.target.value })}
              />
              <span className="help" id="tm-abbr-h">
                {susHold
                  ? SUS_HELP
                  : !check.ready
                    ? '자동 분석 준비 중 — 영문약어명을 직접 쓰세요(신청 때 서버가 검사합니다)'
                    : analysis
                    ? analysis.ok
                      ? `구성 단어 약어를 _로 결합 · ${analysis.abbr.length}/30자`
                      : '분석이 끝나야 정해집니다'
                    : '구성 단어 약어를 _로 결합'}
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
              onClick={() => {
                // 분석이 끝나지 않았거나 분해할 수 없으면 담지 않는다(목업 add-term) — 문맥이 없을 때는 직접 쓴 약어로
                // 사전 문맥 없이 지금 회차의 서버 분해를 기다리는 중이면 의심 여부를 모르니 담지 않는다(G6F5-R1-05 · R3-02)
                const block = termAddBlock(tv, check.ready);
                if (block === 'wait') {
                  toast('용어명을 바꾼 뒤 분석이 끝나지 않았거나 분해할 수 없습니다 — 분석 결과를 확인하세요', 'danger');
                  return;
                }
                // 1음절 분해 의심을 확인하지 않았으면 담지 않는다(목업 add-term 662줄 · F-798)
                if (block === 'sus') {
                  toast(SUS_ADD, 'danger');
                  return;
                }
                void add(
                  termRow({
                    ...tm,
                    abbr: check.ready ? (analysis?.ok ? analysis.abbr : '') : tm.abbr,
                    ...(check.ready && analysis ? { parts: analysis.parts.map((p) => p.w), from: `분해: ${analysis.parts.map((p) => p.w).join(' + ')}` } : {}),
                  }),
                  () => putTm(T0),
                );
              }}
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
              rows.map((r) => <QueueRow key={r.key} r={r} del={dels.get(r.key)} mark={marks[r.key]} flash={flash === r.key} problems={probs[r.key] ?? []} onDel={() => upd((cur) => ({ ...removeRow(cur, r.key), items: cur.items.filter((x) => x.key !== r.key && (!r.id || x.auto !== r.id)) }))} onEdit={() => void editRow(r)} onWhy={(v) => setWhy(r.key, v)} />)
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
                    <a
                      href="#"
                      data-goq={n}
                      onClick={(e) => {
                        e.preventDefault();
                        goRow(n);
                      }}
                    >
                      {n}
                    </a>
                    : {m.join(' · ')}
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
                {lv ? lv.da : '처리할 DA는 신청 뒤 결재함에서 확인합니다'}
              </div>
            </div>
          </div>
          {/* 최종 승인 — 기관 설정에서 끄면 단계를 숨긴다(목업 rq-final, 결재선 미리보기 linePreview.final) */}
          {!lv || lv.final !== null ? (
            <div className="al-step" id="rq-final">
              <span className="pt" />
              <div>
                <b>최종 승인 (기관 담당자)</b> <span className="caption faint">기관 설정 사용 중</span>
                <div className="caption muted" id="ow-cnt">
                  {lv ? lv.final : '기관 결재 정책대로 — 신청 뒤 결재함에서 확인합니다'}
                </div>
              </div>
            </div>
          ) : null}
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

/**
 * 신청 패널 — 계정마다 새로 만든다(TPG6F03-R3-01 · D-056: 계정이 바뀌면 앞 계정의 상태를 쓰지 않는다).
 * 같은 주소에서 dict.request가 있는 다른 계정으로 바뀌면 이 자리는 그대로 남는다. key = 계정 id라 안쪽(폼 값 · 열린 변경 폼 · 초안 목록 · 기다리던 응답)은 버려지고 새 계정으로 다시 만들어진다.
 * 여는 값(open)은 여는 쪽 화면이 들고 있어 계정이 바뀌어도(패널이 내려갔다 다시 떠도) 남는다 — 값에 적힌 만든 계정(open.by)이 지금 계정이 아니면 openForAccount로 그 계정의 것을 뺀다(TPG6F03-R4-01).
 * 닫힘 · 열림은 바꾸지 않는다(여는 쪽이 정한다). uid는 세션 확인 뒤의 나(useMeData)라 비어 있는 때가 없다 — 로드 전후로 key가 달라져 입력이 사라지는 길이 없다.
 */
export function RequestPanel(props: PanelProps) {
  return <PanelBody key={props.uid} {...props} open={openForAccount(props.open, props.uid)} />;
}

/**
 * 조회 전용 바구니(목업 779 ~ 783줄 · BH-dictionary-192) — dict.request가 없는 사용자가 상단 바 바구니(?basket=1)로 왔을 때.
 * 담긴 항목과 이유만 보인다. 신청 · 초안 · 담기 · 빼기 · 고치기 단추가 없고 서버 요청(검사 · 문맥 · 신청)도 하지 않는다.
 */
export function ReadOnlyBasket(props: { uid: string; onClose: () => void }) {
  const [b] = useBasket(props.uid);
  const rows = orderRows(b.items);
  return (
    <aside className="rpanel wide open" id="pn-request" aria-label="바구니 · 신청하기">
      <div className="rp-head">
        <div className="t">
          <h2>바구니 · 신청하기</h2>
          <button className="iconbtn close u-w-28 u-h-28" type="button" aria-label="바구니 닫기 — 담은 항목은 그대로" title="바구니 닫기 — 담은 항목은 그대로" onClick={props.onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
      </div>
      <div className="rp-body">
        <div className="banner u-mb-12" id="rq-ro">
          <Icon name="info" size={14} />
          <div>조회 전용 — {requestDenyText()}</div>
        </div>
        <table className="tbl qtbl">
          <tbody id="q-body">
            {rows.length ? (
              rows.map((r) => (
                <tr data-key={r.key} key={r.key}>
                  <td className="qitem">
                    <div className="qline">
                      <span className="badge">{r.op === 'change' && r.auto ? '변경 · 자동' : `${OP_LABEL[r.op]} · ${BASKET_KIND_NAME[r.kind]}`}</span>
                      <b>{r.name}</b>
                    </div>
                    <div className="caption">
                      <span className="mono">{r.abbr ?? ''}</span>
                      {r.dom ? ` · ${r.dom}` : ''}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr className="er">
                <td className="caption muted u-tc u-p-16">바구니가 비어 있습니다</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="rp-foot">
        <span className="grow" />
        <button className="btn" type="button" onClick={props.onClose}>
          취소
        </button>
      </div>
    </aside>
  );
}

/** 도메인 그룹 id → 이름(도메인분류 줄에서만 목록을 읽는다) */
function GroupName({ id }: { id: string }) {
  return <>{useGroupName(true)(id)}</>;
}

function QueueRow({ r, del, mark, flash, problems, onDel, onEdit, onWhy }: { r: BasketRow; del?: DelState | undefined; mark?: string; flash?: boolean; problems: CheckProblem[]; onDel: () => void; onEdit: () => void; onWhy: (v: string) => void }) {
  const bad = blocking(problems);
  const ws = warnings(problems);
  const auto = r.op === 'change' && !!r.auto;
  const tag = auto ? '변경 · 자동' : `${OP_LABEL[r.op]} · ${BASKET_KIND_NAME[r.kind]}`;
  const ks = Object.keys(r.chg ?? {});
  // 다시 신청으로 돌아온 도메인분류 행은 그룹이 id뿐이다 — 이름으로 보인다(id가 아닌 글은 그대로)
  const chgText = (k: string, v: string): ReactNode => (r.kind === 'class' && k === '도메인그룹' && v ? <GroupName id={v} /> : v || '(빈 값)');
  let sub: ReactNode;
  let st: ReactNode;
  if (r.op === 'retire' || r.op === 'delete') {
    sub = <input className="input u-mt-4" data-why={r.key} aria-label={`${r.name} ${OP_LABEL[r.op]} 사유`} placeholder={`${OP_LABEL[r.op]} 사유 *`} value={r.why ?? ''} onChange={(e) => onWhy(e.target.value)} />;
    const dw = del?.warn ?? delWarn(r);
    st = del?.block ? (
      <span className="badge b-danger" title={del.block}>
        삭제 불가
      </span>
    ) : dw ? (
      <span className="badge b-warning" title={`모델 사용처 ${r.use}곳 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로`}>
        {dw}
      </span>
    ) : (
      <span className="caption muted">{r.use === undefined ? '사유 필수' : `사용처 ${r.use}곳`}</span>
    );
  } else if (r.op === 'change') {
    sub = ks.length ? (
      ks.map((k) => r.kind === 'code' && k === VALS_LABEL ? (
        <div key={k}>
          <b className="caption">{k}</b>
          <CodeDiff before={r.chg![k]![0]} after={r.chg![k]![1]} />
        </div>
      ) : (
        <div className="caption" key={k}>
          <b>{k}</b> <span className="old-v">{chgText(k, r.chg![k]![0])}</span> → {chgText(k, r.chg![k]![1])}
        </div>
      ))
    ) : (
      <span className="caption u-warning">바꾼 칸이 없습니다 — [고치기]</span>
    );
    st = ks.length ? <span className="badge b-success">칸 {ks.length}</span> : <span className="badge b-warning">확인</span>;
    if (auto) {
      sub = (
        <>
          <div className="caption muted">{r.from || '단어 변경에 따름'}</div>
          {sub}
        </>
      );
      st = r.pend ? <span className="badge b-warning">{r.pend} 진행 중</span> : <span className="badge b-info">함께 반영</span>;
    }
  } else {
    sub = (
      <>
        <div className="caption">
          <span className="mono">
            {r.kind === 'class' ? (
              <>
                {[r.vals?.fw, r.vals?.group].filter(Boolean).join(' · ')}
                {!r.vals?.group && r.vals?.gid ? (
                  <>
                    {r.vals.fw ? ' · ' : ''}
                    <GroupName id={r.vals.gid} />
                  </>
                ) : null}
              </>
            ) : (
              (r.abbr ?? '')
            )}
          </span>
          {r.kind === 'code' ? (
            ` · 코드값 ${r.codeVals?.length ?? 0}개`
          ) : r.dom || (r.kind === 'domain' && domainPhys(r.vals)) ? (
            <>
              {' '}
              · <span className="mono">{r.dom || domainPhys(r.vals)}</span>
            </>
          ) : null}
          {r.scope && r.kind !== 'code' ? ` · ${r.scope.name} 전용` : null}
        </div>
        {r.dep?.length ? <div className="caption muted">함께 올린 {r.dep.join(' · ')} 다음에 판정</div> : null}
        {r.from ? <div className="caption faint">{r.from}</div> : null}
      </>
    );
    st = <span className="caption muted">통과</span>;
  }
  // 비슷한 약어 경고가 있는 새 항목은 ‘약어 중복 사유’(목업 drawQueue similar — 아래 중복 허용 사유 칸으로 답한다)
  const dupOnly = r.op === 'add' && !bad.length && ws.some((p) => p.f === 'abbr' && /비슷한 약어/.test(p.msg));
  if (dupOnly) st = <span className="badge b-warning">약어 중복 사유</span>;
  else if (bad.length || ws.length) {
    st = bad.length ? <span className="badge b-danger">막힘</span> : <span className="badge b-warning">경고</span>;
  }
  const back = r.back ? <div className="caption u-danger">반려되어 돌아옴 · {r.back}</div> : null;
  return (
    <tr data-key={r.key} className={mark || flash ? 'sel' : undefined}>
      <td className="qitem">
        <div className="qline">
          <span className="badge">{tag}</span>
          <b>{r.name}</b>
        </div>
        {sub}
        {back}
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
        {auto ? (
          <span className="caption muted" title="단어 행을 빼면 함께 빠집니다">
            자동
          </span>
        ) : null}
        {auto ? null : r.op === 'change' ? (
          <button className="iconbtn sm" type="button" data-edit={r.key} aria-label={`${r.name} 고치기`} title="고치기" onClick={onEdit}>
            <Icon name="edit" size={14} />
          </button>
        ) : null}
        {r.op === 'add' && r.kind !== 'class' ? (
          <button className="iconbtn sm" type="button" data-edit={r.key} aria-label={`${r.name} 폼으로 불러와 고치기`} title="폼으로 불러와 고치기" onClick={onEdit}>
            <Icon name="edit" size={14} />
          </button>
        ) : null}
        {/* 자동 행은 빼기 단추 없이 ‘자동’만 — 단어 행을 빼면 함께 빠진다(목업 dictionary.html 504줄) */}
        {auto ? null : (
          <button className="iconbtn sm" type="button" data-del={r.key} aria-label={`${r.name} 바구니에서 빼기`} title="바구니에서 빼기" onClick={onDel}>
            <Icon name="x" size={14} />
          </button>
        )}
      </td>
    </tr>
  );
}

const eunNeun = (w: string) => josa(w, '은/는').slice(w.length);

/** 분해 조각(목업 analyse · anEntity): 미등록 빨강 ‘{w}?’ · 바구니 ‘{w}(바구니)’ · 승인 전 ‘{w}(승인 전 · 문서)’ */
function Parts({ parts }: { parts: Analysis['parts'] }) {
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i ? ' + ' : ''}
          {p.unknown ? (
            <b className="u-danger">{p.w}?</b>
          ) : p.basket ? (
            <span className="u-accent">{p.w}(바구니)</span>
          ) : p.ok !== false ? (
            p.w
          ) : (
            <span className="u-warning">
              {p.w}(승인 전{p.doc ? ` · ${p.doc}` : ''})
            </span>
          )}
        </Fragment>
      ))}
    </>
  );
}

/** 용어 분석 후보(목업 analyse 643 ~ 652줄) */
function TermCand({ a, hold = false, onPick }: { a: Analysis; hold?: boolean; onPick?: () => void }) {
  const un = a.unknown.join(', ');
  return (
    <>
      {/* 분해 결과를 누르면 확인(목업 660줄 — 의심 후보도 눌러 확인하면 그 약어를 쓴다) */}
      <div className={`cand${hold ? '' : ' on'}`} onClick={onPick}>
        <input type="radio" checked={!hold} onChange={onPick} aria-label="분해 결과" />
        <div className="grow">
          <Parts parts={a.parts} />
        </div>
        <span className="mono">{a.ok ? a.abbr : '—'}</span>
        {a.ok ? (
          a.sus ? (
            <span className="badge b-warning">? 의심 · 1음절</span>
          ) : (
            <i data-ic="check">
              <Icon name="check" size={14} />
            </i>
          )
        ) : a.unknown.length ? (
          <span className="badge b-danger">미등록 단어</span>
        ) : (
          <span className="badge b-warning">구성 단어 승인 전</span>
        )}
      </div>
      {!a.ok ? (
        <div className="caption u-mt-4">
          {a.unknown.length ? `‘${un}’${eunNeun(un)} 사전에 없는 단어입니다 — 단어부터 신청하세요.` : `‘${a.pending.join(', ')}’ 단어가 아직 승인 전입니다 — 승인 뒤 다시 분석됩니다.`}
        </div>
      ) : null}
    </>
  );
}

/** 엔터티 용어 분석(목업 anEntity) — 분류어 · 물리명 · 미등록 안내 */
function EntityRes({ a }: { a: Analysis }) {
  const un = a.unknown.join(', ');
  return (
    <>
      {/* 엔터티 분석은 승인 전 단어에 번호를 붙이지 않는다(목업 dictionary.html 621줄) */}
      <Parts parts={a.parts.map(({ doc: _d, ...p }) => p)} />
      {a.sfx ? (
        <>
          {' + '}
          <b>{a.sfx.w}</b> <span className="caption muted">엔터티 분류어 → _{a.sfx.a}</span>
        </>
      ) : (
        <>
          {' '}
          <span className="badge b-warning">엔터티 분류어로 끝나지 않음</span>
        </>
      )}
      <div className="u-mt-4">
        물리명 <b className="mono">{a.abbr}</b> · 도메인 없음(엔터티 용어)
      </div>
      {a.unknown.length ? <div className="caption u-danger u-mt-4">‘{un}’{eunNeun(un)} 사전에 없는 단어 — 단어를 같은 바구니에 먼저 담으면 함께 판정합니다</div> : null}
    </>
  );
}

/** 단어 약어 칸 제한 안내(목업 wd-lim 837줄 — 검수 기준 칸 규칙) */
function wordAbbrLimit(pol: CheckPolicy): string {
  const r = pol.fields.word.abbr;
  return `${r.max ? `${r.max}자 이내` : '길이 제한 없음'} · ${ruleCharsText(r)}`;
}
