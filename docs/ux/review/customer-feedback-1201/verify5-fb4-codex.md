| ID | 심각도 | 판정 | 파일:줄 | 내용 | 고칠 방법 |
|---|---|---|---|---|---|
| F4-05 | 높음 | 남음 | [standardize.html:219](../../mockups/standardize.html:219), [model.html:2779](../../mockups/model.html:2779) | 선택한 도메인을 저장하고 `domPhys(dom, MSYS)`로 타입을 계산한다. 다만 동료 편집 검사와 `dbm-apply`의 `was`에 도메인이 빠져 있다. `수N15,4`처럼 기존 타입표에 없는 도메인은 타입도 검사에서 빠진다. 그사이 동료가 바꾼 값이 재검토 없이 덮어써져 작업 주기 계약 §6의 WR-01을 위반한다. | `relink` 행이 쓰는 도메인과 타입을 적용 직전 검사와 `was`에 모두 포함한다. |
| F4-05-N1 | 높음 | 고침 | [standardize.html:317](../../mockups/standardize.html:317), [standardize.html:433](../../mockups/standardize.html:433) | 적용 직전에 유효 용어를 ID로 다시 찾고 이름·약어·도메인을 대조한다. ID가 사라지거나 세 값 중 하나가 바뀌면 미선택으로 처리해 적용을 막는다. | — |
| F4-05-N2 | 높음 | 새로 | [model.html:2779](../../mockups/model.html:2779), [model.html:1694](../../mockups/model.html:1694) | `T-GONE` 부모 PK만 `수N15,4`로 다시 연결하면 Oracle에서 부모는 `NUMBER(15,4)`로 바뀌고 자식 FK는 기존 `NUMBER(9,2)`에 남는다. 표준 맞추기에서 적용을 마쳐도 모델 검증에 FK 타입 불일치가 생긴다. | 모델의 기존 용어 적용과 같은 방식으로 연결된 자식 FK의 타입과 도메인도 맞춘다. |

코드와 메모리 내 검증으로 확인했습니다. 브라우저 검증은 미실행입니다.

치명 0 · 높음 2

> 조정자 처리(2026-12-02): FB-4 수정 5회 한도 — [D-005](../../../impl/decisions/D-005-fb4-relink.md) 채택, F-051 · F-052.
