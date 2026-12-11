/**
 * 모델 검증 묶음 머리 ‘한 번에 처리’(목업 model.html bulkBar 1334 ~ 1337줄 — BH-model-481 ~ 489).
 * 편집 역할이 없으면 그리지 않고, 모델러인데 지금 못 하면 흐리게 + 이유. 한 번 누름 = 되돌리기 한 번.
 */
import { Fragment, useState } from 'react';
import type { ModelCheckGroup, ModelCheckItem } from '@neodb/domain';
import { liveItems } from '@neodb/model-doc';
import { useToast } from '../../shell/Toast';
import { makeCandRels } from '../model/relations/flows';
import { live } from '../model/relations/relStore';
import { isDefItem } from './checkView';
import { fixFkTypes, saveDescs, type DescMoved } from './checkWrites';
import { DefTableDialog } from './DefTableDialog';
import type { DefValue } from './defTable';
import { checkCounts, modelCheck } from './modelCheckPort';
import type { ConfirmCtl } from './useConfirmCtl';
import { applyXdiff, xdiffBad, xdiffMoved, type XdiffPick } from './xdiff';
import { XdiffDialog, type XdiffBlocked } from './XdiffDialog';

type Kind = 'fk' | 'type' | 'def' | 'xdiff';

export function BulkBar({ ctl, grp, items, miss, onMiss, focus }: { ctl: ConfirmCtl; grp: ModelCheckGroup; items: readonly ModelCheckItem[]; miss: readonly string[]; onMiss(list: string[]): void; focus(): void }) {
  const toast = useToast();
  const [open, setOpen] = useState<'def' | 'xdiff' | null>(null);
  const h = ctl.host, edit = h.edit ?? null;
  // 이 영역에 model.edit이 없으면(역할 없음 · 담당 시스템 밖 · 사용 중지) 그리지 않는다(목업 308 · 1333 · 1334 viewOnly)
  if (!edit || edit.canEditArea === false || h.demo || (grp !== 'struct' && grp !== 'name')) return null;
  const state = ctl.cur?.state;
  const why = edit.writable() ? '' : state === 'review' ? '검토 중이라 지금은 처리할 수 없습니다' : state === 'confirmed' ? '확정본입니다 — 다음 작업 버전에서 처리합니다' : '지금은 이 영역을 편집할 수 없습니다';
  const of = (code: string) => items.filter((x) => x.code === code);
  const defs = items.filter((x) => isDefItem(x) && x.e);
  const tools: Array<[Kind, string, number, string]> =
    grp === 'struct'
      ? [['fk', 'FK 후보', of('fkCand').length, '관계 한 번에 만들기'], ['type', 'FK 타입 불일치', of('fkType').length, '부모 키 타입으로 맞추기']]
      : [['def', '정의 · 설명', defs.length, '표로 한 번에 입력'], ['xdiff', '엑셀 논리명 · 설명 불일치', of('xDiff').length, '값 고르기']];
  const shown = tools.filter((t) => t[2] > 0);

  const run = (k: Kind) => {
    if (why) return toast(why, 'info');
    if (k === 'fk') return void (live.ctx && makeCandRels(live.ctx, { onMiss, focus }));
    if (!edit.guard()) return;
    if (k !== 'type') return setOpen(k);
    const n = fixFkTypes(edit.doc, of('fkType'));
    if (!n) return toast('맞출 FK가 없습니다', 'info');
    focus();
    edit.edited(`FK ${n}개의 타입 · 길이 · 도메인을 부모 키에 맞췄습니다`);
  };
  const close = () => setOpen(null);
  const saveDefs = (list: DefValue[]): DescMoved[] | null => {
    if (!edit.guard()) return null;
    const { n, moved } = saveDescs(edit.doc, list);
    // 동료가 그사이 바꾼 칸이 있으면 창을 남긴다(저장한 칸은 저장됨)
    if (!moved.length) close();
    if (!n) {
      if (!moved.length) toast('바뀐 칸이 없습니다', 'info');
      return moved;
    }
    // 저장한 문서로 다시 검사한 막음 수 — 표준 항목은 정의와 상관없으니 지금 판정 그대로
    const now = modelCheck({ areaId: h.areaId, ver: h.ver, items: liveItems(edit.doc), judge: null, dbms: h.dbms ?? null, policy: ctl.policy, privacy: h.privacy ?? null }) ?? [];
    const { block } = checkCounts([...(ctl.items ?? []).filter((x) => x.grp === 'std'), ...now.filter((x) => x.grp !== 'std')]);
    edit.edited(`정의 · 설명 ${n}건을 저장했습니다 — 모델 검증 막음 ${block}건 남음`);
    if (!moved.length) requestAnimationFrame(focus);
    return moved;
  };
  const saveXdiff = (plan: XdiffPick[]): XdiffBlocked | null => {
    if (!edit.guard()) return null;
    const now = liveItems(edit.doc);
    const moved = new Set(xdiffMoved(now, plan).map((p) => p.e));
    const ok = plan.filter((p) => !moved.has(p.e));
    const bad = xdiffBad(now, ok);
    if (bad) return { msg: bad };
    const n = ok.length ? applyXdiff(edit.doc, ok) : 0;
    const rest = now.entities.filter((e) => moved.has(e.id) && e.xDiff);
    if (!rest.length) close();
    if (n) edit.edited(`엑셀 불일치 ${n}건을 고른 값으로 정리했습니다 — 논리명을 바꾼 속성은 표준 상태를 다시 판정했습니다`);
    else if (!rest.length) toast('고르는 동안 다른 사람이 이미 정리했습니다', 'info');
    if (rest.length) return { rows: rest, msg: `그사이 다른 사람이 바꾼 ${rest.length}건은 정리하지 않았습니다 — 지금 값을 보고 다시 고르세요` };
    requestAnimationFrame(focus);
    return null;
  };
  const ents = h.items?.entities ?? [];
  return (
    <>
      {shown.length > 0 && (
        <div className="mc-bulk" role="group" aria-label="한 번에 처리">
          {shown.map(([k, label, n, act]) => (
            <Fragment key={k}>
              <span className="mc-b1">
                <span>
                  {label} <b>{n}</b>건
                </span>
                <button type="button" className={`btn sm${why ? ' disabled' : ''}`} data-mcb={k} aria-disabled={why ? true : undefined} aria-describedby={why ? `mcb-why-${grp}` : undefined} onClick={() => run(k)}>
                  {act}
                </button>
              </span>
            </Fragment>
          ))}
          {why && (
            <span className="caption muted" id={`mcb-why-${grp}`}>
              {why}
            </span>
          )}
        </div>
      )}
      {grp === 'struct' && miss.length > 0 && (
        <ul className="caption mc-miss" aria-label={`처리하지 못한 FK 후보 ${miss.length}건`}>
          {miss.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {open === 'def' && h.items && <DefTableDialog rows={defs} items={h.items} fileName={`${h.systemName}_${h.areaName.replace(/\s*·\s*|\s+/g, '_')}_정의입력_v${h.ver}.csv`} onClose={close} onSave={saveDefs} />}
      {open === 'xdiff' && <XdiffDialog rows={ents.filter((e) => of('xDiff').some((x) => x.e === e.id))} onClose={close} onSave={saveXdiff} />}
    </>
  );
}
