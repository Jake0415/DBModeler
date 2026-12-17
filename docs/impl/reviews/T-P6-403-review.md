# T-P6-403 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...d4780a26) — 치명 1 · 높음 2 → 수정 1

치명 1 · 높음 2 · 중간 3 · 낮음 1

**[TP6403-01] 치명 · [send.ts:74](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/send.ts:74) · 로그아웃 후 재로그인하면 앞 계정의 전송 상태가 남습니다.** 로그인과 로그아웃은 같은 `QueryClient`의 캐시를 비웁니다. 이후 `applyIdentity`는 비교할 이전 `/auth/me`가 없으면 epoch를 올리지 않습니다. `pinsFor`는 캐시 밖에 있으므로 다음 계정의 등록 창이 앞 계정의 입력 본문과 전송 상태를 가져올 수 있고, 늦게 도착한 응답도 기존 epoch 검사를 통과합니다. T-P3-403 완료 기준 3은 계정 간 전송 상태 격리를 요구합니다. 세션 종료와 새 로그인에서 전송 상태와 늦은 응답을 함께 무효화하고, 같은 브라우저에서 다른 계정으로 재로그인하는 시험을 추가하세요.

**[TP6403-02] 높음 · [DatatypesPage.tsx:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/DatatypesPage.tsx:79) · 시스템별 매핑 저장 결과가 불명확하면 화면 복귀 후 재시도할 수 없습니다.** 페이지를 떠나면 매핑 초안은 사라지고, 통신 오류나 5xx로 결과를 모르는 전송은 `Pins`에 남습니다. 복귀한 `MapTab`은 `w.locked`가 참이면 초안을 만들지 않고, 초안이 없으면 저장 버튼도 비활성화합니다. F-1185와 T-P3-403 완료 기준 3에 맞춰 복귀 후 고정된 매핑 본문으로 재시도할 수 있게 하고, 화면 이동 중 실패한 저장의 재시도를 단언하세요.

**[TP6403-03] 높음 · [queries.ts:18](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/db-catalog/queries.ts:18) · 스냅샷을 바꾸면 새 후보 조회 오류를 놓칠 수 있습니다.** 대조 탭을 유지한 채 스냅샷을 바꾸면 후보 쿼리 키는 바뀌고 방문 시작 횟수는 그대로 남습니다. 이전 쿼리의 기준값이 1이면 새 쿼리의 첫 실패도 1이라 무시됩니다. 새 403에 대한 접근 거부나 404·503에 대한 재시도가 표시되지 않아 T-P5-216의 후보 오류 처리와 어긋납니다. 쿼리 인스턴스별로 기준을 잡고, 스냅샷을 전환한 뒤 첫 실패가 표시되는지 시험하세요.

**[TP6403-04] 중간 · [CompareDialog.tsx:127](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/dict-history/CompareDialog.tsx:127) · 늦게 도착한 내려받기 오류가 새 시점 칸에 붙습니다.** 시점을 바꾸면 기존 오류를 지우지만, 이전 A·B 조합으로 보낸 요청의 400이 이후 도착하면 현재 칸을 `aria-invalid`로 표시합니다. F-1681의 칸 오류를 요청 당시 선택에 연결하고, 응답 전에 시점을 바꾸는 경우를 시험하세요.

**[TP6403-05] 중간 · [CompareDialog.tsx:108](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/dict-history/CompareDialog.tsx:108) · 비교 조회가 실패하면 ‘비교하는 중’ 안내가 남습니다.** 조회가 오류로 끝나면 `settled`가 비어 있어 오류 안내와 진행 안내가 함께 표시됩니다. F-1683에 맞춰 조회가 끝날 때 진행 안내를 지우고, 성공과 실패를 모두 단언하세요.

**[TP6403-06] 중간 · [W2Rows.tsx:195](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/model/panel/W2Rows.tsx:195) · 비정상 문서 값에서 하위 엔터티 판단이 공동 편집 서버와 다릅니다.** 하위 ID 키에 `Y.Map`이 아닌 값이 있으면 화면은 해당 하위를 삭제된 것으로 빼고, `collab supersOf`는 ID를 유지해 `missing`으로 판정합니다. F-1679에 맞춰 문서의 실제 값과 삭제 표시를 서버와 같은 조건으로 확인하세요. 전략 저장은 원본 하위 목록을 유지하므로 삭제된 하위를 복원할 때 연결이 유실되는 문제는 발견하지 않았습니다.

**[TP6403-07] 낮음 · [dict-history-compare.test.ts:323](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/dict-history-compare.test.ts:323) · 내려받기 오류 시험에 `BH-dict-history-026`이 붙어 있습니다.** 이 시험은 F-1681의 칸 오류를 검증합니다. `BH-dict-history-026`의 기대값은 `?cmp=` 주소 동기화와 닫은 뒤 초점 복귀입니다. 시험 제목에는 실제로 검증하는 F-1681 식별자를 사용하세요.

F-1673의 상속 키 원문 표시와 F-1686의 표 안 재시도 버튼 한 개는 회귀 단언으로 확인했습니다. F-1720은 영역·버전·엔터티가 모두 같은 경우에만 임시 데이터를 유지하며, 시험은 속성 ID가 겹치는 엔터티 전환을 검증합니다. 권한 버튼의 숨김·흐림 규칙은 유지됩니다. 후보 조회 403 표시 회귀는 TP6403-03에 해당합니다.

F-503의 메뉴 초점 이동·복귀, F-504의 검색창 초점, F-517의 미니맵 끌기·방향키 구현을 확인했습니다. F-517의 중복 속성 토스트는 여전히 UX 결정 사항입니다. F-502는 범위 밖 오류 계약에 시스템 이름이 없어 문구 결정이 필요하고, F-1191의 정렬·감사 대상은 API 소관입니다. F-1192의 암호화 표기는 worker와 공용 규칙 소관이며, 모델 검토 결과에 개인정보 행이 없는 구성은 목업과 일치합니다.

`main...d4780a26` 변경분을 정적으로 검토했고 `git diff --check`는 통과했습니다. 단위 시험은 단언을 검토했으며 실행하지 않았습니다. E2E 실행은 조정자 검증에 남아 있습니다.
- 조정자 판정: TP6403-01 · 02 · 03 → 수정 1(+ 맡은 E2E 실행). 04 · 05 · 06 중간, 07 낮음 → F-1749 ~ F-1752.
