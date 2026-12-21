import { accessSync, constants } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { FONT_FAMILY } from "./image";
import { NoticeError } from "./model";

/** 隨函式部署的字型（SIL OFL，見 assets/fonts/OFL.txt）。lib/duty-notify → functions/assets/fonts。 */
export const FONT_DIR = join(__dirname, "..", "..", "assets", "fonts");
export const FONT_FILES = ["NotoSansTC-Regular.otf", "NotoSansTC-Bold.otf"];
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/**
 * SVG → PNG。`loadSystemFonts: false` 時字型路徑錯誤只會畫出缺字而不報錯，
 * 因此先確認字型檔存在且可讀，否則拋 RENDER_FAILED，不輸出缺字圖片。
 */
export function rasterize(svg: string, fontDir = FONT_DIR): Buffer {
  const fontFiles = FONT_FILES.map(file => join(fontDir, file));
  let png: Buffer;
  try {
    for (const file of fontFiles) accessSync(file, constants.R_OK);
    png = new Resvg(svg, {
      font: { fontFiles, loadSystemFonts: false, defaultFontFamily: FONT_FAMILY },
      background: "#ffffff",
    }).render().asPng();
  } catch {
    throw new NoticeError("RENDER_FAILED");
  }
  if (png.length > PHOTO_MAX_BYTES) throw new NoticeError("LAYOUT_LIMIT");
  return png;
}
