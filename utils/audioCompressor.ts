import { Mp3Encoder } from '@breezystack/lamejs';

export type AudioSourceFormat = 'mp3' | 'wav' | 'flac' | 'ogg' | 'aac' | 'unknown';

export interface AudioCompressionOutcome {
  status: 'compressed' | 'skipped';
  reason?: string;
  oldSizeBytes: number;
  newSizeBytes?: number;
  durationSec: number;
  estimatedOldKbps: number;
  targetKbps: number;
  sourceFormat: AudioSourceFormat;
  compressedBlob?: Blob;
  savedBytes?: number;
  savedPercent?: number;
}

function detectAudioFormat(url: string, contentType: string | null, bytes: Uint8Array): AudioSourceFormat {
  // Check magic bytes first (works for extensionless IPFS CIDs)
  if (bytes.length >= 4) {
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || // ID3
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) // MP3 frame sync
    ) {
      return 'mp3';
    }
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      return 'wav';
    }
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      return 'flac';
    }
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return 'ogg';
    }
  }

  const ct = (contentType || '').toLowerCase();
  if (ct.includes('mpeg') || ct.includes('mp3')) return 'mp3';
  if (ct.includes('wav')) return 'wav';
  if (ct.includes('flac')) return 'flac';
  if (ct.includes('ogg')) return 'ogg';
  if (ct.includes('aac') || ct.includes('mp4') || ct.includes('m4a')) return 'aac';

  const cleanUrl = url.split('?')[0].toLowerCase();
  if (cleanUrl.endsWith('.mp3')) return 'mp3';
  if (cleanUrl.endsWith('.wav')) return 'wav';
  if (cleanUrl.endsWith('.flac')) return 'flac';
  if (cleanUrl.endsWith('.ogg')) return 'ogg';
  if (cleanUrl.endsWith('.m4a') || cleanUrl.endsWith('.aac')) return 'aac';

  return 'unknown';
}

function float32ToInt16(buffer: Float32Array): Int16Array {
  const len = buffer.length;
  const out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, buffer[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export async function compressAudioArrayBufferToMp3(
  arrayBuffer: ArrayBuffer,
  options: {
    nameOrUrl?: string;
    contentType?: string | null;
    targetKbps: number;
    minSavingsPercent?: number;
    onProgress?: (stage: 'downloading' | 'decoding' | 'encoding', percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<AudioCompressionOutcome> {
  const { nameOrUrl = '', contentType = null, targetKbps, minSavingsPercent = 3, onProgress, signal } = options;

  const oldSizeBytes = arrayBuffer.byteLength;
  if (oldSizeBytes === 0) {
    throw new Error('Аудиофайл пуст (0 байт)');
  }

  const headBytes = new Uint8Array(arrayBuffer, 0, Math.min(16, oldSizeBytes));
  const sourceFormat = detectAudioFormat(nameOrUrl, contentType, headBytes);

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  onProgress?.('decoding', 15);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Браузер не поддерживает Web Audio API (AudioContext)');
  }

  const audioCtx = new AudioCtx();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    audioCtx.close().catch(() => {});
  }

  const durationSec = audioBuffer.duration || 0;
  const estimatedOldKbps = durationSec > 0 ? Math.round((oldSizeBytes * 8) / (durationSec * 1000)) : 0;

  if (sourceFormat === 'mp3' && estimatedOldKbps > 0 && estimatedOldKbps <= targetKbps + 8) {
    return {
      status: 'skipped',
      reason: `Уже MP3 ~${estimatedOldKbps} kbps (<= ${targetKbps} kbps)`,
      oldSizeBytes,
      durationSec,
      estimatedOldKbps,
      targetKbps,
      sourceFormat,
    };
  }

  const channels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const encoder = new Mp3Encoder(channels, sampleRate, targetKbps);
  const mp3Chunks: BlobPart[] = [];

  const leftFloat = audioBuffer.getChannelData(0);
  const leftPcm = float32ToInt16(leftFloat);
  const rightPcm = channels === 2 ? float32ToInt16(audioBuffer.getChannelData(1)) : null;

  const blockSize = 1152;
  const yieldEveryBlocks = 120;
  const totalSamples = leftPcm.length;
  let blocksSinceYield = 0;

  for (let i = 0; i < totalSamples; i += blockSize) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const leftChunk = leftPcm.subarray(i, i + blockSize);
    const encoded = rightPcm
      ? encoder.encodeBuffer(leftChunk, rightPcm.subarray(i, i + blockSize))
      : encoder.encodeBuffer(leftChunk);

    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }

    blocksSinceYield++;
    if (blocksSinceYield >= yieldEveryBlocks) {
      blocksSinceYield = 0;
      const pct = Math.min(98, 20 + Math.round((i / totalSamples) * 78));
      onProgress?.('encoding', pct);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const endChunk = encoder.flush();
  if (endChunk.length > 0) {
    mp3Chunks.push(new Uint8Array(endChunk));
  }

  onProgress?.('encoding', 100);

  const compressedBlob = new Blob(mp3Chunks, { type: 'audio/mpeg' });
  const newSizeBytes = compressedBlob.size;
  const savedBytes = oldSizeBytes - newSizeBytes;
  const savedPercent = oldSizeBytes > 0 ? Number(((savedBytes / oldSizeBytes) * 100).toFixed(1)) : 0;

  const isLossless = sourceFormat === 'wav' || sourceFormat === 'flac';
  if (newSizeBytes >= oldSizeBytes || (!isLossless && savedPercent < minSavingsPercent)) {
    return {
      status: 'skipped',
      reason: `Экономия слишком мала (${savedPercent}%)`,
      oldSizeBytes,
      newSizeBytes,
      durationSec,
      estimatedOldKbps,
      targetKbps,
      sourceFormat,
      savedBytes,
      savedPercent,
    };
  }

  return {
    status: 'compressed',
    oldSizeBytes,
    newSizeBytes,
    durationSec,
    estimatedOldKbps,
    targetKbps,
    sourceFormat,
    compressedBlob,
    savedBytes,
    savedPercent,
  };
}

export async function compressAudioUrlToMp3(
  url: string,
  options: {
    targetKbps: number;
    minSavingsPercent?: number;
    onProgress?: (stage: 'downloading' | 'decoding' | 'encoding', percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<AudioCompressionOutcome> {
  const { targetKbps, minSavingsPercent = 3, onProgress, signal } = options;

  onProgress?.('downloading', 5);
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Не удалось скачать аудио (HTTP ${response.status})`);
  }

  const contentType = response.headers.get('content-type');
  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error('Скачанный аудиофайл пуст (0 байт)');
  }

  return compressAudioArrayBufferToMp3(arrayBuffer, {
    nameOrUrl: url,
    contentType,
    targetKbps,
    minSavingsPercent,
    onProgress,
    signal,
  });
}

export async function compressAudioFileToMp3(
  file: File,
  options: {
    targetKbps?: number;
    minSavingsPercent?: number;
    onProgress?: (stage: 'downloading' | 'decoding' | 'encoding', percent: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<AudioCompressionOutcome> {
  const { targetKbps = 160, minSavingsPercent = 3, onProgress, signal } = options;

  onProgress?.('downloading', 5);
  const arrayBuffer = await file.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error('Выбранный аудиофайл пуст (0 байт)');
  }

  return compressAudioArrayBufferToMp3(arrayBuffer, {
    nameOrUrl: file.name,
    contentType: file.type || null,
    targetKbps,
    minSavingsPercent,
    onProgress,
    signal,
  });
}
