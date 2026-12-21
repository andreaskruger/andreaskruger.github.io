import { validateContent } from './project-data.js';

const siteRoot = new URL('../../', import.meta.url);
const mediaUrl = src => new URL(src, siteRoot).href;

function node(tag, parent, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function link(parent, text, href) {
  const element = node('a', parent, text);
  element.href = href;
  if (!href.startsWith('#')) { element.target = '_blank'; element.rel = 'noopener noreferrer'; }
  return element;
}

function renderInline(parent, tokens) {
  for (const token of tokens) {
    if (token.type === 'text') parent.append(document.createTextNode(token.text));
    else if (token.type === 'link') link(parent, token.text, token.href);
    else node({ strong: 'strong', emphasis: 'em', code: 'code' }[token.type], parent, token.text);
  }
}

export function renderProjectContent(container, content) {
  validateContent(content);
  const fragment = document.createDocumentFragment();
  for (const block of content.blocks) {
    if (block.type === 'heading') {
      node(`h${block.level}`, fragment, block.text).id = block.id;
    } else if (block.type === 'paragraph' || block.type === 'quote') {
      renderInline(node(block.type === 'quote' ? 'blockquote' : 'p', fragment), block.children);
    } else if (block.type === 'list') {
      const list = node(block.ordered ? 'ol' : 'ul', fragment);
      for (const item of block.items) renderInline(node('li', list), item);
    } else if (block.type === 'code') {
      const pre = node('pre', fragment);
      pre.tabIndex = 0;
      pre.setAttribute('aria-label', block.language ? `${block.language} code` : 'Code');
      node('code', pre, block.text);
    } else if (block.type === 'rule') {
      node('hr', fragment);
    } else if (block.type === 'table') {
      const wrapper = node('div', fragment, undefined, 'article-table');
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', 'Scrollable project table');
      const table = node('table', wrapper);
      const row = node('tr', node('thead', table));
      for (const cell of block.headers) { const th = node('th', row); th.scope = 'col'; renderInline(th, cell); }
      const body = node('tbody', table);
      for (const cells of block.rows) {
        const tr = node('tr', body);
        for (const cell of cells) renderInline(node('td', tr), cell);
      }
    } else if (block.type === 'image' || block.type === 'video') {
      const figure = node('figure', fragment);
      const src = mediaUrl(block.src);
      const media = node(block.type === 'image' ? 'img' : 'video', figure);
      if (block.type === 'image') {
        media.alt = block.text;
        media.loading = 'lazy';
        media.decoding = 'async';
        media.referrerPolicy = 'no-referrer';
      } else {
        media.controls = true;
        media.loop = true;
        media.preload = 'none';
        media.playsInline = true;
        media.setAttribute('aria-label', block.text);
      }
      const failure = node('p', figure, `${block.type === 'image' ? 'Image' : 'Video'} unavailable. Use the link below to open the original.`, 'media-failure');
      failure.hidden = true;
      media.addEventListener('error', () => { failure.hidden = false; if (block.type === 'image') media.hidden = true; });
      media.src = src;
      const caption = node('figcaption', figure);
      if (block.caption || block.type === 'video') node('span', caption, block.caption || block.text);
      link(caption, block.type === 'image' ? 'Open image' : 'Open video', src);
    }
  }
  container.replaceChildren(fragment);
}
