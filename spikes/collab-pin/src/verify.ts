// 회차 결과의 검산 — 시험(test/*.test.ts)과 측정(src/bench.ts)이 같은 함수로 본다.
// 여기는 순수 함수만 둔다(서버 · DB를 쓰지 않는다) — 검산 자체를 test/verify.test.ts가 시험한다.
import type { PinBody } from './protocol.ts';

/** 동시성 한 회차의 사실 — 클라이언트 N명이 갱신 M건씩 보내는 도중(또는 모두 저장된 뒤) 고정 한 번 */
export interface PinFacts {
  clients: number;
  updatesPerClient: number;
  entities: number;
  /** 편집 도중 고정(true) · 모두 저장된 뒤 고정(false) */
  midFlight: boolean;

  /** 선에 실린 표식 갱신(프레임). 아래 셋은 그 프레임이 선에 실린 순간으로 나눈 것 — 합 = sent */
  sent: number;
  /** 고정 요청을 보내기 전 */
  sentBeforePinRequest: number;
  /** 고정 요청을 보낸 뒤 · 응답을 받기 전(경쟁 구간) */
  sentDuringPin: number;
  /** 고정 응답을 받은 뒤 — 전부 거부돼야 한다 */
  sentAfterPinResponse: number;
  /**
   * 고정 응답을 받은 순간에도 일정 속도로 보내고 있던 클라이언트 수.
   * 전원이면 고정 요청부터 응답까지 전송이 한 번도 끊기지 않았다(경쟁 구간이 고정 구간 전체 — 대기 갱신 저장 · 해시 · DB 커밋 — 를 덮었다).
   * 모자라면 그 클라이언트는 응답보다 먼저 전송을 끝내, 고정 구간의 끝부분에 쓰기를 보내지 않았다.
   */
  sendersActiveAtPinResponse: number;

  /** 서버가 반영했다 · 반영하지 않았다고 답한 수 · 판정을 못 받은 수 */
  accepted: number;
  rejected: number;
  unknown: number;
  acceptedBeforePinRequest: number;
  acceptedDuringPin: number;
  acceptedAfterPinResponse: number;
  rejectedBeforePinRequest: number;
  rejectedDuringPin: number;
  rejectedAfterPinResponse: number;
  /** 보낸 순서로 볼 때 '거부 뒤에 다시 반영'이 있는 클라이언트 수 — 문은 한 번 닫히면 회차 안에서 다시 열리지 않는다 */
  nonMonotoneClients: number;

  baseSeq: number;
  pinSeq: number;
  /** ydoc_updates: 고정 순번까지 · 고정 순번 뒤 · 순번 빈 칸 */
  rowsUpToPin: number;
  rowsAfterPin: number;
  seqGaps: number;
  /** 키 ↔ 순번 대조(갱신 로그 한 행 = 표식 하나): 반영 키 가운데 (시작 순번, 고정 순번] 행에 없는 것 */
  acceptedNotStoredUpToPin: number;
  /** 거부 키 가운데 갱신 로그 어디에든 있는 것 */
  rejectedStored: number;
  /** (시작 순번, 고정 순번] 행 가운데 반영 키 하나에 대응하지 않는 것 */
  rowsNotAccepted: number;
  /** 반영했다고 답했는데 고정 상태에 없는 표식(손실) · 거부했다고 답했는데 고정 상태에 있는 표식(샘) */
  lostAccepted: number;
  leakedRejected: number;
  marksInPinned: number;

  /** 서버가 센 'pinned' 거부(전체) · 그 가운데 pinning 상태(문 닫음 ~ DB 커밋 전)에서 처리한 것 */
  serverRejectedPinned: number;
  serverRejectedWhilePinning: number;
  serverLeakedWrites: number;
  serverStashed: number;
  /** 서버 문서에 남아 있는 보류(pending) 구조체 · 삭제 범위 수 */
  serverPending: number;
  /** 서버의 작업용 사본(쓰기를 실제 문서에 적용하기 전에 통째로 적용해 보는 사본)이 실제 문서와 어긋난 것을 알아챈 수 — 0이어야 한다 */
  serverShadowDrift: number;
  /** 저장 ACK로 확인된 쓰기 메시지 수 · 서버가 반영했다고 답한 쓰기 메시지 수(동기화 악수 포함) */
  ackedMessages: number;
  acceptedMessages: number;
  maxAckedSeq: number;

  pinHash: string;
  /** 갱신 로그만 고정 순번까지 재생한 상태 · 서버 메모리 문서 · 서버의 작업용 사본 · submit 체크포인트의 해시 */
  replayHash: string;
  serverHash: string;
  serverShadowHash: string;
  submitCheckpointHash: string;

  /** 편집 참가자(= clients) · 그 가운데 서버가 받지 않은 편집이 있던 참가자 */
  participants: number;
  participantsWithRejected: number;
  /** 편집하던 그 문서가 정확히 '고정 상태 + 자기가 거부당한 편집'인 참가자 수 */
  liveDocsExact: number;
  /** 편집하던 그 문서가 (아무것도 하지 않아도) 고정 해시와 같은 참가자 수 — 받지 않은 편집이 없는 참가자만 그렇다 */
  liveDocsMatchingPinBeforeRecovery: number;
  /** 복구 사본으로 떼어 낸 편집 수 */
  recoveryCopyKeys: number;
  /**
   * 참가자의 활성 연결을 **그 연결 자체로** 확인한 값 — 받지 않은 편집이 있던 참가자가 복구 사본을 보관하고 편집하던 연결을 닫은 뒤 새로 받은 다음에 본다.
   * 연결 수(닫았다고 표시한 수 · 사용자별 개수)만으로는 '그 연결'을 가리지 못한다: 옛 연결이 서버에 남고 새 연결이 받은 직후 끊겨도 수는 1이고 끊긴 연결의 문서 해시도 같다.
   *  activeConnectionIds = 참가자의 활성 연결이 서버에서 받은 연결 id(hello 알림 — 못 받았으면 null)
   *  replacedConnectionIds = 교체한 참가자가 닫은 옛 연결의 id(교체하지 않은 참가자는 null)
   *  serverConnectionIdsPerParticipant = 같은 때 서버가 본 그 사용자의 연결 id들 — 정확히 [활성 연결의 id] 하나여야 '교체'다
   *  probeConnectionIds · probeHashes = 그 활성 연결로 서버에 물어 **그 연결로 받은 응답**의 연결 id · 서버 문서 해시(응답이 없으면 null)
   *  serverConnectionsAtSwap = 그때 서버가 본 문서의 연결 수 — 참가자 수와 같아야 한다.
   */
  activeConnectionIds: (string | null)[];
  replacedConnectionIds: (string | null)[];
  serverConnectionIdsPerParticipant: string[][];
  probeConnectionIds: (string | null)[];
  probeHashes: (string | null)[];
  serverConnectionsAtSwap: number;
  /** 참가자의 활성 문서 해시 — 그 활성 연결의 문서(받지 않은 편집을 복구 사본으로 떼어 내고 서버본을 다시 받은 뒤). 참가자마다 하나 */
  activeDocHashes: string[];
  activeDocsMatchingPin: number;
  /** 활성 문서에 남아 있는 거부 편집 수 */
  rejectedKeysInActiveDocs: number;
  /** 보조: 편집에 참가하지 않은 새 연결(빈 문서)의 해시 */
  freshHashes: string[];

  /** 보내려던 간격(클라이언트 하나, ms) · 그 속도로 보낸 프레임 수 · 그것을 다 보내는 데 실제로 걸린 시간 — 실제 전송률 = pacedSends ÷ pacedSendMs */
  paceMs: number;
  pacedSends: number;
  pacedSendMs: number;
  /** 고정 지연: 요청 → 응답(시험 쪽에서 잰 왕복) · 서버 안 구간 */
  pinRoundTripMs: number;
  pinServerMs: PinBody['ms'];
  /** 갱신 로그 크기(바이트) */
  updateBytes: number;
}

/** 편집 도중 강제 종료 → 재시작 한 회차의 사실 */
export interface CrashFacts {
  clients: number;
  /** 종료 요청 직전까지 선에 실린 표식 · 그때까지 저장 ACK를 받은 표식 · 둘의 차(종료 요청 때 ACK를 못 받은 전송분) */
  sentBeforeKill: number;
  ackedBeforeKill: number;
  unackedAtKill: number;
  /** 프로세스가 끝난 뒤까지 도착한 ACK를 합친 수 */
  ackedByDeath: number;
  /** 종료 직후 갱신 로그에 있는 표식 · ACK를 받았는데 로그에 없는 표식(손실) · 순번 빈 칸 */
  durableAfterCrash: number;
  ackedLost: number;
  seqGapsAfterCrash: number;
  /** 종료 전에 보냈는데 종료 직후 로그에 없던 표식(미저장) · 그 가운데 재접속 뒤 로그에 들어온 것 */
  notDurableAtCrash: number;
  recoveredPreKill: number;
  /** 로그에는 있지만 ACK를 못 받은 표식 */
  durableButUnacked: number;
  /** 서버가 죽어 있는 동안 쓴 표식 · 그동안 선에 실린 Update 프레임 수(0이어야 '오프라인') · 재시작 뒤 로그에 들어온 것 */
  offlineWritten: number;
  offlineFramesBeforeRestart: number;
  recoveredOffline: number;
  /** 최종 로그의 표식 수 · 기대(종료 전 전송 ∪ 오프라인) 밖의 표식 · 순번 빈 칸 */
  finalMarks: number;
  unexpectedMarks: number;
  seqGapsFinal: number;
  clientsMatchingServer: number;
  replayHashEqual: boolean;
  /** 재시작한 서버의 작업용 사본 해시 = 서버 문서 해시 · 사본이 어긋난 것을 알아챈 수(0이어야 한다) */
  shadowHashEqual: boolean;
  serverLeakedWrites: number;
  serverPending: number;
  serverShadowDrift: number;
  bootMs: number;
  loadMs: number;
  /** 재시작한 서버가 준비된 뒤 모든 클라이언트가 다시 붙어 저장 ACK까지 받을 때까지 */
  resyncMs: number;
}

export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
}
export interface Dist {
  p50: number;
  p95: number;
  max: number;
}
export const dist = (v: number[]): Dist => ({ p50: percentile(v, 0.5), p95: percentile(v, 0.95), max: percentile(v, 1) });

/**
 * 동시성 한 회차의 검산. 어긋난 것마다 '코드: 내용' 한 줄 — 빈 배열이면 이 회차는 주장하는 것을 모두 입증했다.
 * 편집 도중 고정(midFlight)에서는 '경쟁이 실제로 있었는가'도 본다: 응답 대기 중에 보낸 프레임과 서버가 pinning 상태에서 처리한 쓰기가
 * 각각 1건 이상이어야 한다. 0건이면 나머지 숫자가 다 맞아도 실패다(경쟁을 입증하지 못한 회차).
 */
export function checkPinRound(r: PinFacts): string[] {
  const v: string[] = [];
  const bad = (code: string, what: string) => v.push(`${code}: ${what}`);

  // ── 보낸 프레임: 구간 · 판정
  if (r.sentBeforePinRequest + r.sentDuringPin + r.sentAfterPinResponse !== r.sent) {
    bad('phase-sum', `요청 전 ${r.sentBeforePinRequest} + 대기 중 ${r.sentDuringPin} + 응답 뒤 ${r.sentAfterPinResponse} ≠ 보냄 ${r.sent}`);
  }
  if (r.unknown !== 0) bad('unknown', `판정을 못 받은 전송 ${r.unknown}건`);
  if (r.accepted + r.rejected + r.unknown !== r.sent) bad('verdict-sum', `반영 ${r.accepted} + 거부 ${r.rejected} + 판정 없음 ${r.unknown} ≠ 보냄 ${r.sent}`);
  const phases: [string, number, number, number][] = [
    ['요청 전', r.sentBeforePinRequest, r.acceptedBeforePinRequest, r.rejectedBeforePinRequest],
    ['대기 중', r.sentDuringPin, r.acceptedDuringPin, r.rejectedDuringPin],
    ['응답 뒤', r.sentAfterPinResponse, r.acceptedAfterPinResponse, r.rejectedAfterPinResponse],
  ];
  if (r.unknown === 0) {
    for (const [name, sent, acc, rej] of phases) if (acc + rej !== sent) bad('phase-verdict-sum', `${name}: 반영 ${acc} + 거부 ${rej} ≠ 보냄 ${sent}`);
  }
  if (phases.reduce((n, p) => n + p[2], 0) !== r.accepted) bad('phase-verdict-sum', `구간별 반영 수의 합 ≠ 반영 ${r.accepted}`);
  if (r.unknown === 0 && phases.reduce((n, p) => n + p[3], 0) !== r.rejected) bad('phase-verdict-sum', `구간별 거부 수의 합 ≠ 거부 ${r.rejected}`);
  // 응답 뒤에 보낸 것은 전부 거부
  if (r.acceptedAfterPinResponse !== 0 || r.rejectedAfterPinResponse !== r.sentAfterPinResponse) {
    bad('after-response-accepted', `응답 뒤 전송 ${r.sentAfterPinResponse}건 가운데 반영 ${r.acceptedAfterPinResponse} · 거부 ${r.rejectedAfterPinResponse}`);
  }
  if (r.nonMonotoneClients !== 0) bad('non-monotone', `거부 뒤에 다시 반영된 클라이언트 ${r.nonMonotoneClients}명`);

  // ── 고정 순번 이전: 반영 키는 전부 저장
  if (r.acceptedNotStoredUpToPin !== 0) bad('accepted-not-stored', `반영 키 ${r.acceptedNotStoredUpToPin}건이 고정 순번까지의 로그에 없다`);
  if (r.pinSeq - r.baseSeq !== r.accepted || r.rowsUpToPin !== r.accepted || r.rowsNotAccepted !== 0) {
    bad('rows-up-to-pin', `고정 순번 − 시작 순번 ${r.pinSeq - r.baseSeq} · 행 ${r.rowsUpToPin} · 반영 키가 아닌 행 ${r.rowsNotAccepted} (반영 ${r.accepted})`);
  }
  if (r.seqGaps !== 0) bad('seq-gaps', `순번 빈 칸 ${r.seqGaps}`);
  if (r.lostAccepted !== 0) bad('lost', `반영했다고 답한 표식 ${r.lostAccepted}건이 고정 상태에 없다`);
  if (r.marksInPinned !== r.accepted) bad('marks-in-pinned', `고정 상태의 표식 ${r.marksInPinned} ≠ 반영 ${r.accepted}`);
  // ── 고정 순번 이후: 거부 키는 어디에도 없다
  if (r.rejectedStored !== 0) bad('rejected-stored', `거부 키 ${r.rejectedStored}건이 로그에 있다`);
  if (r.rowsAfterPin !== 0) bad('rows-after-pin', `고정 순번 뒤 저장 행 ${r.rowsAfterPin}`);
  if (r.leakedRejected !== 0) bad('leaked', `거부했다고 답한 표식 ${r.leakedRejected}건이 고정 상태에 있다`);

  // ── 서버 집계
  if (r.serverRejectedPinned !== r.rejected) bad('server-reject-count', `서버가 센 거부 ${r.serverRejectedPinned} − 클라이언트가 받은 거부 ${r.rejected} = ${r.serverRejectedPinned - r.rejected}`);
  if (r.serverRejectedWhilePinning > r.serverRejectedPinned || r.serverRejectedWhilePinning > r.rejectedBeforePinRequest + r.rejectedDuringPin) {
    bad('server-pinning-count', `pinning 중 처리 ${r.serverRejectedWhilePinning} > 응답 전에 보낸 것의 거부 ${r.rejectedBeforePinRequest + r.rejectedDuringPin}(또는 전체 거부 ${r.serverRejectedPinned})`);
  }
  if (r.serverLeakedWrites !== 0) bad('server-leak', `문이 닫힌 뒤 문서에 반영된 갱신 ${r.serverLeakedWrites}`);
  if (r.serverStashed !== 0) bad('server-stashed', `받기로 한 쓰기가 보류를 남김 ${r.serverStashed}`);
  if (r.serverPending !== 0) bad('server-pending', `서버 문서에 남은 보류 ${r.serverPending}`);
  if (r.serverShadowDrift !== 0) bad('server-shadow-drift', `작업용 사본이 실제 문서와 어긋남 ${r.serverShadowDrift}`);
  if (r.ackedMessages !== r.acceptedMessages || (r.accepted > 0 && r.maxAckedSeq !== r.pinSeq)) {
    bad('ack', `반영 메시지 ${r.acceptedMessages} · 저장 ACK ${r.ackedMessages} · 마지막 ACK 순번 ${r.maxAckedSeq}(고정 순번 ${r.pinSeq})`);
  }

  // ── 상태 해시
  if (r.replayHash !== r.pinHash) bad('hash-replay', '갱신 로그 재생 해시 ≠ 고정 해시');
  if (r.serverHash !== r.pinHash) bad('hash-server', '서버 문서 해시 ≠ 고정 해시');
  if (r.serverShadowHash !== r.pinHash) bad('hash-shadow', '서버의 작업용 사본 해시 ≠ 고정 해시');
  if (r.submitCheckpointHash !== r.pinHash) bad('hash-submit', 'submit 체크포인트 해시 ≠ 고정 해시');

  // ── 편집 참가자 문서
  if (r.participants !== r.clients) bad('participants', `참가자 ${r.participants} ≠ 클라이언트 ${r.clients}`);
  if (r.liveDocsExact !== r.participants || r.liveDocsMatchingPinBeforeRecovery !== r.participants - r.participantsWithRejected) {
    bad('live-docs', `편집하던 문서가 '고정 상태 + 자기 거부 편집'인 참가자 ${r.liveDocsExact}/${r.participants} · 그대로 고정 해시와 같은 참가자 ${r.liveDocsMatchingPinBeforeRecovery}(거부 없는 참가자 ${r.participants - r.participantsWithRejected})`);
  }
  if (r.recoveryCopyKeys !== r.rejected + r.unknown) bad('recovery-copy', `복구 사본 ${r.recoveryCopyKeys}건 ≠ 받지 않은 편집 ${r.rejected + r.unknown}건`);
  // 활성 문서는 '교체된 그 연결'의 것이어야 한다 — 연결 수가 아니라 연결 id로 본다(수는 옛 연결이 남고 새 연결이 죽어도 1이다)
  const wrongConnections = connectionProblems(r);
  if (wrongConnections.length > 0) bad('active-connections', wrongConnections.join(' · '));
  // 그 연결로 물어 그 연결로 받은 응답: 같은 연결 id · 서버 문서 해시 = 고정 해시(응답이 없으면 그 연결은 죽은 것이다)
  const wrongProbes = probeProblems(r);
  if (wrongProbes.length > 0) bad('active-probe', wrongProbes.join(' · '));
  if (r.activeDocHashes.length !== r.participants || r.activeDocsMatchingPin !== r.participants || r.activeDocHashes.some((h) => h !== r.pinHash)) {
    bad('active-docs', `활성 문서가 고정 해시와 같은 참가자 ${r.activeDocsMatchingPin}/${r.participants}(해시 ${r.activeDocHashes.length}개)`);
  }
  if (r.rejectedKeysInActiveDocs !== 0) bad('active-has-rejected', `활성 문서에 남은 거부 편집 ${r.rejectedKeysInActiveDocs}`);
  if (r.freshHashes.some((h) => h !== r.pinHash)) bad('fresh', '참가하지 않은 새 연결의 해시 ≠ 고정 해시');

  // ── 이 회차가 입증하려던 상황이 실제로 만들어졌는가
  if (r.midFlight) {
    if (r.accepted === 0) bad('no-accept', '고정 전에 반영된 것이 없다');
    if (r.rejected === 0) bad('no-reject', '거부된 것이 없다');
    if (r.sentDuringPin < 1) bad('no-overlap', '고정 요청 뒤 · 응답 전에 선에 실린 프레임이 0건 — 경쟁을 입증하지 못했다');
    if (r.sendersActiveAtPinResponse !== r.clients) {
      bad('window-not-covered', `고정 응답 때까지 보내고 있던 클라이언트 ${r.sendersActiveAtPinResponse}/${r.clients} — 전송이 응답보다 먼저 끝나 고정 구간의 끝부분(해시 · DB 커밋)에 들어온 쓰기가 없을 수 있다`);
    }
    if (r.serverRejectedWhilePinning < 1) bad('no-server-overlap', '서버가 pinning 상태에서 처리한 쓰기가 0건 — 문이 닫힌 동안 온 쓰기가 없었다');
  } else {
    if (r.rejected !== 0) bad('quiesced-rejected', `모두 저장된 뒤 고정했는데 거부 ${r.rejected}건`);
    if (r.sentDuringPin !== 0 || r.sentAfterPinResponse !== 0) bad('quiesced-sent-late', `고정 요청 뒤에 보낸 것 ${r.sentDuringPin + r.sentAfterPinResponse}건`);
  }
  return v;
}

/** 강제 종료 한 회차의 검산 — 종료 전에 보냈지만 저장되지 못한 편집과 오프라인 편집의 복구를 따로 본다. */
export function checkCrashRound(r: CrashFacts): string[] {
  const v: string[] = [];
  const bad = (code: string, what: string) => v.push(`${code}: ${what}`);
  if (
    r.unackedAtKill !== r.sentBeforeKill - r.ackedBeforeKill ||
    r.durableAfterCrash + r.notDurableAtCrash !== r.sentBeforeKill ||
    r.ackedByDeath < r.ackedBeforeKill ||
    r.ackedByDeath > r.sentBeforeKill ||
    r.durableButUnacked !== r.durableAfterCrash - (r.ackedByDeath - r.ackedLost)
  ) {
    bad('accounting', `전송 ${r.sentBeforeKill} · ACK(요청 때 ${r.ackedBeforeKill} → 끝까지 ${r.ackedByDeath}) · 미확인 ${r.unackedAtKill} · 로그 ${r.durableAfterCrash} + 미저장 ${r.notDurableAtCrash} · ACK 없이 저장 ${r.durableButUnacked}`);
  }
  if (r.ackedLost !== 0) bad('acked-lost', `저장 ACK를 받은 표식 ${r.ackedLost}건이 종료 직후 로그에 없다`);
  if (r.unackedAtKill < 1) bad('no-unacked-at-kill', '종료 요청 때 ACK를 못 받은 전송분이 0건 — 편집이 흐르는 도중이 아니었다');
  if (r.notDurableAtCrash < 1) bad('no-prekill-unsaved', '종료 전에 보냈는데 종료 직후 로그에 없던 표식이 0건 — 종료 전 편집의 복구를 입증하지 못했다');
  if (r.recoveredPreKill !== r.notDurableAtCrash) bad('prekill-not-recovered', `종료 전 미저장 ${r.notDurableAtCrash}건 가운데 복구 ${r.recoveredPreKill}건`);
  if (r.offlineFramesBeforeRestart !== 0) bad('offline-on-wire', `서버가 죽어 있는 동안 선에 실린 프레임 ${r.offlineFramesBeforeRestart}`);
  if (r.recoveredOffline !== r.offlineWritten) bad('offline-not-recovered', `오프라인 ${r.offlineWritten}건 가운데 복구 ${r.recoveredOffline}건`);
  if (r.finalMarks !== r.sentBeforeKill + r.offlineWritten || r.unexpectedMarks !== 0) {
    bad('final-marks', `최종 표식 ${r.finalMarks} ≠ 종료 전 전송 ${r.sentBeforeKill} + 오프라인 ${r.offlineWritten}(기대 밖 ${r.unexpectedMarks})`);
  }
  if (r.seqGapsAfterCrash !== 0 || r.seqGapsFinal !== 0) bad('seq-gaps', `순번 빈 칸: 종료 직후 ${r.seqGapsAfterCrash} · 최종 ${r.seqGapsFinal}`);
  if (r.clientsMatchingServer !== r.clients) bad('clients-diverged', `서버와 같은 상태인 클라이언트 ${r.clientsMatchingServer}/${r.clients}`);
  if (!r.replayHashEqual) bad('replay-hash', '갱신 로그 재생 해시 ≠ 서버 문서 해시');
  if (!r.shadowHashEqual) bad('shadow-hash', '서버의 작업용 사본 해시 ≠ 서버 문서 해시');
  if (r.serverLeakedWrites !== 0) bad('server-leak', `문이 닫힌 뒤 문서에 반영된 갱신 ${r.serverLeakedWrites}`);
  if (r.serverPending !== 0) bad('server-pending', `서버 문서에 남은 보류 ${r.serverPending}`);
  if (r.serverShadowDrift !== 0) bad('server-shadow-drift', `작업용 사본이 실제 문서와 어긋남 ${r.serverShadowDrift}`);
  return v;
}

const total = <T>(rs: T[], f: (r: T) => number): number => rs.reduce((s, r) => s + f(r), 0);
const isId = (id: string | null | undefined): id is string => typeof id === 'string' && id !== '';

/**
 * 참가자의 활성 연결이 서버가 본 '그 연결'인가 — 어긋난 것마다 한 줄(없으면 빈 배열).
 *  · 활성 연결마다 서버가 준 연결 id가 있고, 참가자끼리 겹치지 않는다
 *  · 같은 때 서버가 본 그 사용자의 연결은 정확히 [활성 연결의 id] 하나다 — 옛 연결이 남았거나(둘), 남은 하나가 옛 연결이거나, 하나도 없으면 어긋남
 *  · 교체한 참가자(닫은 옛 연결의 id가 있다)는 받지 않은 편집이 있던 참가자와 수가 같고, 옛 id는 활성 연결의 id와 다르다
 *  · 서버가 본 문서 연결 수 = 참가자 수
 */
function connectionProblems(r: PinFacts): string[] {
  const out: string[] = [];
  const lists = { '활성 연결 id': r.activeConnectionIds, '닫은 옛 연결 id': r.replacedConnectionIds, '서버가 본 연결 id': r.serverConnectionIdsPerParticipant };
  for (const [name, list] of Object.entries(lists)) if (list.length !== r.participants) out.push(`${name} ${list.length}개(참가자 ${r.participants})`);
  for (let i = 0; i < r.participants; i++) {
    const id = r.activeConnectionIds[i];
    const seen = r.serverConnectionIdsPerParticipant[i] ?? [];
    if (!isId(id)) out.push(`참가자 ${i}: 활성 연결이 서버에서 연결 id를 받지 못했다`);
    if (seen.length !== 1 || seen[0] !== id) out.push(`참가자 ${i}: 서버가 본 연결 [${seen.join(', ')}] ≠ 활성 연결 [${id ?? '없음'}]`);
    if (isId(id) && r.replacedConnectionIds[i] === id) out.push(`참가자 ${i}: 닫은 옛 연결과 활성 연결의 id가 같다(${id}) — 교체하지 않았다`);
  }
  const ids = r.activeConnectionIds.filter(isId);
  if (new Set(ids).size !== ids.length) out.push(`활성 연결 id가 참가자끼리 겹친다(${ids.length}개 가운데 서로 다른 것 ${new Set(ids).size}개)`);
  const replaced = r.replacedConnectionIds.filter(isId).length;
  if (replaced !== r.participantsWithRejected) out.push(`연결을 교체한 참가자 ${replaced}명 ≠ 받지 않은 편집이 있던 참가자 ${r.participantsWithRejected}명`);
  if (r.serverConnectionsAtSwap !== r.participants) out.push(`서버의 문서 연결 ${r.serverConnectionsAtSwap}(참가자 ${r.participants})`);
  return out;
}

/** 활성 연결로 물어 그 연결로 받은 응답이 '그 연결 · 고정 상태'를 대는가 — 어긋난 것마다 한 줄 */
function probeProblems(r: PinFacts): string[] {
  const out: string[] = [];
  if (r.probeConnectionIds.length !== r.participants || r.probeHashes.length !== r.participants) {
    out.push(`응답의 연결 id ${r.probeConnectionIds.length}개 · 해시 ${r.probeHashes.length}개(참가자 ${r.participants})`);
  }
  for (let i = 0; i < r.participants; i++) {
    const conn = r.probeConnectionIds[i];
    const hash = r.probeHashes[i];
    if (!isId(conn) || !isId(hash)) {
      out.push(`참가자 ${i}: 활성 연결로 물었는데 응답이 없다(그 연결이 서버에 붙어 있지 않다)`);
      continue;
    }
    if (conn !== r.activeConnectionIds[i]) out.push(`참가자 ${i}: 응답의 연결 id ${conn} ≠ 활성 연결 ${r.activeConnectionIds[i] ?? '없음'}`);
    if (hash !== r.pinHash) out.push(`참가자 ${i}: 그 연결이 받은 서버 문서 해시 ≠ 고정 해시`);
  }
  return out;
}

/** 활성 연결을 그 연결 자체로 확인한 참가자 수 — 서버가 본 그 사용자의 연결이 [활성 연결의 id] 하나이고, 그 연결로 받은 응답이 같은 id를 댄다 */
const identified = (r: PinFacts): number =>
  r.activeConnectionIds.filter((id, i) => {
    const seen = r.serverConnectionIdsPerParticipant[i] ?? [];
    return isId(id) && seen.length === 1 && seen[0] === id && r.probeConnectionIds[i] === id && r.replacedConnectionIds[i] !== id;
  }).length;

const lowest = <T>(rs: T[], f: (r: T) => number): number => Math.min(...rs.map(f));
const failing = (checks: string[][]): { round: number; what: string[] }[] => checks.flatMap((what, i) => (what.length > 0 ? [{ round: i + 1, what }] : []));

/**
 * 같은 조건으로 돌린 회차 묶음의 요약. 회차마다 먼저 검산하고(checkPinRound) 그 결과를 violations에 남긴다 —
 * 회차별 차이는 부호를 지운 뒤에 더하므로, 한 회차의 +와 다른 회차의 −가 서로 지워지지 않는다.
 */
export function summarizePinRounds(rs: PinFacts[]) {
  const checks = rs.map(checkPinRound);
  const hashOk = (r: PinFacts) =>
    r.replayHash === r.pinHash && r.serverHash === r.pinHash && r.serverShadowHash === r.pinHash && r.submitCheckpointHash === r.pinHash && [...r.activeDocHashes, ...r.freshHashes, ...r.probeHashes].every((h) => h === r.pinHash);
  return {
    clients: rs[0].clients,
    updatesPerClient: rs[0].updatesPerClient,
    entities: rs[0].entities,
    midFlight: rs[0].midFlight,
    rounds: rs.length,
    /** 선에 실린 프레임 — 실린 순간으로 나눈 것 */
    sent: total(rs, (r) => r.sent),
    sentBeforePinRequest: total(rs, (r) => r.sentBeforePinRequest),
    sentDuringPin: total(rs, (r) => r.sentDuringPin),
    sentAfterPinResponse: total(rs, (r) => r.sentAfterPinResponse),
    accepted: total(rs, (r) => r.accepted),
    acceptedBeforePinRequest: total(rs, (r) => r.acceptedBeforePinRequest),
    acceptedDuringPin: total(rs, (r) => r.acceptedDuringPin),
    rejected: total(rs, (r) => r.rejected),
    rejectedBeforePinRequest: total(rs, (r) => r.rejectedBeforePinRequest),
    rejectedDuringPin: total(rs, (r) => r.rejectedDuringPin),
    rejectedAfterPinResponse: total(rs, (r) => r.rejectedAfterPinResponse),
    unknown: total(rs, (r) => r.unknown),
    /** 서버가 pinning 상태(문 닫음 ~ DB 커밋 전)에서 처리한 쓰기 · 고정이 DB에 남은 뒤에 거부한 쓰기 */
    serverRejectedWhilePinning: total(rs, (r) => r.serverRejectedWhilePinning),
    serverRejectedAfterCommit: total(rs, (r) => r.serverRejectedPinned - r.serverRejectedWhilePinning),
    /** 경쟁이 실제로 있던 회차 수(응답 대기 중 전송 1건 이상 · pinning 중 처리 1건 이상)와 회차별 최솟값 */
    roundsWithOverlap: rs.filter((r) => r.sentDuringPin >= 1).length,
    roundsWithServerOverlap: rs.filter((r) => r.serverRejectedWhilePinning >= 1).length,
    /** 고정 응답이 올 때까지 전송이 끊기지 않은 회차 수(경쟁 구간이 고정 구간 전체를 덮음) */
    roundsWithWindowCovered: rs.filter((r) => r.sendersActiveAtPinResponse === r.clients).length,
    minSentDuringPin: lowest(rs, (r) => r.sentDuringPin),
    minServerRejectedWhilePinning: lowest(rs, (r) => r.serverRejectedWhilePinning),
    /** 손실: 반영했다고 답했는데 고정 상태에 없는 갱신 — 합과 한 회차 최댓값 */
    lost: total(rs, (r) => r.lostAccepted),
    maxLostInOneRound: Math.max(...rs.map((r) => r.lostAccepted)),
    acceptedNotStoredUpToPin: total(rs, (r) => r.acceptedNotStoredUpToPin),
    /** 샘: 거부했다고 답했는데 고정 상태 · 로그에 있는 갱신, 고정 순번 뒤 저장 행, 문 닫힌 뒤 문서에 반영된 갱신 */
    leaked: total(rs, (r) => r.leakedRejected),
    rejectedStored: total(rs, (r) => r.rejectedStored),
    rowsAfterPin: total(rs, (r) => r.rowsAfterPin),
    serverLeakedWrites: total(rs, (r) => r.serverLeakedWrites),
    serverStashed: total(rs, (r) => r.serverStashed),
    serverPending: total(rs, (r) => r.serverPending),
    serverShadowDrift: total(rs, (r) => r.serverShadowDrift),
    seqGaps: total(rs, (r) => r.seqGaps),
    nonMonotoneClients: total(rs, (r) => r.nonMonotoneClients),
    /** 회차별로 따로 본 차이 — 어긋난 회차 수와 절댓값의 합 */
    roundsWhereAfterResponseNotAllRejected: rs.filter((r) => r.acceptedAfterPinResponse !== 0 || r.rejectedAfterPinResponse !== r.sentAfterPinResponse).length,
    roundsWithRejectCountDiff: rs.filter((r) => r.serverRejectedPinned !== r.rejected).length,
    rejectCountAbsDiff: total(rs, (r) => Math.abs(r.serverRejectedPinned - r.rejected)),
    roundsWithUnackedAccepted: rs.filter((r) => r.acceptedMessages !== r.ackedMessages).length,
    unackedAcceptedAbs: total(rs, (r) => Math.abs(r.acceptedMessages - r.ackedMessages)),
    /** 해시가 하나라도 어긋난 회차(로그 재생 · 서버 문서 · 서버의 작업용 사본 · submit 체크포인트 · 참가자 활성 문서 · 활성 연결이 받은 탐침 응답 · 새 연결) */
    hashMismatchRounds: rs.filter((r) => !hashOk(r)).length,
    /** 편집 참가자 문서 */
    participants: total(rs, (r) => r.participants),
    participantsWithRejected: total(rs, (r) => r.participantsWithRejected),
    liveDocsExact: total(rs, (r) => r.liveDocsExact),
    liveDocsMatchingPinBeforeRecovery: total(rs, (r) => r.liveDocsMatchingPinBeforeRecovery),
    recoveryCopyKeys: total(rs, (r) => r.recoveryCopyKeys),
    activeDocsMatchingPin: total(rs, (r) => r.activeDocsMatchingPin),
    /** 활성 연결을 그 연결 자체로 확인한 참가자(서버가 본 그 사용자의 연결 = 활성 연결의 id 하나 · 그 연결의 응답이 같은 id) — 참가자 수와 같아야 한다 */
    participantsWithIdentifiedConnection: total(rs, identified),
    /** 그 연결이 받은 응답의 서버 문서 해시가 고정 해시와 같은 참가자 — 참가자 수와 같아야 한다 */
    probeHashesMatchingPin: total(rs, (r) => r.probeHashes.filter((h) => h === r.pinHash).length),
    /** 연결을 교체한 참가자(받지 않은 편집이 있어 옛 연결을 닫고 새로 받았다) */
    replacedConnections: total(rs, (r) => r.replacedConnectionIds.filter(isId).length),
    rejectedKeysInActiveDocs: total(rs, (r) => r.rejectedKeysInActiveDocs),
    freshConnections: total(rs, (r) => r.freshHashes.length),
    freshMatchingPin: total(rs, (r) => r.freshHashes.filter((h) => h === r.pinHash).length),
    /** 검산에 걸린 회차 — 비어 있어야 한다 */
    violationRounds: checks.filter((c) => c.length > 0).length,
    violations: failing(checks),
    /** 전송 속도(전체, 초당 프레임): 보내려던 값 · 실제로 보낸 값(회차별) */
    targetSendRatePerSec: Math.round((rs[0].clients / rs[0].paceMs) * 1000),
    achievedSendRatePerSec: dist(rs.map((r) => (r.pacedSends / r.pacedSendMs) * 1000)),
    pinMs: dist(rs.map((r) => r.pinRoundTripMs)),
    pinServerMs: {
      total: dist(rs.map((r) => r.pinServerMs.total)),
      flush: dist(rs.map((r) => r.pinServerMs.flush)),
      hash: dist(rs.map((r) => r.pinServerMs.hash)),
      commit: dist(rs.map((r) => r.pinServerMs.commit)),
    },
    updateLogBytesPerRound: Math.round(total(rs, (r) => r.updateBytes) / rs.length),
    perRound: rs.map((r, i) => ({
      round: i + 1,
      sentBeforePinRequest: r.sentBeforePinRequest,
      sentDuringPin: r.sentDuringPin,
      sentAfterPinResponse: r.sentAfterPinResponse,
      accepted: r.accepted,
      acceptedDuringPin: r.acceptedDuringPin,
      rejectedBeforePinRequest: r.rejectedBeforePinRequest,
      rejectedDuringPin: r.rejectedDuringPin,
      rejectedAfterPinResponse: r.rejectedAfterPinResponse,
      serverRejectedWhilePinning: r.serverRejectedWhilePinning,
      rejectCountDiff: r.serverRejectedPinned - r.rejected,
      lost: r.lostAccepted,
      leaked: r.leakedRejected,
      activeDocsMatchingPin: r.activeDocsMatchingPin,
      participantsWithIdentifiedConnection: identified(r),
      probeHashesMatchingPin: r.probeHashes.filter((h) => h === r.pinHash).length,
      pinMs: +r.pinRoundTripMs.toFixed(1),
    })),
  };
}

export function summarizeCrashRounds(rs: CrashFacts[]) {
  const checks = rs.map(checkCrashRound);
  return {
    clients: rs[0].clients,
    rounds: rs.length,
    sentBeforeKill: total(rs, (r) => r.sentBeforeKill),
    ackedBeforeKill: total(rs, (r) => r.ackedBeforeKill),
    unackedAtKill: total(rs, (r) => r.unackedAtKill),
    /** 저장 ACK를 받았는데 종료 직후 로그에 없는 표식 — 0이어야 한다 */
    ackedLost: total(rs, (r) => r.ackedLost),
    durableButUnacked: total(rs, (r) => r.durableButUnacked),
    /** 종료 전에 보냈는데 종료 직후 로그에 없던 표식 → 재접속 뒤 복구(오프라인 편집과 따로 센다) */
    notDurableAtCrash: total(rs, (r) => r.notDurableAtCrash),
    recoveredPreKill: total(rs, (r) => r.recoveredPreKill),
    /** 종료 전 미저장이 0건이던 회차 — 그 회차는 종료 전 편집의 복구를 입증하지 못한다 */
    roundsWithoutPreKillUnsaved: rs.filter((r) => r.notDurableAtCrash < 1).length,
    minNotDurableAtCrash: lowest(rs, (r) => r.notDurableAtCrash),
    offlineWritten: total(rs, (r) => r.offlineWritten),
    offlineFramesBeforeRestart: total(rs, (r) => r.offlineFramesBeforeRestart),
    recoveredOffline: total(rs, (r) => r.recoveredOffline),
    finalMarks: total(rs, (r) => r.finalMarks),
    unexpectedMarks: total(rs, (r) => r.unexpectedMarks),
    seqGaps: total(rs, (r) => r.seqGapsAfterCrash + r.seqGapsFinal),
    clientsMatchingServer: total(rs, (r) => r.clientsMatchingServer),
    replayHashMismatchRounds: rs.filter((r) => !r.replayHashEqual).length,
    shadowHashMismatchRounds: rs.filter((r) => !r.shadowHashEqual).length,
    serverShadowDrift: total(rs, (r) => r.serverShadowDrift),
    violationRounds: checks.filter((c) => c.length > 0).length,
    violations: failing(checks),
    bootMs: dist(rs.map((r) => r.bootMs)),
    loadMs: dist(rs.map((r) => r.loadMs)),
    resyncMs: dist(rs.map((r) => r.resyncMs)),
    perRound: rs.map((r, i) => ({
      round: i + 1,
      sentBeforeKill: r.sentBeforeKill,
      ackedBeforeKill: r.ackedBeforeKill,
      unackedAtKill: r.unackedAtKill,
      ackedLost: r.ackedLost,
      durableButUnacked: r.durableButUnacked,
      notDurableAtCrash: r.notDurableAtCrash,
      recoveredPreKill: r.recoveredPreKill,
      offlineWritten: r.offlineWritten,
      recoveredOffline: r.recoveredOffline,
    })),
  };
}
