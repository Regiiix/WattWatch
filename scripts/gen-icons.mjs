import sharp from "sharp";
import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const svgBuf = readFileSync(resolve(root, "public/icon.svg"));

const sizes = [
  { file: "public/icons/wattwatch-plug-192.png", size: 192 },
  { file: "public/icons/wattwatch-plug-512.png", size: 512 },
  { file: "public/icons/wattwatch-plug-maskable-512.png", size: 512 },
  { file: "public/icons/icon-192.png", size: 192 },
  { file: "public/icons/icon-512.png", size: 512 },
  { file: "public/icons/icon-maskable-512.png", size: 512 },
  { file: "public/icons/apple-touch-icon.png", size: 180 },
  { file: "public/icons/wattwatch-plug-apple-touch-icon.png", size: 180 },
  { file: "public/favicon-32x32.png", size: 32 },
  { file: "public/favicon-48x48.png", size: 48 },
  { file: "public/favicon.png", size: 192 },
];

for (const { file, size } of sizes) {
  const outPath = resolve(root, file);
  await sharp(svgBuf, { density: Math.ceil(size * 2.5) })
    .resize(size, size)
    .png()
    .toFile(outPath);
  console.log(`✓ ${file} (${size}x${size})`);
}

// Also generate favicon.ico as a 32x32 PNG embedded ICO
const ico32 = await sharp(svgBuf, { density: 150 })
  .resize(32, 32)
  .png()
  .toBuffer();
// Simple ICO wrapper (1 image, 32x32 PNG)
const icoHeader = Buffer.alloc(6 + 16);
icoHeader.writeUInt16LE(0, 0); // Reserved
icoHeader.writeUInt16LE(1, 2); // Type: ICO
icoHeader.writeUInt16LE(1, 4); // 1 image
icoHeader.writeUInt8(32, 6);   // Width
icoHeader.writeUInt8(32, 7);   // Height
icoHeader.writeUInt8(0, 8);    // Colors
icoHeader.writeUInt8(0, 9);    // Reserved
icoHeader.writeUInt16LE(1, 10); // Planes
icoHeader.writeUInt16LE(32, 12); // Bit count
icoHeader.writeUInt32LE(ico32.length, 14); // Bytes
icoHeader.writeUInt32LE(6 + 16, 18); // Offset
writeFileSync(resolve(root, "public/favicon.ico"), Buffer.concat([icoHeader, ico32]));
console.log("✓ public/favicon.ico (32x32 ICO)");

console.log("\nAll icons generated from icon.svg successfully.");
