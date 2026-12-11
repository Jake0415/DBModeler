/** 타입 등록 · 수정 창 — 목업 datatypes.html 132 ~ 151 · 258 ~ 325줄. 첫 [저장]은 영향만 보이고, 두 번째 [확인하고 저장]에서 보낸다 */
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { DBMS_LIST, TYPE_ARGS, TYPE_ARG_NAME, TYPE_KIND_NAME, TYPE_LIMITS, TYPE_SCOPE_COMMON, type Dbms, type TypeArg, type TypeCreateBody, type TypeKind, type TypeUpdateBody } from '@neodb/domain';
import { defaultTypeRules, typeCreateProblems, typePhysTargets, typeScopeText, type TypeDraft } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { identityEpochNow } from '../../session/sessionIdentity';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { ListError, failText } from '../dictionary/fail';
import { useAuthExit } from '../dictionary/publication';
import { FormDialog } from '../system/FormDialog';
import { Problems } from './bits';
import { logicalOf, typesListKey, typesPort, type DataType, type TypeImpact, type TypeList, type TypeSaved } from './port';
import { useSend, type Pins } from './send';
import { PARTIAL, cleanAb, scopesFor, typeSystemsOf } from './typeRules';

type Phys = Partial<Record<Dbms, string>>;
/** 등록 창에 미리 채울 값(주소 · 요청) */
export interface TypePre {
  req?: { id: string; rev: number };
  scope?: string;
  phys?: Phys;
  desc?: string;
  why?: string;
}
interface Form {
  kind: TypeKind;
  dbms: Dbms;
  scope: string;
  ab: string;
  name: string;
  arg: TypeArg;
  phys: Phys;
  desc: string;
  why: string;
}
interface Props {
  /** 고치는 타입 — 없으면 등록 */
  t: DataType | null;
  pre: TypePre;
  types: readonly DataType[];
  systems: ReadonlyArray<{ code: string; name: string; dbms: string }>;
  pins: Pins;
  back: string | null;
  onClose: () => void;
  onSaved: (ab: string) => void;
}

export function TypeDialog({ t, pre, types, systems, pins, back, onClose, onSaved }: Props) {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const exit = useAuthExit();
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const w = useSend<TypeSaved>(pins, t ? `edit/${t.ab}` : `add/${pre.req?.id ?? ''}`, '저장하지 않았습니다', (o, live) => {
    if (o.k === 'ok') {
      const d = o.data.type;
      const what = t ? `${d.ab} ${d.name} 수정` : `${d.ab} ${d.name} 등록 (${TYPE_KIND_NAME[d.kind]} · ${typeScopeText(d, (c) => d.scopeName ?? sysName(c))})`;
      const miss = o.data.noMap.length;
      toast(`${what} — 타입 규칙 v${o.data.ver}${miss ? ` · 매핑 없음 ${miss}곳은 [시스템별 매핑]에서 채우세요` : ''}`, 'success', back ? [{ label: '모델로 돌아가기', fn: () => void nav(back) }] : undefined);
      if (live) onSaved(d.ab);
    } else if (o.k === 'conflict') toast(o.text, 'danger');
    else if (live) void reread();
  });
  /** rev 충돌 뒤 — 지금 rev로 다시 확인받는다 */
  const reread = async () => {
    setArmed(null);
    setStale(true);
    if (t) setRev(qc.getQueryData<TypeList>(typesListKey(identityEpochNow()))?.items.find((x) => x.ab === t.ab)?.rev ?? rev);
    else if (pre.req) {
      const r = await typesPort.requests(api);
      if (r.ok) setRev(r.data.items.find((x) => x.id === pre.req!.id)?.rev ?? rev);
    }
  };
  const sysList = typeSystemsOf(systems);
  const old = t ? logicalOf(t) : undefined;
  const [rev, setRev] = useState(t?.rev ?? pre.req?.rev ?? 0);
  const [stale, setStale] = useState(false);
  const [f, setF] = useState<Form>(() => {
    const b = w.sent?.body as (TypeCreateBody & TypeUpdateBody) | undefined;
    const kind = t?.kind ?? b?.kind ?? 'add';
    const scope = t?.scope ?? b?.scope ?? (scopesFor(ctx, actor, 'add', systems).some((s) => s.code === pre.scope) ? pre.scope! : TYPE_SCOPE_COMMON);
    const filled: Phys = old ? Object.fromEntries(typePhysTargets({ kind, dbms: t!.dbms, scope }, sysList).map((d) => [d, old.phys?.[d] ?? defaultTypeRules(d, old)[0]?.t ?? ''])) : (pre.phys ?? {});
    return {
      kind,
      dbms: t?.dbms ?? b?.dbms ?? 'Oracle',
      scope,
      ab: b?.ab ?? t?.ab ?? '',
      name: b?.name ?? t?.name ?? '',
      arg: b?.arg ?? t?.arg ?? '',
      phys: b?.phys ?? filled,
      desc: b?.description ?? t?.description ?? (pre.desc ?? '').slice(0, TYPE_LIMITS.description),
      why: b?.why ?? (pre.why ?? '').slice(0, TYPE_LIMITS.why),
    };
  });
  const [armed, setArmed] = useState<{ sig: string; impact: TypeImpact } | null>(null);
  const [asking, setAsking] = useState(false);
  const sig = JSON.stringify(f);
  const ready = armed?.sig === sig ? armed.impact : null;
  const set = (o: Partial<Form>) => !w.locked && setF((x) => ({ ...x, ...o }));

  const std = f.kind === 'std';
  const target = { kind: f.kind, dbms: f.kind === 'dbms' ? f.dbms : null, scope: std ? TYPE_SCOPE_COMMON : f.scope };
  const targets = typePhysTargets(target, sysList);
  const phys: Phys = Object.fromEntries(targets.map((d) => [d, f.phys[d]?.trim() ?? '']).filter(([, v]) => v));
  const draft: TypeDraft = { ...target, ab: f.ab, name: f.name, arg: f.arg, phys, why: f.why };
  const sysName = (c: string) => systems.find((s) => s.code === c)?.name ?? null;
  const probs = typeCreateProblems(draft, { types: types.map(logicalOf), systems: sysList, sysName, ...(old ? { old, used: t!.usage.domains + t!.usage.attrs > 0 } : {}) });
  const kinds: TypeKind[] = ['add', 'dbms', ...(t?.kind === 'std' || canNow(me, 'type.std', today) ? (['std'] as const) : [])];
  const scopes = t ? (t.scope === TYPE_SCOPE_COMMON ? [] : [{ code: t.scope, name: t.scopeName ?? t.scope }]) : scopesFor(ctx, actor, f.kind, systems);

  /** 창에 칸이 없는 DBMS의 저장값은 지우지 않는다(볼 수 없는 시스템의 물리 타입) */
  const updateBody = (): TypeUpdateBody => ({
    ab: f.ab,
    name: f.name.trim(),
    arg: f.arg,
    phys: { ...Object.fromEntries(Object.entries(old?.phys ?? {}).filter(([d]) => !targets.includes(d as Dbms))), ...phys },
    description: f.desc.trim(),
    why: f.why.trim(),
  });
  const createBody = (): TypeCreateBody => ({ ...target, ...updateBody(), requestId: pre.req?.id ?? null, requestRev: pre.req ? rev : null });

  const askImpact = async () => {
    const at = identityEpochNow();
    setAsking(true);
    const r = await typesPort.impact(api, t ? { act: 'edit', ab: t.ab, phys: updateBody().phys } : { act: 'add', ...target, phys });
    setAsking(false);
    if (at !== identityEpochNow() || !w.mounted.current) return;
    if (r.ok) setArmed({ sig, impact: r.data });
    else if (!exit(r)) toast(r.status === 403 ? r.error.message : failText(new ListError(r.status, r.error), '영향을 확인하지 못했습니다'), 'danger');
  };
  const go = async () => {
    if (w.busy || asking) return;
    if (!w.sent) {
      const bad = probs.find((p) => p.level === 'block');
      if (bad) return toast(`저장하지 않았습니다 — ${bad.text}`, 'danger');
      if (!ready) return askImpact();
    }
    await w.send(
      () => ({ body: t ? updateBody() : createBody(), rev }),
      (s) => (t ? typesPort.update(api, t.ab, s.body as TypeUpdateBody, s.rev) : typesPort.create(api, s.body as TypeCreateBody, s.key)),
    );
  };

  return (
    <FormDialog
      id="mo-type"
      title={t ? `타입 수정 — ${t.ab}` : '타입 등록'}
      focusId={t ? 't-n' : 't-ab'}
      backTo="#b-add"
      wide
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="t-go" disabled={w.busy || asking} onClick={() => void go()}>
            {ready || w.sent ? '확인하고 저장' : '저장'}
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-12" id="mt-lead">
        결재 없이 바로 반영됩니다. 사유는 변경 이력과 감사 로그에 남습니다.
      </div>
      {stale && t ? (
        <div className="banner warning u-mb-12" id="t-stale">
          <Icon name="info" />
          <div>
            지금 저장된 값: <b>{t.name}</b> · {TYPE_ARG_NAME[t.arg]}
            {Object.entries(t.phys).map(([d, v]) => ` · ${d} ${v}`)}
            {t.description ? ` · ${t.description}` : ''} — 저장하면 입력한 값으로 바뀝니다
          </div>
        </div>
      ) : null}
      <fieldset className="fs" disabled={w.locked}>
        <div className="field-row">
          <div className="field">
            <label htmlFor="t-kind">종류 *</label>
            <select
              className="input"
              id="t-kind"
              value={f.kind}
              disabled={!!t}
              onChange={(e) => {
                const kind = e.target.value as TypeKind;
                set({ kind, ...(kind === 'std' ? { ab: f.ab.slice(0, 1) } : {}), ...(kind === 'add' ? {} : { scope: TYPE_SCOPE_COMMON }) });
              }}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {TYPE_KIND_NAME[k]} 타입
                </option>
              ))}
            </select>
          </div>
          {f.kind === 'dbms' ? (
            <div className="field" id="t-dbms-f">
              <label htmlFor="t-dbms">대상 DBMS *</label>
              <select className="input" id="t-dbms" value={f.dbms} disabled={!!t} onChange={(e) => set({ dbms: e.target.value as Dbms })}>
                {DBMS_LIST.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="t-scope">적용 범위 *</label>
            <select className="input" id="t-scope" value={target.scope} disabled={!!t} onChange={(e) => set({ scope: e.target.value })}>
              <option value={TYPE_SCOPE_COMMON}>기관 공통</option>
              {scopes.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} 전용
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="t-ab">축약명 *</label>
            <input className="input mono" id="t-ab" maxLength={std ? 1 : 3} autoComplete="off" value={f.ab} aria-describedby="t-ab-h" onChange={(e) => set({ ab: cleanAb(e.target.value) })} />
            <span className="help" id="t-ab-h">
              {std ? '표준은 영문 대문자 1자' : '추가 · DBMS 전용은 영문 대문자 2~3자 (1자는 표준 전용)'}
            </span>
          </div>
          <div className="field">
            <label htmlFor="t-n">논리 타입 이름 *</label>
            <input className="input" id="t-n" maxLength={TYPE_LIMITS.name} placeholder="예: JSON 문서" value={f.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="t-arg">인자 *</label>
            <select className="input" id="t-arg" value={f.arg} onChange={(e) => set({ arg: e.target.value as TypeArg })}>
              {[...TYPE_ARGS].map((a) => (
                <option key={a} value={a}>
                  {TYPE_ARG_NAME[a]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label id="t-phys-l" htmlFor={targets[0] ? `tp-${targets[0]}` : undefined}>
            물리 타입 <span className="faint">— 비워 두면 ‘매핑 없음’으로 남고, 그 시스템의 DDL 전 점검에서 막습니다</span>
          </label>
          <div className="phys-grid" id="t-phys">
            {targets.map((d) => (
              <Fragment key={d}>
                <label htmlFor={`tp-${d}`}>{d}</label>
                <input
                  className="input mono"
                  id={`tp-${d}`}
                  data-dbms={d}
                  maxLength={TYPE_LIMITS.phys}
                  placeholder={f.arg === '' ? '예: JSONB' : f.arg === 'p,s' ? '예: NUMBER(p,s)' : '예: VARCHAR2(n)'}
                  value={f.phys[d] ?? ''}
                  onChange={(e) => set({ phys: { ...f.phys, [d]: e.target.value } })}
                />
              </Fragment>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="t-desc">설명</label>
          <input className="input" id="t-desc" maxLength={TYPE_LIMITS.description} value={f.desc} onChange={(e) => set({ desc: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="t-why">변경 사유 *</label>
          <input className="input" id="t-why" maxLength={TYPE_LIMITS.why} placeholder="예: 외부 연계 JSON 원문 보관" value={f.why} onChange={(e) => set({ why: e.target.value })} />
        </div>
      </fieldset>
      <Problems id="t-probs" list={probs} ok="저장할 수 있습니다" />
      {ready ? <Impact i={ready} edit={!!t} /> : null}
    </FormDialog>
  );
}

function Impact({ i, edit }: { i: TypeImpact; edit: boolean }) {
  const blank = i.systems.filter((s) => s.blank);
  return (
    <div className="banner warning impact" id="t-imp" role="status">
      <Icon name="warn" />
      <div>
        <b>{edit ? '고치면' : '저장하면'} 바로 반영됩니다</b> — 타입 규칙 버전 v{i.ver} → v{i.nextVer}
        <br />
        {`시스템 매핑 ${i.systems.length}개${edit ? '' : '에 행 추가'}${blank.length ? ` · 빈 칸 ${blank.length}개(${blank.map((s) => s.name).join(', ')} — 매핑 없음)` : ''}${edit ? ` · 이 타입을 쓰는 도메인 ${i.domains.length} · 속성 ${i.attrs}` : ''}${i.partial ? ` · ${PARTIAL}` : ''}`}
        <br />
        <span className="caption">진행 중인 도메인 신청은 승인 때 다시 검사합니다.</span>
      </div>
    </div>
  );
}
