import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  type ListObjectsV2CommandOutput
} from '@aws-sdk/client-s3';

const metaEnv = (import.meta as any).env || {};
const filebaseKey = (metaEnv.VITE_FILEBASE_KEY || 'B5C7C0D1F2CC8AD61258') as string;
const filebaseSecret = (metaEnv.VITE_FILEBASE_SECRET || 'QF2IFqJocZ9pDN2cDQ7wtsv36ClCJiTUE5TfeMYS') as string;
const filebaseBucket = (metaEnv.VITE_FILEBASE_BUCKET || 'huevify-media') as string;

let s3ClientInstance: S3Client | null = null;
const cidToKeyCache = new Map<string, string>();

export interface FilebaseObjectInfo {
  key: string;
  cid: string | null;
  size: number;
  lastModified?: string;
}

function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    s3ClientInstance = new S3Client({
      endpoint: 'https://s3.filebase.io',
      region: 'us-east-1',
      credentials: {
        accessKeyId: filebaseKey,
        secretAccessKey: filebaseSecret,
      },
    });
  }
  return s3ClientInstance;
}

export const FilebaseService = {
  isConfigured(): boolean {
    return !!(filebaseKey && filebaseSecret && filebaseBucket);
  },

  extractCidFromUrl(url?: string | null): string | null {
    if (!url || typeof url !== 'string') return null;
    const match = url.trim().match(/^https?:\/\/(?:[^/]*filebase\.io|[^/]*ipfs[^/]*)\/ipfs\/([^/?#]+)/i);
    return match?.[1] ? match[1].trim() : null;
  },

  isFilebaseUrl(url?: string | null): boolean {
    if (!url || typeof url !== 'string') return false;
    return /^https?:\/\/[^/]*filebase\.io\/ipfs\//i.test(url.trim());
  },

  async uploadBlob(
    blob: Blob | Uint8Array,
    folder: 'tracks' | 'covers' | 'avatars' | 'playlists',
    fileNameHint?: string,
    mimeType?: string
  ): Promise<string | null> {
    if (!this.isConfigured()) return null;

    try {
      const s3 = getS3Client();

      // Deduce file extension
      let ext = '';
      if (fileNameHint && fileNameHint.includes('.')) {
        ext = '.' + fileNameHint.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
      } else if (mimeType) {
        if (mimeType.includes('mpeg') || mimeType.includes('mp3')) ext = '.mp3';
        else if (mimeType.includes('wav')) ext = '.wav';
        else if (mimeType.includes('ogg')) ext = '.ogg';
        else if (mimeType.includes('flac')) ext = '.flac';
        else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = '.jpg';
        else if (mimeType.includes('png')) ext = '.png';
        else if (mimeType.includes('webp')) ext = '.webp';
        else if (mimeType.includes('gif')) ext = '.gif';
      }

      const rawName = fileNameHint ? fileNameHint.replace(/\.[^/.]+$/, '') : 'file';
      const cleanName = rawName.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/^_+|_+$/g, '').substring(0, 24);
      const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const safeExt = ext || (folder === 'tracks' ? '.mp3' : '.jpg');
      const filePath = `${folder}/${cleanName || 'item'}_${uniqueId}${safeExt}`;

      let bodyData: Uint8Array;
      if (blob instanceof Uint8Array) {
        bodyData = blob;
      } else {
        const arrayBuffer = await blob.arrayBuffer();
        bodyData = new Uint8Array(arrayBuffer);
      }

      const detectedMime = mimeType || (blob instanceof Blob ? blob.type : undefined) || 'application/octet-stream';

      await s3.send(
        new PutObjectCommand({
          Bucket: filebaseBucket,
          Key: filePath,
          Body: bodyData,
          ContentType: detectedMime,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      // In Filebase IPFS buckets, the object is pinned and its CID is stored in HeadObject metadata
      let cid: string | null = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const headRes = await s3.send(
            new HeadObjectCommand({
              Bucket: filebaseBucket,
              Key: filePath,
            })
          );
          if (headRes.Metadata?.cid) {
            cid = headRes.Metadata.cid;
            break;
          }
        } catch (e) {
          // ignore transient delay
        }
        await new Promise((r) => setTimeout(r, 400));
      }

      if (!cid) {
        console.warn(`Filebase upload completed for ${filePath}, but CID was not found in metadata`);
        return null;
      }

      cidToKeyCache.set(cid, filePath);
      const ipfsUrl = `https://ipfs.filebase.io/ipfs/${cid}`;
      return ipfsUrl;
    } catch (err: any) {
      console.error('Filebase upload failed:', err);
      return null;
    }
  },

  async listAllObjects(includeMetadata: boolean = true): Promise<FilebaseObjectInfo[]> {
    if (!this.isConfigured()) return [];
    const s3 = getS3Client();
    const rawObjects: Array<{ key: string; size: number; lastModified?: string }> = [];
    let continuationToken: string | undefined = undefined;

    do {
      const res: ListObjectsV2CommandOutput = await s3.send(
        new ListObjectsV2Command({
          Bucket: filebaseBucket,
          ContinuationToken: continuationToken,
          MaxKeys: 1000,
        })
      );
      for (const item of res.Contents || []) {
        if (!item.Key || item.Key.endsWith('/')) continue;
        rawObjects.push({
          key: item.Key,
          size: Number(item.Size) || 0,
          lastModified: item.LastModified ? item.LastModified.toISOString() : undefined,
        });
      }
      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);

    if (!includeMetadata) {
      return rawObjects.map((o) => ({ ...o, cid: null }));
    }

    const results: FilebaseObjectInfo[] = new Array(rawObjects.length);
    const concurrency = 8;
    let cursor = 0;

    const worker = async () => {
      while (cursor < rawObjects.length) {
        const idx = cursor++;
        const obj = rawObjects[idx];
        let cid: string | null = null;
        try {
          const head = await s3.send(
            new HeadObjectCommand({
              Bucket: filebaseBucket,
              Key: obj.key,
            })
          );
          cid = head.Metadata?.cid || null;
          if (cid) {
            cidToKeyCache.set(cid, obj.key);
          }
        } catch (err) {
          console.warn(`Filebase HeadObject failed for ${obj.key}:`, err);
        }
        results[idx] = { ...obj, cid };
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, rawObjects.length)) }, () => worker()));
    return results;
  },

  async findKeyByCid(cid: string): Promise<string | null> {
    if (!cid || !this.isConfigured()) return null;
    const cached = cidToKeyCache.get(cid);
    if (cached) return cached;

    const all = await this.listAllObjects(true);
    const found = all.find((item) => item.cid === cid);
    return found ? found.key : null;
  },

  async deleteObjectByKey(key: string): Promise<boolean> {
    if (!key || !this.isConfigured()) return false;
    try {
      const s3 = getS3Client();
      await s3.send(
        new DeleteObjectCommand({
          Bucket: filebaseBucket,
          Key: key,
        })
      );
      for (const [cachedCid, cachedKey] of cidToKeyCache.entries()) {
        if (cachedKey === key) {
          cidToKeyCache.delete(cachedCid);
        }
      }
      return true;
    } catch (err) {
      console.warn(`Filebase DeleteObject failed for ${key}:`, err);
      return false;
    }
  },

  async deleteByUrl(url: string): Promise<{ deleted: boolean; key?: string; cid?: string; error?: string }> {
    const cid = this.extractCidFromUrl(url);
    if (!cid || !this.isConfigured()) {
      return { deleted: false, error: 'Not a valid Filebase URL or not configured' };
    }
    try {
      const key = await this.findKeyByCid(cid);
      if (!key) {
        return { deleted: false, cid, error: 'Object key not found for CID' };
      }
      const ok = await this.deleteObjectByKey(key);
      return ok ? { deleted: true, key, cid } : { deleted: false, key, cid, error: 'DeleteObject failed' };
    } catch (err: any) {
      return { deleted: false, cid, error: err?.message || String(err) };
    }
  },

  async uploadMedia(
    source: File | Blob | string,
    folder: 'tracks' | 'covers' | 'avatars' | 'playlists',
    fileNameHint?: string
  ): Promise<string | null> {
    try {
      if (typeof source === 'string') {
        if (source.startsWith('http://') || source.startsWith('https://')) {
          return source;
        }
        if (source.startsWith('data:')) {
          const converted = this.dataUrlToBlob(source);
          if (!converted) return null;
          return await this.uploadBlob(converted.blob, folder, fileNameHint, converted.mimeType);
        }
        return null;
      }

      if (source instanceof Blob) {
        const mimeType = source.type || ((source as any).name?.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream');
        return await this.uploadBlob(source, folder, fileNameHint || (source as any).name, mimeType);
      }

      return null;
    } catch (err) {
      console.warn(`Filebase uploadMedia error:`, err);
      return null;
    }
  },

  dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } | null {
    try {
      const parts = dataUrl.split(',');
      if (parts.length !== 2) return null;
      const match = parts[0].match(/:(.*?);/);
      const mimeType = match ? match[1] : 'application/octet-stream';
      const binary = atob(parts[1]);
      const array = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        array[i] = binary.charCodeAt(i);
      }
      return { blob: new Blob([array], { type: mimeType }), mimeType };
    } catch (e) {
      console.warn('dataUrlToBlob conversion failed:', e);
      return null;
    }
  },
};
