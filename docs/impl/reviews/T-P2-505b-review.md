치명 0 · 높음 2 · 중간 2 · 낮음 0

**T-P2-505b 리뷰 결과 `failed`** · `7bc49fb...9245438`

**[TP2505b-01] 높음 · [std-align.service.ts](apps/api/src/std-align/std-align.service.ts:215)**  
문제 — 첫 요청이 결과 불명으로 409를 반환한 뒤 collab 커밋이 도착하면, 같은 키의 재시도는 기존 커밋을 찾아 200을 반환합니다. 이 경로는 `markApplied`를 건너뛰므로 502가 아직 처리하지 않았다면 직후 목록에 적용 전 집계가 `fresh`로 남습니다.  
근거 — 작업 지시서 버그 4는 적용 성공 응답 전에 옛 판정을 `stale`로 표시하도록 요구합니다. TP2503b-02 통합 시험에 늦은 커밋 후 재시도 경로가 있습니다. [작업 지시서](docs/impl/specs/T-P2-505b.md:12) · [기존 통합 시험](apps/api/test/integration/std-align.test.ts:655)  
제안 — 기존 커밋의 요청 지문을 확인한 뒤에도 순번을 비교해 머리를 갱신하고, 재시도 200 직후 DB와 목록의 상태를 검증합니다.

**[TP2505b-02] 높음 · [std-align-calc.ts](apps/api/src/std-align/std-align-calc.ts:124)**  
문제 — 약어가 없는 조각을 포함한 모든 행에 빈 제안을 반환해 `T-WAIT` 엔터티도 영향을 받습니다. 화면은 이 빈 제안을 미리보기 본문에 포함하고, API는 `proposal.name`이 비어 있으면 400을 반환합니다. 이 행을 선택하면 함께 보낸 다른 행의 미리보기도 막힙니다.  
근거 — 목업의 빈 제안은 `W-UNREG` 계열 분기에 적용됩니다. 엔터티 `T-WAIT` 분기는 제안 이름과 진행 중 문서를 유지합니다. [목업](docs/ux/mockups/standardize.html:156) · [미리보기 본문](apps/web/src/pages/standardize/pin.ts:63) · [API 입력 검증](apps/api/src/std-align/std-align-input.ts:108)  
제안 — 미등록 단어 행의 빈 제안은 유지하고, `T-WAIT`에는 문서를 찾을 수 있는 이름을 보존합니다. 물리명 제안이 없으면 적용 입력에서 해당 값을 생략해 `afterOf`가 기존 물리명을 유지하게 합니다.

**[TP2505b-03] 중간 · [std-align.service.ts](apps/api/src/std-align/std-align.service.ts:263)**  
문제 — 새 경로는 머리를 `FOR UPDATE`로 잠근 뒤 `markJudgeHead`에서 버전을 `FOR SHARE`로 잠급니다. 버전 삭제가 버전 행을 잡은 채 머리의 연쇄 삭제를 기다리면 교착할 수 있습니다.  
근거 — 502는 같은 교착을 피하기 위해 버전 → 머리 순서로 잠급니다. [502 잠금 순서](apps/worker/src/judge/notify.ts:53) · [머리 외래 키](packages/db/src/schema-judge.ts:96)  
제안 — 같은 트랜잭션에서 버전을 먼저 잠그고 머리 잠금, `src_seq` 비교, 상태 갱신을 이어갑니다.

**[TP2505b-04] 중간 · [std-align.test.ts](apps/api/test/integration/std-align.test.ts:370)**  
문제 — 새 통합 시험은 실제 PostgreSQL 머리의 `stale` 상태를 단언합니다. 다만 성공 RPC 대역은 고정 순번 `100`만 반환하므로 실제 모델 커밋 순번과 머리의 `src_seq`를 대조하는지, 502가 먼저 지은 새 머리가 `fresh`를 유지하는지는 검증하지 못합니다.  
근거 — 시험은 성공 응답 뒤 투영을 수동으로 다시 쓰는 순서만 다룹니다. [RPC 대역](apps/api/test/integration/std-align.test.ts:128) · [시험 계획 T4](docs/impl/03-test-plan.md:24)  
제안 — 적용 순번을 DB에 저장한 뒤, 그 순번보다 뒤처진 머리와 이미 그 순번을 반영한 머리의 상태를 각각 단언합니다.

가져오기 요약은 영역·버전·변경 묶음 종류를 확인하며, 다른 영역·없는 ID·옛 묶음 ID는 `null` 경로를 탑니다. 권한 가드와 서비스 재검사는 유지됩니다. 이름 판정과 TP2503b-06의 미등록 행 기대값은 목업 181줄과 일치합니다. 지정 범위를 읽기 전용으로 검토했고 시험은 실행하지 않았습니다.