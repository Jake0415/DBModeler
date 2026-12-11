/**
 * V0 삭제 보관 항목의 영구 삭제 — 목업 dictionary.html 855 ~ 870줄, BH-dictionary-100 ~ 104 · 217 · 218.
 * - [영구 삭제]: 먼저 확인(dictionaryCheckPurge) — 막히면 서버의 참조 글(block.text)로 알리고, 아니면 상세 위에 확인 상자.
 * - 실행: 확인 때 받은 ETag(= 항목 버전)를 If-Match로. 409면 지우지 않고 상자를 닫은 뒤 항목을 다시 읽는다.
 * - 계약에 멱등 키가 없다 — 결과를 모르는 실패(네트워크 · 5xx) 뒤에는 항목을 다시 읽어 없으면 지워진 것으로 끝내고, 있으면 다시 시도할 수 있게 둔다.
 * - 계정 · 역할이 바뀌거나 권한이 없어지면 상자를 닫고 입력을 버린다(D-056).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DictItemDetail, PurgeCheck } from '@neodb/api-client';
import { josa } from '@neodb/rules';
import { useApi, useMeData } from '../../context';
import { idemOutcome } from '../../lib/idempotency';
import { actorRefused } from '../../session/actor';
import { identityEpochNow, useIdentityEpoch } from '../../session/sessionIdentity';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { ListError, failText } from './fail';
import { openerOf, useActorCheck, useAuthExit, type Opener } from './publication';

const STALE = '그사이 항목 상태가 바뀌어 영구 삭제하지 않았습니다 — 새로고침하세요';
const DENIED = '영구 삭제 권한이 없거나 바뀌었습니다 — 새로고침하세요';
const FAIL_HEAD = '영구 삭제하지 않았습니다';
/** ‘이름’ + 조사(은/는 · 을/를) */
const named = (name: string, pair: string) => `‘${name}’${josa(name, pair).slice(name.length)}`;

interface Opened {
  sel: string;
  check: PurgeCheck;
  ifMatch: string;
  by: Opener;
}
type Fail = { status: number; error: ConstructorParameters<typeof ListError>[1] };
type Target = Pick<DictItemDetail, 'kind' | 'id' | 'name'>;

/** sel = 지금 열린 상세(‘종류/id’) — 기다리는 사이 다른 항목을 열었으면 앞 항목의 결과를 그리지 않는다. can = dict.purge */
export function usePurge(sel: string, can: boolean, onPurged: () => void) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMeData();
  const exit = useAuthExit();
  const actorCheck = useActorCheck('dict.purge', FAIL_HEAD);
  const epoch = useIdentityEpoch();
  const [box, setBox] = useState<Opened | null>(null);
  const cur = useRef(sel);
  const busy = useRef(false);
  useEffect(() => {
    cur.current = sel;
    return () => {
      cur.current = '';
    };
  }, [sel]);
  const mine = !!box && can && box.by.epoch === epoch && box.by.uid === me.id;
  useEffect(() => {
    if (box && !mine) setBox(null);
  }, [box, mine]);

  const reread = (key: string) => void qc.invalidateQueries({ queryKey: ['dict', 'item', key] });
  /** 지워졌음 — 알리고 상세를 닫고 사전을 다시 읽는다. 지운 항목의 상세는 다시 읽지 않는다(404) */
  const finish = (key: string, text: string) => {
    toast(text, 'success');
    setBox(null);
    if (cur.current === key) onPurged();
    void qc.invalidateQueries({ queryKey: ['dict'], predicate: (q) => !(q.queryKey[1] === 'item' && q.queryKey[2] === key) });
  };
  const already = (key: string, name: string) => finish(key, `${named(name, '은/는')} 이미 영구 삭제되었습니다`);
  /** 확인 · 실행에 공통인 실패 — 확인 상자를 닫아야 하면 true */
  const failed = (r: Fail, key: string, name: string): boolean => {
    if (exit(r) || actorRefused(r)) return false;
    if (r.status === 404) already(key, name);
    else if (r.status === 403) toast(DENIED, 'danger');
    else if (r.status === 409) {
      toast(STALE, 'danger');
      reread(key);
    } else {
      toast(failText(new ListError(r.status, r.error), FAIL_HEAD), 'danger');
      return false;
    }
    return true;
  };

  const start = async (d: Target) => {
    if (busy.current) return;
    busy.current = true;
    const key = `${d.kind}/${d.id}`;
    const by = openerOf(me);
    try {
      if ((await actorCheck(by)) !== 'ok') return;
      const r = await api.call('dictionaryCheckPurge', { path: { kind: d.kind, id: d.id } });
      if (cur.current !== key || by.epoch !== identityEpochNow()) return;
      if (!r.ok) return void failed(r, key, d.name);
      const b = r.data.block;
      if (!b) return setBox({ sel: key, check: r.data, ifMatch: r.etag ?? String(r.data.ver), by });
      if (b.reason === 'referenced') toast(`${named(r.data.name, '은/는')} 아직 ${b.text}에서 참조 중이라 영구 삭제할 수 없습니다 — 참조를 먼저 정리하세요`, 'danger');
      else if (b.reason === 'pending') toast(`${named(r.data.name, '은/는')} 진행 중 신청이 있어 영구 삭제할 수 없습니다 — 신청을 먼저 처리하세요`, 'danger');
      else {
        toast(STALE, 'danger');
        reread(key);
      }
    } finally {
      busy.current = false;
    }
  };

  const run = async (o: Opened, why: string) => {
    if (busy.current) return;
    busy.current = true;
    const i = o.sel.indexOf('/');
    const path = { kind: o.sel.slice(0, i) as DictItemDetail['kind'], id: o.sel.slice(i + 1) };
    const name = o.check.name;
    const changed = () => o.by.epoch !== identityEpochNow();
    try {
      const who = await actorCheck(o.by);
      if (who !== 'ok') {
        if (who === 'gone') setBox(null);
        return;
      }
      const r = await api.call('dictionaryPurge', { path, body: { confirmName: name, why }, headers: { 'If-Match': o.ifMatch } });
      if (changed()) return; // 기다리는 사이 계정이 바뀜 — 앞 계정의 결과를 알리지 않는다
      if (r.ok) return finish(o.sel, `${named(name, '을/를')} 영구 삭제했습니다 — 삭제 로그와 감사 로그에 기록`);
      if (idemOutcome(r) === 'unclear') {
        // 지워졌는지 모른다 — 항목을 다시 읽어 가른다
        const now = await api.call('dictionaryGetItem', { path });
        if (changed()) return;
        if (!now.ok && now.status === 404) already(o.sel, name);
        else if (now.ok || !exit(now)) toast(failText(new ListError(r.status, r.error), now.ok ? FAIL_HEAD : '영구 삭제 결과를 확인하지 못했습니다'), 'danger');
        return;
      }
      const reason = (r.error.detail as { reason?: string } | undefined)?.reason;
      if (r.status === 409 && reason === 'referenced') {
        toast(`${named(name, '은/는')} 그사이 참조가 생겨 영구 삭제하지 않았습니다 — 참조를 먼저 정리하세요`, 'danger');
        reread(o.sel);
        setBox(null);
      } else if (failed(r, o.sel, name)) setBox(null);
    } finally {
      busy.current = false;
    }
  };

  return { start: (d: Target) => void start(d), box: box && mine && box.sel === sel ? <PurgeBox key={box.sel} o={box} onRun={(why) => void run(box, why)} /> : null };
}

function PurgeBox({ o, onRun }: { o: Opened; onRun: (why: string) => void }) {
  const id = useId();
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const im = o.check.impact;
  const used = !!im && im.work + im.review + im.confirmed > 0;
  return (
    <div className="banner danger" id="pg-box" style={{ margin: '8px 0' }}>
      <Icon name="warn" size={14} />
      <div className="grow">
        <b>영구 삭제 — 되돌릴 수 없습니다.</b> 항목과 개별 이력이 지워지고, 결재 기록과 삭제 로그만 남습니다.
        {used ? ` 이 용어는 아직 작업본 ${im.work}곳 · 결재 중 ${im.review}건 · 확정본 ${im.confirmed}버전에서 씁니다 — 작업본은 표준 연결 끊김(재검토)으로 남고, 확정본은 당시 표준 그대로입니다.` : null}
        <div className="field u-mt-8">
          <label htmlFor={`${id}-n`}>확인하려면 이름 {named(o.check.name, '을/를')} 그대로 입력하세요</label>
          <input className="input" id={`${id}-n`} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-w`}>사유 *</label>
          <input className="input" id={`${id}-w`} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <div className="flex">
          <span className="grow" />
          <button className="btn sm danger" type="button" id="pg-go" disabled={name !== o.check.name || !why.trim()} onClick={() => onRun(why.trim())}>
            영구 삭제
          </button>
        </div>
      </div>
    </div>
  );
}
