import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { siteConfig } from "@/config/site.config";

export const alt = "Steai — One wallet, every AI service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const iconData = readFile(join(process.cwd(), "src/assets/icons/steai-icon.svg"), "base64");

export default async function OpenGraphImage(): Promise<ImageResponse> {
  const src = "data:image/svg+xml;base64," + (await iconData);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        color: "white",
        backgroundImage: "linear-gradient(135deg, #6D28D9, #1E1B4B)",
        fontFamily: "sans-serif"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
        <img src={src} alt="Steai" width={144} height={144} />
        <span style={{ fontSize: 104, fontWeight: 700, letterSpacing: -5 }}>{siteConfig.name}</span>
      </div>
      <div style={{ display: "flex", marginTop: 48, fontSize: 48, letterSpacing: -1 }}>
        {siteConfig.tagline}
      </div>
      <div
        style={{ display: "flex", marginTop: 40, color: "#FDE68A", fontSize: 22, letterSpacing: 4 }}
      >
        STELLAR TESTNET · USDC · x402
      </div>
    </div>,
    size
  );
}
