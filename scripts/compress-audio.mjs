#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';

const execFileAsync = promisify(execFile);

function loadEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));
loadEnvFile(path.resolve(process.cwd(), '.env.local'));

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://kzcxbokjnbafaozcmjjg.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_IQtoE_Ap1JPeJ-vZJF6NXA_4hJTg0wT';
const FILEBASE_KEY = process.env.VITE_FILEBASE_KEY || 'B5C7C0D1F2CC8AD61258';
const FILEBASE_SECRET = process.env.VITE_FILEBASE_SECRET || 'QF2IFqJocZ9pDN2cDQ7wtsv36ClCJiTUE5TfeMYS';
const FILEBASE_BUCKET = process.env.VITE_FILEBASE_BUCKET || 'huevify-media';

function parseArgs(argv) {
  const args = {
    dryRun: false,
    bitrateKbps: 256,
    limit: Infinity,
    target: 'both', // both | supabase | filebase
    uploadTo: 'same', // same | supabase | filebase
    minSavingsPercent: 3,
    probeInDryRun: false,
    help: false,
  };

  for (const raw of argv) {
    if (raw === '--dry-run' || raw === '-d') {
      args.dryRun = true;
    } else if (raw === '--probe') {
      args.probeInDryRun = true;
    } else if (raw === '--help' || raw === '-h') {
      args.help = true;
    } else if (raw.startsWith('--bitrate=')) {
      const val = raw.split('=')[1].toLowerCase().replace(/k(bps)?$/, '');
      const num = parseInt(val, 10);
      if (Number.isFinite(num) && num >= 64 && num <= 320) {
        args.bitrateKbps = num;
      } else {
        throw new Error(`Некорректный битрейт: ${raw}. Допустимо от 64k до 320k.`);
      }
    } else if (raw.startsWith('--limit=')) {
      const num = parseInt(raw.split('=')[1], 10);
      if (Number.isFinite(num) && num > 0) {
        args.limit = num;
      } else {
        throw new Error(`Некорректный --limit: ${raw}`);
      }
    } else if (raw.startsWith('--target=')) {
      const val = raw.split('=')[1].toLowerCase();
      if (['both', 'supabase', 'filebase'].includes(val)) {
        args.target = val;
      } else {
        throw new Error(`Некорректный --target: ${val} (both | supabase | filebase)`);
      }
    } else if (raw.startsWith('--upload-to=')) {
      const val = raw.split('=')[1].toLowerCase();
      if (['same', 'supabase', 'filebase'].includes(val)) {
        args.uploadTo = val;
      } else {
        throw new Error(`Некорректный --upload-to: ${val} (same | supabase | filebase)`);
      }
    } else if (raw.startsWith('--min-savings-percent=')) {
      const num = parseFloat(raw.split('=')[1]);
      if (Number.isFinite(num) && num >= 0 && num <= 90) {
        args.minSavingsPercent = num;
      }
    }
  }

  return args;
}

function printHelp() {
  console.log(`
Huevify — локальный скрипт сжатия аудио через ffmpeg

Использование:
  node scripts/compress-audio.mjs [параметры]

Параметры:
  --dry-run                 Только просмотр очереди (без изменения файлов и БД)
  --probe                   При --dry-run дополнительно пробировать файлы через ffprobe
  --limit=N                 Обработать максимум N треков (удобно для теста на 1–2 треках)
  --bitrate=256k            Целевой битрейт MP3 (по умолчанию 256k; можно 192k, 160k, 128k)
  --target=both             Фильтр исходного хранилища: both | supabase | filebase
  --upload-to=same          Куда загружать сжатый файл: same | supabase | filebase
  --min-savings-percent=3   Мин. процент экономии для замены уже сжатого MP3 (по умолч. 3%)
  --help                    Показать эту справку

Примеры безопасного запуска:
  1) Посмотреть 2 самых непопулярных трека (сухой прогон с проверкой битрейта):
     node scripts/compress-audio.mjs --dry-run --probe --limit=2

  2) Тестово сжать 2 самых непопулярных трека в 256 kbps:
     node scripts/compress-audio.mjs --limit=2 --bitrate=256k

  3) Обработать весь каталог в 256 kbps (от непопулярных к популярным):
     node scripts/compress-audio.mjs --bitrate=256k
`);
}

function formatMb(bytes) {
  if (!bytes || bytes <= 0) return '0.00 МБ';
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function extractSupabasePath(url) {
  if (!url || typeof url !== 'string') return null;
  const match = url.trim().match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/media\/([^?#]+)/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function extractFilebaseCid(url) {
  if (!url || typeof url !== 'string') return null;
  const match = url.trim().match(/^https?:\/\/(?:[^/]*filebase\.io|[^/]*ipfs[^/]*)\/ipfs\/([^/?#]+)/i);
  return match?.[1] ? match[1].trim() : null;
}

function detectStorageType(url) {
  if (extractSupabasePath(url)) return 'supabase';
  if (extractFilebaseCid(url)) return 'filebase';
  return 'external';
}

function canonicalKey(url) {
  const sb = extractSupabasePath(url);
  if (sb) return `sb:${sb}`;
  const fb = extractFilebaseCid(url);
  if (fb) return `fb:${fb}`;
  return url?.trim() || '';
}

let resolvedFfmpegBin = 'ffmpeg';
let resolvedFfprobeBin = 'ffprobe';

function findWindowsBinary(binName) {
  const exe = `${binName}.exe`;
  const candidates = [];
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const userProfile = process.env.USERPROFILE || os.homedir();

  candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', exe));
  candidates.push(path.join(userProfile, 'scoop', 'shims', exe));
  candidates.push(path.join('C:\\ProgramData\\chocolatey\\bin', exe));
  candidates.push(path.join('C:\\ffmpeg\\bin', exe));

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  // Search inside WinGet Packages (e.g. Gyan.FFmpeg_*/ffmpeg-*-full_build/bin/ffmpeg.exe)
  const wingetPkgDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  try {
    if (fs.existsSync(wingetPkgDir)) {
      for (const pkg of fs.readdirSync(wingetPkgDir)) {
        if (!pkg.toLowerCase().includes('ffmpeg')) continue;
        const pkgPath = path.join(wingetPkgDir, pkg);
        const directBin = path.join(pkgPath, 'bin', exe);
        if (fs.existsSync(directBin)) return directBin;
        for (const sub of fs.readdirSync(pkgPath)) {
          const subBin = path.join(pkgPath, sub, 'bin', exe);
          if (fs.existsSync(subBin)) return subBin;
        }
      }
    }
  } catch {
    // ignore fs errors
  }

  return null;
}

async function resolveBinary(binName) {
  const envKey = binName === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH;
  if (envKey && fs.existsSync(envKey)) {
    return envKey;
  }
  try {
    await execFileAsync(binName, ['-version']);
    return binName;
  } catch {
    if (process.platform === 'win32') {
      const found = findWindowsBinary(binName);
      if (found) {
        await execFileAsync(found, ['-version']);
        return found;
      }
    }
    throw new Error(
      `Не найден ${binName}. Убедитесь, что ffmpeg установлен, и либо перезапустите сам редактор/ПК (чтобы обновился PATH), либо задайте переменную ${binName.toUpperCase()}_PATH.`
    );
  }
}

async function checkFfmpegInstalled() {
  resolvedFfmpegBin = await resolveBinary('ffmpeg');
  resolvedFfprobeBin = await resolveBinary('ffprobe');
}

async function probeAudioFile(filePathOrUrl) {
  const { stdout } = await execFileAsync(resolvedFfprobeBin, [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePathOrUrl,
  ]);
  const info = JSON.parse(stdout || '{}');
  const audioStream = (info.streams || []).find((s) => s.codec_type === 'audio') || {};
  const format = info.format || {};
  const bitRateRaw = Number(audioStream.bit_rate || format.bit_rate || 0);
  const sizeRaw = Number(format.size || 0);
  const durationRaw = Number(format.duration || audioStream.duration || 0);
  return {
    codec: audioStream.codec_name || 'unknown',
    formatName: format.format_name || 'unknown',
    bitrateKbps: bitRateRaw > 0 ? Math.round(bitRateRaw / 1000) : 0,
    sizeBytes: sizeRaw > 0 ? sizeRaw : 0,
    durationSec: durationRaw > 0 ? durationRaw : 0,
  };
}

async function downloadToFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} при скачивании ${url}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);
  await fsp.writeFile(destPath, buf);
  return buf.length;
}

async function compressToMp3(inputPath, outputPath, bitrateKbps) {
  await execFileAsync(resolvedFfmpegBin, [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-codec:a',
    'libmp3lame',
    '-b:a',
    `${bitrateKbps}k`,
    '-map_metadata',
    '0',
    '-id3v2_version',
    '3',
    outputPath,
  ]);
  const stat = await fsp.stat(outputPath);
  return stat.size;
}

function buildSafeFileName(title, suffix = '') {
  const clean = (title || 'track')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 24);
  const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  return `tracks/${clean || 'track'}${suffix}_${uniqueId}.mp3`;
}

async function uploadToSupabase(supabase, buffer, fileNameHint) {
  const filePath = buildSafeFileName(fileNameHint, '_256');
  const { error } = await supabase.storage.from('media').upload(filePath, buffer, {
    contentType: 'audio/mpeg',
    cacheControl: '31536000',
    upsert: true,
  });
  if (error) {
    throw new Error(`Supabase upload failed: ${error.message}`);
  }
  const { data } = supabase.storage.from('media').getPublicUrl(filePath);
  return { url: data.publicUrl, key: filePath };
}

async function uploadToFilebase(s3, buffer, fileNameHint) {
  const filePath = buildSafeFileName(fileNameHint, '_256');
  await s3.send(
    new PutObjectCommand({
      Bucket: FILEBASE_BUCKET,
      Key: filePath,
      Body: buffer,
      ContentType: 'audio/mpeg',
    })
  );

  let cid = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const head = await s3.send(
        new HeadObjectCommand({
          Bucket: FILEBASE_BUCKET,
          Key: filePath,
        })
      );
      if (head.Metadata?.cid) {
        cid = head.Metadata.cid;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  if (!cid) {
    throw new Error(`Filebase upload completed (${filePath}), но CID не найден в метаданных`);
  }

  return { url: `https://ipfs.filebase.io/ipfs/${cid}`, key: filePath, cid };
}

async function buildFilebaseCidIndex(s3) {
  const cidToKey = new Map();
  let continuationToken = undefined;
  const keys = [];

  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: FILEBASE_BUCKET,
        ContinuationToken: continuationToken,
        MaxKeys: 1000,
      })
    );
    for (const obj of res.Contents || []) {
      if (obj.Key && !obj.Key.endsWith('/')) keys.push(obj.Key);
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, Math.max(1, keys.length)) }, async () => {
    while (cursor < keys.length) {
      const key = keys[cursor++];
      try {
        const head = await s3.send(new HeadObjectCommand({ Bucket: FILEBASE_BUCKET, Key: key }));
        if (head.Metadata?.cid) {
          cidToKey.set(head.Metadata.cid, key);
        }
      } catch {
        // ignore
      }
    }
  });
  await Promise.all(workers);
  return cidToKey;
}

async function verifyUrlAccessible(url) {
  const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
  if (!res.ok && res.status !== 206) {
    throw new Error(`Новый файл недоступен по URL (${res.status}): ${url}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  await checkFfmpegInstalled();

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  const s3 = new S3Client({
    endpoint: 'https://s3.filebase.io',
    region: 'us-east-1',
    credentials: {
      accessKeyId: FILEBASE_KEY,
      secretAccessKey: FILEBASE_SECRET,
    },
  });

  console.log('\n[1/4] Загрузка каталога релизов, черновиков и прослушиваний из Supabase...');
  const [releasesRes, draftsRes, playsRes] = await Promise.all([
    supabase.from('releases').select('id, artist_name, title, status, tracks'),
    supabase.from('release_drafts').select('id, artist_name, title, tracks'),
    supabase.from('track_plays').select('track_id, plays'),
  ]);

  if (releasesRes.error) throw new Error(`Ошибка чтения releases: ${releasesRes.error.message}`);
  if (draftsRes.error) throw new Error(`Ошибка чтения release_drafts: ${draftsRes.error.message}`);
  if (playsRes.error) throw new Error(`Ошибка чтения track_plays: ${playsRes.error.message}`);

  const playsMap = new Map();
  for (const row of playsRes.data || []) {
    if (row.track_id) {
      playsMap.set(String(row.track_id), Number(row.plays) || 0);
    }
  }

  const resolveTrackPlays = (trk, releaseId, idx) => {
    const candidates = [
      trk.id,
      `dist_trk_${releaseId}_${idx}`,
      trk.existingHueq,
      trk.generatedHueq,
      ...(Array.isArray(trk.legacyIds) ? trk.legacyIds : []),
    ].filter(Boolean);
    let maxPlays = Number(trk.plays) || 0;
    for (const id of candidates) {
      const p = playsMap.get(String(id)) ?? playsMap.get(String(id).toUpperCase()) ?? 0;
      if (p > maxPlays) maxPlays = p;
    }
    return maxPlays;
  };

  // Group all references by canonical storage key so shared HUEQ URLs update atomically
  const urlGroups = new Map();

  const registerTrackRef = (sourceType, row, trk, idx) => {
    const rawUrl = (trk?.fileUrl || trk?.url || '').trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return;
    const storage = detectStorageType(rawUrl);
    if (storage === 'external') return;
    if (args.target !== 'both' && storage !== args.target) return;

    const cKey = canonicalKey(rawUrl);
    const plays = sourceType === 'release' ? resolveTrackPlays(trk, row.id, idx) : 0;
    const hueq = (trk.existingHueq || trk.generatedHueq || '').trim().toUpperCase() || null;

    if (!urlGroups.has(cKey)) {
      urlGroups.set(cKey, {
        canonicalKey: cKey,
        url: rawUrl,
        storage,
        plays,
        artistName: trk.artist || row.artist_name || 'Unknown Artist',
        releaseTitle: row.title || 'Untitled',
        trackTitle: trk.title || 'Untitled Track',
        trackId: trk.id || `dist_trk_${row.id}_${idx}`,
        hueq,
        releaseIds: new Set(),
        draftIds: new Set(),
      });
    }

    const group = urlGroups.get(cKey);
    if (plays > group.plays) group.plays = plays;
    if (sourceType === 'release') group.releaseIds.add(row.id);
    else group.draftIds.add(row.id);
  };

  for (const rel of releasesRes.data || []) {
    const tracks = Array.isArray(rel.tracks) ? rel.tracks : [];
    tracks.forEach((trk, idx) => registerTrackRef('release', rel, trk, idx));
  }
  for (const draft of draftsRes.data || []) {
    const tracks = Array.isArray(draft.tracks) ? draft.tracks : [];
    tracks.forEach((trk, idx) => registerTrackRef('draft', draft, trk, idx));
  }

  // Sort ascending by plays -> least popular tracks first!
  const sortedCandidates = Array.from(urlGroups.values()).sort((a, b) => {
    if (a.plays !== b.plays) return a.plays - b.plays;
    return `${a.artistName} - ${a.trackTitle}`.localeCompare(`${b.artistName} - ${b.trackTitle}`);
  });

  console.log(
    `Найдено уникальных аудиофайлов в хранилищах: ${sortedCandidates.length} (отсортировано по возрастанию прослушиваний).`
  );
  console.log(
    `Режим: ${args.dryRun ? 'DRY-RUN (без изменений)' : 'СЖАТИЕ И ОБНОВЛЕНИЕ'} · Целевой битрейт: ${args.bitrateKbps} kbps · Лимит: ${Number.isFinite(args.limit) ? args.limit : 'без ограничений'}`
  );

  if (sortedCandidates.length === 0) {
    console.log('Подходящих треков не найдено.');
    return;
  }

  let fbCidIndex = null;
  if (!args.dryRun && sortedCandidates.some((c) => c.storage === 'filebase')) {
    console.log('[2/4] Индексация ключей Filebase (для безопасного удаления старых версий)...');
    fbCidIndex = await buildFilebaseCidIndex(s3);
    console.log(`Проиндексировано CID в Filebase: ${fbCidIndex.size}`);
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'huevify-audio-'));
  const changedTracks = [];
  const skippedTracks = [];
  const errorTracks = [];

  try {
    if (args.dryRun) {
      const previewList = Number.isFinite(args.limit)
        ? sortedCandidates.slice(0, args.limit)
        : sortedCandidates;

      console.log('\n--- ПРЕДПРОСМОТР ОЧЕРЕДИ (от наименее популярных) ---');
      for (let i = 0; i < previewList.length; i++) {
        const item = previewList[i];
        let extra = '';
        if (args.probeInDryRun) {
          try {
            const p = await probeAudioFile(item.url);
            extra = ` | ${p.codec} ${p.bitrateKbps || '?'} kbps | ${formatMb(p.sizeBytes)}`;
          } catch (e) {
            extra = ` | ffprobe error: ${e.message}`;
          }
        }
        console.log(
          `${i + 1}. [plays: ${item.plays}] ${item.artistName} — "${item.trackTitle}" (${item.releaseTitle}) [${item.storage}]${extra}`
        );
      }
      if (previewList.length < sortedCandidates.length) {
        console.log(`... и ещё ${sortedCandidates.length - previewList.length} треков в очереди.`);
      }
      return;
    }

    console.log('\n[3/4] Обработка треков...');
    for (let i = 0; i < sortedCandidates.length; i++) {
      if (changedTracks.length >= args.limit) {
        console.log(`\nДостигнут установленный лимит --limit=${args.limit}. Остановка.`);
        break;
      }

      const item = sortedCandidates[i];
      const label = `[plays=${item.plays}] ${item.artistName} — "${item.trackTitle}" (${item.releaseTitle})`;
      console.log(`\n[${i + 1}/${sortedCandidates.length}] Проверка: ${label}`);

      const ext = path.extname(item.url.split('?')[0]) || '.audio';
      const inPath = path.join(tmpDir, `in_${i}${ext}`);
      const outPath = path.join(tmpDir, `out_${i}.mp3`);

      try {
        const downloadedBytes = await downloadToFile(item.url, inPath);
        const probe = await probeAudioFile(inPath);
        const oldSizeBytes = probe.sizeBytes || downloadedBytes;
        const isLossless = ['pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_f32le', 'flac', 'alac', 'wavpack'].includes(
          (probe.codec || '').toLowerCase()
        );
        const isAlreadyMp3 = (probe.codec || '').toLowerCase().includes('mp3');

        console.log(
          `  Исходник: ${probe.codec}, ${probe.bitrateKbps || '?'} kbps, ${formatMb(oldSizeBytes)}, storage=${item.storage}`
        );

        if (isAlreadyMp3 && probe.bitrateKbps > 0 && probe.bitrateKbps <= args.bitrateKbps + 8) {
          const reason = `Уже MP3 ${probe.bitrateKbps} kbps (<= ${args.bitrateKbps} kbps)`;
          console.log(`  Пропуск: ${reason}`);
          skippedTracks.push({ ...item, reason, codec: probe.codec, bitrateKbps: probe.bitrateKbps, sizeBytes: oldSizeBytes });
          continue;
        }

        const newSizeBytes = await compressToMp3(inPath, outPath, args.bitrateKbps);
        const savedBytes = oldSizeBytes - newSizeBytes;
        const savedPercent = oldSizeBytes > 0 ? Number(((savedBytes / oldSizeBytes) * 100).toFixed(1)) : 0;

        if (newSizeBytes >= oldSizeBytes || (!isLossless && savedPercent < args.minSavingsPercent)) {
          const reason = `Недостаточная экономия (${formatMb(oldSizeBytes)} -> ${formatMb(newSizeBytes)}, ${savedPercent}%)`;
          console.log(`  Пропуск: ${reason}`);
          skippedTracks.push({
            ...item,
            reason,
            codec: probe.codec,
            bitrateKbps: probe.bitrateKbps,
            sizeBytes: oldSizeBytes,
            wouldBeSizeBytes: newSizeBytes,
          });
          continue;
        }

        const outBuffer = await fsp.readFile(outPath);
        const targetUploadStorage = args.uploadTo === 'same' ? item.storage : args.uploadTo;

        let uploadResult;
        if (targetUploadStorage === 'supabase') {
          uploadResult = await uploadToSupabase(supabase, outBuffer, item.trackTitle);
        } else {
          uploadResult = await uploadToFilebase(s3, outBuffer, item.trackTitle);
        }

        await verifyUrlAccessible(uploadResult.url);
        console.log(`  Загружен сжатый MP3 (${formatMb(newSizeBytes)}, -${savedPercent}%): ${uploadResult.url}`);

        // Update all releases & drafts referencing this fileUrl (canonical match)
        const updatedReleaseIds = [];
        const updatedDraftIds = [];

        const { data: latestReleases, error: relFetchErr } = await supabase
          .from('releases')
          .select('id, tracks');
        if (relFetchErr) throw new Error(`Повторное чтение releases: ${relFetchErr.message}`);

        for (const rel of latestReleases || []) {
          const tracks = Array.isArray(rel.tracks) ? rel.tracks : [];
          let touched = false;
          const nextTracks = tracks.map((t) => {
            const urlA = t?.fileUrl ? canonicalKey(t.fileUrl) : '';
            const urlB = t?.url ? canonicalKey(t.url) : '';
            if (urlA === item.canonicalKey || urlB === item.canonicalKey) {
              touched = true;
              const updatedTrack = { ...t };
              if (t.fileUrl && canonicalKey(t.fileUrl) === item.canonicalKey) updatedTrack.fileUrl = uploadResult.url;
              if (t.url && canonicalKey(t.url) === item.canonicalKey) updatedTrack.url = uploadResult.url;
              return updatedTrack;
            }
            return t;
          });

          if (touched) {
            const { error: updErr } = await supabase
              .from('releases')
              .update({ tracks: nextTracks })
              .eq('id', rel.id);
            if (updErr) throw new Error(`Не удалось обновить release ${rel.id}: ${updErr.message}`);
            updatedReleaseIds.push(rel.id);
          }
        }

        const { data: latestDrafts, error: draftFetchErr } = await supabase
          .from('release_drafts')
          .select('id, tracks');
        if (draftFetchErr) throw new Error(`Повторное чтение release_drafts: ${draftFetchErr.message}`);

        for (const draft of latestDrafts || []) {
          const tracks = Array.isArray(draft.tracks) ? draft.tracks : [];
          let touched = false;
          const nextTracks = tracks.map((t) => {
            const urlA = t?.fileUrl ? canonicalKey(t.fileUrl) : '';
            const urlB = t?.url ? canonicalKey(t.url) : '';
            if (urlA === item.canonicalKey || urlB === item.canonicalKey) {
              touched = true;
              const updatedTrack = { ...t };
              if (t.fileUrl && canonicalKey(t.fileUrl) === item.canonicalKey) updatedTrack.fileUrl = uploadResult.url;
              if (t.url && canonicalKey(t.url) === item.canonicalKey) updatedTrack.url = uploadResult.url;
              return updatedTrack;
            }
            return t;
          });

          if (touched) {
            const { error: updErr } = await supabase
              .from('release_drafts')
              .update({ tracks: nextTracks })
              .eq('id', draft.id);
            if (updErr) throw new Error(`Не удалось обновить draft ${draft.id}: ${updErr.message}`);
            updatedDraftIds.push(draft.id);
          }
        }

        // Delete old heavy file ONLY after DB rows are updated
        let oldFileDeleted = false;
        if (item.storage === 'supabase') {
          const sbPath = extractSupabasePath(item.url);
          if (sbPath) {
            const { error: rmErr } = await supabase.storage.from('media').remove([sbPath]);
            if (!rmErr) oldFileDeleted = true;
            else console.warn(`  Предупреждение: не удалось удалить старый файл в Supabase (${sbPath}): ${rmErr.message}`);
          }
        } else if (item.storage === 'filebase') {
          const cid = extractFilebaseCid(item.url);
          const oldKey = cid && fbCidIndex ? fbCidIndex.get(cid) : null;
          if (oldKey) {
            try {
              await s3.send(new DeleteObjectCommand({ Bucket: FILEBASE_BUCKET, Key: oldKey }));
              oldFileDeleted = true;
            } catch (rmErr) {
              console.warn(`  Предупреждение: не удалось удалить старый объект в Filebase (${oldKey}):`, rmErr.message);
            }
          } else {
            console.warn(`  Предупреждение: ключ в Filebase для старого CID ${cid} не найден.`);
          }
        }

        const record = {
          index: changedTracks.length + 1,
          artistName: item.artistName,
          releaseTitle: item.releaseTitle,
          trackTitle: item.trackTitle,
          trackId: item.trackId,
          hueq: item.hueq,
          plays: item.plays,
          storageBefore: item.storage,
          storageAfter: targetUploadStorage,
          codecBefore: probe.codec,
          bitrateBeforeKbps: probe.bitrateKbps || null,
          bitrateAfterKbps: args.bitrateKbps,
          sizeBeforeBytes: oldSizeBytes,
          sizeAfterBytes: newSizeBytes,
          savedBytes,
          savedPercent,
          oldUrl: item.url,
          newUrl: uploadResult.url,
          updatedReleaseIds,
          updatedDraftIds,
          oldFileDeleted,
          timestamp: new Date().toISOString(),
        };

        changedTracks.push(record);
        console.log(
          `  Готово! БД обновлена (релизов: ${updatedReleaseIds.length}, черновиков: ${updatedDraftIds.length}), старый файл удалён: ${oldFileDeleted ? 'да' : 'нет'}`
        );
      } catch (err) {
        console.error(`  Ошибка при обработке трека: ${err.message}`);
        errorTracks.push({
          artistName: item.artistName,
          releaseTitle: item.releaseTitle,
          trackTitle: item.trackTitle,
          trackId: item.trackId,
          plays: item.plays,
          url: item.url,
          error: err.message,
        });
      } finally {
        await fsp.rm(inPath, { force: true }).catch(() => {});
        await fsp.rm(outPath, { force: true }).catch(() => {});
      }
    }

    // Write detailed JSON report
    const reportsDir = path.resolve(process.cwd(), 'scripts', 'reports');
    await fsp.mkdir(reportsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportPath = path.join(reportsDir, `compress-report-${stamp}.json`);
    const latestReportPath = path.join(reportsDir, 'latest-compress-report.json');

    const totalBeforeBytes = changedTracks.reduce((s, r) => s + r.sizeBeforeBytes, 0);
    const totalAfterBytes = changedTracks.reduce((s, r) => s + r.sizeAfterBytes, 0);
    const totalSavedBytes = totalBeforeBytes - totalAfterBytes;

    const reportPayload = {
      generatedAt: new Date().toISOString(),
      targetBitrateKbps: args.bitrateKbps,
      limit: Number.isFinite(args.limit) ? args.limit : null,
      summary: {
        changedCount: changedTracks.length,
        skippedCount: skippedTracks.length,
        errorCount: errorTracks.length,
        totalBeforeBytes,
        totalAfterBytes,
        totalSavedBytes,
        totalBeforeMb: Number((totalBeforeBytes / (1024 * 1024)).toFixed(2)),
        totalAfterMb: Number((totalAfterBytes / (1024 * 1024)).toFixed(2)),
        totalSavedMb: Number((totalSavedBytes / (1024 * 1024)).toFixed(2)),
      },
      changedTracks,
      skippedTracks,
      errorTracks,
    };

    await fsp.writeFile(reportPath, JSON.stringify(reportPayload, null, 2), 'utf8');
    await fsp.writeFile(latestReportPath, JSON.stringify(reportPayload, null, 2), 'utf8');

    console.log('\n[4/4] ИТОГОВЫЙ ОТЧЁТ О СЖАТИИ');
    console.log('====================================================================');
    console.log(`Изменено треков: ${changedTracks.length}`);
    console.log(`Пропущено:       ${skippedTracks.length}`);
    console.log(`Ошибок:          ${errorTracks.length}`);
    console.log(
      `Объём до/после:  ${formatMb(totalBeforeBytes)} -> ${formatMb(totalAfterBytes)} (сэкономлено ${formatMb(totalSavedBytes)})`
    );

    if (changedTracks.length > 0) {
      console.log('\nСписок изменённых треков:');
      for (const r of changedTracks) {
        console.log(
          `  ${r.index}. ${r.artistName} — "${r.trackTitle}" (релиз: "${r.releaseTitle}", ID: ${r.trackId}, HUEQ: ${r.hueq || '-'}, прослушиваний: ${r.plays})`
        );
        console.log(
          `     ${r.codecBefore} ${r.bitrateBeforeKbps || '?'} kbps (${formatMb(r.sizeBeforeBytes)}) -> MP3 ${r.bitrateAfterKbps} kbps (${formatMb(r.sizeAfterBytes)}) [-${r.savedPercent}%]`
        );
        console.log(`     Старый URL: ${r.oldUrl}`);
        console.log(`     Новый URL:  ${r.newUrl}`);
      }
    }

    console.log(`\nПолный JSON-отчёт сохранён:\n  ${reportPath}\n  ${latestReportPath}`);
    console.log('====================================================================\n');
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('\n[ОШИБКА]', err.message || err);
  process.exit(1);
});
