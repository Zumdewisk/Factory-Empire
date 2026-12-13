import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Helper to create valid uncompressed or zlib-deflated PNG buffers
function createPNG(width, height, getPixelRGBA) {
  // 8-byte PNG signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth: 8
  ihdrData[9] = 6; // color type: 6 (RGBA)
  ihdrData[10] = 0; // compression method: 0
  ihdrData[11] = 0; // filter method: 0
  ihdrData[12] = 0; // interlace method: 0

  const ihdrChunk = makeChunk('IHDR', ihdrData);

  // Raw pixel data with scanline filter byte (0)
  const rowLength = 1 + width * 4;
  const rawData = Buffer.alloc(height * rowLength);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0; // Filter type 0 (None)
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixelRGBA(x, y, width, height);
      const pixelOffset = rowOffset + 1 + x * 4;
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const deflated = zlib.deflateSync(rawData);
  const idatChunk = makeChunk('IDAT', deflated);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// CRC32 table & function for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = data.length;
  const chunk = Buffer.alloc(12 + len);
  chunk.writeUInt32BE(len, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const typeAndData = chunk.subarray(4, 8 + len);
  const crc = crc32(typeAndData);
  chunk.writeUInt32BE(crc, 8 + len);
  return chunk;
}

// Procedural art renderer for Factory Empire
// Aesthetic: Industrial Steampunk / Dark Sci-Fi Titanium (#101419) with Brass & Gold (#F0BA3E)
function renderFactoryEmpireIcon(x, y, w, h, isMaskable = false) {
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / 512;

  // Normalized coords relative to center [-1, 1]
  const nx = (x - cx) / (w * (isMaskable ? 0.38 : 0.46));
  const ny = (y - cy) / (h * (isMaskable ? 0.38 : 0.46));
  const dist = Math.sqrt(nx * nx + ny * ny);

  // Background color: Deep industrial titanium #101419 with subtle radial gradient
  let bgR = 16, bgG = 20, bgB = 25;
  const bgGrad = Math.min(1, Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (w * 0.7));
  bgR = Math.round(20 - bgGrad * 8);
  bgG = Math.round(26 - bgGrad * 10);
  bgB = Math.round(34 - bgGrad * 12);

  if (!isMaskable) {
    // Rounded squircle container for regular icon if outside outer radius
    const squircle = Math.pow(Math.abs((x - cx) / (w * 0.47)), 4) + Math.pow(Math.abs((y - cy) / (h * 0.47)), 4);
    if (squircle > 1.0) {
      return [0, 0, 0, 0];
    }
  }

  // Start with background
  let r = bgR;
  let g = bgG;
  let b = bgB;
  let a = 255;

  // Outer industrial metallic ring (brass / bronze)
  const angle = Math.atan2(ny, nx);
  const numTeeth = 10;
  const toothWave = Math.sin(angle * numTeeth);
  const toothRadius = 0.92 + toothWave * 0.08;

  // Outer gear teeth
  if (dist <= toothRadius && dist >= 0.78) {
    const isToothTip = toothWave > 0.4;
    if (dist > 0.86 && !isToothTip) {
      // gap between teeth
    } else {
      // Golden brass gear tooth
      r = 234; g = 168; b = 40;
      // Highlighting
      if (ny < 0) {
        r = 245; g = 195; b = 75;
      }
    }
  }

  // Inner gear track (dark groove)
  if (dist < 0.78 && dist >= 0.72) {
    r = 30; g = 38; b = 48;
  }

  // Inner brass ring with rivets
  if (dist < 0.72 && dist >= 0.65) {
    r = 200; g = 140; b = 30;
    // Rivets every 36 degrees
    const rivetAngleDiff = Math.abs((angle % (Math.PI / 5)) - (Math.PI / 10));
    if (rivetAngleDiff < 0.08 && Math.abs(dist - 0.685) < 0.025) {
      r = 255; g = 230; b = 150; // golden rivet
    }
  }

  // Factory Silhouette in the center:
  // Base building: from y: -0.1 to 0.5, x: -0.55 to 0.55
  const buildingX = nx;
  const buildingY = ny;

  // Smokestacks: 3 industrial towers
  // Stack 1 (left): x: -0.35 to -0.25, top: -0.45, bottom: 0.1
  const isStack1 = buildingX >= -0.36 && buildingX <= -0.22 && buildingY >= -0.42 && buildingY <= 0.1;
  // Stack 2 (center): x: -0.07 to 0.07, top: -0.55, bottom: 0.1
  const isStack2 = buildingX >= -0.07 && buildingX <= 0.07 && buildingY >= -0.52 && buildingY <= 0.1;
  // Stack 3 (right): x: 0.22 to 0.36, top: -0.38, bottom: 0.1
  const isStack3 = buildingX >= 0.22 && buildingX <= 0.36 && buildingY >= -0.36 && buildingY <= 0.1;

  // Smokestack caps (horizontal lip)
  const isCap1 = buildingX >= -0.39 && buildingX <= -0.19 && buildingY >= -0.45 && buildingY <= -0.41;
  const isCap2 = buildingX >= -0.10 && buildingX <= 0.10 && buildingY >= -0.55 && buildingY <= -0.51;
  const isCap3 = buildingX >= 0.19 && buildingX <= 0.39 && buildingY >= -0.39 && buildingY <= -0.35;

  // Factory roofline: Sawtooth / sloped roofs
  const isRoof1 = buildingY >= (buildingX + 0.3) * 0.8 - 0.1 && buildingY <= 0.15 && buildingX >= -0.5 && buildingX <= -0.1;
  const isRoof2 = buildingY >= (buildingX - 0.1) * 0.8 - 0.1 && buildingY <= 0.15 && buildingX >= -0.1 && buildingX <= 0.3;
  // Main factory block
  const isMainBlock = buildingX >= -0.52 && buildingX <= 0.52 && buildingY >= 0.1 && buildingY <= 0.52;

  // Conveyor / Foundation platform
  const isBase = buildingX >= -0.58 && buildingX <= 0.58 && buildingY >= 0.48 && buildingY <= 0.58;

  const isFactory = isStack1 || isStack2 || isStack3 || isCap1 || isCap2 || isCap3 || isRoof1 || isRoof2 || isMainBlock || isBase;

  if (isFactory && dist < 0.65) {
    // Dark steel silhouette with metallic edge
    r = 22; g = 28; b = 38;

    // Smokestack highlight bands
    if ((isStack1 || isStack2 || isStack3) && (Math.abs(buildingY + 0.2) < 0.02 || Math.abs(buildingY + 0.0) < 0.02)) {
      r = 220; g = 160; b = 40; // Warning yellow/gold stripes on stacks
    }

    // Glowing factory windows (steampunk yellow-orange energy)
    const isWindow1 = buildingX >= -0.42 && buildingX <= -0.28 && buildingY >= 0.22 && buildingY <= 0.38;
    const isWindow2 = buildingX >= -0.18 && buildingX <= -0.04 && buildingY >= 0.22 && buildingY <= 0.38;
    const isWindow3 = buildingX >= 0.06 && buildingX <= 0.20 && buildingY >= 0.22 && buildingY <= 0.38;
    const isWindow4 = buildingX >= 0.30 && buildingX <= 0.44 && buildingY >= 0.22 && buildingY <= 0.38;

    if (isWindow1 || isWindow2 || isWindow3 || isWindow4) {
      // Glowing factory window grid
      const gridX = Math.abs((buildingX * 100) % 5);
      const gridY = Math.abs((buildingY * 100) % 5);
      if (gridX > 0.8 && gridY > 0.8) {
        r = 245; g = 186; b = 62; // Warm amber glow
      } else {
        r = 50; g = 35; b = 15; // window mullion
      }
    }

    // Foundation strip (hazard / brass chevron)
    if (isBase) {
      const chevron = Math.sin((buildingX + buildingY) * 40);
      if (chevron > 0) {
        r = 234; g = 168; b = 40;
      } else {
        r = 20; g = 20; b = 20;
      }
    }
  }

  // Steam / smoke puffs above stacks
  // Smoke 1 above stack 2
  const smokeDist1 = Math.sqrt(Math.pow(buildingX - 0.04, 2) + Math.pow(buildingY + 0.64, 2));
  const smokeDist2 = Math.sqrt(Math.pow(buildingX + 0.08, 2) + Math.pow(buildingY + 0.74, 2));
  const smokeDist3 = Math.sqrt(Math.pow(buildingX - 0.26, 2) + Math.pow(buildingY + 0.54, 2));

  if ((smokeDist1 < 0.08 || smokeDist2 < 0.09 || smokeDist3 < 0.07) && dist < 0.65) {
    r = 140; g = 160; b = 180;
    a = 210;
  }

  return [r, g, b, a];
}

// Generate SVG string for vector crispness
function generateSVG() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1A222C"/>
      <stop offset="50%" stop-color="#101419"/>
      <stop offset="100%" stop-color="#0B0E12"/>
    </linearGradient>
    <linearGradient id="brassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FCD34D"/>
      <stop offset="40%" stop-color="#F0BA3E"/>
      <stop offset="80%" stop-color="#B47818"/>
      <stop offset="100%" stop-color="#784B08"/>
    </linearGradient>
    <linearGradient id="windowGlow" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFF3C4"/>
      <stop offset="100%" stop-color="#EAA828"/>
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="8" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>
  </defs>

  <!-- Background -->
  <rect width="512" height="512" rx="100" fill="url(#bgGrad)"/>
  <rect width="504" height="504" x="4" y="4" rx="96" fill="none" stroke="#25303D" stroke-width="2"/>

  <!-- Outer Gear Ring -->
  <g id="gear" transform="translate(256, 256)">
    <!-- Gear teeth -->
    ${Array.from({ length: 12 }).map((_, i) => {
      const rot = i * 30;
      return `<rect x="-14" y="-220" width="28" height="42" rx="6" fill="url(#brassGrad)" transform="rotate(${rot})" />`;
    }).join('\n    ')}
    
    <!-- Outer Gear Body -->
    <circle r="200" fill="url(#brassGrad)" />
    <!-- Gear Inset Rim -->
    <circle r="176" fill="#141920" stroke="#0B0E12" stroke-width="4" />
    <!-- Brass inner track with rivets -->
    <circle r="162" fill="none" stroke="#B47818" stroke-width="8" stroke-dasharray="14 16" />
    <!-- Dark Hub -->
    <circle r="148" fill="#101419" stroke="#EAA828" stroke-width="3" />
  </g>

  <!-- Factory Complex Silhouette -->
  <g transform="translate(256, 256)">
    <!-- Smoke clouds -->
    <circle cx="-50" cy="-140" r="18" fill="#5A6E82" opacity="0.6"/>
    <circle cx="-35" cy="-165" r="24" fill="#6A8096" opacity="0.5"/>
    <circle cx="10" cy="-175" r="30" fill="#7893AC" opacity="0.4"/>
    <circle cx="55" cy="-145" r="20" fill="#5A6E82" opacity="0.5"/>

    <!-- Smokestack 1 (Left) -->
    <polygon points="-75,10 -80,-100 -55,-100 -60,10" fill="#1E2632" stroke="#0F1318" stroke-width="2" />
    <rect x="-83" y="-108" width="31" height="8" rx="2" fill="url(#brassGrad)" />
    <line x1="-78" y1="-60" x2="-57" y2="-60" stroke="#EAA828" stroke-width="4" />

    <!-- Smokestack 2 (Center - Tallest) -->
    <polygon points="-16,10 -18,-130 18,-130 16,10" fill="#25303F" stroke="#0F1318" stroke-width="2" />
    <rect x="-22" y="-138" width="44" height="9" rx="2" fill="url(#brassGrad)" />
    <line x1="-17" y1="-80" x2="17" y2="-80" stroke="#EAA828" stroke-width="4" />
    <line x1="-16" y1="-40" x2="16" y2="-40" stroke="#EAA828" stroke-width="4" />

    <!-- Smokestack 3 (Right) -->
    <polygon points="55,10 50,-90 75,-90 80,10" fill="#1E2632" stroke="#0F1318" stroke-width="2" />
    <rect x="47" y="-97" width="31" height="8" rx="2" fill="url(#brassGrad)" />
    <line x1="52" y1="-50" x2="73" y2="-50" stroke="#EAA828" stroke-width="4" />

    <!-- Factory Roofs (Industrial Sawtooth) -->
    <polygon points="-115,30 -75,-15 -75,30" fill="#1A222C" />
    <polygon points="-75,30 -35,-15 -35,30" fill="#222C38" />
    <polygon points="35,30 75,-15 75,30" fill="#1A222C" />
    <polygon points="75,30 115,-15 115,30" fill="#222C38" />

    <!-- Main Factory Building -->
    <rect x="-115" y="20" width="230" height="75" fill="#151A22" stroke="#25303D" stroke-width="2" />

    <!-- Glowing Amber Windows -->
    <g fill="url(#windowGlow)" filter="url(#glow)">
      <rect x="-95" y="35" width="28" height="35" rx="3" />
      <rect x="-55" y="35" width="28" height="35" rx="3" />
      <rect x="-14" y="35" width="28" height="35" rx="3" />
      <rect x="27" y="35" width="28" height="35" rx="3" />
      <rect x="68" y="35" width="28" height="35" rx="3" />
    </g>
    <!-- Window Grid Overlays -->
    <g stroke="#151A22" stroke-width="2">
      <line x1="-81" y1="35" x2="-81" y2="70" /><line x1="-95" y1="52" x2="-67" y2="52" />
      <line x1="-41" y1="35" x2="-41" y2="70" /><line x1="-55" y1="52" x2="-27" y2="52" />
      <line x1="0" y1="35" x2="0" y2="70" /><line x1="-14" y1="52" x2="14" y2="52" />
      <line x1="41" y1="35" x2="41" y2="70" /><line x1="27" y1="52" x2="55" y2="52" />
      <line x1="82" y1="35" x2="82" y2="70" /><line x1="68" y1="52" x2="96" y2="52" />
    </g>

    <!-- Foundation / Hazard Conveyor Base -->
    <rect x="-125" y="95" width="250" height="20" rx="3" fill="#0C0F13" stroke="#B47818" stroke-width="2" />
    ${Array.from({ length: 9 }).map((_, i) => {
      const xPos = -110 + i * 26;
      return `<polygon points="${xPos},113 ${xPos + 12},97 ${xPos + 20},97 ${xPos + 8},113" fill="#EAA828" />`;
    }).join('\n    ')}
  </g>
</svg>`;
}

// Generate the icons
const publicDir = path.resolve('public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

console.log('Writing public/icon.svg...');
fs.writeFileSync(path.join(publicDir, 'icon.svg'), generateSVG());

console.log('Rendering 192x192 PNG...');
const png192 = createPNG(192, 192, (x, y, w, h) => renderFactoryEmpireIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), png192);

console.log('Rendering 512x512 PNG...');
const png512 = createPNG(512, 512, (x, y, w, h) => renderFactoryEmpireIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), png512);

console.log('Rendering 512x512 Maskable PNG...');
const pngMaskable = createPNG(512, 512, (x, y, w, h) => renderFactoryEmpireIcon(x, y, w, h, true));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), pngMaskable);

console.log('Rendering 180x180 Apple Touch Icon...');
const pngApple = createPNG(180, 180, (x, y, w, h) => renderFactoryEmpireIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), pngApple);

console.log('Done generating all PWA icons!');
