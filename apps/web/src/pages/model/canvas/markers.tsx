/** IE 관계선 끝 모양 — 목업 model.html 116 ~ 121줄 그대로(정확히 1 · 0 ~ 1 · 1개 이상 · 0개 이상). id는 m-one · m-one0 · m-many · m-many0 */
export function IeMarkers() {
  return (
    <svg className="cv-markers" aria-hidden="true">
      <defs>
        <marker id="m-many" viewBox="0 0 12 12" refX="12" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M12,0 L1,6 L12,12 M1,6 L12,6 M0,2 V10" fill="none" stroke="var(--fg-2)" strokeWidth="1.2" />
        </marker>
        <marker id="m-one" viewBox="0 0 12 12" refX="12" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M6,1 V11 M10,1 V11" fill="none" stroke="var(--fg-2)" strokeWidth="1.2" />
        </marker>
        <marker id="m-many0" viewBox="0 0 20 12" refX="20" refY="6" markerWidth="20" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M20,0 L9,6 L20,12 M9,6 L20,6" fill="none" stroke="var(--fg-2)" strokeWidth="1.2" />
          <circle cx="5" cy="6" r="3" fill="var(--bg)" stroke="var(--fg-2)" strokeWidth="1.2" />
        </marker>
        <marker id="m-one0" viewBox="0 0 20 12" refX="20" refY="6" markerWidth="20" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M14,1 V11" fill="none" stroke="var(--fg-2)" strokeWidth="1.2" />
          <circle cx="7" cy="6" r="3" fill="var(--bg)" stroke="var(--fg-2)" strokeWidth="1.2" />
        </marker>
      </defs>
    </svg>
  );
}
