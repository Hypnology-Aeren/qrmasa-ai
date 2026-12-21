'use strict';

/**
 * Sıfır bağımlılıklı, çevrimdışı ISO/IEC 18004 Byte-mode (UTF-8) QR kod üretici.
 * Hata düzeltme seviyesi indeksleri ISO format-info 2-bit sırasıyla aynıdır:
 * M = 0, L = 1, H = 2, Q = 3.
 */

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

const gfMul = (a, b) => (a > 0 && b > 0 ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const gfPow = (a, b) => GF_EXP[(b * GF_LOG[a]) % 255];

function generateRsPolynomial(degree) {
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

function encodeReedSolomon(data, ecCount) {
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

const ALIGNMENT_CENTERS = [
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

const EC_LEVEL_MAP = {
  M: 0,
  L: 1,
  H: 2,
  Q: 3,
};

function resolveEcIndex(ecLevel = 'M') {
  if (typeof ecLevel === 'number' && ecLevel >= 0 && ecLevel <= 3) return ecLevel;
  const key = String(ecLevel || 'M').toUpperCase();
  return Object.prototype.hasOwnProperty.call(EC_LEVEL_MAP, key) ? EC_LEVEL_MAP[key] : 0;
}

function getBestVersion(bytes, ecIndex) {
  for (let version = 1; version <= 40; version++) {
    let capacity = TOTAL_CODEWORDS[version] - EC_CODEWORDS[version][ecIndex];
    capacity -= version > 9 ? 3 : 2;
    if (capacity >= bytes.byteLength) {
      return version;
    }
  }
  throw new RangeError('QR verisi maksimum kapasiteyi aşıyor.');
}

function makeSegments(bytes, version, ecIndex) {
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

function encodeDataCodewords(segments, version, ecIndex) {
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

function setSquare(buf, size, row, col, dim) {
  const end = (row + dim) * size;
  for (let y = row * size; y < end; y += size) {
    buf.fill(1, y + col, y + col + dim);
  }
}

function setPattern(buf, size, row, col, dim) {
  const base = row * size + col;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      const dx = c < dim - 1 - c ? c : dim - 1 - c;
      const dy = r < dim - 1 - r ? r : dim - 1 - r;
      buf[base + r * size + c] = (dx < dy ? dx : dy) !== 1 ? 1 : 0;
    }
  }
}

function writeFinderPatterns(matrix, reserved, size) {
  const edge = size - 7;
  setPattern(matrix, size, 0, 0, 7);
  setPattern(matrix, size, edge, 0, 7);
  setPattern(matrix, size, 0, edge, 7);
  setSquare(reserved, size, 0, 0, 8);
  setSquare(reserved, size, edge - 1, 0, 8);
  setSquare(reserved, size, 0, edge - 1, 8);
}

function writeAlignmentPatterns(matrix, reserved, size, version) {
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

function writeTimingPatterns(matrix, reserved, size) {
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

function reserveFormatInfo(reserved, size) {
  const tail = size - 8;
  reserved[8 * size + 8] = 1;
  for (let i = 0; i < 8; i++) {
    reserved[i * size + 8] = 1;
    reserved[8 * size + i] = 1;
    reserved[(tail + i) * size + 8] = 1;
    reserved[8 * size + tail + i] = 1;
  }
}

function reserveVersionInfo(reserved, size, version) {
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

function writeDataBits(matrix, reserved, size, codewords) {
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

function xorMask(matrix, reserved, size, mask) {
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

function computePenalty(matrix, size) {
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

function applyBestMask(matrix, reserved, size) {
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

function encodeFormatInfo(ecIndex, mask) {
  const raw = ((ecIndex << 3) | mask) << 10;
  let rem = raw;
  for (let i = 0; i < 5; i++) {
    if (rem & (1 << (14 - i))) {
      rem ^= 1335 << (4 - i);
    }
  }
  return 21522 ^ (rem | raw);
}

function writeFormatInfo(matrix, size, ecIndex, mask) {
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

function encodeVersionInfo(version) {
  const raw = version << 12;
  let rem = raw;
  for (let i = 0; i < 6; i++) {
    if (rem & (1 << (17 - i))) {
      rem ^= 7973 << (5 - i);
    }
  }
  return rem | raw;
}

function writeVersionInfo(matrix, size, version) {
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

function encodeQrMatrix(content, ecLevel = 'M') {
  const text = String(content || '');
  const bytes = new Uint8Array(Buffer.from(text, 'utf8'));
  const ecIndex = resolveEcIndex(ecLevel);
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

function renderQrSvg(content, options = {}) {
  const {
    size = 240,
    margin = 3,
    darkColor = '#1C1917',
    lightColor = '#FFFFFF',
    ecLevel = 'M',
  } = options;

  const matrix = encodeQrMatrix(content, ecLevel);
  const totalModules = matrix.size + margin * 2;
  const segments = [];

  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    while (x < matrix.size) {
      if (matrix.modules[y * matrix.size + x]) {
        const startX = x;
        while (x < matrix.size && matrix.modules[y * matrix.size + x]) {
          x++;
        }
        const runLen = x - startX;
        segments.push(`M${startX + margin} ${y + margin}h${runLen}v1h-${runLen}z`);
      } else {
        x++;
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="Masa QR kodu">`,
    `<rect width="${totalModules}" height="${totalModules}" fill="${lightColor}"/>`,
    `<path d="${segments.join('')}" fill="${darkColor}"/>`,
    `</svg>`,
  ].join('');
}

module.exports = {
  encodeQrMatrix,
  renderQrSvg,
};
