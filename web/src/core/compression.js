import { gzipSync } from 'fflate';

/**
 * Extracts the first 4 to 8 bytes of an ArrayBuffer and returns them as a hexadecimal string.
 * @param {ArrayBuffer} buffer - The input file buffer.
 * @returns {string} The magic bytes in hexadecimal format.
 */
export function getMagicBytesHex(buffer) {
  const bytes = new Uint8Array(buffer.slice(0, 8));
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Maps a magic hex string to a recognized file type.
 * @param {string} magicHex - The hexadecimal representation of the magic bytes.
 * @returns {string} The identified file category or 'unknown'.
 */
export function detectFileType(magicHex) {
  // Images (skip GZip)
  if (magicHex.startsWith('ffd8ff')) return 'jpeg';
  if (magicHex.startsWith('89504e47')) return 'png';
  if (magicHex.startsWith('47494638')) return 'gif';
  if (magicHex.startsWith('52494646')) return 'webp';

  // Video (skip GZip)
  if (magicHex.startsWith('00000018') || magicHex.startsWith('00000014') || magicHex.startsWith('00000020')) return 'mp4';
  if (magicHex.startsWith('1a45dfa3')) return 'mkv';

  // Documents (should GZip)
  if (magicHex.startsWith('25504446')) return 'pdf';
  if (magicHex.startsWith('504b0304')) return 'zip/docx/xlsx';
  if (magicHex.startsWith('d0cf11e0')) return 'doc/xls';

  return 'unknown';
}

/**
 * Determines whether a file type should be compressed based on its magic hex.
 * @param {string} magicHex - The hexadecimal representation of the magic bytes.
 * @returns {boolean} True if compressible, false otherwise.
 */
export function shouldCompress(magicHex) {
  const alreadyCompressed = ['jpeg', 'png', 'gif', 'webp', 'mp4', 'mkv'];
  const fileType = detectFileType(magicHex);
  return !alreadyCompressed.includes(fileType);
}

/**
 * Compresses raw file bytes using fflate GZip if beneficial.
 * @param {Uint8Array} bytes - Raw bytes of the file.
 * @param {boolean} force - Force compression regardless of type.
 * @returns {{ bytes: Uint8Array, compressed: boolean }} Output bytes and compression flag.
 */
export function compressBytes(bytes, force = false, magicHex = '') {
  // If not forced and type is not compressible, skip
  if (!force && magicHex && !shouldCompress(magicHex)) {
    return { bytes, compressed: false };
  }

  try {
    const compressed = gzipSync(bytes);
    // Only use compressed bytes if they are smaller than the original
    if (compressed.length < bytes.length) {
      return { bytes: compressed, compressed: true };
    }
  } catch (err) {
    console.error('Compression failed, falling back to raw bytes:', err);
  }

  return { bytes, compressed: false };
}
