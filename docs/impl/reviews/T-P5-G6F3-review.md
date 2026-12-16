# T-P5-G6F3 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-16 17:27) — ee936e2b

치명 0 · 높음 0 · 중간 1 · 낮음 0

**[TP5G6F3-01] 중간 · [e2e/behaviors/p4-204-mypage.spec.ts:205](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/e2e/behaviors/p4-204-mypage.spec.ts:205)**  
제목 접두사만 비교해 DA 요청에 다른 역할명이 표시되어도 통과합니다. 켬 쪽 건수도 제목과 링크가 맞는 알림만 세므로, 같은 거절 사유로 잘못된 링크를 가진 알림이 추가되어도 통과합니다. 고유 거절 사유로 끔 0건·켬 1건을 확인하고, 켬 알림의 전체 제목 `역할 변경 요청 거절 — DA 추가`와 링크 `/mypage`를 별도로 단언하세요. [목업 settings.html:772](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/docs/ux/mockups/settings.html:772)

SMTP 변경은 제품 메일 설정 API를 거쳐 실제 Mailpit 수신을 확인하는 경로를 유지합니다. 정적 리뷰를 수행했으며 E2E는 재실행하지 않았습니다.

## 조정자 판정
- 막는 지적 없음 → 병합. TP5G6F3-01(중간)은 followups F-1718.

## 병합 · G4
- 849ec5de main 병합 → G4(build · typecheck · lint · vitest) 모두 0 — 2026-12-16 17:41 통과 · push.
