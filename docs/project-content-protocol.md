# Project content protocol, version 1

Each project keeps its configured Markdown file in its own repository. Project_Manager reads that file during its existing scheduled refresh. Keep the filename registered in `config/projects.json`, such as `BalanceTriangle.md`. No second content file or production dependency is required.

Start with [the copyable template](project-template.md). Add the public content block to an existing project file, preserving its front matter, short description, and other notes.

## What becomes public

The existing supported metadata and short description remain public. Additional content is published only between these two markers, each on a line of its own.

```markdown
<!-- project-space:content v1 -->

## Overview

Text intended for the portfolio goes here.

<!-- /project-space:content -->
```

Use exactly one pair. Missing, duplicate, or unsupported version markers fail the refresh. Marker examples inside fenced code blocks do not opt a file into publication.

Everything inside the marked block, including images and videos referenced by repository paths, is intended for the **public** portfolio. This also applies when the source repository is private. The importer copies referenced media into the built website. Unmarked notes and unknown front matter fields, including `folder`, remain excluded. Ordinary links to private repository files still require GitHub access. A link does not copy its target unless it is a supported image or standalone video embed.

Files without these markers keep their current summary-only behavior. Existing filenames, tags, project IDs, source links, and map URLs remain compatible.

## Metadata and summary

Keep the existing front matter format.

```yaml
---
title: Example machine
status: active
tags:
  - robotics
  - control
git: https://github.com/owner/example-machine
updated: 2026-12-09
---
```

`title`, `status`, and `tags` are required. Tags may be an empty list. `git` and `updated` are optional. The repository URL supplies an omitted or empty `git`. Use `YYYY-MM-DD` for `updated`. Unknown fields are ignored.

Provide a short, plain summary under `## Short description`, outside the public content block. Alternatively, keep the existing `description` front matter field. The map uses this summary, not the whole article. Avoid images or video markup in the summary.

## Supported content

This is a deliberately small Markdown format, not a complete CommonMark or GitHub Markdown implementation.

| Source | Portfolio rendering |
| --- | --- |
| `## Overview`, `### Design`, `#### Detail` | Section headings. Level-two headings also populate “On this page”. |
| Paragraphs separated by a blank line | Readable paragraphs. Soft line breaks join into spaces. |
| `**bold**`, `*emphasis*`, and inline backticks | Strong text, emphasis, and inline code. Keep formatting unnested. |
| `[Documentation](https://example.com/docs)` | A link, opened in a new tab. |
| `[Design notes](docs/design.md)` | A link to the source repository at the imported revision. |
| `[Jump to results](#results)` | A link to the `## Results` section in this article. |
| `- Item`, `* Item`, or `1. Item` | Flat bullet or numbered lists, one item per line. Numbered lists start at one. |
| `> Observation` | A quotation or callout. |
| Fenced code using backticks or tildes | Literal code in a horizontally scrollable block. An optional language label is accepted. |
| Pipe tables with a `---` separator row | Tables with column headers and horizontal scrolling on small screens. |
| `---` | A section divider. |

Use plain text in headings and leave blank lines around blocks. Do not use a level-one heading inside the marked block, since the page already shows the project title. Heading anchors use lowercase words separated by hyphens, with `-2`, `-3`, and so on for repeated headings. The website prefixes the resulting HTML IDs with `section-` to avoid collisions. Copying an article section URL includes that prefix; Markdown links use the unprefixed form above.

Nested lists, nested inline formatting, task lists, reference-style links, footnotes, table alignment, escaped pipe characters inside table cells, and arbitrary embeds are not supported in v1. Unrecognized markup and raw HTML display as text. Scripts, iframes, and HTML video tags are never executed. Put code examples in fences.

## Images

Put each image on its own line, separated from neighboring content by blank lines.

```markdown
![The assembled machine viewed from the front](media/front-view.webp "Prototype with the cover removed.")
```

The bracketed text is the image's accessible description. Do not leave it empty. The optional quoted title becomes the visible caption. The reader shows the image at the article width while preserving its proportions, with an “Open image” link for a larger view. Images load lazily.

Supported formats are PNG, JPEG, WebP, GIF, and AVIF. Each repository image must be at most **8 MiB**. Export SVG diagrams as PNG or WebP for embedding. Other file formats can be linked as ordinary repository files.

Use compressed images sized for a page, usually around 1,600–2,400 pixels wide. Add another image line for another figure. The source order determines the reading order.

## Videos

A standalone link to an MP4 or WebM file becomes a video player.

```markdown
[Balancing demonstration](media/balancing-demo.mp4 "The controller recovering after a gentle push.")
```

The bracketed label names the player. The optional title becomes its caption. Videos have native playback controls, play inline on phones, and never autoplay. Once started, they loop continuously until paused. Their data is not preloaded. An “Open video” link remains available when playback fails or a browser cannot decode the file.

Each repository video must be at most **25 MiB**. Prefer an MP4 encoded with H.264 and AAC, and test playback in the browsers you expect visitors to use. The importer checks the file format and size, not the codecs or the content of a recording. Provide a text transcript below videos with meaningful speech or sound. Version 1 does not import subtitle tracks or poster images.

For larger recordings, link to a public video page or a public HTTPS media file. Links to YouTube or Vimeo pages remain ordinary links, without third-party embedded players. A video link within a sentence also stays a link.

## Paths and URLs

| Example | Meaning |
| --- | --- |
| `media/photo.png` or `./media/photo.png` | Relative to the directory containing the Markdown file. |
| `../media/photo.png` | Relative to the Markdown file, provided it stays inside the repository. |
| `/media/photo.png` | Relative to the repository root. |
| `<media/front view.png>` | A path containing spaces, enclosed in angle brackets. Percent-encoded spaces also work. |
| `https://example.com/photo.webp` | An external public resource. It is loaded directly from that host. |

Use forward slashes and exact filename case. Files must be committed to the configured repository and revision. Local Windows paths, `file:` URLs, network paths, paths escaping the repository, and URLs containing credentials are rejected. Repository media paths cannot contain query strings or fragments. External URLs must use HTTPS and end in a supported media extension before any query or fragment. Do not put credentials or temporary signed URLs in public content.

External resources are not copied, checked for availability, or authenticated by the build. They must work for visitors without a login. For files in the configured repository, prefer repository paths over GitHub `blob` or temporary `download_url` links. Git LFS pointers are rejected; use smaller ordinary Git files or a public media host.

## Rendering in Project_Manager

The map continues to show the short description and related projects. A project with nonempty public content gains a **Read project** button. It opens `/projects/detail/?project=<stable-id>`.

The reading page shows the title, status, summary, tags, update date, section navigation, and content in source order. The layout adapts to phones. Tables and code scroll horizontally inside the article. Its “Back to project map” link reselects the same project. Images and videos have separate failure messages and direct links. Missing projects and failed data requests show usable error states with a return link.

Article pages are loaded with JavaScript from the generated snapshot, like the map. They are not server-rendered, and social preview crawlers may see the generic page title rather than each project's title.

## Import and publication

1. The refresh reads only configured project files. For an opted-in article, it resolves the selected branch, tag, or commit and reads both the final Markdown and its referenced media from that commit.
2. The importer converts the public Markdown into validated content blocks. The browser builds DOM elements from those blocks using text nodes, without executing Markdown as HTML.
3. Repository media is fetched through the GitHub API using the existing read-only credential and saved under `data/media/<sha256>.<extension>`. Authentication stays in the build environment. The importer does not publish expiring GitHub download URLs or forward credentials to external media hosts.
4. The build packages the snapshot and only the media still referenced by it. Removing a reference removes that file from the next successful deployment, unless another block still references it. A local `data/media` cache may retain unreferenced files, but the build excludes them.
5. A missing file, oversized asset, invalid content block, or failed download stops the refresh. The previous snapshot and deployed site remain usable. Offline builds verify that referenced cached media exists and matches its filename hash before replacing `dist`.

Limits per project are 100,000 Markdown characters inside the block, 200 blocks, 30 media items, and tables with at most 10 columns and 50 body rows. The total repository media download budget is **100 MiB per refresh**. Repeated references to the same file within one project are downloaded once. These limits prevent a portfolio refresh from copying whole recordings or repository trees.

The importer resolves the selected commit using GitHub's SHA-only response, without downloading its file diffs. The GitHub API also supports authenticated raw blob downloads and object metadata for larger files. Authentication stays in the build. [Commit API](https://docs.github.com/en/rest/commits/commits#get-a-commit), [repository contents API](https://docs.github.com/en/rest/repos/contents), [Git blobs API](https://docs.github.com/en/rest/git/blobs#get-a-blob).

## Check and preview changes

From the Project_Manager website directory, validate a project before pushing its notes and media.

```powershell
npm.cmd run check:project -- "C:\Projects\ExampleMachine" "docs/Project.md" "owner/example-machine"
```

The check reads that repository directory without modifying it. It validates metadata, content, local media paths, file formats, and size limits. It does not check Git tracking, external URLs, or video codecs.

After the source repository has the files, run an authenticated refresh using the existing `PROJECTS_READ_TOKEN` setup, then preview.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Open `http://127.0.0.1:4173/projects/`, select the project, and choose **Read project**. Check alt text, captions, narrow screens, video playback, links, and the return to the map. `npm.cmd run build:offline` uses the saved snapshot and cached media without reading GitHub. To share that offline snapshot in a fresh checkout, keep `data/projects.json` and its referenced `data/media` files together.

Commit the source Markdown and media to the project repository. The existing hourly refresh or a manual workflow run then updates the public portfolio. Adding markers does not trigger an immediate deployment by itself.
