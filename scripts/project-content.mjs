const startMarker = '<!-- project-space:content v1 -->';
const endMarker = '<!-- /project-space:content -->';
const imageExtensions = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
const videoExtensions = new Set(['mp4', 'webm']);
const reference = /^(!?)\[([^\]\n]*)\]\((<[^>\n]+>|[^\s()]+)(?:\s+"([^"\n]*)")?\)$/;

export function mediaKind(target) {
  target = target.replace(/^<|>$/g, '');
  const extension = target.split(/[?#]/)[0].split('.').pop().toLowerCase();
  return imageExtensions.has(extension) ? 'image' : videoExtensions.has(extension) ? 'video' : null;
}

// Repository paths use Markdown-file-relative addressing, never filesystem paths.
export function repositoryPath(target, markdownPath) {
  if (target.startsWith('//') || /[\\:\u0000-\u001f\u007f?]/.test(target)) throw new Error('Use a repository path or a complete HTTPS URL');
  let decoded;
  try { decoded = decodeURIComponent(target); } catch { throw new Error('Invalid encoded repository path'); }
  if (/[\\:\u0000-\u001f\u007f%?#]/.test(decoded) || decoded.startsWith('//')) throw new Error('Invalid repository path');
  const parts = target.startsWith('/') ? [] : markdownPath.split('/').slice(0, -1);
  for (const part of decoded.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) throw new Error('A media or link path must stay inside its repository');
      parts.pop();
    } else parts.push(part);
  }
  if (!parts.length) throw new Error('A repository path must name a file');
  return parts.join('/');
}

function safeHttps(target) {
  const url = new URL(target);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Content URLs must use HTTPS without credentials');
  return url.href;
}

export function resolveReference(target, context, media = false) {
  target = target.replace(/^<|>$/g, '');
  if (/^[a-z][a-z\d+.-]*:/i.test(target)) return safeHttps(target);
  if (/^#[a-z0-9][a-z0-9-]*$/.test(target) && !media) return `#section-${target.slice(1)}`;
  const [path, fragment] = target.split('#');
  if (media && fragment) throw new Error('Repository media paths cannot contain fragments');
  const resolved = repositoryPath(path, context.markdown);
  if (media) return { repositoryPath: resolved };
  const suffix = fragment ? `#${encodeURIComponent(decodeURIComponent(fragment))}` : '';
  return `https://github.com/${context.repo}/blob/${encodeURIComponent(context.ref)}/${resolved.split('/').map(encodeURIComponent).join('/')}${suffix}`;
}

function inline(text, context) {
  const tokens = [];
  const pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((<[^>\n]+>|[^\s()]+)(?:\s+"([^"\n]*)")?\)/g;
  let previous = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > previous) tokens.push({ type: 'text', text: text.slice(previous, match.index) });
    if (match[1]) tokens.push({ type: 'code', text: match[1] });
    else if (match[2]) tokens.push({ type: 'strong', text: match[2] });
    else if (match[3]) tokens.push({ type: 'emphasis', text: match[3] });
    else tokens.push({ type: 'link', text: match[4], href: resolveReference(match[5], context) });
    previous = match.index + match[0].length;
  }
  if (previous < text.length) tokens.push({ type: 'text', text: text.slice(previous) });
  return tokens;
}

function extract(markdown) {
  const lines = markdown.replaceAll('\r\n', '\n').split('\n');
  let start = -1, end = -1, fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const delimiter = line.match(/^(`{3,}|~{3,})/);
    if (delimiter) {
      if (!fence) fence = delimiter[1];
      else if (new RegExp(`^${fence[0]}{${fence.length},}\\s*$`).test(line)) fence = null;
      continue;
    }
    if (fence) continue;
    if (line.startsWith('<!-- project-space:content')) {
      if (line !== startMarker) throw new Error('Unsupported project content version or opening marker');
      if (start !== -1) throw new Error('Use exactly one project content block');
      start = i;
    }
    if (line === endMarker) {
      if (start === -1 || end !== -1) throw new Error('Unmatched project content marker');
      end = i;
    }
  }
  if (start === -1) return null;
  if (end === -1) throw new Error('Project content needs a closing marker');
  return lines.slice(start + 1, end);
}

const tableCells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
const tableSeparator = line => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());

// A documented Markdown subset becomes data, not HTML. Unknown markup stays text.
export function parseProjectContent(markdown, context) {
  const lines = extract(markdown);
  if (!lines) return undefined;
  if (lines.join('\n').length > 100_000) throw new Error('Project content exceeds 100,000 characters');
  const blocks = [];
  const headings = new Set();
  function startsBlock(index) {
    const line = lines[index]?.trim() || '';
    return !line || /^(#{1,6}\s|`{3,}|~{3,}|[-*]\s|\d+\.\s|>\s?|---+$)/.test(line) || reference.test(line) || tableSeparator(lines[index + 1] || '');
  }
  for (let i = 0; i < lines.length;) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    const fence = line.match(/^(`{3,}|~{3,})([\w+-]*)\s*$/);
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const ref = line.match(reference);
    const item = line.match(/^([-*]|\d+\.)\s+(.+)$/);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !new RegExp(`^${fence[1][0]}{${fence[1].length},}\\s*$`).test(lines[i].trim())) code.push(lines[i++]);
      if (i === lines.length) throw new Error('Unclosed code fence in project content');
      blocks.push({ type: 'code', language: fence[2], text: code.join('\n') });
      i++;
    } else if (heading) {
      if (heading[1].length < 2 || heading[1].length > 4) throw new Error('Use level 2 to 4 headings in project content');
      const text = heading[2].replace(/\s+#+$/, '');
      const base = `section-${text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled'}`;
      let id = base, count = 1;
      while (headings.has(id)) id = `${base}-${++count}`;
      headings.add(id);
      blocks.push({ type: 'heading', level: heading[1].length, text, id });
      i++;
    } else if (ref && (ref[1] || mediaKind(ref[3]) === 'video')) {
      if (!ref[2].trim()) throw new Error('Images and videos need descriptive labels');
      const kind = ref[1] ? 'image' : 'video';
      const target = ref[3].replace(/^<|>$/g, '');
      if (mediaKind(target) !== kind) throw new Error('Images need PNG, JPEG, WebP, GIF or AVIF; videos need MP4 or WebM');
      blocks.push({ type: kind, src: resolveReference(target, context, true), text: ref[2], caption: ref[4] || '' });
      i++;
    } else if (tableSeparator(lines[i + 1] || '')) {
      const headers = tableCells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim()) {
        const cells = tableCells(lines[i++]);
        if (cells.length !== headers.length) throw new Error('Table rows must have the same number of cells');
        rows.push(cells.map(cell => inline(cell, context)));
      }
      if (headers.length > 10 || rows.length > 50) throw new Error('Tables support up to 10 columns and 50 rows');
      blocks.push({ type: 'table', headers: headers.map(cell => inline(cell, context)), rows });
    } else if (item) {
      const ordered = /\d/.test(item[1]);
      const items = [];
      while (i < lines.length) {
        const next = lines[i].trim().match(/^([-*]|\d+\.)\s+(.+)$/);
        if (!next || /\d/.test(next[1]) !== ordered) break;
        items.push(inline(next[2], context));
        i++;
      }
      blocks.push({ type: 'list', ordered, items });
    } else if (line.startsWith('>')) {
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) quote.push(lines[i++].trim().replace(/^>\s?/, ''));
      blocks.push({ type: 'quote', children: inline(quote.join(' '), context) });
    } else if (/^---+$/.test(line)) {
      blocks.push({ type: 'rule' });
      i++;
    } else {
      const paragraph = [line];
      i++;
      while (i < lines.length && !startsBlock(i)) paragraph.push(lines[i++].trim());
      blocks.push({ type: 'paragraph', children: inline(paragraph.join(' '), context) });
    }
    if (blocks.length > 200) throw new Error('Project content supports up to 200 blocks');
  }
  if (blocks.filter(block => ['image', 'video'].includes(block.type)).length > 30) throw new Error('Project content supports up to 30 media items');
  return { version: 1, blocks };
}
