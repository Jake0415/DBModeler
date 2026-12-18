/** 검수 기준 창 — 저장 확인(영향 미리보기) · 기준 변경 제안(목업 rules.html r-save · propose) */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { POLICY_LIMITS, type ApiError, type PolicyBody, type PolicyRuleKind } from '@neodb/domain';
import { POL_FIELD_NAME, POL_KIND_NAME, policyChanges, policyConflicts, policyRule, ruleText, type PolicyChange, type PolicyConflict } from '@neodb/rules';
import { useApi } from '../../context';
import { idemInProgress, idemOutcome, newIdemKey, type useIdempotency } from '../../lib/idempotency';
import { actorRefused } from '../../session/actor';
import { identityEpochNow } from '../../session/sessionIdentity';
import { failureSentence } from '../../session/failure';
import { Dialog } from '../../shell/Dialog';
import { useToast } from '../../shell/Toast';
import { IMPACT_POLL, RP_KEY, getImpact, getPolicy, propose, savePolicy, startImpact, type PolicyImpact, type PolicyImpactResult, type RulePolicy } from './policyPort';

export const NO_EDIT = '저장하지 않았습니다. 검수 기준은 DA · Admin만 고칠 수 있습니다';
/** 영향 작업을 읽다가 잠깐 끊겨도 다시 읽는 횟수 */
const READ_TRIES = 3;
/** 앞 요청이 처리 중일 때 같은 키로 다시 묻는 횟수 */
const START_TRIES = 10;

type Failure = { status: number; error: ApiError };
/** 거절(4xx)은 서버 문구, 결과를 모르는 실패는 공통 문구 */
export const failText = (head: string, r: Failure): string => (r.status >= 400 && r.status < 500 ? r.error.message : failureSentence(head, r.error));
const IMPACT_FAIL = '영향을 확인하지 못했습니다';
const SEND_FAIL = '제안을 보내지 못했습니다';
const SEND_UNCLEAR = '제안 결과를 확인하지 못했습니다';

/* ---------- 저장 확인 ---------- */

export interface SaveDialogProps {
  /** 영향 확인의 멱등 키 — 결과를 모르면 같은 본문에 같은 키(창을 닫아도 페이지가 든다) */
  idem: ReturnType<typeof useIdempotency>;
  base: RulePolicy;
  /** 보낼 본문 */
  body: PolicyBody;
  changes: readonly PolicyChange[];
  onClose(): void;
  onFix(k: PolicyRuleKind, f: string): void;
  onSaved(p: RulePolicy): void;
  /** 그사이 다른 사람이 저장함 */
  onStale(message: string): void;
  /** 401 · 임시 비밀번호 — 처리했으면 true */
  onAuth(r: Failure): boolean;
}

export function SaveDialog(p: SaveDialogProps) {
  const api = useApi();
  const toast = useToast();
  const { idem } = p;
  const [imp, setImp] = useState<PolicyImpact | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [ack, setAck] = useState(false);
  /** 서버가 저장을 거절하며 알려 준 것 */
  const [mustAck, setMustAck] = useState(false);
  const [found, setFound] = useState<readonly PolicyConflict[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const props = useRef(p);
  props.current = p;

  useEffect(() => {
    const ctl = new AbortController();
    const { base, body } = props.current;
    const run = async () => {
      const bad = (r: Failure) => {
        if (!ctl.signal.aborted && !props.current.onAuth(r)) setFail(failText(IMPACT_FAIL, r));
      };
      const send = async () => {
        const key = idem.key(JSON.stringify([base.ver, body]));
        const r = await startImpact(api, body, key, ctl.signal);
        idem.settle(r, key);
        return r;
      };
      // [다시 시도] — 같은 키면 서버가 앞 판의 응답을 재생할 수 있으니, 보내기 전에 지금 기준 판을 확인한다
      if (round > 0) {
        const now = await getPolicy(api, ctl.signal);
        if (ctl.signal.aborted) return;
        if (!now.ok) return bad(now);
        if (now.data.ver !== base.ver) return props.current.onStale('그사이 다른 사람이 검수 기준을 저장했습니다');
      }
      let started = await send();
      // 앞 요청을 서버가 아직 처리 중 — 같은 키로 이어 받는다
      for (let i = 1; i < START_TRIES && idemInProgress(started); i++) {
        await new Promise((r) => setTimeout(r, IMPACT_POLL.ms));
        if (ctl.signal.aborted) return;
        started = await send();
      }
      if (!started.ok) return idemInProgress(started) ? setFail(failureSentence(IMPACT_FAIL)) : bad(started);
      let cur = started.data, misses = 0;
      while (!ctl.signal.aborted) {
        if (cur.baseVer !== base.ver) return props.current.onStale('그사이 다른 사람이 검수 기준을 저장했습니다');
        setImp(cur);
        if (cur.state === 'failed') return setFail(failureSentence(IMPACT_FAIL));
        if (cur.state === 'done') return;
        await new Promise((r) => setTimeout(r, IMPACT_POLL.ms));
        if (ctl.signal.aborted) return;
        const r = await getImpact(api, cur.id, ctl.signal);
        if (r.ok) {
          cur = r.data;
          misses = 0;
        } else if ((r.status === 0 || r.status >= 500) && ++misses < READ_TRIES) continue;
        else return bad(r);
      }
    };
    // 다음 틱에 시작 — StrictMode의 두 번 실행이 작업을 두 개 만들지 않게
    const t = setTimeout(() => {
      run().catch(() => {
        if (!ctl.signal.aborted) setFail(failureSentence(IMPACT_FAIL));
      });
    }, 0);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [api, idem.key, idem.settle, round]);

  const restart = () => {
    setImp(null);
    setFail(null);
    setRound((n) => n + 1);
  };
  const all = [...policyConflicts(p.body)];
  for (const c of [...(imp?.conflicts ?? []), ...found]) if (!all.some((x) => x.msg === c.msg)) all.push(c);
  const block = all.filter((c) => c.lvl === 'block');
  const done = imp?.state === 'done' && imp.result ? imp : null;
  const needAck = mustAck || !!done?.needsAck;
  const next = p.base.ver + 1;

  const save = async () => {
    if (running.current || !done) return;
    running.current = true;
    setBusy(true);
    setErr(null);
    const r = await savePolicy(api, p.base.ver, { body: p.body, impactId: done.id, ack }).catch(() => null);
    // 응답을 받지 못했으면 저장됐는지 다시 읽어 본다
    let landed: RulePolicy | null = r?.ok ? r.data.policy : null;
    if (!landed && (!r || (!r.ok && (r.status === 0 || r.status >= 500)))) {
      const now = await getPolicy(api).catch(() => null);
      if (now?.ok && now.data.ver > p.base.ver && policyChanges(now.data.body, p.body).length === 0) landed = now.data;
    }
    running.current = false;
    if (landed) return p.onSaved(landed);
    setBusy(false);
    if (!r || r.ok) return setErr(failureSentence('저장했는지 확인하지 못했습니다'));
    if (p.onAuth(r)) return;
    const { code, message, detail } = r.error;
    const d = (detail ?? {}) as { reason?: string; conflicts?: PolicyConflict[] };
    if (code === 'CONFLICT_STALE_REVISION') return p.onStale(message);
    if (code === 'CONFLICT_STATE' && d.reason === 'impact') {
      setErr(message);
      return restart();
    }
    if (code === 'CONFLICT_STATE' && d.reason === 'ack') return setMustAck(true);
    if (code === 'CONFLICT_STATE' && d.reason === 'conflicts') return setFound(d.conflicts ?? []);
    if (r.status === 403) return toast(NO_EDIT, 'danger');
    setErr(r.status >= 400 && r.status < 500 ? message : failureSentence('저장했는지 확인하지 못했습니다'));
  };

  return (
    <Dialog
      labelledBy="rc-t"
      width={640}
      onClose={() => {
        if (!busy) p.onClose();
      }}
      head={<h3 id="rc-t">검수 기준 v{next} 저장</h3>}
      foot={
        <>
          <button type="button" className="btn" id="rc-no" disabled={busy} onClick={p.onClose}>
            취소
          </button>
          <span className="grow" />
          <button type="button" className="btn primary" id="rc-ok" disabled={busy || !done || block.length > 0 || (needAck && !ack)} onClick={() => void save()}>
            검수 기준 v{next} 저장
          </button>
        </>
      }
    >
      <div className="rules-dlg">
        {block.length ? (
          <div className="conf">
            <b>① 설정 충돌 — 해결해야 저장할 수 있습니다</b>
            <ul className="caption plist">
              {block.map((c) => (
                <li key={c.msg}>
                  {c.msg}
                  {c.k && c.f ? (
                    <>
                      {' '}
                      <button type="button" className="linkbtn" data-mfix={`${c.k}-${c.f}`} onClick={() => p.onFix(c.k!, c.f!)}>
                        해당 규칙 수정
                      </button>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : all.length ? (
          <div className="conf warnonly caption">
            <b>① 확인 필요</b> {all.map((c) => c.msg).join(' · ')}
          </div>
        ) : (
          <p className="caption muted u-mt-0">① 설정 충돌 없음</p>
        )}
        <p className="u-mb-4">
          <b>② 변경 규칙 {p.changes.length}건</b>
        </p>
        <ul className="caption plist">
          {p.changes.map((c) => (
            <li key={`${c.k}-${c.f}`}>
              {c.label}: {c.from} → <b>{c.to}</b>
            </li>
          ))}
        </ul>
        <p className="u-mb-4">
          <b>③ 새 기준 적용 시 영향</b>
        </p>
        <div role="status">
          {done ? (
            <Impact r={done.result!} />
          ) : fail ? null : (
            <p className="caption muted u-m-0">영향을 세고 있습니다 — 사전 전체와 모든 모델을 새 기준으로 검사합니다</p>
          )}
        </div>
        {fail ? (
          <p className="caption u-danger u-m-0" role="alert">
            {fail}{' '}
            <button type="button" className="btn sm" onClick={restart}>
              다시 시도
            </button>
          </p>
        ) : null}
        <p className="u-mb-4">
          <b>④ 적용 방식</b>
        </p>
        <ul className="caption plist">
          <li>다음 신청 · 표준 맞추기 · 엑셀 검사 · 모델 검증부터 적용합니다. 기존 사전 · 확정 모델 · 물리명은 변경하지 않습니다.</li>
          <li>진행 중 결재는 신청 시 버전을 기록하고, 승인 시 새 기준으로 재검사합니다.</li>
          <li>이름 변경은 사전에서 별도 변경 신청으로 진행합니다(참조 · PK/FK · DDL 확인).</li>
          <li>감사 로그에 남습니다.</li>
        </ul>
        {needAck && !block.length ? (
          <label className="flex u-mt-12">
            <input type="checkbox" id="rc-ack" checked={ack} onChange={(e) => setAck(e.target.checked)} /> 영향을 확인했습니다(구분자 변경 또는 차단 대상 다수)
          </label>
        ) : null}
        {err ? (
          <p className="caption u-danger" id="rc-err" role="alert">
            {err}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

const ex = (list: readonly string[]) => (list.length ? ` (예: ${list.join(', ')})` : '');
const N = ({ n }: { n: number }) => <span className="imp-n">{n}</span>;

function Impact({ r }: { r: PolicyImpactResult }) {
  const { dict: d, separator: s, modelInput: m } = r;
  const pair = s?.examples[0];
  return (
    <ul className="caption plist">
      <li>
        사전 항목 신규 차단 <N n={d.block} />건{ex(d.examples.map((x) => (x.abbr && x.abbr !== '—' ? `${x.name} ${x.abbr}` : x.name)))} · 신규 경고 <N n={d.warn} />건 · 신규 통과 <N n={d.pass} />건
      </li>
      {s && s.terms ? (
        <li>
          단어 구분자 변경으로 기존 용어 약어 <N n={s.terms} />건이 재검사 대상 — 이름은 변경하지 않습니다
          {s.clashes ? (
            <>
              {' · '}
              <b className="u-danger">이름이 중복되는 용어 {s.clashes}쌍</b>
              {pair ? ` (예: ${pair.abbr} = ${pair.a} · ${pair.b})` : ''}
            </>
          ) : null}
        </li>
      ) : null}
      <li>
        진행 중 신청 항목 신규 차단 <N n={r.openItems} />건 — 승인 시 새 기준으로 재검사합니다
      </li>
      <li>
        모델 속성 신규 미준수 <N n={r.attrs.block} />개{ex(r.attrs.examples)}
      </li>
      <li>
        재검증 대상 엑셀 묶음 <N n={r.batches} />개
      </li>
      {m ? (
        <li>
          모델 정의 · 설명 신규 막음 <N n={m.block} />개{ex(m.examples)} · 신규 경고 <N n={m.warn} />개 · 완화(막음 → 경고 · 통과) <N n={m.ease} />개 — 막음이 있으면 그 영역은 확정 신청이 막힙니다
        </li>
      ) : null}
      {d.exempt ? <li>공통표준 항목 {d.exempt}건은 기관 기준 예외로 판정하지 않습니다</li> : null}
    </ul>
  );
}

/* ---------- 기준 변경 제안 ---------- */

/** 보냈지만 결과가 확정되지 않은 제안(처리 중 · 응답 유실) — 확정될 때까지 이 본문 · 이 키로만 다시 보낸다 */
export interface SentProposal { epoch: number; body: { k: PolicyRuleKind; f: string; want: string; why: string }; key: string }

interface ProposeProps {
  k: PolicyRuleKind;
  f: string;
  body: PolicyBody;
  /** 창을 연 계정 정체 — 바뀐 뒤 온 결과는 알리지 않는다 */
  epoch: number;
  /** 결과를 모르는 제안(규칙마다) — 페이지가 든다 */
  sentBox: Map<string, SentProposal>;
  onClose(): void;
  onAuth(r: Failure): boolean;
}

export function ProposeDialog({ k, f, body, epoch, sentBox, onClose, onAuth }: ProposeProps) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const slot = `${k}-${f}`;
  const kept = sentBox.get(slot);
  const first = kept && kept.epoch === identityEpochNow() ? kept : null;
  const [sent, setSent] = useState<SentProposal | null>(first);
  const [want, setWant] = useState(first?.body.want ?? '');
  const [why, setWhy] = useState(first?.body.why ?? '');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);
  /** 보내기 시작할 때부터 결과가 확정될 때까지 입력을 잠근다 */
  const locked = busy || !!sent;
  const send = async () => {
    if (running.current) return;
    const b = sent?.body ?? { k, f, want: want.trim(), why: why.trim() };
    if (!b.want || !b.why) {
      toast('요청 내용과 사유를 입력하세요', 'danger');
      document.getElementById(b.want ? 'pp-y' : 'pp-w')?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    const one: SentProposal = sent ?? { epoch, body: b, key: newIdemKey() };
    sentBox.set(slot, one);
    const r = await propose(api, one.body, one.key).catch(() => null);
    running.current = false;
    setBusy(false);
    const unclear = !r || idemOutcome(r) === 'unclear';
    if (!unclear) sentBox.delete(slot);
    setSent(unclear ? one : null);
    if (one.epoch !== identityEpochNow()) return void sentBox.delete(slot); // 기다리는 사이 계정이 바뀜
    if (!r) return toast(failureSentence(SEND_UNCLEAR), 'danger');
    if (!r.ok) {
      if (onAuth(r) || actorRefused(r)) return; // 행위자 거절은 셸이 다시 확인 · 안내
      if (idemInProgress(r)) toast('제안을 처리하는 중입니다 — 잠시 뒤 [제안 보내기]를 다시 누르면 결과를 받습니다', 'info');
      else toast(unclear ? failureSentence(SEND_UNCLEAR, r.error) : failText(SEND_FAIL, r), 'danger');
      return;
    }
    if (openRef.current) onClose();
    void qc.invalidateQueries({ queryKey: [...RP_KEY, 'proposals'] });
    toast(`${r.data.no} 제안을 보냈습니다 — 변경 제안에서 상태를 확인하세요`);
  };
  return (
    <Dialog
      labelledBy="pp-t"
      onClose={onClose}
      head={
        <h3 id="pp-t">
          기준 변경 제안 — {POL_KIND_NAME[k]} · {POL_FIELD_NAME[k][f]}
        </h3>
      }
      foot={
        <>
          <button type="button" className="btn" id="pp-no" onClick={onClose}>
            취소
          </button>
          <span className="grow" />
          <button type="button" className="btn primary" id="pp-ok" disabled={busy} onClick={() => void send()}>
            제안 보내기
          </button>
        </>
      }
    >
      <p className="caption u-mt-0">현재: {ruleText(policyRule(body, k, f)!)}</p>
      <div className="field">
        <label htmlFor="pp-w">요청 내용 *</label>
        <input className="input" id="pp-w" maxLength={POLICY_LIMITS.want} placeholder="예: 특수문자 - 허용 / 최대 8자" value={want} readOnly={locked} onChange={(e) => setWant(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pp-y">사유 *</label>
        <textarea className="input" id="pp-y" rows={3} maxLength={POLICY_LIMITS.why} placeholder="예: 연계 시스템 컬럼명이 CUST-NO 형식이라 맞춰야 합니다" value={why} readOnly={locked} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <div className="caption muted">DA가 검토합니다. 반영되면 검수 기준 버전이 올라가고 변경 이력에 남습니다.</div>
    </Dialog>
  );
}
