const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
const SIZE = 1024;

// Precompute CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

const crc32 = (buffer) => {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

const makeChunk = (type, data) => {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
};

const encodePngRgba = (width, height, rgbaBuffer) => {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const rawScanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0; // Filter type None
    rgbaBuffer.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
};

const mixChannel = (dst, src, alpha) => Math.round(dst * (1 - alpha) + src * alpha);

const blendPixel = (buf, idx, r, g, b, a) => {
  if (a <= 0) return;
  const alpha = Math.min(1, Math.max(0, a));
  if (buf[idx + 3] === 0) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = Math.round(alpha * 255);
    return;
  }
  buf[idx] = mixChannel(buf[idx], r, alpha);
  buf[idx + 1] = mixChannel(buf[idx + 1], g, alpha);
  buf[idx + 2] = mixChannel(buf[idx + 2], b, alpha);
  buf[idx + 3] = Math.min(255, Math.round(buf[idx + 3] + (255 - buf[idx + 3]) * alpha));
};

// Signed-distance approximation for our Group Saver Vault Shield
const isInsideShield = (nx, ny) => {
  // Normalized coordinates around center (0, 0), shield spans roughly [-0.62, 0.62]
  if (ny < -0.68 || ny > 0.72) return -1;
  const halfWidth =
    ny < -0.05
      ? 0.56
      : 0.56 * Math.max(0, 1 - Math.pow((ny + 0.05) / 0.77, 1.55));
  return Math.max(Math.abs(nx) - halfWidth, ny < -0.64 ? -0.64 - ny : -1);
};

const renderIconBuffer = ({ opaqueBackground, scale = 1 }) => {
  const buf = Buffer.alloc(SIZE * SIZE * 4);
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const unit = (SIZE / 2) * scale;

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const idx = (y * SIZE + x) * 4;

      if (opaqueBackground) {
        // Deep Slate #0F172A -> Subtle Emerald tint gradient
        const grad = (x + y) / (SIZE * 2);
        buf[idx] = Math.round(15 * (1 - grad) + 6 * grad);
        buf[idx + 1] = Math.round(23 * (1 - grad) + 46 * grad);
        buf[idx + 2] = Math.round(42 * (1 - grad) + 43 * grad);
        buf[idx + 3] = 255;
      } else {
        buf[idx + 3] = 0;
      }

      const nx = (x - cx) / unit;
      const ny = (y - cy) / unit;

      // 1. Shield Body & Border
      const shieldDist = isInsideShield(nx, ny);
      if (shieldDist <= 0.02) {
        if (shieldDist > -0.045) {
          // Emerald-Gold Border
          const t = (nx + 0.6) / 1.2;
          const br = Math.round(52 * (1 - t) + 245 * t);
          const bg = Math.round(211 * (1 - t) + 158 * t);
          const bb = Math.round(153 * (1 - t) + 11 * t);
          blendPixel(buf, idx, br, bg, bb, 1);
        } else {
          // Shield Interior Emerald Gradient (#064E3B -> #059669)
          const t = (ny + 0.68) / 1.4;
          const sr = Math.round(6 * (1 - t) + 5 * t);
          const sg = Math.round(78 * (1 - t) + 150 * t);
          const sb = Math.round(59 * (1 - t) + 105 * t);
          blendPixel(buf, idx, sr, sg, sb, 1);
        }
      }

      // 2. Inner Vault Ring
      const ringDist = Math.abs(Math.hypot(nx, ny + 0.02) - 0.38);
      if (ringDist < 0.016) {
        blendPixel(buf, idx, 52, 211, 153, 0.45);
      }

      // 3. Unity Member Nodes (Left & Right)
      const leftHead = Math.hypot(nx + 0.22, ny + 0.16);
      const rightHead = Math.hypot(nx - 0.22, ny + 0.16);
      if (leftHead < 0.065 || rightHead < 0.065) {
        blendPixel(buf, idx, 52, 211, 153, 1);
      }

      // 4. Stacked Gold Coins Base
      if (Math.abs(nx) < 0.19 && ny > 0.16 && ny < 0.24) {
        blendPixel(buf, idx, 180, 83, 9, 1);
      }
      if (Math.abs(nx) < 0.19 && ny > 0.06 && ny < 0.14) {
        blendPixel(buf, idx, 217, 119, 6, 1);
      }

      // 5. Central Gold Coin (#F59E0B -> #FCD34D)
      const coinDist = Math.hypot(nx, ny + 0.08);
      if (coinDist < 0.175) {
        if (coinDist > 0.155) {
          blendPixel(buf, idx, 254, 243, 199, 1);
        } else {
          const ct = (nx + 0.17) / 0.34;
          blendPixel(
            buf,
            idx,
            Math.round(252 * (1 - ct) + 217 * ct),
            Math.round(211 * (1 - ct) + 119 * ct),
            Math.round(77 * (1 - ct) + 6 * ct),
            1
          );
        }
      }

      // 6. Core Vertical & Horizontal Emblem Cutout inside Coin
      const inVert = Math.abs(nx) < 0.022 && ny > -0.17 && ny < 0.01;
      const inHoriz = Math.abs(nx) < 0.075 && Math.abs(ny + 0.13) < 0.02;
      if (inVert || inHoriz) {
        blendPixel(buf, idx, 15, 23, 42, 1);
      }
    }
  }

  return encodePngRgba(SIZE, SIZE, buf);
};

const run = () => {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });

  const iconPng = renderIconBuffer({ opaqueBackground: true, scale: 0.84 });
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), iconPng);

  const adaptivePng = renderIconBuffer({ opaqueBackground: false, scale: 0.66 });
  fs.writeFileSync(path.join(ASSETS_DIR, 'adaptive-icon.png'), adaptivePng);

  const splashPng = renderIconBuffer({ opaqueBackground: false, scale: 0.72 });
  fs.writeFileSync(path.join(ASSETS_DIR, 'splash-icon.png'), splashPng);

  console.log('Generated 1024x1024 PNG assets in /mobile/assets/:');
  console.log('- icon.png');
  console.log('- adaptive-icon.png');
  console.log('- splash-icon.png');
};

run();
