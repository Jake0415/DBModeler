/**
 * 모델 화면의 단어 후보(BH-model-017 · 067 · 080 · 125 · 126 · 170) — 이 영역 후보(candidatesList?area)를 읽어
 * ‘후보 대기 n’ 수 · 단어 승인 대기 띠(#ban-left) · 승인된 후보의 속성 정리를 하고, 후보 등록을 한 곳에서 보낸다.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import type * as Y from 'yjs';
import type { ApiClient, CandPlaceInput } from '@neodb/api-client';
import { liveItems, setAttrStd, transactAtomic, type LiveItems } from '@neodb/model-doc';
import type { ToastAction } from '../../../shell/Toast';
import { Icon } from '../../../shell/icons';
import { actorRefused } from '../../../session/actor';
import { CAND_KEY, areaCandKey, areaCands, candRegistration, registerFailText } from '../../candidates/candPort';
import { AUTO_FIX, recordException } from '../../model-confirm/checkWrites';
import { ExceptionDialog } from '../../model-confirm/ExceptionDialog';
import { josa } from '../../system/areaRules';
import { approvedText, waitingWords, type WaitAttr, type WaitWord } from './waiting';

export interface ModelCandDeps {
  api: ApiClient;
  uid: string;
  areaId: string;
  ver: number;
  doc: Y.Doc;
  items: LiveItems;
  /** 후보를 읽는가(속도 측정 · 사본 보기에서는 읽지 않음) */
  on: boolean;
  /** 작업 중 버전을 편집할 수 있나 — 띠 · 자동 정리는 이때만 */
  editable: boolean;
  /** 지금 문서에 써도 되나(잠김 · 쓰기 멈춤) — 안내 없이 묻는다 */
  writable(): boolean;
  /** 편집 실행 시점 확인 — 막히면 안내하고 false */
  guard(): boolean;
  edited(text: string): void;
  toast(text: string, type?: 'success' | 'info' | 'danger', actions?: ToastAction[]): void;
}

export interface ModelCands {
  /** 이 영역의 대기 후보 수 — 아직 못 읽었으면 null */
  open: number | null;
  band: ReactNode;
  dialog: ReactNode;
  /** 단어 후보 등록 — text(n) = 발생 위치 n곳일 때의 토스트 글 */
  register(word: string, places: CandPlaceInput[], text: (n: number) => string): void;
}

export function useModelCands(p: ModelCandDeps): ModelCands {
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: areaCandKey(p.uid, p.areaId), queryFn: ({ signal }) => areaCands(p.api, p.areaId, signal), enabled: p.on, staleTime: 0, retry: false });
  const words = useMemo(() => (p.editable && q.data ? waitingWords(q.data.items, p.items, p.ver) : []), [p.editable, q.data, p.items, p.ver]);
  const [ex, setEx] = useState<WaitAttr | null>(null);
  const live = useRef(p);
  live.current = p;

  // 017: 승인된 후보의 속성 → 조합 가능(사람의 되돌리기 대상이 아니게 자동 고침 출처로)
  const hasDone = words.some((w) => w.done);
  // 쓸 수 있는지는 렌더 때가 아니라 바꾸기 직전에 본다(F-1855 · TP6G6B5-01) — 같은 커밋에서 먼저 도는 물리 기준 생성(usePhysSync)이 쓰기를 막을 수 있다(TP6R06-03).
  // 막혀 돌아서면 다음 렌더(기준 응답 · 동기화 · 잠김 확인으로 다시 그림)에서 다시 본다 — 그래서 의존 없이 렌더마다 돈다(정리할 것이 없으면 바로 끝).
  // 기준 응답이 보류를 풀 때는 usePhysSync가 상태(held)를 바꿔 같은 화면을 다시 그리므로 따로 렌더를 기다리지 않는다(TP6G6B5-RR1-01).
  // 정리 대상은 지금 문서에서 다시 셈해 이미 조합 가능이 된 속성은 건너뛴다 — 바뀐 속성이 있을 때만 한 번 알린다.
  useEffect(() => {
    if (!hasDone) return;
    const l = live.current;
    if (!l.writable() || !q.data) return;
    const done = waitingWords(q.data.items, liveItems(l.doc), l.ver).filter((w) => w.done);
    if (!done.length) return;
    transactAtomic(
      l.doc,
      (w) => {
        for (const x of done) for (const a of x.attrs) setAttrStd(w, a.entityId, a.attrId, { s: 'comb', cand: null });
      },
      AUTO_FIX,
    );
    l.toast(approvedText(done.map((x) => ({ word: x.word, n: x.attrs.length }))), 'success');
  });

  const register: ModelCands['register'] = (word, places, text) => {
    const reg = candRegistration(p.api, [{ kind: 'word', name: word, places }]);
    const go = async (): Promise<void> => {
      const r = await reg.run();
      const toast = live.current.toast;
      if (r.failed) {
        if (actorRefused(r.failed)) return;
        toast(registerFailText(r), 'danger', [{ label: '다시 시도', fn: () => void go() }]);
        return;
      }
      void qc.invalidateQueries({ queryKey: CAND_KEY });
      // MD-42 · D-129: 서버가 읽을 때 후보 상태(W-CAND)를 겹쳐 주므로 속성 판정을 다시 읽는다(새로고침 없이)
      void qc.invalidateQueries({ queryKey: ['std-align'] });
      const c = r.items[0]!.candidate;
      toast(text(c.placeCount), 'success', [{ label: '후보 큐 열기', fn: () => void nav(`/candidates?c=${encodeURIComponent(c.id)}`) }]);
    };
    void go();
  };

  const saveEx = (why: string) => {
    const x = ex!;
    setEx(null);
    if (!p.guard()) return;
    if (!recordException(p.doc, x.entityId, x.attrName, why)) return p.toast(`예외로 둘 속성을 찾지 못했습니다(${x.attrName}) — 이름이 바뀌었거나 삭제됐습니다`, 'danger');
    p.edited(`‘${x.entityName}.${x.attrName}’${josa(x.attrName, '을/를').slice(x.attrName.length)} 예외로 기록했습니다 — 확정 결재에서 DA가 검토합니다`);
  };

  const wait = words.filter((w) => !w.done);
  return {
    open: q.data?.counts.open ?? null,
    band: wait.length ? <WaitBand words={wait} onPick={setEx} /> : null,
    dialog: ex ? <ExceptionDialog target={ex} onClose={() => setEx(null)} onSave={saveEx} /> : null,
    register,
  };
}

/** 단어 승인 대기 띠(목업 #ban-left) */
export function WaitBand({ words, onPick }: { words: readonly WaitWord[]; onPick(a: WaitAttr): void }) {
  const n = words.reduce((k, w) => k + w.attrs.length, 0);
  return (
    <div className="banner warning" id="ban-left" style={{ display: 'flex' }}>
      <Icon name="warn" size={14} />
      <div className="grow" id="ban-left-t">
        <b>단어 승인 대기 {n}</b> —{' '}
        {words.map((w, i) => (
          <Fragment key={w.word}>
            {i ? ' · ' : ''}
            {`단어 ‘${w.word}’ 후보 ${w.state}${w.doc ? ` · ${w.doc}` : ''}: `}
            {w.attrs.map((a, j) => (
              <Fragment key={a.attrId}>
                {j ? ', ' : ''}
                <button type="button" className="linkbtn" title="사유를 남기고 예외로 유지" onClick={() => onPick(a)}>
                  {`${a.entityName}.${a.attrName}`}
                </button>
              </Fragment>
            ))}
          </Fragment>
        ))}
        <div className="caption muted">승인되면 표준이 됩니다. 기다리지 않고 확정 신청하려면 속성을 눌러 건마다 사유를 남기고 예외로 유지하세요.</div>
      </div>
      <Link className="btn sm" id="ban-left-b" to="/candidates">
        후보 보기
      </Link>
    </div>
  );
}
