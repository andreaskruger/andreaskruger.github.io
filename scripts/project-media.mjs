import { createHash } from 'node:crypto';

const MiB = 1024 * 1024;
export const mediaLimits = { image: 8 * MiB, video: 25 * MiB, total: 100 * MiB };

export function validateMediaBytes(bytes, extension) {
  if (bytes.subarray(0, 100).toString().startsWith('version https://git-lfs.github.com/spec/v1')) throw new Error('Git LFS media is not supported. Use a regular Git file or a public HTTPS media URL');
  const starts = hex => bytes.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  const ftyp = bytes.subarray(4, 8).toString() === 'ftyp';
  const valid = {
    png: () => starts('89504e470d0a1a0a'),
    jpg: () => starts('ffd8ff'),
    jpeg: () => starts('ffd8ff'),
    gif: () => /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString()),
    webp: () => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
    avif: () => ftyp && /avi[fs]/.test(bytes.subarray(8, 40).toString()),
    mp4: () => ftyp,
    webm: () => starts('1a45dfa3'),
  }[extension];
  if (!valid?.()) throw new Error(`The media file does not match its .${extension} extension`);
}

async function readLimited(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) throw new Error('Media download exceeds its size limit');
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error('Media download exceeds its size limit');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}

export async function importProjectMedia(content, context, { get, fetchImpl, headers, storeMedia, budget }) {
  const imported = new Map();
  for (const block of content.blocks) {
    if (!['image', 'video'].includes(block.type) || typeof block.src === 'string') continue;
    const path = block.src.repositoryPath;
    if (imported.has(path)) { block.src = imported.get(path); continue; }
    const metadata = await get(`${context.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(context.ref)}`, 'application/vnd.github.object+json');
    const limit = mediaLimits[block.type];
    if (metadata.type !== 'file' || !/^[a-f0-9]{40}$/.test(metadata.sha) || !Number.isSafeInteger(metadata.size) || metadata.size < 1) throw new Error(`Expected a regular media file at ${context.repo}/${path}`);
    if (metadata.size > limit) throw new Error(`${path} exceeds the ${limit / MiB} MiB ${block.type} limit`);
    if (budget.bytes + metadata.size > mediaLimits.total) throw new Error('Referenced media exceeds the 100 MiB build limit');
    let bytes;
    if (metadata.encoding === 'base64' && typeof metadata.content === 'string') {
      bytes = Buffer.from(metadata.content, 'base64');
    } else {
      // Do not follow download_url or redirects with the repository credential.
      const response = await fetchImpl(`https://api.github.com/repos/${context.repo}/git/blobs/${metadata.sha}`, {
        headers: { ...headers, Accept: 'application/vnd.github.raw+json' }, signal: AbortSignal.timeout(60_000), redirect: 'error',
      });
      if (!response.ok) throw new Error(`GitHub returned ${response.status} while reading media at ${context.repo}/${path}`);
      bytes = await readLimited(response, limit);
    }
    if (bytes.length !== metadata.size) throw new Error(`Incomplete media file at ${context.repo}/${path}`);
    const extension = path.split('.').pop().toLowerCase();
    validateMediaBytes(bytes, extension);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const destination = `data/media/${hash}.${extension}`;
    if (typeof storeMedia !== 'function') throw new Error('Repository media needs a storeMedia output handler');
    await storeMedia(destination, bytes);
    budget.bytes += bytes.length;
    imported.set(path, destination);
    block.src = destination;
  }
}
