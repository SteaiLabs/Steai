import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const iconData = readFile(join(process.cwd(), "src/assets/icons/steai-icon.svg"), "base64");

export default async function AppleIcon(): Promise<ImageResponse> {
  const src = "data:image/svg+xml;base64," + (await iconData);
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#1E1B4B" }}>
      <img src={src} alt="Steai" width={180} height={180} />
    </div>,
    size
  );
}
