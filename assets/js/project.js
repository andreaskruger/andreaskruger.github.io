import { validateSnapshot } from './project-data.js';
import { renderProjectContent } from './project-content.js';

const $ = selector => document.querySelector(selector);
const id = new URL(location.href).searchParams.get('project');
const back = $('#back-to-map');
if (id) back.href = `../?project=${encodeURIComponent(id)}`;

function failure(title, description) {
  $('#article-state-title').textContent = title;
  $('#article-state-description').textContent = description;
  $('#article-state').hidden = false;
  $('#project-article').hidden = true;
}

async function load() {
  if (!id) { failure('Choose a project.', 'Open the project map to find something to explore.'); return; }
  try {
    const response = await fetch('../../data/projects.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Project data unavailable');
    const data = validateSnapshot(await response.json());
    const project = data.projects.find(project => project.id === id);
    if (!project) { failure('Project not found.', 'This project may have moved. Return to the map to see the available projects.'); return; }
    document.title = `${project.title} · Project space`;
    document.querySelector('meta[name="description"]').content = project.description;
    $('#article-title').textContent = project.title;
    $('#article-status').textContent = project.status;
    $('#article-description').textContent = project.description;
    for (const tag of project.tags) {
      const item = document.createElement('li');
      item.textContent = tag;
      $('#article-tags').append(item);
    }
    if (project.updated) {
      $('#article-updated').textContent = `Updated ${project.updated}`;
      $('#article-updated').hidden = false;
    }
    const content = project.content || { version: 1, blocks: [] };
    renderProjectContent($('#article-content'), content);
    $('#article-empty').hidden = content.blocks.length > 0;
    for (const heading of content.blocks.filter(block => block.type === 'heading' && block.level === 2)) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#${heading.id}`;
      link.textContent = heading.text;
      item.append(link);
      $('#article-sections').append(item);
    }
    $('#article-navigation').hidden = !$('#article-sections').children.length;
    $('#article-state').hidden = true;
    $('#project-article').hidden = false;
    // Hash targets are created after the JSON request, so native initial scrolling
    // needs to happen once the content exists.
    try { if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(); } catch { /* Ignore malformed fragments. */ }
  } catch { failure('The signal is quiet.', 'The project could not be loaded. Please try reloading this page.'); }
}
load();
