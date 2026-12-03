// 검산 함수 자체의 시험 — 회차 결과가 어긋나면 반드시 걸리는가.
// 동시성 · 재시작 시험과 측정(bench)은 이 검산을 그대로 쓴다. 그래서 '실제 경쟁 0건' · '부호가 반대인 회차별 차이' ·
// '참가자 문서 불일치' · '종료 전 미저장 0건' 같은 경우를 검산이 통과시키지 않는다는 것을 여기서 고정한다.
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { describe, expect, test } from 'vitest';
import { checkCrashRound, checkPinRound, summarizePinRounds } from '../src/verify.ts';
import type { CrashFacts, PinFacts } from '../src/verify.ts';

const H = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

/** 어긋남이 없는 '편집 도중 고정' 회차: 5명 × 20건 = 요청 전 50 · 대기 중 30(반영 5 + 거부 25) · 응답 뒤 20(모두 거부) */
function pinRound(over: Partial<PinFacts> = {}): PinFacts {
  return {
    clients: 5,
    updatesPerClient: 20,
    entities: 0,
    midFlight: true,
    sent: 100,
    sentBeforePinRequest: 50,
    sentDuringPin: 30,
    sentAfterPinResponse: 20,
    sendersActiveAtPinResponse: 5,
    accepted: 55,
    rejected: 45,
    unknown: 0,
    acceptedBeforePinRequest: 50,
    acceptedDuringPin: 5,
    acceptedAfterPinResponse: 0,
    rejectedBeforePinRequest: 0,
    rejectedDuringPin: 25,
    rejectedAfterPinResponse: 20,
    nonMonotoneClients: 0,
    baseSeq: 0,
    pinSeq: 55,
    rowsUpToPin: 55,
    rowsAfterPin: 0,
    seqGaps: 0,
    acceptedNotStoredUpToPin: 0,
    rejectedStored: 0,
    rowsNotAccepted: 0,
    lostAccepted: 0,
    leakedRejected: 0,
    marksInPinned: 55,
    serverRejectedPinned: 45,
    serverRejectedWhilePinning: 22,
    serverLeakedWrites: 0,
    serverStashed: 0,
    serverPending: 0,
    serverShadowDrift: 0,
    ackedMessages: 60,
    acceptedMessages: 60,
    maxAckedSeq: 55,
    pinHash: H,
    replayHash: H,
    serverHash: H,
    serverShadowHash: H,
    submitCheckpointHash: H,
    participants: 5,
    participantsWithRejected: 5,
    liveDocsExact: 5,
    liveDocsMatchingPinBeforeRecovery: 0,
    recoveryCopyKeys: 45,
    // 다섯 참가자 모두 받지 않은 편집이 있어 연결을 교체했다: 옛 연결 o1 ~ o5를 닫고 새 연결 n1 ~ n5로
    activeConnectionIds: ['n1', 'n2', 'n3', 'n4', 'n5'],
    replacedConnectionIds: ['o1', 'o2', 'o3', 'o4', 'o5'],
    serverConnectionIdsPerParticipant: [['n1'], ['n2'], ['n3'], ['n4'], ['n5']],
    probeConnectionIds: ['n1', 'n2', 'n3', 'n4', 'n5'],
    probeHashes: [H, H, H, H, H],
    serverConnectionsAtSwap: 5,
    activeDocHashes: [H, H, H, H, H],
    activeDocsMatchingPin: 5,
    rejectedKeysInActiveDocs: 0,
    freshHashes: [H],
    paceMs: 1,
    pacedSends: 90,
    pacedSendMs: 18,
    pinRoundTripMs: 40,
    pinServerMs: { flush: 5, hash: 15, commit: 15, total: 35 },
    updateBytes: 5_000,
    ...over,
  };
}

/** 어긋남이 없는 '모두 저장된 뒤 고정' 회차: 보낸 100건이 모두 반영 · 거부 0 · 경쟁 없음 */
function quiescedRound(over: Partial<PinFacts> = {}): PinFacts {
  return pinRound({
    midFlight: false,
    sentBeforePinRequest: 100,
    sentDuringPin: 0,
    sentAfterPinResponse: 0,
    sendersActiveAtPinResponse: 0,
    accepted: 100,
    rejected: 0,
    acceptedBeforePinRequest: 100,
    acceptedDuringPin: 0,
    rejectedDuringPin: 0,
    rejectedAfterPinResponse: 0,
    pinSeq: 100,
    rowsUpToPin: 100,
    marksInPinned: 100,
    serverRejectedPinned: 0,
    serverRejectedWhilePinning: 0,
    ackedMessages: 105,
    acceptedMessages: 105,
    maxAckedSeq: 100,
    participantsWithRejected: 0,
    liveDocsMatchingPinBeforeRecovery: 5,
    recoveryCopyKeys: 0,
    // 받지 않은 편집이 없어 교체하지 않았다 — 편집하던 연결 n1 ~ n5가 그대로 활성 연결이다
    replacedConnectionIds: [null, null, null, null, null],
    ...over,
  });
}

const codes = (r: PinFacts): string[] => checkPinRound(r).map((v) => v.split(':')[0]);

describe('동시성 회차 검산(checkPinRound)', () => {
  test('어긋남이 없는 회차는 통과한다(편집 도중 · 모두 저장된 뒤)', () => {
    expect(checkPinRound(pinRound())).toEqual([]);
    expect(checkPinRound(quiescedRound())).toEqual([]);
  });

  test('경쟁 구간(고정 요청 뒤 · 응답 전)에 보낸 것이 0건이면 실패다 — 숫자가 다 맞아도 경쟁을 입증하지 못한 회차', () => {
    // 고정 요청 전에 80건을 다 보냈고(그 가운데 25건이 가는 중에 문이 닫혀 거부), 응답 대기 중에는 아무것도 보내지 않았다
    const r = pinRound({ sentBeforePinRequest: 80, sentDuringPin: 0, acceptedBeforePinRequest: 55, acceptedDuringPin: 0, rejectedBeforePinRequest: 25, rejectedDuringPin: 0 });
    expect(codes(r)).toEqual(['no-overlap']);
  });

  test('고정 응답 전에 전송을 끝낸 클라이언트가 있으면 실패다 — 고정 구간의 끝(해시 · DB 커밋)에는 들어온 쓰기가 없었을 수 있다', () => {
    expect(codes(pinRound({ sendersActiveAtPinResponse: 4 }))).toEqual(['window-not-covered']);
    expect(codes(pinRound({ sendersActiveAtPinResponse: 0 }))).toEqual(['window-not-covered']);
  });

  test('서버가 pinning 상태에서 처리한 쓰기가 0건이면 실패다 — 문이 닫힌 동안 문을 두드린 쓰기가 없었다', () => {
    expect(codes(pinRound({ serverRejectedWhilePinning: 0 }))).toEqual(['no-server-overlap']);
  });

  test('고정 응답 뒤에 보낸 것이 하나라도 반영됐으면 실패다(응답 뒤 전송 = 응답 뒤 거부)', () => {
    const r = pinRound({ accepted: 56, rejected: 44, acceptedAfterPinResponse: 1, rejectedAfterPinResponse: 19, pinSeq: 56, rowsUpToPin: 56, marksInPinned: 56, serverRejectedPinned: 44, maxAckedSeq: 56, ackedMessages: 61, acceptedMessages: 61, recoveryCopyKeys: 44 });
    expect(codes(r)).toEqual(['after-response-accepted']);
  });

  test.each<[string, Partial<PinFacts>, string]>([
    ['구간별 전송 수의 합이 보낸 수와 다르다', { sentDuringPin: 29 }, 'phase-sum'],
    ['판정을 못 받은 전송이 있다', { unknown: 1, rejected: 44, rejectedDuringPin: 24 }, 'unknown'],
    ['거부 뒤에 다시 반영된 클라이언트가 있다', { nonMonotoneClients: 1 }, 'non-monotone'],
    ['반영했다고 답한 키가 고정 순번까지의 로그에 없다', { acceptedNotStoredUpToPin: 2 }, 'accepted-not-stored'],
    ['고정 순번까지의 행 수가 반영 수와 다르다', { rowsUpToPin: 54 }, 'rows-up-to-pin'],
    ['고정 순번까지의 행에 반영 키가 아닌 것이 있다', { rowsNotAccepted: 1 }, 'rows-up-to-pin'],
    ['순번에 빈 칸이 있다', { seqGaps: 1 }, 'seq-gaps'],
    ['거부했다고 답한 키가 로그에 있다', { rejectedStored: 1 }, 'rejected-stored'],
    ['고정 순번 뒤에 저장된 행이 있다', { rowsAfterPin: 3 }, 'rows-after-pin'],
    ['반영했다고 답한 표식이 고정 상태에 없다(손실)', { lostAccepted: 1 }, 'lost'],
    ['거부했다고 답한 표식이 고정 상태에 있다(샘)', { leakedRejected: 1 }, 'leaked'],
    ['서버가 센 거부 수가 클라이언트가 받은 거부 수보다 많다', { serverRejectedPinned: 48 }, 'server-reject-count'],
    ['서버가 센 거부 수가 클라이언트가 받은 거부 수보다 적다', { serverRejectedPinned: 42 }, 'server-reject-count'],
    ['pinning 중 처리 수가 응답 전에 보낸 것의 거부 수를 넘는다', { serverRejectedWhilePinning: 26 }, 'server-pinning-count'],
    ['문이 닫힌 뒤 문서에 반영된 갱신이 있다', { serverLeakedWrites: 1 }, 'server-leak'],
    ['받기로 한 쓰기가 보류를 남겼다', { serverStashed: 1 }, 'server-stashed'],
    ['서버 문서에 보류가 남아 있다', { serverPending: 2 }, 'server-pending'],
    ['작업용 사본이 실제 문서와 어긋난 적이 있다', { serverShadowDrift: 1 }, 'server-shadow-drift'],
    ['작업용 사본 해시가 고정 해시와 다르다', { serverShadowHash: OTHER }, 'hash-shadow'],
    ['반영됐는데 저장 ACK를 못 받은 메시지가 있다', { ackedMessages: 59 }, 'ack'],
    ['마지막 저장 ACK 순번이 고정 순번과 다르다', { maxAckedSeq: 54 }, 'ack'],
    ['갱신 로그 재생 해시가 고정 해시와 다르다', { replayHash: OTHER }, 'hash-replay'],
    ['서버 문서 해시가 고정 해시와 다르다', { serverHash: OTHER }, 'hash-server'],
    ['submit 체크포인트 해시가 고정 해시와 다르다', { submitCheckpointHash: OTHER }, 'hash-submit'],
    ['편집하던 문서가 고정 상태 + 자기 거부 편집과 다른 참가자가 있다', { liveDocsExact: 4 }, 'live-docs'],
    ['거부 편집이 있는데도 편집하던 문서가 고정 해시와 같다고 나온다', { liveDocsMatchingPinBeforeRecovery: 1 }, 'live-docs'],
    ['복구 사본으로 떼어 낸 편집 수가 거부 수와 다르다', { recoveryCopyKeys: 44 }, 'recovery-copy'],
    ['활성 문서가 고정 해시와 다른 참가자가 있다', { activeDocHashes: [H, H, H, H, OTHER], activeDocsMatchingPin: 4 }, 'active-docs'],
    ['활성 문서 해시를 참가자 수만큼 모으지 못했다', { activeDocHashes: [H, H, H, H], activeDocsMatchingPin: 4 }, 'active-docs'],
    ['활성 문서에 거부 편집이 남아 있다', { rejectedKeysInActiveDocs: 1 }, 'active-has-rejected'],
    ['편집하던 연결을 닫지 않아 서버에 그 참가자의 연결이 둘이다', { serverConnectionIdsPerParticipant: [['o1', 'n1'], ['n2'], ['n3'], ['n4'], ['n5']], serverConnectionsAtSwap: 6 }, 'active-connections'],
    ['서버에 남은 그 참가자의 연결 하나가 새 연결이 아니라 옛 연결이다(수는 1이다)', { serverConnectionIdsPerParticipant: [['o1'], ['n2'], ['n3'], ['n4'], ['n5']] }, 'active-connections'],
    ['서버가 본 연결이 어느 참가자의 활성 연결도 아닌 다른 연결이다', { serverConnectionIdsPerParticipant: [['zz'], ['n2'], ['n3'], ['n4'], ['n5']] }, 'active-connections'],
    ['활성 연결이 서버에서 연결 id를 받지 못했다', { activeConnectionIds: [null, 'n2', 'n3', 'n4', 'n5'] }, 'active-connections'],
    ['닫은 옛 연결과 활성 연결의 id가 같다(교체하지 않았다)', { replacedConnectionIds: ['n1', 'o2', 'o3', 'o4', 'o5'] }, 'active-connections'],
    ['교체한 참가자 수가 받지 않은 편집이 있던 참가자 수와 다르다', { replacedConnectionIds: [null, 'o2', 'o3', 'o4', 'o5'] }, 'active-connections'],
    ['두 참가자의 활성 연결 id가 같다', { activeConnectionIds: ['n1', 'n1', 'n3', 'n4', 'n5'], serverConnectionIdsPerParticipant: [['n1'], ['n1'], ['n3'], ['n4'], ['n5']], probeConnectionIds: ['n1', 'n1', 'n3', 'n4', 'n5'] }, 'active-connections'],
    ['활성 연결이 하나도 없는 참가자가 있다', { serverConnectionIdsPerParticipant: [[], ['n2'], ['n3'], ['n4'], ['n5']], serverConnectionsAtSwap: 4 }, 'active-connections'],
    ['연결 id를 참가자 수만큼 모으지 못했다', { serverConnectionIdsPerParticipant: [['n1'], ['n2'], ['n3'], ['n4']] }, 'active-connections'],
    ['그 연결로 물었는데 응답이 없다(연결이 죽었다)', { probeConnectionIds: [null, 'n2', 'n3', 'n4', 'n5'], probeHashes: [null, H, H, H, H] }, 'active-probe'],
    ['그 연결이 받은 응답이 다른 연결 id를 댄다', { probeConnectionIds: ['zz', 'n2', 'n3', 'n4', 'n5'] }, 'active-probe'],
    ['그 연결이 받은 응답의 해시가 고정 해시와 다르다', { probeHashes: [OTHER, H, H, H, H] }, 'active-probe'],
    ['응답을 참가자 수만큼 모으지 못했다', { probeConnectionIds: ['n1', 'n2', 'n3', 'n4'], probeHashes: [H, H, H, H] }, 'active-probe'],
    ['서버가 본 문서 연결 수가 참가자 수와 다르다(참가자가 아닌 연결이 섞였다)', { serverConnectionsAtSwap: 6 }, 'active-connections'],
    ['참가하지 않은 새 연결의 해시가 고정 해시와 다르다(보조)', { freshHashes: [OTHER] }, 'fresh'],
  ])('%s → 실패', (_name, over, code) => {
    expect(codes(pinRound(over))).toContain(code);
  });

  test('옛 연결이 서버에 남고 새 연결이 서버본을 받은 직후 끊긴 참가자: 연결 수는 1이고 문서 해시도 고정 해시와 같지만 실패다 — 그 연결이 아니다', () => {
    // 참가자 0: 서버가 본 연결은 하나(옛 연결 o1)뿐이고, 끊긴 새 연결 n1의 문서 해시는 고정 해시 그대로다. 다른 값은 모두 정상 회차와 같다
    const r = pinRound({ serverConnectionIdsPerParticipant: [['o1'], ['n2'], ['n3'], ['n4'], ['n5']], probeConnectionIds: [null, 'n2', 'n3', 'n4', 'n5'], probeHashes: [null, H, H, H, H] });
    expect({ countPerParticipant: r.serverConnectionIdsPerParticipant.map((ids) => ids.length), serverConnections: r.serverConnectionsAtSwap, docHashesMatch: r.activeDocHashes.every((h) => h === r.pinHash) }).toEqual({
      countPerParticipant: [1, 1, 1, 1, 1],
      serverConnections: 5,
      docHashesMatch: true,
    });
    expect(codes(r)).toEqual(['active-connections', 'active-probe']);
    const why = checkPinRound(r).join(' | ');
    expect(why).toContain('참가자 0');
    expect(why).toContain('o1');
  });

  test('모두 저장된 뒤 고정한 회차에서는 거부가 있으면 실패다(경쟁 구간 규칙은 적용하지 않는다)', () => {
    // 거부당한 편집이 있는 참가자 하나(0번)는 복구 사본을 떼고 연결을 교체했다(옛 연결 o1 → 활성 연결 n1) — 그 밖의 값은 서로 맞는 회차다
    expect(codes(quiescedRound({ rejected: 1, accepted: 99, rejectedBeforePinRequest: 1, acceptedBeforePinRequest: 99, pinSeq: 99, rowsUpToPin: 99, marksInPinned: 99, serverRejectedPinned: 1, maxAckedSeq: 99, ackedMessages: 104, acceptedMessages: 104, participantsWithRejected: 1, liveDocsMatchingPinBeforeRecovery: 4, recoveryCopyKeys: 1, replacedConnectionIds: ['o1', null, null, null, null] }))).toEqual(['quiesced-rejected']);
  });
});

describe('회차 묶음 요약(summarizePinRounds) — 회차별 검사를 합산 전에', () => {
  test('부호가 반대인 회차별 차이는 합쳐도 지워지지 않는다', () => {
    // 한 회차는 서버가 3건 더, 다음 회차는 3건 덜 셌다 — 부호 있는 차이를 더하면 0이 된다
    const s = summarizePinRounds([pinRound({ serverRejectedPinned: 48 }), pinRound({ serverRejectedPinned: 42 }), pinRound()]);
    expect(s.rounds).toBe(3);
    expect(s.roundsWithRejectCountDiff).toBe(2);
    expect(s.rejectCountAbsDiff).toBe(6);
    expect(s.violationRounds).toBe(2);
    expect(s.violations).toEqual([
      { round: 1, what: [expect.stringMatching(/^server-reject-count:/)] },
      { round: 2, what: [expect.stringMatching(/^server-reject-count:/)] },
    ]);
  });

  test('구간별 전송 · 거부, 경쟁이 있던 회차 수와 회차별 최솟값, 참가자 문서 일치 수를 낸다', () => {
    const s = summarizePinRounds([pinRound(), pinRound({ sentBeforePinRequest: 52, sentDuringPin: 28, acceptedBeforePinRequest: 52, acceptedDuringPin: 3, serverRejectedWhilePinning: 9 })]);
    expect(s).toMatchObject({
      clients: 5,
      rounds: 2,
      sent: 200,
      sentBeforePinRequest: 102,
      sentDuringPin: 58,
      sentAfterPinResponse: 40,
      accepted: 110,
      rejected: 90,
      rejectedDuringPin: 50,
      rejectedAfterPinResponse: 40,
      serverRejectedWhilePinning: 31,
      roundsWithOverlap: 2,
      roundsWithWindowCovered: 2,
      minSentDuringPin: 28,
      minServerRejectedWhilePinning: 9,
      lost: 0,
      maxLostInOneRound: 0,
      roundsWhereAfterResponseNotAllRejected: 0,
      participants: 10,
      activeDocsMatchingPin: 10,
      participantsWithIdentifiedConnection: 10,
      probeHashesMatchingPin: 10,
      liveDocsExact: 10,
      hashMismatchRounds: 0,
      violationRounds: 0,
      violations: [],
    });
    expect(s.perRound).toHaveLength(2);
  });

  test('경쟁이 없던 회차가 섞이면 그 회차가 어긋남으로 남는다', () => {
    const none = pinRound({ sentBeforePinRequest: 80, sentDuringPin: 0, acceptedBeforePinRequest: 55, acceptedDuringPin: 0, rejectedBeforePinRequest: 25, rejectedDuringPin: 0 });
    const s = summarizePinRounds([pinRound(), none]);
    expect(s.roundsWithOverlap).toBe(1);
    expect(s.minSentDuringPin).toBe(0);
    expect(s.violations).toEqual([{ round: 2, what: [expect.stringMatching(/^no-overlap:/)] }]);
  });
});

/** 어긋남이 없는 '편집 도중 강제 종료' 회차: 종료 전 150건 전송(ACK 100) · 종료 직후 로그 120건 · 미저장 30건 · 오프라인 100건 */
function crashRound(over: Partial<CrashFacts> = {}): CrashFacts {
  return {
    clients: 5,
    sentBeforeKill: 150,
    ackedBeforeKill: 100,
    unackedAtKill: 50,
    ackedByDeath: 110,
    durableAfterCrash: 120,
    ackedLost: 0,
    seqGapsAfterCrash: 0,
    notDurableAtCrash: 30,
    recoveredPreKill: 30,
    durableButUnacked: 10,
    offlineWritten: 100,
    offlineFramesBeforeRestart: 0,
    recoveredOffline: 100,
    finalMarks: 250,
    unexpectedMarks: 0,
    seqGapsFinal: 0,
    clientsMatchingServer: 5,
    replayHashEqual: true,
    shadowHashEqual: true,
    serverLeakedWrites: 0,
    serverPending: 0,
    serverShadowDrift: 0,
    bootMs: 240,
    loadMs: 20,
    resyncMs: 300,
    ...over,
  };
}
const crashCodes = (r: CrashFacts): string[] => checkCrashRound(r).map((v) => v.split(':')[0]);

describe('강제 종료 회차 검산(checkCrashRound) — 종료 전 미저장분과 오프라인분을 따로 본다', () => {
  test('어긋남이 없는 회차는 통과한다', () => {
    expect(checkCrashRound(crashRound())).toEqual([]);
  });

  test('종료 직후 로그에 없던 종료 전 전송분이 0건이면 실패다 — 오프라인 편집이 아무리 많아도 종료 전 편집의 복구를 입증하지 못한다', () => {
    const r = crashRound({ durableAfterCrash: 150, notDurableAtCrash: 0, recoveredPreKill: 0, durableButUnacked: 40 });
    expect(crashCodes(r)).toEqual(['no-prekill-unsaved']);
  });

  test.each<[string, Partial<CrashFacts>, string]>([
    ['저장 ACK를 받은 표식이 종료 직후 로그에 없다(손실)', { ackedLost: 1 }, 'acked-lost'],
    ['종료 요청 때 ACK를 못 받은 전송분이 없다(편집이 흐르는 도중이 아니었다)', { ackedBeforeKill: 150, unackedAtKill: 0, ackedByDeath: 150 }, 'no-unacked-at-kill'],
    ['종료 전 미저장분 가운데 재접속 뒤에도 로그에 없는 것이 있다', { recoveredPreKill: 29, finalMarks: 249 }, 'prekill-not-recovered'],
    ['오프라인 편집 가운데 재시작 뒤 로그에 없는 것이 있다', { recoveredOffline: 99, finalMarks: 249 }, 'offline-not-recovered'],
    ['서버가 죽어 있는 동안 선에 실린 프레임이 있다(오프라인이 아니다)', { offlineFramesBeforeRestart: 2 }, 'offline-on-wire'],
    ['최종 로그의 표식 수가 종료 전 전송 + 오프라인과 다르다', { finalMarks: 251, unexpectedMarks: 1 }, 'final-marks'],
    ['순번에 빈 칸이 있다', { seqGapsFinal: 1 }, 'seq-gaps'],
    ['서버와 다른 상태로 남은 클라이언트가 있다', { clientsMatchingServer: 4 }, 'clients-diverged'],
    ['갱신 로그 재생이 서버 문서와 다르다', { replayHashEqual: false }, 'replay-hash'],
    ['재시작 뒤 작업용 사본이 서버 문서와 다르다', { shadowHashEqual: false }, 'shadow-hash'],
    ['작업용 사본이 실제 문서와 어긋난 적이 있다', { serverShadowDrift: 1 }, 'server-shadow-drift'],
    ['서버 문서에 보류가 남아 있다', { serverPending: 1 }, 'server-pending'],
    ['집계가 서로 맞지 않는다(전송 − ACK ≠ 미확인)', { unackedAtKill: 49 }, 'accounting'],
  ])('%s → 실패', (_name, over, code) => {
    expect(crashCodes(crashRound(over))).toContain(code);
  });
});
