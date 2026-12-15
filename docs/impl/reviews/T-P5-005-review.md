# T-P5-005 리뷰 기록

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 57029f02
치명 0 · 높음 4 · 중간 3 · 낮음 0 → **막는 실패 4 → 수정 1**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5005-01 | 높음 | e2e/behaviors/p4-g6s4-settings-users.spec.ts:858 | BH-settings-139는 SSO Admin이 마지막 비상 로그인 Admin 삭제로 재현 가능 — fixme 이유 틀림 | 수정 1 |
| TP5005-02 | 높음 | apps/web/src/pages/settings/org/OrgTab.tsx:789 | 운영 목표 '진행 중 결재 기한 유지' 안내가 D-144 ⑥ · 계약(즉시 적용)과 다름 | 수정 1 |
| TP5005-03 | 높음 | apps/web/src/pages/settings/system/SystemTab.tsx:438 | 기관 탭 범위 밖 값을 둔 채 시스템 탭 저장이 적용됨(BH-029 · R-01) | 수정 1 |
| TP5005-04 | 높음 | 같은 spec:888 | BH-129 시험이 공백을 실제로 만들지 않음 | 수정 1 |
| TP5005-05 | 중간 | apps/web/src/pages/settings/ProfileRequest.tsx:231 | Admin 본인 요청에도 [거절] 활성 · 거절 사유 잘못 표시 | F-1622 |
| TP5005-06 | 중간 | apps/web/src/pages/settings/system/SysLife.tsx:63 | 상태 변경 뒤 담당 시스템 선택지 캐시 미갱신(30초) | F-1623 |
| TP5005-07 | 중간 | SystemTab.tsx:359 | 삭제 보관 시스템에도 [영향 미리보기] 활성(API 404) | F-1624 |

- 리뷰어 확인: 016 · 125 · 134 남긴 fixme 이유(실행자가 사용 중 Admin) 타당.
- 조정자 판단: p4-105 047 단언 변경 허락(D-159 ⑨). BH-settings-051은 T-P5-406 몫. trace settings.json BH-settings-047 verify exempt→e2e(F-1288)는 병합 때 조정자가 생성 파일로 반영. naming-preview 계약 설명과 서버 DEFAULT_SAMPLES 차이 → F-1625. BH-settings-141 불안정 → F-1626.

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 af12e3f1
치명 0 · 높음 0 · 중간 1 · 낮음 0 → **통과**. TP5005-01 ~ 04 고쳐짐. TP5005-08(중간) → F-1633.
- 병합(97db53cb 계열) 때 조정자: trace behaviors settings.json BH-settings-047 verify exempt → e2e(F-1288 — p4-g6s4-settings-org.spec.ts:409에서 단언) · trace:extract.
