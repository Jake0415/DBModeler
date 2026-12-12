/**
 * 사전 항목 한 버전 엑셀 계약(T-P3-056) — 계약 조각 packages/api-client/contract/fragments/dict-version.openapi.json의 operation summary · description · 매개변수(는 풀어서) · 성공 응답을
 * 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 스키마는 앱 공용(ApiError · DictKind)만 쓴다. 조각과 같은지는 test/dict/dict-version-contract.test.ts가 대조한다.
 */
export const DICT_VERSION_OPS = {
  "dictionaryExportVersion": {
    "summary": "사전 항목 한 버전 엑셀(이력 탭 [이 버전 엑셀])",
    "description": "그 버전의 반영 값(결재 반영 기록 after — 반영 뒤 실제 행)을 칸 · 값 표로 담은 xlsx. 파일 이름 = ‘{지금 이름}_V{버전}.xlsx’(목업 dictionary.html 377 data-toast). 시트 = 머리(항목 ID · 종류 · 버전 · 반영 시각 · 결재 문서 · 처리자) + 칸 · 값 줄(@neodb/rules dictVersionFields — 칸 이름은 변경 내역과 같은 DICT_FIELD_LABEL). 권한은 상세와 같다 — 없는 항목 · 남의 시스템 전용 코드 · 반영 기록이 없는 버전은 404 NOT_FOUND. 내려받기 감사(‘내려받기 — 사전 항목 버전’)를 남긴 뒤에만 파일을 준다(T-P3-056 · BH-dictionary-086 · F-1235).",
    "params": {
      "kind": {
        "name": "kind",
        "in": "path",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictKind"
        }
      },
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      },
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 2147483647
        },
        "description": "항목 버전(이력의 V 번호)"
      }
    },
    "ok": {
      "description": "성공",
      "headers": {
        "Content-Disposition": {
          "description": "attachment; filename*=UTF-8''{이름}_V{버전}.xlsx",
          "schema": {
            "type": "string"
          }
        }
      },
      "content": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
          "schema": {
            "type": "string",
            "format": "binary"
          }
        }
      }
    }
  }
} as const;
