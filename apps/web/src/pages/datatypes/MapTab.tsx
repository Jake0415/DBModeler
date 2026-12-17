/** 시스템별 매핑 탭 — 목업 datatypes.html 95 ~ 116 · 378 ~ 415줄. 초안(MapDraft)은 화면이 들고 있어 탭을 바꿔도 남는다 */
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { System, SystemTypeMap } from '@neodb/api-client';
import { TYPE_ARG_NAME, type TypeMap, type TypeRule } from '@neodb/domain';
import { canUser, defaultSystemTypeMap, typeFits, typeMapRowCheck, typeRulesText } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { actorSource } from '../../session/actor';
import { identityEpochNow, useIdentityEpoch } from '../../session/sessionIdentity';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { CatalogFail } from '../system/CatalogFail';
import { useTypeMap } from '../system/useCatalog';
import { KindTag } from './bits';
import { logicalOf, mapOf, typesPort, type DataType } from './port';
import { useSend, type Pins } from './send';
import { addRule, changedAbs, choose, dbmsText, editRule, mapApplied, mapBody, newDraft, rebase, sentDraft, setRules, type MapDraft } from './typeRules';

export const LEAVE = { title: '저장하지 않은 매핑', body: '이 시스템에 저장하지 않은 매핑 변경이 있습니다. 버리면 되돌릴 수 없습니다.', ok: '버리고 이동' };
const num = (n: number | null) => (n == null || Number.isNaN(n) ? '' : String(n));
const inputId = (ab: string, i: number, k: keyof TypeRule) => `tm-${ab}-${i}-${k}`;

interface Props {
  sys: System;
  systems: readonly System[];
  types: readonly DataType[];
  onPick: (code: string) => void;
  draft: MapDraft | null;
  setDraft: Dispatch<SetStateAction<MapDraft | null>>;
  pins: Pins;
}
export function MapTab({ sys, systems, types, onPick, draft, setDraft, pins }: Props) {
  const api = useApi();
  const me = useMeData();
  const epoch = useIdentityEpoch();
  const readActor = actorSource(useQueryClient());
  const today = useToday();
  const toast = useToast();
  const actor = meToActor(me);
  const code = sys.code;
  const q = useTypeMap(code);
  const w = useSend<SystemTypeMap>(pins, `map/${code}`, '저장하지 않았습니다', (o, _live, sent) => {
    if (o.k === 'ok') {
      // 탭을 옮긴 사이에 저장됐어도 화면이 든 초안은 저장된 값으로
      setDraft((cur) => (cur?.code === code ? newDraft(mapOf(o.data)) : cur));
      toast(`${sys.name} 매핑 ${Object.keys((sent.body as { rules: TypeMap }).rules).length}건을 저장했습니다 — 다음 DDL 만들기 · 옮기기부터 적용됩니다`, 'success');
    } else if (o.k === 'conflict') toast(o.text, 'danger');
  });
  const [ask, setAsk] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const d = draft?.code === code ? draft : null;
  const fits = types.filter((t) => typeFits(logicalOf(t), code, sys.dbms));
  const logical = fits.map(logicalOf);
  const changed = d ? changedAbs(d).filter((ab) => fits.some((t) => t.ab === ab)) : [];
  const n = changed.length;
  const both = changed.filter((ab) => d!.both.includes(ab));

  // 서버 값이 오면 초안을 연다. 고치던 것이 있으면 그 칸만 남기고 나머지는 새 값으로(저장 중 · 결과를 모르는 동안은 그대로)
  const m = q.data;
  useEffect(() => {
    if (!m || m.systemCode !== code) return;
    if (w.locked) {
      // 화면을 떠났다 오면 초안이 없다 — 고정한 본문으로 다시 세워 [저장]이 같은 본문을 다시 보내게(TP6403-02)
      if (!d && w.sent) setDraft(sentDraft(mapOf(m), (w.sent.body as { rules: TypeMap }).rules));
      return;
    }
    if (!d) setDraft(newDraft(mapOf(m)));
    else if (JSON.stringify(m.rules) !== JSON.stringify(d.saved) || m.rev !== d.rev) {
      if (m.rev >= d.rev) setDraft(rebase(d, mapOf(m)));
    }
  }, [m, code, d, w.locked, w.sent, setDraft]);
  useEffect(() => {
    if (!focus) return;
    document.getElementById(focus)?.focus();
    setFocus(null);
  }, [focus]);

  const ro = !canUser(rulesCtxFor(actor, today), actor, 'type.map', { system: code });
  const canReq = canNow(me, 'type.request', today) && !canNow(me, 'type.add', today);
  const off = ro || w.locked || !d;
  const put = (ab: string, rules: TypeRule[]) => {
    if (d && !off) setDraft(setRules(d, ab, rules));
  };
  const checks = logical.map((t) => ({ t, c: typeMapRowCheck(d?.work[t.ab] ?? [], t) }));
  const bad = d ? checks.find((x) => x.c.level === 'block') : undefined;
  const go = (to: string) => {
    pins.drop(`map/${code}`);
    setDraft(null);
    onPick(to);
  };
  const save = async () => {
    if (!d || ro) return;
    // 결과를 모르는 저장을 다시 누름 — 매핑 PUT 계약에는 멱등 키가 없어(If-Match만) 서버가 이미 반영했는지 지금 값으로 먼저 확인한다(TP6403-RR1-02).
    // 반영됐으면(rev가 넘어갔고 보낸 칸이 그대로) 다시 보내지 않고 그 값을 결과로. 아니면 같은 본문 · 같은 If-Match로 다시 보낸다 — 그사이 바뀌었으면 409(두 번 반영 없음)
    const pending = !!w.sent;
    await w.send(
      () => ({ body: mapBody(d, logical), rev: d.rev }),
      async (s) => {
        const body = s.body as { rules: TypeMap; reason: string };
        const cur = pending ? await typesPort.getMap(api, code) : null;
        // PUT의 행위자 헤더는 전송할 때 정해진다. 확인을 기다린 사이 세션이 바뀌면 앞 계정의 본문을 버린다.
        if (epoch !== identityEpochNow() || readActor() !== me.id) return null;
        if (cur?.ok && cur.data.rev !== s.rev && mapApplied(cur.data.rules as TypeMap, body.rules)) return cur;
        return typesPort.saveMap(api, code, body, s.rev);
      },
    );
  };

  return (
    <>
      <div className="toolbar">
        <select className="input sys-pick" id="sys-pick" aria-label="매핑을 볼 시스템" value={code} disabled={w.busy} onChange={(e) => (n ? setAsk(e.target.value) : go(e.target.value))}>
          {systems.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name} · {s.code}
            </option>
          ))}
        </select>
        <span className="caption muted" id="sys-db">
          {`${dbmsText(sys)} · ${sys.dbms} 기본 규칙에서 시작`}
        </span>
        <span className="grow" />
        <button
          type="button"
          className="btn sm"
          id="tm-def"
          disabled={off}
          onClick={() => {
            if (d) setDraft({ ...d, work: { ...d.work, ...defaultSystemTypeMap(code, sys.dbms, logical) } });
            toast(`${sys.dbms} 기본 규칙을 불러왔습니다 — 저장해야 반영됩니다`, 'info');
          }}
        >
          이 DBMS 기본값으로
        </button>
        <button
          type="button"
          className="btn sm"
          id="tm-undo"
          disabled={!n || w.locked}
          onClick={() => {
            if (d) setDraft(newDraft({ ...d, rules: d.saved }));
            toast('저장하기 전 매핑으로 되돌렸습니다', 'info');
          }}
        >
          되돌리기
        </button>
        <button type="button" className="btn sm primary" id="tm-save" disabled={ro || (!n && !w.sent) || (!w.sent && (!!bad || both.length > 0)) || w.busy} onClick={() => void save()}>
          {n ? `저장 (${n})` : '저장'}
        </button>
      </div>
      <div id="tm-ro">
        {ro ? (
          <div className="banner u-mb-8">
            <Icon name="info" />
            <div>{`보기만 할 수 있습니다 — 매핑 수정은 ${sys.name}을(를) 담당 시스템으로 맡은 DA만 할 수 있습니다${canReq ? ' · 필요한 타입이 없으면 [타입 추가 요청]' : ''}`}</div>
          </div>
        ) : null}
        {q.error ? <CatalogFail error={q.error} onRetry={() => void q.refetch()} /> : null}
      </div>
      <div className="scroll">
        <table className="tbl" id="tm-tbl">
          <thead>
            <tr>
              <th>축약명</th>
              <th>논리 타입</th>
              <th>종류</th>
              <th>길이 범위 → 물리 타입</th>
              <th>점검</th>
            </tr>
          </thead>
          <tbody id="tm-rows">
            {fits.map((t, x) => {
              const rules = d?.work[t.ab] ?? [];
              const chg = changed.includes(t.ab);
              const c = checks[x]!.c;
              return (
                <tr key={t.ab} className={chg ? 'chg' : undefined} data-ab={t.ab}>
                  <td className="ab">{t.ab}</td>
                  <td>
                    {t.name}
                    <div className="caption muted">{TYPE_ARG_NAME[t.arg]}</div>
                  </td>
                  <td>
                    <KindTag t={t} />
                  </td>
                  <td>
                    <div className="trules">
                      {rules.map((r, i) => (
                        <div className="trule" key={i}>
                          {t.arg === '' ? null : (
                            <>
                              <input className="input mono rng" id={inputId(t.ab, i, 'lo')} inputMode="numeric" value={num(r.lo)} aria-label={`${t.name} ${i + 1}번째 범위 시작`} disabled={off} onChange={(e) => put(t.ab, editRule(rules, i, 'lo', e.target.value))} />
                              <span className="sep">~</span>
                              <input className="input mono rng" id={inputId(t.ab, i, 'hi')} inputMode="numeric" value={num(r.hi)} placeholder="끝없음" aria-label={`${t.name} ${i + 1}번째 범위 끝`} disabled={off} onChange={(e) => put(t.ab, editRule(rules, i, 'hi', e.target.value))} />
                              <span className="sep">→</span>
                            </>
                          )}
                          <input className="input mono ty" id={inputId(t.ab, i, 't')} maxLength={60} value={r.t} aria-label={`${t.name} ${i + 1}번째 물리 타입`} disabled={off} onChange={(e) => put(t.ab, editRule(rules, i, 't', e.target.value))} />
                          {!ro && t.arg !== '' && rules.length > 1 ? (
                            <button type="button" className="iconbtn" aria-label={`${i + 1}번째 범위 빼기`} title="범위 빼기" disabled={off} onClick={() => put(t.ab, rules.filter((_, j) => j !== i))}>
                              <Icon name="x" size={12} />
                            </button>
                          ) : null}
                        </div>
                      ))}
                      {rules.length ? null : <span className="faint">—</span>}
                      {!ro && (t.arg !== '' || !rules.length) ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          data-add={t.ab}
                          disabled={off}
                          onClick={() => {
                            put(t.ab, addRule(rules, t.arg));
                            setFocus(inputId(t.ab, rules.length, 't'));
                          }}
                        >
                          <Icon name="plus" size={12} />
                          {rules.length ? '범위 추가' : '물리 타입 넣기'}
                        </button>
                      ) : null}
                      {d && both.includes(t.ab) ? (
                        <div className="trule caption u-danger" id={`tm-${t.ab}-both`}>
                          <span>{`그사이 저장된 값 ${typeRulesText(logical[x]!, d.saved[t.ab] ?? [])} · 내 값 ${typeRulesText(logical[x]!, rules)}`}</span>
                          <button type="button" className="btn ghost sm" disabled={off} onClick={() => setDraft(choose(d, t.ab, false))}>
                            저장된 값 쓰기
                          </button>
                          <button type="button" className="btn ghost sm" disabled={off} onClick={() => setDraft(choose(d, t.ab, true))}>
                            내 값 쓰기
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </td>
                  <td>
                    {d ? <span className={`tm-st${c.level === 'block' ? ' bad' : c.level === 'warn' ? ' wrn' : ''}`}>{c.level === 'ok' ? '✓' : `${c.level === 'block' ? '⛔' : '⚠'} ${c.text}`}</span> : null}
                    {chg ? <span className="caption muted"> · 저장 안 함</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="caption u-danger u-mt-4 set-note" id="tm-err" role="alert">
        {both.length ? `그사이 다른 사람도 바꾼 행이 ${both.length}개 있습니다 — 값을 골라야 저장됩니다` : bad ? `${bad.t.ab} ${bad.t.name}: ${bad.c.text} — 고쳐야 저장됩니다` : ''}
      </div>
      <div className="caption muted u-mt-8 set-note">
        범위는 길이(숫자는 정밀도, 일시는 초 아래 자릿수) 기준입니다. 끝을 비우면 ‘끝없음’. 범위가 겹치거나 빈 구간이 있으면 저장되지 않습니다. 매핑이 빈 타입을 쓰는 컬럼은 DDL 전 점검에서 막습니다. 다른 시스템으로 옮기거나 복제할 때도 이 규칙으로 타입을 바꿉니다.
      </div>
      {ask ? (
        <ConfirmDialog
          {...LEAVE}
          onCancel={() => setAsk(null)}
          onOk={() => {
            setAsk(null);
            go(ask);
          }}
        />
      ) : null}
    </>
  );
}
