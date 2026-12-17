# T-P6-205 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 3a621ca1...bf28dabf) — 치명 1 · 높음 1 → 수정 1

치명 1 · 높음 1 · 중간 5 · 낮음 1

T-P6-205 리뷰 1에서 `3a621ca1...bf28dabf`의 18커밋을 검토했습니다.

### 지적

**[TP6205-01] 치명 · F-1211 · 보정본에서 열람 제한 코드의 ID와 버전이 다시 노출됩니다.** 기존 `shownRows`는 열람할 수 없는 코드의 `itemId`와 `itemVer`를 비웁니다. 새 `fileItemOf`는 `fixed`에 남아 있는 원래 ID와 버전을 읽어 XLSX에 다시 기록합니다. 현재 판정 ID가 열람 가능한 코드여도 원래 ID에는 별도 범위 검사가 필요합니다. D-118 §T-P3-055의 가림 기준을 보정본에도 적용하고, 보정 후 권한이 회수된 경우에 다운로드 결과를 확인하는 회귀 시험을 추가하세요. [dict-batch-files.ts:267](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/dict-batch/dict-batch-files.ts:267) · [D-118](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/impl/decisions/D-118-p3-055-952-final.md:5)

**[TP6205-02] 높음 · F-1754 · 되돌림이 확인된 이동을 화면이 같은 키로 재시도합니다.** BE는 `retry: new_key`를 보내지만 `409`와 `reason: collab_unavailable`도 유지합니다. 화면은 이 조합을 결과 불명으로 분류해 같은 키로 자동 재시도합니다. 공개 이동 계약 X-01은 대상 실패 후 되돌림을 `500 SERVER_INTERNAL`로 규정합니다. 확인된 되돌림을 X-01 응답으로 전달하거나, 계약과 호출부를 함께 갱신해 새 키가 필요한 경우를 구분하세요. [cross-area.service.ts:305](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/model-cross-area/cross-area.service.ts:305) · [movePort.ts:36](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/model/move/movePort.ts:36) · [이동 계약 X-01](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/api-client/contract/fragments/model-work-cross-area.openapi.json:255)

**[TP6205-03] 중간 · F-1242 · 세션 회수 이유가 회수 커밋 이후의 계정 상태에 따라 달라집니다.** 기한 만료로 회수한 뒤 수신 측 확인 쿼리 전에 기한이 연장되면, 해당 rev를 `SESSION_REVOKED`로 기록합니다. 회수 트랜잭션이 확정한 이유를 rev에 연결하고, HTTP와 SSE가 그 값을 쓰게 하세요. 기존 시험은 수신 완료 전에 계정 상태가 바뀌는 경우를 다루지 않습니다. [sess-rev.listener.ts:389](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/common/sess-rev.listener.ts:389) · [작업 지시서 F-1242](/D:/project/DBModeler/docs/impl/specs/T-P6-205.md:18)

**[TP6205-04] 중간 · F-1747 · 크기 초과 이유가 인쇄 화면에 표시되지 않고, 실제 초과 응답의 토큰 소비도 시험되지 않습니다.** `500 SERVER_INTERNAL`은 기존 OpenAPI 오류 코드와 호환됩니다. API의 `detail.reason`은 worker에 전달되지만 인쇄 화면에는 일반 오류인 ‘렌더 입력을 불러오지 못했습니다’가 표시됩니다. 단위 시험은 축소한 상한에서 예외를 검사하고, 통합 시험의 600개 엔터티는 압축 시작점만 넘습니다. 초과 전용 화면 문구를 연결하고, 실제 라우트에서 초과 응답과 같은 토큰의 `409 consumed`를 한 흐름으로 확인하세요. [json-gzip.ts:42](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/common/json-gzip.ts:42) · [erdPrint.ts:144](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/print-erd/erdPrint.ts:144) · [outputs-p3.test.ts:399](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/outputs-p3.test.ts:399)

**[TP6205-05] 중간 · F-1411 · 장기 메일 지연이 worker health 상세에 표시되지 않습니다.** 추가된 `expiry-mail` 시험 1건은 미룸 횟수, 첫 시각 유지, 횟수 기준 경고, 발송 후 초기화를 단언합니다. 지시서가 요구한 health 상세는 구현과 시험 모두 빠져 있습니다. 장기 지연 상태를 health 응답에 연결하고 시간 기준 경고와 발송 후 해소도 확인하세요. [mail-send.ts:305](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/src/notify/mail-send.ts:305) · [expiry-mail.test.ts:430](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/worker/test/integration/expiry-mail.test.ts:430) · [작업 지시서 F-1411](/D:/project/DBModeler/docs/impl/specs/T-P6-205.md:31)

**[TP6205-06] 중간 · F-1743 · 잠금 시험에 실제 사전 신청 경로가 빠져 있습니다.** 현재 시험은 IAM 회수 연결에서 직접 번호 잠금을 시도합니다. 이 단언은 모델 확정 신청이 번호 잠금을 먼저 잡는 회귀를 잡지만, 지시서가 요구한 세 경로의 동시 실행은 검증하지 못합니다. 별도 연결의 실제 사전 신청을 겹쳐 번호 발급 진행과 회수 뒤 거부를 확인하세요. [model-versions.test.ts:588](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/model-versions.test.ts:588) · [작업 지시서 F-1743](/D:/project/DBModeler/docs/impl/specs/T-P6-205.md:19)

**[TP6205-07] 중간 · F-1210 · 신청과 다시 검증 응답의 집계 가림을 시험하지 않습니다.** 구현은 세 경로에 집계 가림을 적용합니다. 새 단언은 이력 목록 응답만 확인하므로 신청이나 다시 검증에서 저장 집계를 그대로 반환하는 회귀는 잡히지 않습니다. 기존 가림 시험 데이터로 두 응답의 `batch.counts`도 확인하세요. [dict-batch.test.ts:1900](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/dict-batch.test.ts:1900) · [작업 지시서 F-1210](/D:/project/DBModeler/docs/impl/specs/T-P6-205.md:35)

**[TP6205-08] 낮음 · F-1675 · 교착 시험이 대기 중인 API 백엔드를 특정하지 않습니다.** `pg_blocking_pids`로 막는 연결을 확인해 고정 300ms 대기는 없앴습니다. 대기 쪽은 해당 연결에 막힌 임의의 PID로 집계합니다. 지시서대로 대상 API 백엔드 PID와 묶음 행 잠금 대기를 확인한 뒤 교착을 유도하세요. [p5-209-dbcat-c3.test.ts:162](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/p5-209-dbcat-c3.test.ts:162) · [작업 지시서 F-1675](/D:/project/DBModeler/docs/impl/specs/T-P6-205.md:29)

### 항목 판정과 검증

- **F-353** 계약 밖 쿼리까지 지문에 넣는 기존 정책을 유지하는 결정은 타당합니다. 동작에 영향을 줄 수 있는 쿼리가 달라지면 저장된 응답의 재생을 막고, 기존 `?mode=other → 409` 동작도 보존합니다. 추가 시험은 쿼리 키 순서만 바뀐 요청의 재생과 값이 바뀐 요청의 충돌을 모두 확인합니다. [idempotency.test.ts:185](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/test/integration/idempotency.test.ts:185)
- **F-750, F-1545, F-1705, F-1712, F-1715, F-1727, F-1732, F-1413, F-1183, F-1415, F-1746, F-1753, F-1191**은 정적 검토에서 추가 지적이 없습니다. F-1415의 로그인 차이와 F-1727의 판정 차이는 기존 동작을 시험으로 고정했습니다. **F-1201과 F-1606**은 지시서대로 확인 후 보고 대상이며, **F-1192**의 암호화 표기는 공용 규칙 후속으로 남았습니다.
- **실행 결과** 변경 단위 시험 7파일 중 6파일에서 84건이 통과했습니다. 이동 RPC 시험 1파일은 임시 폴더 생성 권한 오류로 시작하지 못했고, 변경 통합 시험 16파일은 Docker 접근 거부로 미실행입니다. 변경 전 RED는 작업자 보고와 단언을 대조했으며 별도로 재실행하지 않았습니다. 전체 통합과 E2E는 실행하지 않았습니다. `git diff --check`는 통과했고 파일 수정은 없었습니다.
- 조정자 판정: 01(치명) · 02(높음) → **수정 1**(opus-5-5 medium). 03 ~ 07 중간 · 08 낮음 → F-1784 ~ F-1789. F-353 작업자 결정(계약 밖 쿼리도 지문) 리뷰어 타당 판정 → 채택.

## 재리뷰 1 (2026-12-17 17:23, gpt-6.2-sol medium) — 통과
- 치명 0 · 높음 0 · 중간 1 · 낮음 0. TP6205-01(권한 회수 시 보정본 ID · 버전 비움) · TP6205-02(되돌림 500 SERVER_INTERNAL + detail move_reverted · 결과 불명 409 retry same_key) 해결.
- [TP6205-RR1-01] 중간 — dict-batch.test.ts:1932 권한 회수 시험 자료에 버전 열이 없어 itemVer가 처음부터 null → 버전을 그대로 내보내도 통과. → F-1790.
- 판정: 병합(G4 뒤).
