// SVG files are compiled to React components by @svgr/webpack (see next.config.ts).
declare module "*.svg" {
  import type { FC, SVGProps } from "react";

  const SvgComponent: FC<SVGProps<SVGSVGElement>>;
  export default SvgComponent;
}
