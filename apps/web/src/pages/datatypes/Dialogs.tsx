/** 옮기기 · 올리기 · 사용 중지 · 다시 사용 · 타입 추가 요청 · 요청 거절 창 — 목업 datatypes.html 153 ~ 181 · 328 ~ 376 · 417 ~ 451줄 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { TYPE_LIMITS, type TypeMoveBody, type TypeRequestBody, type TypeStatusBody } from '@neodb/domain';
import { typeAbbrError, typeMoveProblems, typeRenames, typeRequestDenyCode, typeRequestProblems, typeRequestWarning } from '@neodb/rules';
import type { System } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { identityEpochNow } from '../../session/sessionIdentity';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { FormDialog } from '../system/FormDialog';
import { useTypeMap } from '../system/useCatalog';
import { Problems } from './bits';
import { logicalOf, typesListKey, typesPort, useMoveImpact, useTypeDetail, type DataType, type TypeList, type TypeMoved, type TypeRequest, type TypeSaved } from './port';
import { useSend, type Pins } from './send';
import { PARTIAL, cleanAb, typeSystemsOf } from './typeRules';

interface FootProps {
  id: string;
  label: string;
  busy: boolean;
  danger?: boolean;
  icon?: boolean;
  onClose: () => void;
  go: () => Promise<unknown>;
}
const Foot = (p: FootProps) => (
  <>
    <button type="button" className="btn" onClick={p.onClose}>
      취소
    </button>
    <button type="button" className={`btn ${p.danger ? 'danger' : 'primary'}`} id={p.id} disabled={p.busy} onClick={() => void p.go()}>
      {p.icon ? <Icon name="ext" size={14} /> : null}
      {p.label}
    </button>
  </>
);
/** 다시 읽은 목록의 그 타입 */
function useTypeNow() {
  const qc = useQueryClient();
  return (ab: string): DataType | undefined => qc.getQueryData<TypeList>(typesListKey(identityEpochNow()))?.items.find((x) => x.ab === ab);
}

interface MoveProps {
  t: DataType;
  mode: 'move' | 'promote';
  types: readonly DataType[];
  sysName: (c: string) => string | null;
  pins: Pins;
  onClose: () => void;
  onSaved: (ab: string) => void;
}
export function MoveDialog({ t, mode, types, sysName, pins, onClose, onSaved }: MoveProps) {
  const api = useApi();
  const toast = useToast();
  const now = useTypeNow();
  const promo = mode === 'promote';
  const w = useSend<TypeMoved>(pins, `${mode}/${t.ab}`, promo ? '표준으로 올리지 않았습니다' : '옮기지 않았습니다');
  const body = w.sent?.body as TypeMoveBody | undefined;
  const [rev, setRev] = useState(t.rev);
  const [to, setTo] = useState(body?.to ?? '');
  const [why, setWhy] = useState(body?.why ?? '');
  const kind = promo ? 'std' : t.kind;
  const one = kind === 'std';
  const ls = types.map(logicalOf);
  const d = useTypeDetail(t.ab).data;
  const domains = d?.domains ?? [];
  // 새 이름이 이미 있는지는 서버 미리보기(conflicts)가 안다 — 글은 규칙이 만든다
  const imp = useMoveImpact(mode, t.ab, typeAbbrError(to, kind, ls, { sysName }) ? null : to).data;
  const probs = typeMoveProblems({ type: logicalOf(t), to, why, promote: promo, domains, known: imp?.conflicts ?? [], types: ls, sysName });
  const warn = `속성 ${d?.type.usage.attrs ?? t.usage.attrs}개가 따라 바뀝니다(직접 고른 속성 ${d?.directCount ?? 0}개 포함) · 도메인 이름 변경은 사전 변경 이력에 남습니다${d?.partial ? ` · ${PARTIAL}` : ''}`;
  const ren = typeRenames(domains, t.ab, to || '?', ls);

  const go = async () => {
    if (!w.sent && probs[0]) return toast(`진행하지 않았습니다 — ${probs[0].text}`, 'danger');
    const o = await w.send(
      () => ({ body: { to, why: why.trim() }, rev }),
      (s) => typesPort.move(api, t.ab, mode, s.body as TypeMoveBody, s.rev),
    );
    if (o.k === 'ok') {
      const c = o.data.counts;
      toast(`${t.ab} → ${o.data.type.ab} ${promo ? '표준으로 올렸습니다' : '옮겼습니다'} — 도메인 ${c.domains}개 · 용어 ${c.terms}개 · 속성 ${c.attrs}개를 함께 바꿨고, ${t.ab}는 사용 중지했습니다`, 'success');
      if (w.mounted.current) onSaved(o.data.type.ab);
    } else if (o.k === 'conflict') toast(o.text, 'danger');
    else if (o.k === 'stale') setRev(now(t.ab)?.rev ?? rev);
  };
  return (
    <FormDialog id="mo-move" wide title={promo ? `표준으로 올리기 — ${t.ab}` : `새 축약명으로 옮기기 — ${t.ab}`} focusId="m-ab" onClose={onClose} foot={<Foot id="m-go" label={promo ? '표준으로 올리기' : '옮기기'} busy={w.busy} onClose={onClose} go={go} />}>
      <div className="caption muted u-mb-12" id="mm-lead">
        {promo
          ? '표준 축약명(영문 대문자 1자)을 정합니다. 새 표준 타입을 만들고, 이 타입을 쓰는 도메인 이름을 한꺼번에 바꾼 뒤 이 타입은 사용 중지합니다. 시스템 전용이었다면 기관 공통이 됩니다.'
          : '새 축약명으로 타입을 만들고(정의 · 시스템 매핑 복사), 쓰는 도메인 이름을 한꺼번에 바꾼 뒤 이전 축약명은 사용 중지합니다. 도메인을 쓰는 속성은 도메인을 따라가고, 직접 고른 속성은 새 타입으로 다시 잇습니다.'}
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="m-ab">새 축약명 *</label>
          <input className="input mono" id="m-ab" maxLength={one ? 1 : 3} autoComplete="off" value={to} readOnly={w.locked} aria-describedby="m-ab-h" onChange={(e) => !w.locked && setTo(cleanAb(e.target.value))} />
          <span className="help" id="m-ab-h">
            {one ? '표준 — 영문 대문자 1자' : '추가 · DBMS 전용 — 영문 대문자 2~3자'}
          </span>
        </div>
        <div className="field">
          <label htmlFor="m-why">변경 사유 *</label>
          <input className="input" id="m-why" maxLength={TYPE_LIMITS.why} value={why} readOnly={w.locked} onChange={(e) => !w.locked && setWhy(e.target.value)} />
        </div>
      </div>
      <div className="section-t">
        바뀌는 도메인 이름{' '}
        <span className="badge" id="m-dn">
          {ren.length}
        </span>
      </div>
      <div id="m-ren" className="ren">
        {ren.map((r) => (
          <div key={r.from}>
            {r.from}
            <span className="ar">→</span>
            <b>{r.to}</b>
          </div>
        ))}
        {ren.length ? null : <div className="caption muted">{d ? '바뀌는 도메인이 없습니다' : '불러오는 중'}</div>}
      </div>
      <Problems id="m-probs" list={[...probs, { level: 'warn', text: warn }]} />
    </FormDialog>
  );
}

export function StatusDialog({ t, reuse, pins, onClose }: { t: DataType; reuse: boolean; pins: Pins; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const now = useTypeNow();
  const w = useSend<TypeSaved>(pins, `${reuse ? 'reuse' : 'stop'}/${t.ab}`, reuse ? '다시 사용하지 않았습니다' : '사용 중지하지 않았습니다');
  const [rev, setRev] = useState(t.rev);
  const [why, setWhy] = useState((w.sent?.body as TypeStatusBody | undefined)?.why ?? '');
  const [bad, setBad] = useState(false);
  const go = async () => {
    if (!w.sent && !why.trim()) {
      setBad(true);
      return toast('변경 사유를 입력하세요', 'danger');
    }
    const o = await w.send(
      () => ({ body: { status: reuse ? '사용' : '중지', why: why.trim() }, rev }),
      (s) => typesPort.status(api, t.ab, s.body as TypeStatusBody, s.rev),
    );
    if (o.k === 'stale') return setRev(now(t.ab)?.rev ?? rev);
    if (o.k === 'ok') toast(`${t.ab} ${reuse ? '다시 사용합니다' : '사용 중지했습니다'}`, 'success');
    else if (o.k === 'conflict') {
      // 다시 읽어 쓰는 곳이 보이면 그사이 생긴 것(목업 글), 보이지 않으면 열람 범위 밖의 쓰는 곳 — 규칙의 글
      const u = now(t.ab)?.usage;
      toast(o.reason === 'in_use' && u && u.domains + u.attrs > 0 ? '그사이 쓰는 곳이 생겨 사용 중지하지 않았습니다' : o.text, 'danger');
    } else return;
    if (w.mounted.current) onClose();
  };
  return (
    <FormDialog id="mo-st" title={reuse ? `다시 사용 — ${t.ab}` : `사용 중지 — ${t.ab}`} focusId="s-why" onClose={onClose} foot={<Foot id="s-go" label="저장" busy={w.busy} onClose={onClose} go={go} />}>
      <div id="ms-sum" className="u-mb-12">
        <b className="mono">{t.ab}</b>{' '}
        {reuse
          ? `${t.name}를 다시 씁니다. 해당 시스템의 매핑 표와 도메인 신청 목록에 다시 나타납니다.`
          : `${t.name} — 쓰는 곳이 없습니다. 사용 중지하면 도메인 신청 · 모델 목록에서 빠지고, 지우지는 않습니다(축약명은 다시 쓸 수 없음).`}
      </div>
      <Why id="s-why" label="변경 사유 *" bad={bad} locked={w.locked} value={why} set={(v) => (setWhy(v), setBad(false))} />
    </FormDialog>
  );
}

const Why = (p: { id: string; label: string; placeholder?: string; bad: boolean; locked: boolean; value: string; set: (v: string) => void }) => (
  <div className="field">
    <label htmlFor={p.id}>{p.label}</label>
    <input className="input" id={p.id} maxLength={TYPE_LIMITS.why} placeholder={p.placeholder} value={p.value} readOnly={p.locked} aria-invalid={p.bad || undefined} onChange={(e) => !p.locked && p.set(e.target.value)} />
  </div>
);

export interface ReqPre {
  sys?: string;
  where?: string;
  phys?: string;
}
interface ReqProps {
  pre: ReqPre;
  systems: readonly System[];
  types: readonly DataType[];
  pins: Pins;
  back: string | null;
  onClose: () => void;
  onSent: () => void;
}
export function RequestDialog({ pre, systems, types, pins, back, onClose, onSent }: ReqProps) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const w = useSend<TypeRequest>(pins, 'request', '보내지 않았습니다');
  const mine = systems.filter((s) => typeRequestDenyCode(ctx, actor, s.code) === null);
  const [f, setF] = useState<TypeRequestBody>(
    () =>
      (w.sent?.body as TypeRequestBody | undefined) ?? {
        system: (mine.find((s) => s.code === pre.sys) ?? mine[0])?.code ?? '',
        phys: (pre.phys ?? '').slice(0, TYPE_LIMITS.phys),
        where: (pre.where ?? '').slice(0, TYPE_LIMITS.where),
        why: '',
      },
  );
  const set = (o: Partial<TypeRequestBody>) => !w.locked && setF((x) => ({ ...x, ...o }));
  const map = useTypeMap(f.system || null).data;
  const sys = typeSystemsOf(mine.filter((s) => s.code === f.system))[0];
  const probs = typeRequestProblems(f);
  const hit = map && sys && map.systemCode === sys.code ? typeRequestWarning(f.phys, { ...sys, rules: map.rules }, sys.name, types.map(logicalOf)) : '';
  const go = async () => {
    if (!w.sent && probs[0]) return toast(`보내지 않았습니다 — ${probs[0]}`, 'danger');
    const o = await w.send(
      () => ({ body: { system: f.system, phys: f.phys.trim(), where: f.where.trim(), why: f.why.trim() }, rev: 0 }),
      (s) => typesPort.request(api, s.body as TypeRequestBody, s.key),
    );
    if (o.k === 'ok') {
      toast(`${o.data.id} 요청을 보냈습니다 — 등록되면 알림으로 알려 드립니다`, 'success', back ? [{ label: '모델로 돌아가기', fn: () => void nav(back) }] : undefined);
      if (w.mounted.current) onSent();
    } else if (o.k === 'conflict') toast(o.text, 'danger');
  };
  return (
    <FormDialog id="mo-req" title="타입 추가 요청" focusId={pre.phys ? 'r-why' : 'r-phys'} backTo="#b-req" onClose={onClose} foot={<Foot id="r-go" icon label="요청 보내기" busy={w.busy} onClose={onClose} go={go} />}>
      <div className="caption muted u-mb-12">DA에게 알림이 갑니다. 등록되면 알림으로 알려 드리고, 모델의 도메인 칸 목록에 나타납니다. 그동안 그 속성은 직접 입력 + 예외(사유)로 둘 수 있습니다.</div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="r-sys">시스템 *</label>
          <select className="input" id="r-sys" value={f.system} disabled={w.locked} onChange={(e) => set({ system: e.target.value })}>
            {mine.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
            {mine.length ? null : <option value="">(담당 시스템 없음)</option>}
          </select>
        </div>
        <div className="field">
          <label htmlFor="r-phys">필요한 물리 타입 *</label>
          <input className="input mono" id="r-phys" maxLength={TYPE_LIMITS.phys} placeholder="예: JSONB, XMLTYPE" value={f.phys} readOnly={w.locked} onChange={(e) => set({ phys: e.target.value })} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="r-where">쓰려는 곳</label>
        <input className="input" id="r-where" maxLength={TYPE_LIMITS.where} placeholder="예: 영업 · 주문연계내역.연계원문" value={f.where} readOnly={w.locked} onChange={(e) => set({ where: e.target.value })} />
      </div>
      <Why id="r-why" label="이유 *" bad={false} locked={w.locked} value={f.why} set={(why) => set({ why })} />
      <Problems id="r-probs" list={[...probs.map((text) => ({ level: 'block' as const, text })), ...(hit ? [{ level: 'warn' as const, text: hit }] : [])]} />
    </FormDialog>
  );
}

export function RejectDialog({ r, pins, onClose }: { r: TypeRequest; pins: Pins; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const w = useSend<TypeRequest>(pins, `reject/${r.id}`, '거절하지 않았습니다');
  const [rev, setRev] = useState(r.rev);
  const [why, setWhy] = useState((w.sent?.body as { why: string } | undefined)?.why ?? '');
  const [bad, setBad] = useState(false);
  const go = async () => {
    if (!w.sent && !why.trim()) {
      setBad(true);
      return toast('거절 사유를 입력하세요', 'danger');
    }
    const o = await w.send(
      () => ({ body: { why: why.trim() }, rev }),
      (s) => typesPort.reject(api, r.id, s.body as { why: string }, s.rev),
    );
    if (o.k === 'ok') toast(`${r.id}를 거절했습니다 — 요청자에게 알렸습니다`, 'info');
    else if (o.k === 'conflict') toast(o.text, 'danger');
    else {
      if (o.k === 'stale') {
        const l = await typesPort.requests(api);
        if (l.ok) setRev(l.data.items.find((x) => x.id === r.id)?.rev ?? rev);
      }
      return;
    }
    if (w.mounted.current) onClose();
  };
  return (
    <FormDialog id="mo-rej" title="요청 거절" focusId="j-why" onClose={onClose} foot={<Foot id="j-go" danger label="요청 거절" busy={w.busy} onClose={onClose} go={go} />}>
      <div id="mj-sum" className="u-mb-12">
        <b className="mono">{r.id}</b> · {r.by.name ?? r.by.id} · <span className="mono">{r.phys}</span> — {r.why}
      </div>
      <Why id="j-why" label="거절 사유 *" placeholder="예: 기존 대용량 문자(L)로 충분 — L을 쓰세요" bad={bad} locked={w.locked} value={why} set={(v) => (setWhy(v), setBad(false))} />
    </FormDialog>
  );
}
