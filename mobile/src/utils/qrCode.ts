import { Platform, Share } from 'react-native';
import { CafeTable } from '../types';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface QrMatrix {
  size: number;
  modules: Uint8Array;
}

export interface QrPngOptions {
  scale?: number;
  margin?: number;
  darkRgb?: [number, number, number];
  lightRgb?: [number, number, number];
  ecLevel?: QrErrorCorrectionLevel;
}

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

for (let i = 0, val = 1; i < 255; i++) {
  GF_EXP[i] = val;
  GF_LOG[val] = i;
  val <<= 1;
  if (val & 256) {
    val ^= 285;
  }
}
for (let i = 255; i < 512; i++) {
  GF_EXP[i] = GF_EXP[i - 255];
}

const gfMul = (a: number, b: number) => (a > 0 && b > 0 ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const gfPow = (a: number, b: number) => GF_EXP[(b * GF_LOG[a]) % 255];

function generateRsPolynomial(degree: number): Uint8Array {
  const tmp = new Uint8Array(degree + 2);
  const poly = new Uint8Array(degree + 1);
  poly[0] = 1;
  for (let i = 0; i < degree; i++) {
    const factor = gfPow(2, i);
    tmp.fill(0, 0, i + 2);
    for (let j = 0; j < i + 1; j++) {
      tmp[j] ^= poly[j];
      tmp[j + 1] ^= gfMul(poly[j], factor);
    }
    for (let j = 0; j < i + 2; j++) {
      poly[j] = tmp[j];
    }
  }
  return poly;
}

function encodeReedSolomon(data: Uint8Array, ecCount: number): Uint8Array {
  const generator = generateRsPolynomial(ecCount);
  const buffer = new Uint8Array(data.byteLength + generator.byteLength - 1);
  buffer.set(data);
  for (let i = 0; i < data.byteLength; i++) {
    const coef = buffer[i];
    if (coef) {
      for (let j = 1; j < generator.byteLength; j++) {
        buffer[i + j] ^= gfMul(generator[j], coef);
      }
    }
  }
  return buffer.subarray(data.byteLength);
}

const TOTAL_CODEWORDS = [
  0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901, 991,
  1085, 1156, 1258, 1364, 1474, 1588, 1706, 1828, 1921, 2051, 2185, 2323, 2465, 2611, 2761, 2876,
  3034, 3196, 3362, 3532, 3706,
];

// [M, L, H, Q]
const EC_CODEWORDS = [
  [0, 0, 0, 0],
  [10, 7, 17, 13],
  [16, 10, 28, 22],
  [26, 15, 44, 36],
  [36, 20, 64, 52],
  [48, 26, 88, 72],
  [64, 36, 112, 96],
  [72, 40, 130, 108],
  [88, 48, 156, 132],
  [110, 60, 192, 160],
  [130, 72, 224, 192],
  [150, 80, 264, 224],
  [176, 96, 308, 260],
  [198, 104, 352, 288],
  [216, 120, 384, 320],
  [240, 132, 432, 360],
  [280, 144, 480, 408],
  [308, 168, 532, 448],
  [338, 180, 588, 504],
  [364, 196, 650, 546],
  [416, 224, 700, 600],
  [442, 224, 750, 644],
  [476, 252, 816, 690],
  [504, 270, 900, 750],
  [560, 300, 960, 810],
  [588, 312, 1050, 870],
  [644, 336, 1110, 952],
  [700, 360, 1200, 1020],
  [728, 390, 1260, 1050],
  [784, 420, 1350, 1140],
  [812, 450, 1440, 1200],
  [868, 480, 1530, 1290],
  [924, 510, 1620, 1350],
  [980, 540, 1710, 1440],
  [1036, 570, 1800, 1530],
  [1064, 570, 1890, 1590],
  [1120, 600, 1980, 1680],
  [1204, 630, 2100, 1770],
  [1260, 660, 2220, 1860],
  [1316, 720, 2310, 1950],
  [1372, 750, 2430, 2040],
];

// [M, L, H, Q]
const EC_BLOCKS = [
  [0, 0, 0, 0],
  [1, 1, 1, 1],
  [1, 1, 1, 1],
  [1, 1, 2, 2],
  [2, 1, 4, 2],
  [2, 1, 4, 4],
  [4, 2, 4, 4],
  [4, 2, 5, 6],
  [4, 2, 6, 6],
  [5, 2, 8, 8],
  [5, 4, 8, 8],
  [5, 4, 11, 8],
  [8, 4, 11, 10],
  [9, 4, 16, 12],
  [9, 4, 16, 16],
  [10, 6, 18, 12],
  [10, 6, 16, 17],
  [11, 6, 19, 16],
  [13, 6, 21, 18],
  [14, 7, 25, 21],
  [16, 8, 25, 20],
  [17, 8, 25, 23],
  [17, 9, 34, 23],
  [18, 9, 30, 25],
  [20, 10, 32, 27],
  [21, 12, 35, 29],
  [23, 12, 37, 34],
  [25, 12, 40, 34],
  [26, 13, 42, 35],
  [28, 14, 45, 38],
  [29, 15, 48, 40],
  [31, 16, 51, 43],
  [33, 17, 54, 45],
  [35, 18, 57, 48],
  [37, 19, 60, 51],
  [38, 19, 63, 53],
  [40, 20, 66, 56],
  [43, 21, 70, 59],
  [45, 22, 74, 62],
  [47, 24, 77, 65],
  [49, 25, 81, 68],
];

const VERSION_SIZES = [
  0, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85, 89, 93, 97, 101, 105, 109,
  113, 117, 121, 125, 129, 133, 137, 141, 145, 149, 153, 157, 161, 165, 169, 173, 177,
];

const ALIGNMENT_CENTERS: number[][] = [
  [],
  [],
  [4, 16],
  [4, 20],
  [4, 24],
  [4, 28],
  [4, 32],
  [4, 20, 36],
  [4, 22, 40],
  [4, 24, 44],
  [4, 26, 48],
  [4, 28, 52],
  [4, 30, 56],
  [4, 32, 60],
  [4, 24, 44, 64],
  [4, 24, 46, 68],
  [4, 24, 48, 72],
  [4, 28, 52, 76],
  [4, 28, 54, 80],
  [4, 28, 56, 84],
  [4, 32, 60, 88],
  [4, 26, 48, 70, 92],
  [4, 24, 48, 72, 96],
  [4, 28, 52, 76, 100],
  [4, 26, 52, 78, 104],
  [4, 30, 56, 82, 108],
  [4, 28, 56, 84, 112],
  [4, 32, 60, 88, 116],
  [4, 24, 48, 72, 96, 120],
  [4, 28, 52, 76, 100, 124],
  [4, 24, 50, 76, 102, 128],
  [4, 28, 54, 80, 106, 132],
  [4, 32, 58, 84, 110, 136],
  [4, 28, 56, 84, 112, 140],
  [4, 32, 60, 88, 116, 144],
  [4, 28, 52, 76, 100, 124, 148],
  [4, 22, 48, 74, 100, 126, 152],
  [4, 26, 52, 78, 104, 130, 156],
  [4, 30, 56, 82, 108, 134, 160],
  [4, 24, 52, 80, 108, 136, 164],
  [4, 28, 56, 84, 112, 140, 168],
];

const EC_LEVEL_MAP: Record<QrErrorCorrectionLevel, number> = {
  M: 0,
  L: 1,
  H: 2,
  Q: 3,
};

function encodeUtf8Bytes(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function getBestVersion(bytes: Uint8Array, ecIndex: number): number {
  for (let version = 1; version <= 40; version++) {
    let capacity = TOTAL_CODEWORDS[version] - EC_CODEWORDS[version][ecIndex];
    capacity -= version > 9 ? 3 : 2;
    if (capacity >= bytes.byteLength) {
      return version;
    }
  }
  throw new RangeError('QR verisi maksimum kapasiteyi aşıyor.');
}

function makeSegments(bytes: Uint8Array, version: number, ecIndex: number): Uint8Array {
  const dataLen = TOTAL_CODEWORDS[version] - EC_CODEWORDS[version][ecIndex];
  const segments = new Uint8Array(dataLen);
  let carry = 0;
  let pos = 0;

  if (version > 9) {
    const len = bytes.byteLength & 65535;
    segments[0] = 64 | ((len >>> 12) & 15);
    segments[1] = (len >>> 4) & 255;
    carry = (len & 15) << 4;
    pos = 2;
  } else {
    const len = bytes.byteLength & 255;
    segments[0] = 64 | ((len >>> 4) & 15);
    carry = (len & 15) << 4;
    pos = 1;
  }

  let i = 0;
  while (i + 1 < bytes.byteLength) {
    const pair = (bytes[i++] << 8) | bytes[i++];
    segments[pos++] = carry | (pair >>> 12);
    segments[pos++] = (pair >>> 4) & 255;
    carry = (pair << 4) & 240;
  }
  if (i < bytes.byteLength) {
    segments[pos++] = carry | (bytes[i] >>> 4);
    carry = (bytes[i] << 4) & 240;
  }
  segments[pos++] = carry;

  for (let padIdx = 0; pos < dataLen; padIdx++) {
    segments[pos++] = padIdx & 1 ? 17 : 236;
  }
  return segments;
}

function encodeDataCodewords(segments: Uint8Array, version: number, ecIndex: number): Uint8Array {
  const totalLen = segments.byteLength + EC_CODEWORDS[version][ecIndex];
  const blockCount = EC_BLOCKS[version][ecIndex];
  const shortBlocks = blockCount - (totalLen % blockCount);
  const shortDataLen = (segments.byteLength / blockCount) | 0;
  const ecPerBlock = ((totalLen / blockCount) | 0) - shortDataLen;
  const dataTotal = segments.byteLength;
  const out = new Uint8Array(totalLen);

  for (let b = 0, offset = 0; b < blockCount; b++) {
    const blockLen = b < shortBlocks ? shortDataLen : shortDataLen + 1;
    const ecBytes = encodeReedSolomon(segments.subarray(offset, offset + blockLen), ecPerBlock);
    for (let i = 0; i < blockLen; i++) {
      out[i < shortDataLen ? i * blockCount + b : shortDataLen * blockCount + (b - shortBlocks)] =
        segments[offset + i];
    }
    for (let i = 0; i < ecPerBlock; i++) {
      out[dataTotal + i * blockCount + b] = ecBytes[i];
    }
    offset += blockLen;
  }
  return out;
}

function setSquare(buf: Uint8Array, size: number, row: number, col: number, dim: number) {
  const end = (row + dim) * size;
  for (let y = row * size; y < end; y += size) {
    buf.fill(1, y + col, y + col + dim);
  }
}

function setPattern(buf: Uint8Array, size: number, row: number, col: number, dim: number) {
  const base = row * size + col;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      const dx = c < dim - 1 - c ? c : dim - 1 - c;
      const dy = r < dim - 1 - r ? r : dim - 1 - r;
      buf[base + r * size + c] = (dx < dy ? dx : dy) !== 1 ? 1 : 0;
    }
  }
}

function writeFinderPatterns(matrix: Uint8Array, reserved: Uint8Array, size: number) {
  const edge = size - 7;
  setPattern(matrix, size, 0, 0, 7);
  setPattern(matrix, size, edge, 0, 7);
  setPattern(matrix, size, 0, edge, 7);
  setSquare(reserved, size, 0, 0, 8);
  setSquare(reserved, size, edge - 1, 0, 8);
  setSquare(reserved, size, 0, edge - 1, 8);
}

function writeAlignmentPatterns(
  matrix: Uint8Array,
  reserved: Uint8Array,
  size: number,
  version: number
) {
  const coords = ALIGNMENT_CENTERS[version];
  for (let i = 0; i < coords.length; i++) {
    const r = coords[i];
    for (let j = 0; j < coords.length; j++) {
      if ((i || j % (coords.length - 1)) && (j || i % (coords.length - 1))) {
        const c = coords[j];
        setPattern(matrix, size, r, c, 5);
        setSquare(reserved, size, r, c, 5);
      }
    }
  }
}

function writeTimingPatterns(matrix: Uint8Array, reserved: Uint8Array, size: number) {
  const limit = size - 7;
  for (let i = 8; i < limit; i++) {
    const vIdx = i * size + 6;
    if (!reserved[vIdx]) {
      reserved[vIdx] = 1;
      matrix[vIdx] = (i + 1) % 2;
    }
    const hIdx = 6 * size + i;
    if (!reserved[hIdx]) {
      reserved[hIdx] = 1;
      matrix[hIdx] = (i + 1) % 2;
    }
  }
}

function reserveFormatInfo(reserved: Uint8Array, size: number) {
  const tail = size - 8;
  reserved[8 * size + 8] = 1;
  for (let i = 0; i < 8; i++) {
    reserved[i * size + 8] = 1;
    reserved[8 * size + i] = 1;
    reserved[(tail + i) * size + 8] = 1;
    reserved[8 * size + tail + i] = 1;
  }
}

function reserveVersionInfo(reserved: Uint8Array, size: number, version: number) {
  if (version >= 7) {
    const start = size - 11;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        reserved[(start + j) * size + i] = 1;
        reserved[i * size + start + j] = 1;
      }
    }
  }
}

function writeDataBits(
  matrix: Uint8Array,
  reserved: Uint8Array,
  size: number,
  codewords: Uint8Array
) {
  let byteIdx = 0;
  let col = size - 1;
  let dir = -1;
  let bitIdx = 7;

  while (byteIdx < codewords.byteLength) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      for (let offset = 0; offset < 2; offset++) {
        const x = col - offset;
        const y = dir === -1 ? size - step - 1 : step;
        if (reserved[y * size + x]) continue;
        matrix[y * size + x] = (codewords[byteIdx] >>> bitIdx) & 1;
        if (bitIdx-- === 0) {
          bitIdx = 7;
          if (++byteIdx >= codewords.byteLength) return;
        }
      }
    }
    dir = -dir;
    col -= 2;
  }
}

function xorMask(matrix: Uint8Array, reserved: Uint8Array, size: number, mask: number) {
  for (let y = 0; y < size; y++) {
    const rowBase = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowBase + x;
      if (reserved[idx]) continue;
      let flip = false;
      switch (mask) {
        case 0:
          flip = ((y + x) & 1) === 0;
          break;
        case 1:
          flip = (y & 1) === 0;
          break;
        case 2:
          flip = x % 3 === 0;
          break;
        case 3:
          flip = (y + x) % 3 === 0;
          break;
        case 4:
          flip = ((((y / 2) | 0) + ((x / 3) | 0)) & 1) === 0;
          break;
        case 5: {
          const p = y * x;
          flip = (p & 1) + (p % 3) === 0;
          break;
        }
        case 6: {
          const p = y * x;
          flip = (((p & 1) + (p % 3)) & 1) === 0;
          break;
        }
        case 7:
          flip = (((y * x) % 3 + ((y + x) & 1)) & 1) === 0;
          break;
        default:
          break;
      }
      if (flip) matrix[idx] ^= 1;
    }
  }
}

function computePenalty(matrix: Uint8Array, size: number): number {
  let penalty = 0;
  let darkCount = 0;

  for (let i = 0; i < size; i++) {
    let runH = 1;
    let runV = 1;
    let patH = 0;
    let patV = 0;

    for (let j = 0; j < size; j++) {
      const hIdx = i * size + j;
      const vIdx = j * size + i;
      darkCount += matrix[hIdx];

      if (j > 0) {
        if (matrix[hIdx - 1] === matrix[hIdx]) {
          runH++;
        } else {
          if (runH >= 5) penalty += runH - 5 + 3;
          runH = 1;
        }
        if (matrix[vIdx - size] === matrix[vIdx]) {
          runV++;
        } else {
          if (runV >= 5) penalty += runV - 5 + 3;
          runV = 1;
        }
      }

      if (
        i < size - 1 &&
        j < size - 1 &&
        matrix[hIdx] === matrix[hIdx + 1] &&
        matrix[hIdx] === matrix[hIdx + size] &&
        matrix[hIdx] === matrix[hIdx + size + 1]
      ) {
        penalty += 3;
      }

      patH = ((patH << 1) & 2047) | matrix[hIdx];
      patV = ((patV << 1) & 2047) | matrix[vIdx];
      if (j >= 10) {
        if (patH === 1488 || patH === 93) penalty += 40;
        if (patV === 1488 || patV === 93) penalty += 40;
      }
    }

    if (runH >= 5) penalty += runH - 5 + 3;
    if (runV >= 5) penalty += runV - 5 + 3;
  }

  const deviation = Math.abs(darkCount / matrix.byteLength - 0.5) * 100;
  penalty += Math.floor(deviation / 5) * 10;
  return penalty;
}

function applyBestMask(matrix: Uint8Array, reserved: Uint8Array, size: number): number {
  let bestScore = 0;
  let bestMask = 0;
  const trial = new Uint8Array(matrix.byteLength);

  for (let mask = 0; mask <= 7; mask++) {
    trial.set(matrix);
    xorMask(trial, reserved, size, mask);
    const score = computePenalty(trial, size);
    if (mask === 0 || score < bestScore) {
      bestScore = score;
      bestMask = mask;
    }
  }
  xorMask(matrix, reserved, size, bestMask);
  return bestMask;
}

function encodeFormatInfo(ecIndex: number, mask: number): number {
  const raw = ((ecIndex << 3) | mask) << 10;
  let rem = raw;
  for (let i = 0; i < 5; i++) {
    if (rem & (1 << (14 - i))) {
      rem ^= 1335 << (4 - i);
    }
  }
  return 21522 ^ (rem | raw);
}

function writeFormatInfo(matrix: Uint8Array, size: number, ecIndex: number, mask: number) {
  const bits = encodeFormatInfo(ecIndex, mask);
  let shift = 14;
  for (let i = 0; i < 6; i++) matrix[8 * size + i] = (bits >> shift--) & 1;
  matrix[8 * size + 7] = (bits >> shift--) & 1;
  matrix[8 * size + 8] = (bits >> shift--) & 1;
  matrix[7 * size + 8] = (bits >> shift--) & 1;
  for (let i = 0; i < 6; i++) matrix[(5 - i) * size + 8] = (bits >> shift--) & 1;

  shift = 14;
  for (let i = 0; i < 7; i++) matrix[(size - 1 - i) * size + 8] = (bits >> shift--) & 1;
  matrix[(size - 8) * size + 8] = 1;
  for (let i = 0; i < 8; i++) matrix[8 * size + size - 8 + i] = (bits >> shift--) & 1;
}

function encodeVersionInfo(version: number): number {
  const raw = version << 12;
  let rem = raw;
  for (let i = 0; i < 6; i++) {
    if (rem & (1 << (17 - i))) {
      rem ^= 7973 << (5 - i);
    }
  }
  return rem | raw;
}

function writeVersionInfo(matrix: Uint8Array, size: number, version: number) {
  if (version >= 7) {
    const bits = encodeVersionInfo(version);
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        const bit = (bits >>> (3 * i + j)) & 1;
        matrix[(size - 11 + j) * size + i] = bit;
        matrix[i * size + size - 11 + j] = bit;
      }
    }
  }
}

export function encodeQrMatrix(
  content: string,
  ecLevel: QrErrorCorrectionLevel = 'M'
): QrMatrix {
  const bytes = encodeUtf8Bytes(String(content || ''));
  const ecIndex = EC_LEVEL_MAP[ecLevel] ?? 0;
  const version = getBestVersion(bytes, ecIndex);
  const segments = makeSegments(bytes, version, ecIndex);
  const codewords = encodeDataCodewords(segments, version, ecIndex);
  const size = VERSION_SIZES[version];
  const modules = new Uint8Array(size * size);
  const reserved = new Uint8Array(size * size);

  writeFinderPatterns(modules, reserved, size);
  writeAlignmentPatterns(modules, reserved, size, version);
  writeTimingPatterns(modules, reserved, size);
  reserveFormatInfo(reserved, size);
  reserveVersionInfo(reserved, size, version);
  writeDataBits(modules, reserved, size, codewords);
  const mask = applyBestMask(modules, reserved, size);
  writeFormatInfo(modules, size, ecIndex, mask);
  writeVersionInfo(modules, size, version);

  return { size, modules };
}

// ============================================================================
// İndeksli 2-renkli PNG kodlayıcı (Hermes ve Web uyumlu, sıfır bağımlılık)
// ============================================================================

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < bytes.length; i++) {
    s1 = (s1 + bytes[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function writeUint32BE(target: Uint8Array, offset: number, value: number) {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeUint32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeUint32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStore(raw: Uint8Array): Uint8Array {
  const maxBlock = 32768;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + blockCount * 5 + raw.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;

  let srcPos = 0;
  let dstPos = 2;

  for (let i = 0; i < blockCount; i++) {
    const len = Math.min(maxBlock, raw.length - srcPos);
    const isFinal = i === blockCount - 1 ? 1 : 0;
    const nlen = ~len & 0xffff;

    out[dstPos++] = isFinal;
    out[dstPos++] = len & 0xff;
    out[dstPos++] = (len >>> 8) & 0xff;
    out[dstPos++] = nlen & 0xff;
    out[dstPos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(srcPos, srcPos + len), dstPos);
    srcPos += len;
    dstPos += len;
  }

  writeUint32BE(out, dstPos, adler32(raw));
  return out;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    parts.push(
      BASE64_CHARS[(triple >>> 18) & 63],
      BASE64_CHARS[(triple >>> 12) & 63],
      i + 1 < len ? BASE64_CHARS[(triple >>> 6) & 63] : '=',
      i + 2 < len ? BASE64_CHARS[triple & 63] : '='
    );
  }
  return parts.join('');
}

const PNG_CACHE = new Map<string, string>();
const PNG_CACHE_LIMIT = 64;

export function parseHexRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return fallback;
}

export function renderQrPngDataUri(content: string, options: QrPngOptions = {}): string {
  const {
    scale = 6,
    margin = 3,
    darkRgb = [28, 25, 23],
    lightRgb = [255, 255, 255],
    ecLevel = 'M',
  } = options;

  const cacheKey = `${content}|${scale}|${margin}|${darkRgb.join(',')}|${lightRgb.join(',')}|${ecLevel}`;
  const cached = PNG_CACHE.get(cacheKey);
  if (cached) return cached;

  const matrix = encodeQrMatrix(content, ecLevel);
  const totalModules = matrix.size + margin * 2;
  const imgSize = totalModules * scale;
  const rowStride = 1 + imgSize;
  const rawScanlines = new Uint8Array(rowStride * imgSize);

  for (let my = 0; my < matrix.size; my++) {
    const startPy = (my + margin) * scale;
    for (let mx = 0; mx < matrix.size; mx++) {
      if (!matrix.modules[my * matrix.size + mx]) continue;
      const startPx = (mx + margin) * scale;
      for (let sy = 0; sy < scale; sy++) {
        const rowOffset = (startPy + sy) * rowStride + 1 + startPx;
        rawScanlines.fill(1, rowOffset, rowOffset + scale);
      }
    }
  }

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = new Uint8Array(13);
  writeUint32BE(ihdrData, 0, imgSize);
  writeUint32BE(ihdrData, 4, imgSize);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 3; // indexed-color (palette)
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const plteData = new Uint8Array([
    lightRgb[0],
    lightRgb[1],
    lightRgb[2],
    darkRgb[0],
    darkRgb[1],
    darkRgb[2],
  ]);

  const idatData = zlibStore(rawScanlines);

  const ihdr = makePngChunk('IHDR', ihdrData);
  const plte = makePngChunk('PLTE', plteData);
  const idat = makePngChunk('IDAT', idatData);
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const pngBytes = new Uint8Array(
    signature.length + ihdr.length + plte.length + idat.length + iend.length
  );
  let offset = 0;
  pngBytes.set(signature, offset);
  offset += signature.length;
  pngBytes.set(ihdr, offset);
  offset += ihdr.length;
  pngBytes.set(plte, offset);
  offset += plte.length;
  pngBytes.set(idat, offset);
  offset += idat.length;
  pngBytes.set(iend, offset);

  const uri = `data:image/png;base64,${uint8ToBase64(pngBytes)}`;

  if (PNG_CACHE.size >= PNG_CACHE_LIMIT) {
    const firstKey = PNG_CACHE.keys().next().value;
    if (firstKey !== undefined) PNG_CACHE.delete(firstKey);
  }
  PNG_CACHE.set(cacheKey, uri);

  return uri;
}

export function getTableQrPayload(table: CafeTable, venueSlug?: string): string {
  const existing = table.qr_code_payload || table.qrCodePayload;
  if (existing && String(existing).trim()) return String(existing).trim();
  const slug = venueSlug || table.venue_slug || 'mekan';
  const code = String(table.table_code || table.tableCode || 'MASA-01').toUpperCase();
  return `qrmasa://venue/${slug}/table/${code}`;
}

export function extractQrPayloadFromUrl(url: string): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;

  if (/^qrmasa:\/\/venue\/[^/]+\/table\/[^/?#\s]+/i.test(raw)) {
    return raw;
  }

  const queryIndex = raw.indexOf('?');
  if (queryIndex !== -1) {
    const queryStr = raw.slice(queryIndex + 1).split('#')[0];
    const params: Record<string, string> = {};
    for (const part of queryStr.split('&')) {
      if (!part) continue;
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const k = decodeURIComponent(part.slice(0, eq)).toLowerCase();
      const v = decodeURIComponent(part.slice(eq + 1).replace(/\+/g, ' '));
      params[k] = v;
    }
    if (params.qr && params.qr.trim()) {
      return params.qr.trim();
    }
    if (params.venue && params.table) {
      return `qrmasa://venue/${params.venue.trim()}/table/${params.table.trim().toUpperCase()}`;
    }
  }

  return null;
}

export function buildShareableQrText(
  venueName: string,
  tableName: string,
  qrPayload: string
): string {
  const lines = [`${venueName} - ${tableName}`, `QR kodu: ${qrPayload}`];
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    lines.push(
      `Giriş bağlantısı: ${window.location.origin}/?qr=${encodeURIComponent(qrPayload)}`
    );
  }
  return lines.join('\n');
}

export async function copyTextCrossPlatform(text: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // LAN IP gibi güvenli olmayan HTTP bağlamlarında textarea yedeğine geç
      }
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  try {
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

export function downloadDataUriOnWeb(dataUri: string, filename: string): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = dataUri;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
