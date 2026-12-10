// 공동 편집 가짜 서버(collabFake)가 apps/collab doc-ctl run()(620 ~ 700줄)과 같은 배치 경계 · ACK를 내는지(F-567 · F-569).
// - 배치 = 저장을 시작하는 순간의 대기열 앞(진행 중 · 재시도 중인 배치에는 뒤에 온 쓰기가 끼지 않는다)
// - ACK = 커밋된 배치에서 연결마다 한 번(n = 그 연결 몫 개수 · seq = 배치 끝 저장 순번), 순번은 내용 있는 갱신만 센다
// - 저장 실패 뒤 복구 = 조회 전용 해제(recovered)가 그 배치의 ACK보다 먼저
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { ServerNotice } from '@neodb/model-doc';
import type { Feed } from '../src/pages/model/collab/session';
import { FakeServer, frame } from './collabFake';

function feedLog(log: ServerNotice[]): Feed {
  return {
    status: () => {},
    synced: () => {},
    notice: (n) => void log.push(n),
    applied: () => {},
    closed: () => {},
    sent: () => true,
    afterSent: () => {},
    serverSv: () => {},
    others: () => {},
  };
}
function setup() {
  const srv = new FakeServer('m', (d) => d.getMap('e').set('seed', 1));
  const a: ServerNotice[] = [];
  const b: ServerNotice[] = [];
  srv.makeLink(feedLog(a));
  const ca = srv.last;
  srv.makeLink(feedLog(b));
  const cb = srv.last;
  srv.accept(ca);
  srv.accept(cb);
  a.length = 0;
  b.length = 0;
  /** 연결 c의 내 편집 하나를 서버로 */
  const edit = (c: typeof ca, k: string) => {
    const d = new Y.Doc();
    Y.applyUpdate(d, Y.encodeStateAsUpdate(srv.doc));
    const sv = Y.encodeStateVector(d);
    d.getMap('e').set(k, k);
    c.send(frame('m', 0, 2, Y.encodeStateAsUpdate(d, sv)));
  };
  const acks = (l: ServerNotice[]) => l.filter((n) => n.t === 'ack');
  return { srv, a, b, ca, cb, edit, acks };
}

describe('collabFake — doc-ctl 배치 경계 · ACK(F-567 · F-569)', () => {
  it('[F-569] 커밋이 늦으면 첫 쓰기만 첫 배치 — 그 사이 온 쓰기는 다음 배치 하나로, 연결마다 n>1 ACK 하나(seq = 배치 끝)', () => {
    const t = setup();
    t.srv.deferAcks = true;
    t.edit(t.ca, 'x1');
    t.edit(t.ca, 'x2');
    t.edit(t.cb, 'y1');
    t.edit(t.ca, 'x3');
    t.srv.flush(1); // 진행 중이던 첫 배치(x1)만
    expect(t.acks(t.a)).toEqual([{ t: 'ack', seq: 1, n: 1 }]);
    expect(t.acks(t.b)).toEqual([]);
    t.srv.flush(1); // 다음 배치 = 그 사이 쌓인 셋(x2 · y1 · x3) 한 번에
    expect(t.acks(t.a)).toEqual([
      { t: 'ack', seq: 1, n: 1 },
      { t: 'ack', seq: 4, n: 2 },
    ]);
    expect(t.acks(t.b)).toEqual([{ t: 'ack', seq: 4, n: 1 }]);
    expect(t.srv.pending).toEqual([]);
  });
  it('[F-569] 이미 가진 내용의 2단계 = ACK 자리만(저장 순번을 늘리지 않음)', () => {
    const t = setup();
    t.edit(t.ca, 'x1');
    t.ca.send(frame('m', 0, 1, Y.encodeStateAsUpdate(t.srv.doc))); // 2단계(sync 1) — 서버가 이미 가진 내용뿐
    expect(t.acks(t.a)).toEqual([
      { t: 'ack', seq: 1, n: 1 },
      { t: 'ack', seq: 1, n: 1 },
    ]);
    expect(t.srv.seq).toBe(1);
  });
  it('[F-567] 저장 실패 중 쌓인 쓰기 — 복구는 실패한 배치(첫 쓰기)를 먼저 커밋, 조회 전용 해제가 그 ACK보다 먼저 · 나머지는 다음 배치', () => {
    const t = setup();
    t.srv.failing = true;
    t.edit(t.ca, 'x1');
    t.srv.fail();
    t.edit(t.ca, 'x2'); // 조회 전용 중 — 거부
    expect(t.srv.rejects).toEqual(['read-only']);
    t.a.length = 0;
    t.srv.deferAcks = true;
    t.srv.recover();
    const kinds = t.a.map((n) => (n.t === 'state' ? `state:${n.readOnly}` : n.t));
    expect(kinds).toEqual(['state:false', 'ack']);
    expect(t.acks(t.a)).toEqual([{ t: 'ack', seq: 1, n: 1 }]);
  });
  it('[F-567] 실패 중 배치 경계는 고정 — 재시도 중 들어온 쓰기는 복구 배치에 끼지 않는다', () => {
    const t = setup();
    t.srv.failing = true; // 아직 save-failed 알림 전(쓰기 가능)
    t.edit(t.ca, 'x1'); // 첫 시도 배치 = [x1]
    t.edit(t.ca, 'x2');
    t.edit(t.cb, 'y1');
    t.srv.recover(); // 재시도 성공 → [x1] ACK, 이어서 [x2 · y1] ACK
    expect(t.acks(t.a)).toEqual([
      { t: 'ack', seq: 1, n: 1 },
      { t: 'ack', seq: 3, n: 1 },
    ]);
    expect(t.acks(t.b)).toEqual([{ t: 'ack', seq: 3, n: 1 }]);
  });
  it('[F-567] 끊겼다 다시 붙은 연결 — 옛 연결 몫(x1) ACK는 보내지 않고 새 연결의 2단계 몫만(n=1)', () => {
    const t = setup();
    t.srv.deferAcks = true;
    t.edit(t.ca, 'x1');
    t.srv.close(t.ca, '');
    t.srv.accept(t.ca); // 새 연결의 내용 없는 2단계 = ACK 자리
    t.a.length = 0;
    t.srv.flush();
    expect(t.acks(t.a)).toEqual([{ t: 'ack', seq: 1, n: 1 }]);
  });
  it('[F-929] 늦은 커밋 뒤 쌓인 갱신이 500개를 넘으면 500개 경계로 끊는다(doc-ctl MAX_BATCH) — 501번째는 다음 배치', () => {
    const t = setup();
    t.srv.deferAcks = true;
    t.edit(t.ca, 'x0'); // 진행 중인 첫 배치
    for (let i = 1; i <= 501; i++) t.edit(t.ca, `x${i}`);
    t.srv.flush(1);
    t.srv.flush(1); // 다음 배치 = 쌓인 501개 중 앞 500개
    expect(t.acks(t.a)).toEqual([
      { t: 'ack', seq: 1, n: 1 },
      { t: 'ack', seq: 501, n: 500 },
    ]);
    expect(t.srv.pending).toHaveLength(1);
    t.srv.flush(1);
    expect(t.acks(t.a).at(-1)).toEqual({ t: 'ack', seq: 502, n: 1 });
    expect(t.srv.pending).toEqual([]);
  });
  it('[F-929] 이미 가진 내용의 일반 갱신 = ACK 자리만(저장 순번 · 영구 저장 행을 늘리지 않음 — server.ts enqueueAck)', () => {
    const t = setup();
    const d = new Y.Doc();
    Y.applyUpdate(d, Y.encodeStateAsUpdate(t.srv.doc));
    const sv = Y.encodeStateVector(d);
    d.getMap('e').set('x1', 'x1');
    const u = Y.encodeStateAsUpdate(d, sv);
    t.ca.send(frame('m', 0, 2, u));
    t.cb.send(frame('m', 0, 2, u)); // 같은 내용을 다른 연결이 다시 보냄(재전송 · 중복)
    expect(t.acks(t.a)).toEqual([{ t: 'ack', seq: 1, n: 1 }]);
    expect(t.acks(t.b)).toEqual([{ t: 'ack', seq: 1, n: 1 }]);
    expect(t.srv.seq).toBe(1);
  });
});
