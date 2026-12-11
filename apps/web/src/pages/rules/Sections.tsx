/** 검수 기준 화면의 묶음 — 엔터티 분류어 · 모델 입력 규칙 · 명명 규칙 · 변경 제안 · 변경 이력 · 표준 제외 규칙(목업 rules.html) */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { POLICY_LEVELS, POLICY_LIMITS, POLICY_PROPOSAL_STATE_NAME, type ModelInputRules, type PolicyBody, type RuleLevel } from '@neodb/domain';
import { POL_FIELD_NAME, POL_INPUT_LVL_NAME, POL_KIND_NAME, POL_LVL_NAME, abbrFor, descLevel, joinAbbr } from '@neodb/rules';
import { useApi, useMeData } from '../../context';
import { useToast } from '../../shell/Toast';
import { failText } from './Dialogs';
import { IntInput } from './RuleTable';
import { RP_KEY, decideProposal, listProposals, listVersions, unwrap, type PolicyError, type PolicyProposal, type RulePolicyVersion } from './policyPort';
import { byText, stamp } from './rulesView';

export interface SectionProps {
  base: PolicyBody;
  draft: PolicyBody;
  edit: boolean;
  /** 고치던 본문의 복사본을 받아 고친다 */
  change(fn: (b: PolicyBody) => void): void;
}

function SetRow({ label, sub, aside, children }: { label: ReactNode; sub?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="l">
        <b>{label}</b>
        {sub ? <span>{sub}</span> : null}
      </div>
      <div>{children}</div>
      {aside ? (
        <div className="aside">
          <span>{aside}</span>
        </div>
      ) : null}
    </div>
  );
}

function Seg<T extends string>(p: { label: string; options: readonly T[]; value: T; names: Readonly<Record<string, string>>; edit: boolean; mark: Record<string, string>; onPick(v: T): void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={p.label}>
      {p.options.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={p.value === v} className={p.value === v ? 'on' : ''} {...p.mark} data-v={v} disabled={!p.edit} onClick={() => p.onPick(v)}>
          {p.names[v]}
        </button>
      ))}
    </div>
  );
}

/* ---------- 엔터티 분류어 ---------- */

export function Suffixes({ draft, edit, change }: SectionProps) {
  const rows = draft.model.entitySuffix, sep = draft.naming.sep;
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    document.getElementById(`sw-${rows.length - 1}`)?.focus();
  }, [rows.length]);
  return (
    <>
      <table className="tbl box set-tbl sfx-tbl" id="t-sfx">
        <colgroup>
          <col className="c-w" />
          <col className="c-s" />
          <col className="c-a" />
        </colgroup>
        <thead>
          <tr>
            <th>분류어</th>
            <th>테이블 접미어</th>
            <th className="act">
              <span className="sr-only">삭제</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>
              <td>
                <label className="sr-only" htmlFor={`sw-${i}`}>
                  분류어 {i + 1}
                </label>
                <input className="input" id={`sw-${i}`} maxLength={POLICY_LIMITS.suffixWord} value={x.w} disabled={!edit} onChange={(e) => change((b) => void (b.model.entitySuffix[i]!.w = e.target.value.trim()))} />
              </td>
              <td>
                <label className="sr-only" htmlFor={`sa-${i}`}>
                  테이블 접미어 {i + 1}
                </label>
                <input
                  className="input mono"
                  id={`sa-${i}`}
                  maxLength={POLICY_LIMITS.suffixAbbr}
                  value={x.a}
                  disabled={!edit}
                  onChange={(e) => change((b) => void (b.model.entitySuffix[i]!.a = abbrFor(e.target.value.trim(), b.fields.term.abbr)))}
                />
              </td>
              <td className="act">
                {edit ? (
                  <button type="button" className="btn sm ghost" data-sdel={i} aria-label={`${x.w} 삭제`} onClick={() => change((b) => void b.model.entitySuffix.splice(i, 1))}>
                    삭제
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex u-gap-8 u-mt-8" id="sfx-tools">
        {edit ? (
          <>
            <button
              type="button"
              className="btn sm"
              id="s-add"
              onClick={() => {
                focusLast.current = true;
                change((b) => void b.model.entitySuffix.push({ w: '', a: '' }));
              }}
            >
              분류어 추가
            </button>
            <span className="caption muted">
              예: 산출물<b>기본</b> → DLVRBL{sep}
              <b>{rows[0]?.a || 'M'}</b>
            </span>
          </>
        ) : (
          <span className="caption muted">{rows.map((x) => `${x.w} → ${x.a}`).join(' · ')}</span>
        )}
      </div>
    </>
  );
}

/* ---------- 모델 입력 규칙(M-6) ---------- */

const DEF_EXAMPLES = ['', '고객', '고객정보', '서비스를 이용하는 개인 · 법인'];

export function ModelInput({ base, draft, edit, change }: SectionProps) {
  const R = draft.modelInput, B = base.modelInput;
  const chg = (...keys: Array<keyof ModelInputRules>) =>
    keys
      .filter((k) => R[k] !== B[k])
      .map((k) => (
        <span key={k} className="badge b-info">
          변경
        </span>
      ));
  const why = { empty: '비어 있음', same: '이름과 같음', short: `${R.minLen}자 미만` };
  return (
    <div id="mi">
      <SetRow label={<>정의 비어 있음 {chg('defEmpty')}</>} sub="엔터티 정의 · 속성 설명이 비었거나 공백뿐" aside="막음이면 확정 신청 · 승인이 막힙니다. 경고면 신청할 수 있고 결재 문서에 남습니다.">
        <Seg label="정의 비어 있음" options={['block', 'warn'] as const} value={R.defEmpty} names={POL_INPUT_LVL_NAME} edit={edit} mark={{ 'data-mi': 'defEmpty' }} onPick={(v) => change((b) => void (b.modelInput.defEmpty = v))} />
      </SetRow>
      <SetRow
        label={<>이름과 같음 · 짧음 {chg('defShort', 'minLen')}</>}
        sub="이름을 그대로 옮겼거나(공백 · 대소문자 무시) 최소 글자 수 미만"
        aside="앞뒤 공백을 자른 글자 수로 셉니다(한글 · 영문 모두 1자). 끔이면 이 검사를 하지 않습니다."
      >
        <div className="flex u-wrap u-gap-16">
          <Seg label="이름과 같음 · 짧음" options={['warn', 'block', 'off'] as const} value={R.defShort} names={POL_INPUT_LVL_NAME} edit={edit} mark={{ 'data-mi': 'defShort' }} onPick={(v) => change((b) => void (b.modelInput.defShort = v))} />
          <label className="flex caption" htmlFor="mi-len">
            최소 글자 수 <IntInput id="mi-len" max={POLICY_LIMITS.minLen} value={R.minLen} disabled={!edit || R.defShort === 'off'} mark="data-milen" onValue={(n) => change((b) => void (b.modelInput.minLen = n))} /> 자
          </label>
        </div>
      </SetRow>
      <SetRow label="예시" sub="엔터티 ‘고객’의 정의 — 지금 고친 값 기준" aside="모델 화면의 [모델 검증] · 확정 신청 · 승인 재검사가 같은 기준으로 판정합니다.">
        <div className="tryout u-mt-0">
          {DEF_EXAMPLES.flatMap((d) => {
            const j = descLevel('고객', d, R);
            return [
              <span key={`${d}-l`} className="muted">
                {d ? `‘${d}’` : '(빈 값)'}
              </span>,
              <span key={`${d}-r`} className={!j ? 'ok' : j.lvl === 'block' ? 'no' : 'wn'}>
                {j ? `${POL_INPUT_LVL_NAME[j.lvl]} · ${why[j.why]}` : '통과'}
              </span>,
            ];
          })}
        </div>
      </SetRow>
    </div>
  );
}

/* ---------- 명명 규칙 ---------- */

/** 예시 용어 — 구성 단어의 영문약어명(목업 exTerms와 같은 세 용어) */
const TERMS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['리스크대응완료일자', ['RISK', 'RSPNS', 'CMPTN', 'YMD']],
  ['산출물제출일자', ['DLVRBL', 'SBMSN', 'YMD']],
  ['고객번호', ['CUST', 'NO']],
];
const Change = ({ from, to }: { from: string; to: string }) =>
  from === to ? (
    <span className="mono">{to}</span>
  ) : (
    <span className="mono">
      <s>{from}</s> → <b>{to}</b>
    </span>
  );

const SEPS = [
  { v: '_', name: '_ (밑줄)', risk: '' },
  { v: '', name: '없음', risk: '단어 경계가 구분되지 않아 약어가 중복될 수 있습니다' },
  { v: '-', name: '- (하이픈)', risk: '물리명에는 사용할 수 없습니다(DB 따옴표 필요)' },
];
const SCALE_SEPS = [
  [',', ', (쉼표) — 금액N18,2'],
  ['_', '_ (밑줄) — 금액N18_2'],
] as const;
const DBMS = [
  ['oracle', 'Oracle — 30자'],
  ['postgresql', 'PostgreSQL — 63자'],
] as const;

export function Naming({ base, draft, edit, change }: SectionProps) {
  const n = draft.naming;
  const level = (key: 'composeLvl' | 'endsWithFormatWordLvl' | 'splitSuspectLvl', label: string) => (
    <Seg<RuleLevel> label={label} options={POLICY_LEVELS} value={n[key]} names={POL_LVL_NAME} edit={edit} mark={{ 'data-nlvl': key }} onPick={(v) => change((b) => void (b.naming[key] = v))} />
  );
  const sfxOf = (b: PolicyBody) => b.model.entitySuffix.find((x) => x.w === '기본')?.a;
  const now = sfxOf(draft);
  const dom = (b: PolicyBody) => `금액N18${b.naming.scaleSep}2`;
  return (
    <div id="naming">
      <SetRow label="단어 구분자" sub="용어 · 엔터티 영문약어명에서 단어 사이에 넣는 문자" aside="변경해도 기존 용어 · 물리명은 그대로 두고 재검사 대상으로 표시합니다. 이름 변경은 별도 변경 신청으로 진행합니다.">
        <div className="flex u-wrap u-gap-16" role="radiogroup" aria-label="단어 구분자">
          {SEPS.map((s) => (
            <label className="flex radio-top" key={s.v}>
              <input type="radio" name="n-sep" value={s.v} data-nsep="" checked={n.sep === s.v} disabled={!edit} onChange={() => change((b) => void (b.naming.sep = s.v))} />
              <span>
                {s.name} <span className="mono caption">{TERMS[0]![1].join(s.v)}</span>
                {s.risk ? (
                  <>
                    <br />
                    <span className="caption u-warning">{s.risk}</span>
                  </>
                ) : null}
              </span>
            </label>
          ))}
        </div>
      </SetRow>
      <SetRow label="용어 약어 조합 일치" sub="용어 영문약어명이 구성 단어의 영문약어명을 이은 값과 같은지">
        {level('composeLvl', '조합 일치')}
      </SetRow>
      <SetRow label="형식단어 종결" sub="용어의 마지막 단어가 형식단어(일자 · 코드 · 명 등)인지">
        {level('endsWithFormatWordLvl', '형식단어 종결')}
      </SetRow>
      <SetRow label="1음절 분해 의심" sub="한 글자 단어로 나뉜 용어가 있는지">
        {level('splitSuspectLvl', '1음절 분해 의심')}
      </SetRow>
      <SetRow label="엔터티 분류어 종결" sub="엔터티명이 분류어로 끝나는지">
        <Seg<RuleLevel>
          label="엔터티 분류어 종결"
          options={POLICY_LEVELS}
          value={draft.model.entitySuffixLvl}
          names={POL_LVL_NAME}
          edit={edit}
          mark={{ 'data-nlvl': 'entitySuffixLvl' }}
          onPick={(v) => change((b) => void (b.model.entitySuffixLvl = v))}
        />
      </SetRow>
      <SetRow label="도메인 소수점 구분자" sub="숫자 도메인 이름에서 정밀도와 소수 자릿수를 나누는 문자">
        <div className="flex u-gap-16" role="radiogroup" aria-label="소수점 구분자">
          {SCALE_SEPS.map(([v, t]) => (
            <label className="flex" key={v}>
              <input type="radio" name="n-sc" value={v} data-nsc="" checked={n.scaleSep === v} disabled={!edit} onChange={() => change((b) => void (b.naming.scaleSep = v))} /> {t}
            </label>
          ))}
        </div>
      </SetRow>
      <SetRow label="대상 DBMS" sub="용어 영문약어명 · 물리명의 최대 길이와 예약어 기준" aside="모델 물리명은 시스템 설정의 대상 DBMS를 우선합니다.">
        <div className="flex u-gap-16" role="radiogroup" aria-label="대상 DBMS">
          {DBMS.map(([v, t]) => (
            <label className="flex" key={v}>
              <input type="radio" name="n-db" value={v} data-ndb="" checked={draft.dbms === v} disabled={!edit} onChange={() => change((b) => void (b.dbms = v))} /> {t}
            </label>
          ))}
        </div>
      </SetRow>
      <SetRow label="미리보기" sub="변경 전 → 변경 후">
        <div className="prev-box" id="n-prev">
          {TERMS.flatMap(([name, parts]) => [
            <span key={`${name}-l`} className="muted">
              용어
            </span>,
            <span key={`${name}-v`}>
              {name} → <Change from={joinAbbr(parts, base)} to={joinAbbr(parts, draft)} />
            </span>,
          ])}
          <span className="muted">엔터티</span>
          <span>
            산출물기본 → <Change from={joinAbbr(['DLVRBL', sfxOf(base) || '?'], base)} to={joinAbbr(['DLVRBL', now || '?'], draft)} />
            {now ? null : <span className="caption u-warning"> ‘기본’ 분류어가 없습니다</span>}
          </span>
          <span className="muted">도메인</span>
          <span>
            금액 · N · 18 · 2 → <Change from={dom(base)} to={dom(draft)} />
          </span>
          {draft.fields.term.abbr.chars?.includes('lower') ? (
            <>
              <span className="muted">DDL</span>
              <span>
                사전 <span className="mono">custNo</span> → DDL <span className="mono">CUSTNO</span> <span className="caption muted">(물리명은 대문자로 비교 · 출력)</span>
              </span>
            </>
          ) : null}
        </div>
      </SetRow>
    </div>
  );
}

/* ---------- 변경 제안 ---------- */

const ST_BADGE = { open: 'badge b-warning', applied: 'badge b-success', rejected: 'badge' } as const;
const Retry = ({ text, fn }: { text: string; fn(): void }) => (
  <div className="caption muted">
    {text}{' '}
    <button type="button" className="btn sm ghost" onClick={fn}>
      다시 시도
    </button>
  </div>
);

export function Proposals({ canEdit, onOpen, onAuth }: { canEdit: boolean; onOpen(p: PolicyProposal): void; onAuth(r: Pick<PolicyError, 'status' | 'error'>): boolean }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const key = [...RP_KEY, 'proposals', me.id];
  const q = useQuery<{ items: PolicyProposal[] }, PolicyError>({
    queryKey: key,
    queryFn: async ({ signal }) => unwrap(await listProposals(api, signal)),
    staleTime: 0,
    retry: false,
  });
  const decide = async (p: PolicyProposal, state: 'applied' | 'rejected') => {
    if (busy !== null) return;
    setBusy(p.id);
    const r = await decideProposal(api, p, state);
    await qc.invalidateQueries({ queryKey: key });
    setBusy(null);
    if (r.ok) toast(`${p.no}를 ‘${POLICY_PROPOSAL_STATE_NAME[state]}’로 표시했습니다`);
    else if (!onAuth(r)) toast(failText('제안을 처리하지 못했습니다', r), 'danger');
  };
  const items = q.data?.items ?? [];
  return (
    <div id="props">
      {items.length ? (
        <table className="tbl box set-tbl">
          <thead>
            <tr>
              <th>규칙</th>
              <th>요청 내용</th>
              <th>사유</th>
              <th>제안</th>
              <th>상태</th>
              <th className="act">
                <span className="sr-only">처리</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td>
                  {POL_KIND_NAME[p.k]} · {POL_FIELD_NAME[p.k][p.f] ?? p.f}
                </td>
                <td>{p.want}</td>
                <td className="caption">{p.why}</td>
                <td className="caption">
                  {p.by.name ?? '—'} · {stamp(p.at)}
                </td>
                <td>
                  <span className={ST_BADGE[p.state]}>{POLICY_PROPOSAL_STATE_NAME[p.state]}</span>
                </td>
                <td className="act">
                  {canEdit && p.state === 'open' ? (
                    <>
                      <button type="button" className="btn sm" data-popen={p.id} onClick={() => onOpen(p)}>
                        규칙 열기
                      </button>{' '}
                      <button type="button" className="btn sm ghost" data-pdone={p.id} disabled={busy !== null} onClick={() => void decide(p, 'applied')}>
                        반영 완료
                      </button>{' '}
                      <button type="button" className="btn sm ghost" data-prej={p.id} disabled={busy !== null} onClick={() => void decide(p, 'rejected')}>
                        거절
                      </button>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : q.data ? (
        <div className="caption muted">{canEdit ? '검토할 제안이 없습니다.' : '보낸 제안이 없습니다. 변경이 필요한 규칙의 [제안]을 누르세요.'}</div>
      ) : q.isError ? (
        <Retry text="변경 제안을 불러오지 못했습니다" fn={() => void q.refetch()} />
      ) : null}
    </div>
  );
}

/* ---------- 변경 이력 ---------- */

export function History() {
  const api = useApi();
  const me = useMeData();
  const q = useInfiniteQuery<{ items: RulePolicyVersion[]; nextCursor: string | null }, PolicyError>({
    queryKey: [...RP_KEY, 'versions', me.id],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => unwrap(await listVersions(api, pageParam as string | null, signal)),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 0,
    retry: false,
  });
  const rows = q.data?.pages.flatMap((x) => x.items) ?? [];
  return (
    <>
      <table className="tbl box set-tbl">
        <thead>
          <tr>
            <th>버전</th>
            <th>시각</th>
            <th>변경자</th>
            <th>내용</th>
            <th className="act">
              <span className="sr-only">보기</span>
            </th>
          </tr>
        </thead>
        <tbody id="pol-hist">
          {rows.map((h) => (
            <tr key={h.ver}>
              <td className="mono">v{h.ver}</td>
              <td className="mono">{stamp(h.at)}</td>
              <td>{byText(h.by)}</td>
              <td>
                {h.what}
                {h.changes.length > 1 ? (
                  <>
                    {' '}
                    <details className="inline-d">
                      <summary className="linkbtn">상세</summary>
                      <ul className="caption plist">
                        {h.changes.map((c) => (
                          <li key={`${c.k}-${c.f}`}>
                            {c.label}: {c.from} → {c.to}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </>
                ) : null}
              </td>
              <td className="act">
                {h.current ? (
                  <span className="caption muted">현재</span>
                ) : (
                  <Link className="rule-ref" to={`/rules?v=${h.ver}`}>
                    이 버전 보기
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {q.isError ? <Retry text="변경 이력을 불러오지 못했습니다" fn={() => void (q.data ? q.fetchNextPage() : q.refetch())} /> : null}
      {q.hasNextPage && !q.isError ? (
        <button type="button" className="btn sm u-mt-8" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          이전 버전 더 보기
        </button>
      ) : null}
    </>
  );
}

/* ---------- 표준 제외 규칙(조회 전용) ---------- */

const Off = ({ on = false, children }: { on?: boolean; children: ReactNode }) => (
  <label className="flex">
    <input type="checkbox" checked={on} disabled readOnly /> {children}
  </label>
);

export function Exclusions() {
  return (
    <>
      <SetRow label="엔터티" sub="유형으로 제외" aside="체크한 유형의 엔터티는 자동으로 비대상이 되어 준수율 계산에서 빠집니다.">
        <div className="flex u-wrap u-gap-12">
          <Off on>가상(Pseudo)</Off>
          <Off on>외부(External)</Off>
          <Off on>공통 참조</Off>
          <Off>삭제 예정(Drop)</Off>
        </div>
      </SetRow>
      <div className="set-row">
        <div className="l">
          <b>속성 · 컬럼</b>
          <span>유형 · 이름으로 제외</span>
        </div>
        <div>
          <div className="flex u-wrap u-gap-12 u-mb-8">
            <Off on>시스템 컬럼</Off>
            <Off on>FK(부모가 표준이면 상속)</Off>
            <Off>가상 속성</Off>
          </div>
          <div className="field">
            <label htmlFor="ex-pat">이름 패턴(쉼표로 구분)</label>
            <input className="input mono" id="ex-pat" value="*_BAK, TMP_*, ETL_*" disabled readOnly />
          </div>
        </div>
        <div className="aside">
          <span>
            <b className="mono">*</b>는 아무 글자입니다. 예: <span className="mono">TMP_*</span>는 TMP_로 시작하는 컬럼
          </span>
          <span>FK는 부모 속성이 표준이면 그 판정을 물려받습니다.</span>
        </div>
      </div>
      <div className="caption muted u-mt-4">표준 제외 규칙은 기관 기본값입니다. 수정 기능은 구현 단계에서 검수 기준 버전과 함께 저장합니다.</div>
    </>
  );
}
