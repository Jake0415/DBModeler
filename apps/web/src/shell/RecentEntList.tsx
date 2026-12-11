/**
 * 모델 트리 아래 ‘최근 연 엔터티’(목업 app.js 3215 · 3232 ~ 3235줄 #tr-rec — BH-model-137).
 * 지금 조회할 수 없는 영역은 빼고, 지금 연 영역의 엔터티는 지금 이름으로(지웠으면 빼고) 보인다. 지금 연 영역이면 화면을 옮기지 않고 그 자리에서 고른다.
 */
import { useEffect, useReducer, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { canUser } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { meToActor, rulesCtxFor } from '../session/access';
import { Icon } from './icons';
import { RECENT_EVENT, listRecent, type RecentEnt } from './recentEnts';
import { sendTree, treeDataLive, useTreeBridge } from './treeCmdBus';

export function RecentEnts() {
  const me = useMeData();
  const today = useToday();
  const br = useTreeBridge();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener(RECENT_EVENT, redraw);
    return () => window.removeEventListener(RECENT_EVENT, redraw);
  }, []);
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const here = br.onPage && br.data && br.data.user === me.id && treeDataLive() ? br.data : null;
  const list = listRecent(me.id).flatMap((r) => {
    if (!canUser({ ...ctx, systemOfArea: (a) => (a === r.area ? r.system : null) }, actor, 'model.view', { area: r.area })) return [];
    if (!here || here.area !== r.area) return [r];
    const e = here.entities.find((x) => x.id === r.id);
    return e ? [{ ...r, name: e.name }] : [];
  });
  const open = (ev: MouseEvent, r: RecentEnt) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || here?.area !== r.area) return;
    if (sendTree({ type: 'select', area: r.area, kind: 'entity', id: r.id, fit: true, jump: true })) ev.preventDefault();
  };
  return (
    <div id="tr-rec">
      {list.length ? (
        list.map((r) => (
          <Link key={`${r.area}/${r.id}`} className="tl" to={`/model?area=${encodeURIComponent(r.area)}&focus=${encodeURIComponent(r.id)}`} onClick={(ev) => open(ev, r)}>
            <Icon name="history" />
            <span className="tt">{r.name}</span>
            <span className="tn">{r.areaName}</span>
          </Link>
        ))
      ) : (
        <div className="tempty">모델에서 엔터티를 열면 여기에 남습니다</div>
      )}
    </div>
  );
}
