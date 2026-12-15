import { deflateSync } from 'zlib'
import { writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SIZE = 512
const pixels = new Uint8Array(SIZE * SIZE * 4)

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function blend(idx, r, g, b, a) {
  const alpha = clamp(a, 0, 1)
  if (alpha <= 0) return
  const dstA = pixels[idx + 3] / 255
  const outA = alpha + dstA * (1 - alpha)
  if (outA <= 0) return
  pixels[idx] = Math.round((r * alpha + pixels[idx] * dstA * (1 - alpha)) / outA)
  pixels[idx + 1] = Math.round((g * alpha + pixels[idx + 1] * dstA * (1 - alpha)) / outA)
  pixels[idx + 2] = Math.round((b * alpha + pixels[idx + 2] * dstA * (1 - alpha)) / outA)
  pixels[idx + 3] = Math.round(outA * 255)
}

function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r
  const qy = Math.abs(py - cy) - hh + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax
  const pay = py - ay
  const bax = bx - ax
  const bay = by - ay
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1)
  return Math.hypot(pax - bax * h, pay - bay * h)
}

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const idx = (y * SIZE + x) * 4

    // 1. Rounded square blue gradient background
    const dBg = sdRoundedBox(x, y, 256, 256, 232, 232, 106)
    if (dBg < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dBg)
      const t = clamp((x + y) / (SIZE * 2), 0, 1)
      const r = 59 * (1 - t) + 29 * t
      const g = 130 * (1 - t) + 78 * t
      const b = 246 * (1 - t) + 216 * t
      blend(idx, r, g, b, cov)
    }

    // 2. White note card
    const dCard = sdRoundedBox(x, y, 256, 266, 162, 150, 42)
    if (dCard < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dCard)
      const t = clamp((y - 116) / 300, 0, 1)
      blend(idx, 255 - 12 * t, 255 - 7 * t, 255, cov)
    }

    // 3. Mind map branch lines inside note card
    const b1 = sdSegment(x, y, 166, 256, 252, 198) - 7
    const b2 = sdSegment(x, y, 166, 256, 252, 262) - 7
    const b3 = sdSegment(x, y, 166, 256, 252, 326) - 7
    const dLines = Math.min(b1, b2, b3)
    if (dLines < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dLines)
      blend(idx, 59, 130, 246, cov)
    }

    // 4. Root node dot on left
    const dRoot = sdCircle(x, y, 160, 256, 24)
    if (dRoot < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dRoot)
      blend(idx, 29, 78, 216, cov)
    }

    // 5. Three right-side branch pills
    const pills = [
      { cx: 310, cy: 198, hw: 62, hh: 15, col: [37, 99, 235] },
      { cx: 300, cy: 262, hw: 52, hh: 15, col: [59, 130, 246] },
      { cx: 290, cy: 326, hw: 42, hh: 15, col: [147, 197, 253] }
    ]
    for (const p of pills) {
      const d = sdRoundedBox(x, y, p.cx, p.cy, p.hw, p.hh, 14)
      if (d < 1.5) {
        const cov = 1 - smoothstep(-0.75, 0.75, d)
        blend(idx, p.col[0], p.col[1], p.col[2], cov)
      }
    }

    // 6. Top golden pin head with white ring
    const dPinRing = sdCircle(x, y, 256, 114, 38)
    if (dPinRing < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dPinRing)
      blend(idx, 255, 255, 255, cov)
    }
    const dPin = sdCircle(x, y, 256, 114, 26)
    if (dPin < 1.5) {
      const cov = 1 - smoothstep(-0.75, 0.75, dPin)
      blend(idx, 245, 158, 11, cov)
    }
  }
}

// Encode RGBA buffer as PNG
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
ihdr[10] = 0
ihdr[11] = 0
ihdr[12] = 0

const rawRows = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let y = 0; y < SIZE; y++) {
  const rowOffset = y * (SIZE * 4 + 1)
  rawRows[rowOffset] = 0 // filter type None
  pixels.subarray(y * SIZE * 4, (y + 1) * SIZE * 4).forEach((val, i) => {
    rawRows[rowOffset + 1 + i] = val
  })
}

const idat = deflateSync(rawRows, { level: 9 })
const png = Buffer.concat([
  signature,
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0))
])

const outPath = resolve(__dirname, '../build/icon.png')
writeFileSync(outPath, png)
console.log(`Generated ${outPath} (${png.length} bytes)`)
