// Pipeline icona riproducibile: SVG -> PNG 1024×1024 con sharp.
// Uso: npm run make-icon && npm run tauri icon assets/icon/app-icon.png
import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import sharp from "sharp";

const source = resolve("assets/icon/app-icon.svg");
const target = resolve("assets/icon/app-icon.png");
const size = 1024;

await mkdir(dirname(target), { recursive: true });

const svg = await readFile(source);
const info = await sharp(svg, { density: 384 })
  .resize(size, size, { fit: "cover" })
  .png({ compressionLevel: 9 })
  .toFile(target);

console.log(`icona generata: ${target} (${info.width}×${info.height}, ${info.size} byte)`);
