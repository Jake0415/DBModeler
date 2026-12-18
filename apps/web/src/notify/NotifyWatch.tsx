/**
 * SSE 구독(T-P3-703) — 셸에 하나(탭마다 연결 하나). 셸이 사라지면(로그아웃 · 로그인 화면) 끊고, 사용자가 바뀌면 새로 연다.
 * - ready: 안 읽음 수 + 화면에 떠 있는 것(패널 목록 · 결재함 · 영역)을 다시 읽는다 — changed는 다시 오지 않으므로(계약 x-sse refetchOnReady)
 * - notification · read: 서버가 준 값을 그대로 쓴다(조회하지 않음) / changed: 그 자료가 떠 있을 때만 다시 읽는다
 * - 다시 읽기는 모두 whenActive로 — 켜 두기만 한 탭이 세션을 잇지 않게
 * - 다른 사람의 연결(ready.userId ≠ 나)이면 아무것도 쓰지 않고 닫는다. 다른 사람이 로그인해 있으면 화면은 그대로 두고 알림만 비우고 막는다(gate)
 *   (BH-_shell-062 — 안내는 CrossTabWatch, 쓰기는 서버가 409로 막음 F-721). 세션이 끝났으면 나 조회를 무효화해 SessionGate 갈래로.
 */
import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiClient, Area, Notification } from '@neodb/api-client';
import { isNotifyId } from '@neodb/domain';
import { useApi, useMeData } from '../context';
import { DICT_LINKS_KEY } from '../pages/model/dict/useDictLinks';
import { CATALOG_KEY } from '../pages/system/useCatalog';
import { identityEpochNow, ME_QUERY_KEY } from '../session/sessionIdentity';
import { onCrossTab } from '../shell/crossTab';
import { dropWhenActive, isActive, onNextInput, whenActive } from './active';
import { setGate } from './gate';
import { connectEvents } from './stream';
import { notifyKeys, putItem, reloadUnread, streamUnread } from './useNotify';

/** 결재함 · 상단 숫자 · 연 문서 · 집계 — 화면에 떠 있는 것만(정책은 빼고) */
function reloadApprovals(qc: QueryClient, docId?: string): void {
  for (const k of ['list', 'stats']) void qc.invalidateQueries({ queryKey: ['approvals', k] });
  void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'approvals' && q.queryKey[1] === 'doc' && (!docId || q.queryKey[3] === docId) });
}

/** 사전은 결재로만 바뀐다 — 모델 화면에 떠 있는 표준 연결 판정(사전에서 삭제된 용어)을 다시 읽는다(T-P3-015a · BH-model-536) */
const reloadDictLinks = (qc: QueryClient) => void qc.invalidateQueries({ queryKey: [DICT_LINKS_KEY] });
/** 사전 바뀜(changed dict)을 묶는 시간 — 한 결재의 반영 신호가 서버 프로세스마다 · 잇달아 와도 다시 읽기는 한 번 */
const DICT_DEBOUNCE_MS = 300;

/**
 * 떠 있는 영역(작성 상태 · 잠금)을 다시 읽는다. 조회를 무효화하지 않고 따로 읽어 성공했을 때만 넣는다 —
 * 실패가 편집 중인 모델 화면을 오류 화면으로 바꾸지 않게(ModelPage workSync와 같은 규칙: 같은 버전 · 더 낮지 않은 rev만).
 */
function reloadAreas(api: ApiClient, qc: QueryClient, areaId?: string): void {
  const ep = identityEpochNow();
  for (const q of qc.getQueryCache().findAll({ queryKey: [...CATALOG_KEY, 'area'], type: 'active' })) {
    const id = q.queryKey[2];
    if (typeof id !== 'string' || (areaId && id !== areaId)) continue;
    void api.call('areasGet', { path: { areaId: id } }).then((r) => {
      if (!r.ok || identityEpochNow() !== ep) return;
      const now = qc.getQueryData<Area>(q.queryKey);
      const v = r.data.version;
      if (now && now.version.ver === v.ver && (v.work?.rev ?? 0) >= (now.version.work?.rev ?? 0)) qc.setQueryData(q.queryKey, r.data);
    });
  }
  void qc.invalidateQueries({ queryKey: [...CATALOG_KEY, 'areas'] });
}

export function NotifyWatch() {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const who = me.id;
  useEffect(() => {
    let offVisible = () => {};
    // 사전 바뀜 묶기(F-1159) — 첫 신호에서 DICT_DEBOUNCE_MS 뒤 한 번(그 사이 온 신호는 같은 한 번에 담긴다)
    let dictTimer: ReturnType<typeof setTimeout> | null = null;
    const dictSoon = (fn: () => void) => {
      if (dictTimer) return;
      dictTimer = setTimeout(() => {
        dictTimer = null;
        fn();
      }, DICT_DEBOUNCE_MS);
    };
    // 패널을 닫고(NotifyBell) · 진행 중이던 목록 조회를 끊고 · 늦은 응답을 버린다
    const shut = (why: 'checking' | 'switched') => {
      setGate(why);
      dropWhenActive();
      qc.removeQueries({ queryKey: notifyKeys.lists(who) });
    };
    /** 다른 사람으로 바뀜 — 새로고침할 때까지 알림을 쓰지 않는다 */
    const forget = () => {
      shut('switched');
      offVisible();
      qc.setQueryData(notifyKeys.unread(who), 0);
    };
    setGate('open');
    const stop = connectEvents({
      event: (name, raw) => {
        const d = raw as Record<string, unknown>;
        if (name === 'ready') {
          if (d.userId !== who) {
            forget();
            return false;
          }
          setGate('open');
          streamUnread(qc, who, d.unread);
          whenActive('ready', () => {
            void qc.invalidateQueries({ queryKey: notifyKeys.lists(who) });
            reloadApprovals(qc);
            reloadAreas(api, qc);
            reloadDictLinks(qc);
          });
        } else if (name === 'notification') {
          const item = d.item as Notification | undefined;
          streamUnread(qc, who, d.unread);
          if (item && isNotifyId(item.id)) putItem(qc, who, item);
        } else if (name === 'read') {
          streamUnread(qc, who, d.unread);
          whenActive('read', () => void qc.invalidateQueries({ queryKey: notifyKeys.lists(who) }));
        } else if (name === 'changed' && typeof d.id === 'string') {
          const id = d.id;
          if (d.what === 'approvals') {
            whenActive(`approvals:${id}`, () => reloadApprovals(qc, id));
            whenActive('dict-links', () => reloadDictLinks(qc));
          }
          else if (d.what === 'work' || d.what === 'model') whenActive(`area:${id}`, () => reloadAreas(api, qc, id));
          // 사전 바뀜(F-1159 — 식별자 없음) — 결재를 볼 수 없어도 모델 화면의 표준 연결 판정(연결 끊김)을 다시 읽는다. 잇단 신호는 묶어서 한 번
          else if (d.what === 'dict') dictSoon(() => whenActive('dict-links', () => reloadDictLinks(qc)));
        }
        return true;
      },
      ended: () => shut('checking'),
      check: async (why) => {
        // 서버 장애로 닫힌 것을 반복해 확인하느라 세션을 잇지 않게 — 쓰고 있을 때만 묻는다
        if (why === 'closed' && !isActive()) return 'retry';
        const r = await api.call('authGetMe', {});
        if (r.ok && r.data.id === who) return 'retry';
        if (r.ok) {
          forget();
          return 'stop';
        }
        if (r.status !== 401 && r.status !== 403) return 'retry';
        void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        return 'stop';
      },
      tooMany: () => {
        const f = () => {
          if (document.visibilityState === 'hidden') return;
          // 보이기만 한 것은 쓰는 것이 아니다 — 조회가 세션 유휴 시각을 늘리므로 실제 입력을 기다린다
          onNextInput('tooMany', () => {
            void reloadUnread(api, qc, who);
            void qc.invalidateQueries({ queryKey: notifyKeys.lists(who) });
          });
        };
        document.addEventListener('visibilitychange', f);
        offVisible = () => document.removeEventListener('visibilitychange', f);
      },
    });
    // 다른 탭에서 다른 사람이 들어오면 서버가 옛 세션을 알아채기(최대 60초) 전에 바로 끊는다
    const offCross = onCrossTab((m) => {
      if (m.kind !== 'actor' || m.id === who) return;
      stop();
      forget();
    });
    return () => {
      stop();
      offCross();
      offVisible();
      if (dictTimer) clearTimeout(dictTimer);
      dropWhenActive();
      setGate('open');
    };
  }, [who, api, qc]);
  return null;
}
