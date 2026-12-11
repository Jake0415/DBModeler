/**
 * 검수 기준(SC-43) — 목업 docs/ux/mockups/rules.html. 경로 가드(RequirePerm dict.view — 역할 전원)를 지난 사람만 그린다.
 * - 보기는 모두, 고치기는 rules.edit(DA · Admin), 그 밖은 규칙마다 [제안]
 * - 고치던 값(held)은 저장 · 되돌리기 전까지 남는다 — 그사이 다른 사람이 저장해도 지우지 않고 알린다(409 · 다시 읽기)
 * - 주소 k · f(규칙 열기) · sec(묶음) · v(옛 버전) · from(그 버전부터 바뀐 것) · f=off(미적용 규칙) · #model-input(모델 화면 링크)
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useBlocker, useLocation, useNavigate } from 'react-router';
import { POLICY_RULE_FIELDS, defaultPolicyBody, policySavedText, type ApiError, type FieldRule, type PolicyBody, type PolicyRuleKind } from '@neodb/domain';
import { POL_KIND_NAME, offRules, policyChanges, policyConflicts, policyRule, type PolicyChange } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { accessFor } from '../../session/access';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { identityEpochNow } from '../../session/sessionIdentity';
import { leaveNeedsConfirm } from '../../session/sessionExit';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { DictTabs } from '../../shell/PageGuide';
import { useToast } from '../../shell/Toast';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import { useDocTitle } from '../useDocTitle';
import { NO_EDIT, ProposeDialog, SaveDialog, type SentProposal } from './Dialogs';
import { RuleTable } from './RuleTable';
import { Exclusions, History, ModelInput, Naming, Proposals, Suffixes } from './Sections';
import { RP_KEY, currentKey, getVersion, unwrap, useRulePolicy, type PolicyError, type RulePolicy } from './policyPort';
import * as V from './rulesView';
import './rules.css';

export const RULES_WHAT = '검수 기준';
const DEF = defaultPolicyBody();
type Held = { base: RulePolicy; draft: PolicyBody };

const Changes = ({ list }: { list: readonly PolicyChange[] }) => (
  <ul className="plist">
    {list.map((c) => (
      <li key={`${c.k}-${c.f}`}>
        {c.label}: {c.from} → <b>{c.to}</b>
      </li>
    ))}
    {list.length ? null : <li>규칙 차이 없음</li>}
  </ul>
);
const Banner = ({ kind, id, children }: { kind: 'info' | 'warning'; id?: string; children: ReactNode }) => (
  <div className={`banner ${kind} u-mt-12`} id={id}>
    <Icon name="info" />
    <div className="caption">{children}</div>
  </div>
);

/** 옛 버전 하나 — 주소의 v · from */
function useVersion(ver: number, enabled: boolean) {
  const api = useApi();
  return useQuery<RulePolicy, PolicyError>({
    queryKey: [...RP_KEY, 'ver', ver],
    queryFn: async ({ signal }) => unwrap(await getVersion(api, ver, signal)),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
}
const verParam = (s: string | null): number => (s && /^\d{1,9}$/.test(s) ? Number(s) : 0);

export function RulesPage() {
  useDocTitle('검수 기준 · NeoDB');
  const loc = useLocation();
  const nav = useNavigate();
  const policy = useRulePolicy();
  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (policy.error) {
    const r = authRedirect(policy.error.status, policy.error.error, here, { need: DICT_NEED, what: RULES_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }
  if (policy.data)
    return (
      <Body
        cur={policy.data}
        onAuth={(r) => {
          const to = r.status === 403 && r.error.code.startsWith('FORBIDDEN') ? null : authRedirect(r.status, r.error, here);
          if (to) void nav(to.to, { replace: true, state: to.state });
          return !!to;
        }}
      />
    );
  return (
    <>
      <div className="page-header">
        <h1>검수 기준</h1>
      </div>
      <DictTabs />
      <div className="caption muted u-tc u-p-24" role="status">
        {policy.isError && !policy.isFetching ? (
          <>
            {failureSentence('불러오지 못했습니다')}{' '}
            <button type="button" className="btn sm ghost" onClick={() => void policy.refetch()}>
              다시 시도
            </button>
          </>
        ) : (
          '불러오는 중'
        )}
      </div>
    </>
  );
}

function Body({ cur, onAuth }: { cur: RulePolicy; onAuth(r: { status: number; error: ApiError }): boolean }) {
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const q = new URLSearchParams(loc.search);
  const canEdit = accessFor(me, 'rules.edit', today).state === 'show';

  const [heldRaw, setHeld] = useState<Held | null>(null);
  const [tab, setTab] = useState<(typeof V.DICT_KINDS)[number]>(() => {
    const k = q.get('k') ?? '';
    return V.isDictKind(k) ? k : 'word';
  });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [hl, setHl] = useState<string | null>(null);
  const [secHl, setSecHl] = useState<string | null>(null);
  const [saving, setSaving] = useState<PolicyBody | null>(null);
  const [proposing, setProposing] = useState<{ k: PolicyRuleKind; f: string } | null>(null);
  /** 창을 닫았다 다시 열어도 이어지게 — 영향 확인의 멱등 키 · 결과를 모르는 제안(규칙마다) */
  const impactIdem = useIdempotency();
  const sentProps = useRef(new Map<string, SentProposal>());
  /** 다음 그림 뒤에 할 일(포커스 · 스크롤) */
  const after = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const fn = after.current;
    after.current = null;
    fn?.();
  });

  // 고치던 값 — 실제로 바뀐 것이 없으면 최신 기준을 따른다
  const heldChanges = heldRaw ? policyChanges(heldRaw.base.body, V.cleanBody(heldRaw.draft)) : [];
  const held = heldRaw && (heldChanges.length || heldRaw.base.ver === cur.ver) ? heldRaw : null;
  const newer = held && cur.ver !== held.base.ver ? cur : null;
  const dirty = heldChanges.length > 0;

  const viewVer = verParam(q.get('v'));
  const roVer = viewVer > 0 && viewVer !== cur.ver;
  const old = useVersion(viewVer, roVer);
  const fromVer = verParam(q.get('from'));
  const from = useVersion(fromVer, fromVer > 0 && fromVer !== cur.ver);
  const view = old.data ?? cur;
  const { base, draft }: Held = roVer ? { base: view, draft: view.body } : (held ?? { base: cur, draft: cur.body });
  const edit = canEdit && !roVer;
  const body = V.cleanBody(draft);
  const changes = policyChanges(base.body, body);
  const conflicts = policyConflicts(draft);
  const blocks = conflicts.filter((c) => c.lvl === 'block').length;
  const nDef = policyChanges(DEF, body).length;
  const off = offRules(draft);

  const change = (fn: (b: PolicyBody) => void) => {
    const b = structuredClone(draft);
    fn(b);
    setHeld({ base, draft: b });
  };
  const setRule = (k: PolicyRuleKind, f: string, next: FieldRule) =>
    change((b) => {
      const g = (k === 'entity' || k === 'attr' ? b.model[k] : b.fields[k]) as Record<string, FieldRule>;
      g[f] = next;
    });
  const firstInput = (id: string) => document.querySelector<HTMLElement>(`#ex-${id} input:not([disabled])`);
  const toggle = (id: string) => {
    const next = new Set(open);
    const opening = !next.delete(id);
    if (opening) next.add(id);
    setOpen(next);
    after.current = () => (opening ? firstInput(id) : document.querySelector<HTMLElement>(`[data-tog="${id}"]`))?.focus();
  };
  const openRow = (k: string, f: string) => {
    const id = V.rowId(k, f);
    if (V.isDictKind(k)) setTab(k);
    if (edit) setOpen((s) => new Set(s).add(id));
    setOnlyDiff(false);
    setHl(id);
    after.current = () => {
      document.getElementById(`row-${id}`)?.scrollIntoView?.({ block: 'center' });
      (firstInput(id) ?? document.querySelector<HTMLElement>(`#row-${id} button`))?.focus();
    };
  };

  // 주소로 규칙 · 묶음 열기
  useEffect(() => {
    const p = new URLSearchParams(loc.search), k = p.get('k') ?? '', f = p.get('f') ?? '';
    const fields: readonly string[] = Object.hasOwn(POLICY_RULE_FIELDS, k) ? POLICY_RULE_FIELDS[k as PolicyRuleKind] : [];
    if (fields.includes(f)) return openRow(k, f);
    if (V.isDictKind(k)) setTab(k);
    const sec = loc.hash === '#model-input' ? 'input' : p.get('sec');
    setSecHl(sec);
    if (sec) after.current = () => document.getElementById(`sec-${sec}`)?.scrollIntoView?.({ block: 'start' });
  }, [loc.key]);

  // 나가기 확인 — 앱 안 이동은 확인 창, 창 닫기 · 새로 고침은 브라우저 확인
  const blocker = useBlocker((args) => leaveNeedsConfirm(dirty, args));
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [dirty]);

  const toConflicts = () => document.getElementById('conf')?.scrollIntoView?.({ block: 'center' });
  const startSave = () => {
    if (!canEdit) return toast(NO_EDIT, 'danger');
    if (newer) return toast('저장하지 않았습니다. 그사이 바뀐 기준을 먼저 확인하세요', 'danger');
    const bad = document.querySelector<HTMLElement>('[data-max][aria-invalid="true"], [data-milen][aria-invalid="true"]');
    if (bad) {
      bad.focus();
      return toast(`저장하지 않았습니다. ${bad.hasAttribute('data-max') ? '최대 길이는 1~4000' : '최소 글자 수는 1~100'} 사이의 정수입니다`, 'danger');
    }
    if (blocks) {
      toConflicts();
      return toast(`저장하지 않았습니다. 설정 충돌 ${blocks}건을 먼저 해결하세요`, 'danger');
    }
    const err = V.bodyError(body);
    if (err) return toast(`저장하지 않았습니다. ${err}`, 'danger');
    setSaving(structuredClone(body));
  };
  const drop = () => {
    setHeld(null);
    setOpen(new Set());
  };
  const refresh = () => qc.invalidateQueries({ queryKey: RP_KEY });

  const sec = (id: string, title: string) => (
    <h3 className={secHl === id ? 'set-sec hl' : 'set-sec'} id={`sec-${id}`}>
      {title}
    </h3>
  );
  const table = { base, draft, conflicts, edit, canPropose: !canEdit && !roVer, onlyDiff, open, hl, onToggle: toggle, onRule: setRule, onPropose: (k: PolicyRuleKind, f: string) => setProposing({ k, f }) };
  const section = { base: base.body, draft, edit, change };
  const both = newer ? V.bothChanged(base.body, body, newer.body) : [];
  const held409 = newer !== null || blocks > 0;

  return (
    <>
      <div className="page-header">
        <h1>검수 기준</h1>
        <span className="badge" id="r-ver">
          v{base.ver}
        </span>
        <span className="caption muted" id="r-who">
          {V.whenText(base)}
        </span>
      </div>
      <DictTabs />
      <div className="scroll rules-pg">
        <div className="rules-body">
          {!canEdit && !roVer ? (
            <Banner kind="info" id="r-ro">
              조회 전용 — 검수 기준은 <b>DA · Admin</b>만 수정할 수 있습니다. 변경이 필요하면 해당 규칙의 <b>[제안]</b>으로 요청하세요.
            </Banner>
          ) : null}
          <div id="r-ban">
            {roVer ? (
              <Banner kind="warning">
                {old.data ? (
                  <>
                    <b>검수 기준 v{viewVer} · 조회 전용</b> — 그때 검사한 신청 · 엑셀 묶음은 이 기준으로 판정했습니다.
                  </>
                ) : old.error ? (
                  <b>
                    검수 기준 v{viewVer}
                    {old.error.status === 404 || old.error.status === 400 ? '을 찾을 수 없습니다' : '을 불러오지 못했습니다'}
                  </b>
                ) : (
                  <>검수 기준 v{viewVer} 불러오는 중</>
                )}{' '}
                <Link to="/rules">현재 기준(v{cur.ver}) 보기</Link>
              </Banner>
            ) : null}
            {from.data && fromVer !== cur.ver ? <FromBanner from={from.data} cur={cur} /> : null}
            {q.get('f') === 'off' ? <OffBanner list={offRules(cur.body)} /> : null}
            {newer && !roVer ? (
              <div className="banner warning u-mt-12" id="r-stale" role="alert">
                <Icon name="info" />
                <div className="caption">
                  <b>
                    {V.byText(newer.by)} 님이 검수 기준을 v{newer.ver}로 저장했습니다
                  </b>{' '}
                  — 고치던 값은 그대로 있습니다. 바뀐 것을 확인하고 이어서 고치세요.
                  <Changes list={policyChanges(base.body, newer.body)} />
                  {both.length ? <div>둘 다 바꾼 규칙: {both.join(', ')} — 이어서 고치면 내 값이 남습니다</div> : null}
                  <div className="flex u-gap-8 u-mt-8">
                    <button type="button" className="btn sm" id="r-rebase" onClick={() => {
                        setHeld({ base: newer, draft: V.rebase(base.body, draft, newer.body) });
                        if (both.length) toast(`둘 다 바꾼 규칙은 내 값으로 남겼습니다 — ${both.join(', ')}`, 'info');
                      }}
                    >
                      v{newer.ver}에 이어서 고치기
                    </button>
                    <button type="button" className="btn sm ghost" id="r-drop" onClick={drop}>
                      내 변경 버리고 v{newer.ver} 보기
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {conflicts.length ? (
              <div className={blocks ? 'conf' : 'conf warnonly'} id="conf" role="status">
                <b>{blocks ? '설정 충돌 — 해결해야 저장할 수 있습니다' : '확인 필요'}</b>
                <ul className="caption plist">
                  {conflicts.map((c) => (
                    <li key={c.msg}>
                      <span className={c.lvl === 'block' ? 'badge b-danger' : 'badge b-warning'}>{c.lvl === 'block' ? '충돌' : '확인'}</span> {c.msg}
                      {edit && c.k && c.f ? (
                        <>
                          {' '}
                          <button type="button" className="linkbtn" data-fix={V.rowId(c.k, c.f)} onClick={() => openRow(c.k!, c.f!)}>
                            해당 규칙 수정
                          </button>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="set-wrap" id="rules">
            <h3 className="set-sec first">현재 기준</h3>
            <div className="set-row">
              <div className="l">
                <b>기준 버전</b>
              </div>
              <div>
                <div id="pol-head">
                  <b>검수 기준 v{base.ver}</b> · {V.whenText(base)} ·{' '}
                  <span className={nDef ? undefined : 'muted'}>
                    공통표준 기본값 대비 <b>{nDef}건</b> 변경
                  </span>{' '}
                  {off.length ? (
                    <Link className="caption muted" to="/rules?f=off" title={off.join(' · ')}>
                      미적용 규칙 {off.length}개
                    </Link>
                  ) : null}
                </div>
                <div className="flex u-wrap u-gap-8 u-mt-8">
                  <button type="button" className="btn sm" id="t-diff" aria-pressed={onlyDiff} onClick={() => setOnlyDiff(!onlyDiff)}>
                    기본값과 다른 항목만
                  </button>
                  {edit ? (
                    <button
                      type="button"
                      className="btn sm ghost"
                      id="t-def"
                      onClick={() => {
                        setHeld({ base, draft: defaultPolicyBody() });
                        setOpen(new Set());
                        toast('공통표준 기본값을 불러왔습니다 — 저장해야 적용됩니다', 'info');
                      }}
                    >
                      기본값 복원
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="aside">
                <span>공공데이터 공통표준 기본값을 기준으로 기관 표준을 정합니다.</span>
                <span>저장하면 버전이 올라가고 다음 신청 · 검사부터 적용됩니다. 기존 데이터는 변경하지 않고 재검사 대상으로 표시합니다.</span>
              </div>
            </div>

            {sec('dict', '사전 규칙')}
            <div className="set-row wide">
              <div className="l">
                <b>항목별 규칙</b>
                <span>필수 · 중복 · 사전 참조 검사는 항상 차단합니다.</span>
              </div>
              <div>
                <div className="seg u-mb-12" id="rk-chips" role="group" aria-label="사전 항목">
                  {V.DICT_KINDS.map((k) => (
                    <button key={k} type="button" className={tab === k ? 'on' : ''} data-rk={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
                      {POL_KIND_NAME[k]}
                      {POLICY_RULE_FIELDS[k].some((f) => JSON.stringify(policyRule(base.body, k, f)) !== JSON.stringify(policyRule(draft, k, f))) ? <span className="tabdot" role="img" aria-label="변경 있음" /> : null}
                    </button>
                  ))}
                </div>
                <RuleTable {...table} id="t-dict" kinds={[tab]} />
              </div>
            </div>

            {sec('model', '모델 이름 규칙')}
            <div className="set-row wide">
              <div className="l">
                <b>엔터티 · 속성</b>
                <span>표준 맞추기 · 준수율 · 확정 신청 · DDL에 적용합니다.</span>
              </div>
              <div>
                <RuleTable {...table} id="t-model" kinds={V.MODEL_KINDS} />
              </div>
            </div>
            <div className="set-row wide">
              <div className="l">
                <b>엔터티 분류어</b>
                <span>엔터티명의 마지막 단어와 그에 맞는 테이블명 접미어</span>
              </div>
              <div>
                <Suffixes {...section} />
              </div>
            </div>

            {sec('input', '모델 입력 규칙')}
            <ModelInput {...section} />

            {sec('naming', '명명 규칙')}
            <Naming {...section} />

            {sec('props', '변경 제안')}
            <div className="set-row wide">
              <div className="l">
                <b>모델러 제안</b>
                <span>모델러가 요청한 기준 변경입니다</span>
              </div>
              <Proposals
                canEdit={edit}
                onAuth={onAuth}
                onOpen={(p) => {
                  openRow(p.k, p.f);
                  toast(`${p.no} — 요청 내용: ${p.want}`, 'info');
                }}
              />
            </div>

            {sec('hist', '변경 이력')}
            <div className="set-row wide">
              <div className="l">
                <b>버전</b>
              </div>
              <div>
                <History />
              </div>
            </div>

            {sec('excl', '표준 제외 규칙')}
            <Exclusions />
          </div>
        </div>
      </div>
      {edit && changes.length ? (
        <div className="savebar2 rules-pg" id="r-bar">
          <span className="caption" id="r-bar-t">
            {newer ? (
              <b className="u-danger">그사이 검수 기준이 v{newer.ver}로 바뀌었습니다 — 위 안내를 먼저 확인하세요</b>
            ) : blocks ? (
              <>
                <b className="u-danger">설정 충돌 {blocks}건</b> — 해결해야 저장할 수 있습니다{' '}
                <button type="button" className="linkbtn" onClick={toConflicts}>
                  충돌 보기
                </button>
              </>
            ) : (
              `${changes.length}건 변경 — 저장하면 검수 기준 v${base.ver + 1}로 올라갑니다`
            )}
          </span>
          <span className="grow" />
          <button
            type="button"
            className="btn"
            id="r-reset"
            onClick={() => {
              drop();
              toast('마지막 저장값으로 되돌렸습니다', 'info');
            }}
          >
            되돌리기
          </button>
          <button type="button" className={held409 ? 'btn primary disabled' : 'btn primary'} id="r-save" {...(held409 ? { 'aria-disabled': true, 'aria-describedby': 'r-bar-t' } : {})} onClick={startSave}>
            저장 영향 확인
          </button>
        </div>
      ) : null}
      {saving ? (
        <SaveDialog
          idem={impactIdem}
          base={base}
          body={saving}
          changes={policyChanges(base.body, saving)}
          onClose={() => setSaving(null)}
          onFix={(k, f) => {
            setSaving(null);
            openRow(k, f);
          }}
          onSaved={(p) => {
            qc.setQueryData(currentKey(me.id), p);
            setSaving(null);
            drop();
            void refresh();
            toast(policySavedText(p.ver));
          }}
          onStale={(message) => {
            setSaving(null);
            void refresh();
            toast(message, 'danger');
          }}
          onAuth={onAuth}
        />
      ) : null}
      {proposing ? <ProposeDialog {...proposing} epoch={identityEpochNow()} sentBox={sentProps.current} body={cur.body} onClose={() => setProposing(null)} onAuth={onAuth} /> : null}
      {blocker.state === 'blocked' ? (
        <ConfirmDialog
          title="저장하지 않은 변경"
          body={`검수 기준에서 고친 ${heldChanges.length}건을 아직 저장하지 않았습니다. 이동하면 사라집니다.`}
          ok="버리고 이동"
          onCancel={() => blocker.reset()}
          onOk={() => blocker.proceed()}
        />
      ) : null}
    </>
  );
}

function FromBanner({ from, cur }: { from: RulePolicy; cur: RulePolicy }) {
  const list = policyChanges(from.body, cur.body);
  return (
    <Banner kind="info">
      <b>
        v{from.ver} → v{cur.ver} 변경 {list.length}건
      </b>
      <Changes list={list} />
    </Banner>
  );
}

function OffBanner({ list }: { list: readonly string[] }) {
  return (
    <Banner kind="info">
      <b>미적용 규칙 {list.length}개</b> — 이 규칙들은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.
      {list.length ? (
        <>
          <br />
          {list.join(' · ')}
        </>
      ) : null}
    </Banner>
  );
}
