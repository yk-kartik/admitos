import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "AdmitOS — your university journey, in focus";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "66px 76px",
          background: "linear-gradient(135deg, #102820 0%, #17382d 54%, #214a39 100%)",
          color: "#f4faf5",
          fontFamily: "Arial, sans-serif",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 520,
            height: 520,
            right: -100,
            top: -180,
            borderRadius: 260,
            background: "radial-gradient(circle, rgba(194,237,207,0.24), rgba(194,237,207,0))",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 30, fontWeight: 700 }}>
          <div style={{ display: "flex", width: 54, height: 54, borderRadius: 15, alignItems: "center", justifyContent: "center", background: "#c2edcf", color: "#142a24", fontSize: 30, fontWeight: 800 }}>A</div>
          AdmitOS
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 920 }}>
          <div style={{ display: "flex", color: "#c2edcf", fontSize: 20, fontWeight: 700, letterSpacing: 5 }}>YOUR GLOBAL UNIVERSITY WORKSPACE</div>
          <div style={{ display: "flex", fontSize: 72, lineHeight: 1.05, letterSpacing: -3, fontWeight: 800 }}>
            Your university journey, in focus.
          </div>
          <div style={{ display: "flex", fontSize: 27, lineHeight: 1.35, color: "#d1e0d7" }}>
            Explore universities. Understand admissions. Prepare applications.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "#c2edcf", fontSize: 20 }}>
          <span>admitos.in</span>
          <span>Everything together.</span>
        </div>
      </div>
    ),
    size,
  );
}
