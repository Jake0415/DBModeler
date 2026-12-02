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
  /** 저장 ACK로 확인된 쓰기 메시지 수 · 서버가 반영했다고 답한 쓰기 메시지 수(동기화 악수 포함) */
  ackedMessages: number;
  acceptedMessages: number;
  maxAckedSeq: number;

  pinHash: string;
  /** 갱신 로그만 고정 순번까지 재생한 상태 · 서버 메모리 문서 · submit 체크포인트의 해시 */
  replayHash: string;
  serverHash: string;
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
  /** 참가자의 활성 문서 해시 — 받지 않은 편집을 복구 사본으로 떼어 내고 서버본을 다시 받은 뒤. 참가자마다 하나 */
  activeDocHashes: string[];
  activeDocsMatchingPin: number;
  /** 활성 문서에 남아 있는 거부 편집 수 */
  rejectedKeysInActiveDocs: number;
  /** 보조: 편집에 참가하지 않은 새 연결(빈 문서)의 해시 */
  freshHashes: string[];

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
  serverLeakedWrites: number;
  serverPending: number;
  bootMs: number;
  loadMs: number;
  /** 재시작한 서버가 준비된 뒤 모든 클라이언트가 다시 붙어 저장 ACK까지 받을 때까지 */
  resyncMs: number;
}

/** 어긋난 것마다 '코드: 내용' 한 줄. 빈 배열이면 이 회차는 주장하는 것을 모두 입증했다. */
export function checkPinRound(_r: PinFacts): string[] {
  throw new Error('미구현: checkPinRound');
}

export function checkCrashRound(_r: CrashFacts): string[] {
  throw new Error('미구현: checkCrashRound');
}

export function summarizePinRounds(_rs: PinFacts[]): Record<string, unknown> {
  throw new Error('미구현: summarizePinRounds');
}
