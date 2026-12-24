import { ImageResponse } from "next/og";

export const alt = "OpsLens: did a release just break something? A chart line jumps right after a release marker.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The preview shown when the demo link is pasted into LinkedIn, Slack or an email. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#ffffff", color: "#1a1a1a" }}>
        <div style={{ display: "flex", fontSize: 32, color: "#0b6b66" }}>OpsLens</div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.1, letterSpacing: -2 }}>Did a release just break something?</div>
        <svg width="1056" height="210" viewBox="0 0 1056 210" fill="none">
          <rect x="452" y="0" width="300" height="208" fill="#fcebec" />
          <path d="M380 0V208" stroke="#8a4b0c" strokeWidth="4" strokeDasharray="12 9" />
          <path d="M0 188L60 184L120 190L180 185L240 189L300 184L360 188L450 186L470 40L520 28L580 44L640 30L700 42L740 34L760 186L820 189L880 184L940 188L1000 185L1056 188" stroke="#0b6b66" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    size,
  );
}
