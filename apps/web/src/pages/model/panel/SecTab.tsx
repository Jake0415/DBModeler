// 엔터티 패널 ‘보안’ 탭(BH-model-246 · 목업 secRows 1191 ~ 1196) — 속성마다 개인정보 · 암호화 · 출처.
// 보안 칸(개인정보 등급 · 암호화)은 아직 model-doc 속성에 없다 — 모든 행이 ‘—’ · ‘없음’이고, 칸이 생기면 여기서 읽는다(G6F08 보고).
import type { EntitySnap } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';

export function SecTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const head = ctx.layout === 'L' ? '속성' : ctx.layout === 'A' ? '속성 · 컬럼' : '컬럼';
  return (
    <div>
      <div className="caption muted u-mb-8">도메인의 보안 속성을 상속합니다. 직접 바꾸면 사유가 남고 확정 결재에서 DA가 확인합니다.</div>
      <table className="tbl">
        <thead>
          <tr>
            <th>{head}</th>
            <th>개인정보</th>
            <th>암호화</th>
            <th>출처</th>
          </tr>
        </thead>
        <tbody>
          {e.attrs.map((a) => (
            <tr key={a.id}>
              <td>
                {ctx.layout === 'L' ? a.name : ctx.layout === 'A' ? (
                  <>
                    {a.name} <span className="mono faint">{a.phys}</span>
                  </>
                ) : (
                  a.phys
                )}
              </td>
              <td>
                <span className="faint">—</span>
              </td>
              <td>
                <span className="faint">없음</span>
              </td>
              <td className="caption" />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
