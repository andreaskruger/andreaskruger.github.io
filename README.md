# andreaskruger.github.io

A personal project portfolio with a welcome planet and a connected project map. The site uses plain HTML, a shared stylesheet, and JavaScript modules. Node.js handles repository metadata and packaging. There are no package dependencies to install.

## Local preview

Use Node.js 24. From this directory, run the following commands in separate steps.

```sh
npm test
npm run build:offline
npm run preview
```

Open `http://127.0.0.1:4173`. Use the HTTP preview because JavaScript modules and project data do not load reliably through `file://`. Stop the preview with Ctrl+C.

If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`. There is no need to change the execution policy.

`npm run build:offline` uses the saved project snapshot. `npm run build` first reads the configured GitHub repositories and then creates `dist/`. `npm run sync` refreshes `data/projects.json` without packaging the website. A failed refresh leaves the previous snapshot intact.

## Repository layout

```text
index.html                   Welcome page and its planet artwork
about/index.html             About me and the distant ring systems
projects/index.html          Connected project view
projects/detail/index.html   Full project articles and media
assets/css/site.css          Shared theme and responsive layouts
assets/js/motion.js          Shared pause and reduced-motion behavior
assets/js/portal.js          Preloading and the planet zoom in both directions
assets/js/welcome.js         Moon orbits, pointer response, and entrance
assets/js/about.js           Navigation and the wider space scene
assets/js/space.js           Project browsing and map interactions
assets/js/graph.js           Tag connections and initial graph layout
assets/js/project.js         Full article page
assets/js/project-content.js Safe rendering of content blocks
assets/js/project-data.js    Shared snapshot and content validation
assets/images/favicon.svg   Site icon
config/projects.json         Project repository list
config/snapshots.json        Initial local project summaries
data/projects.json           Generated public project data
scripts/                    Metadata, build, and preview tools
tests/                      Metadata, content, media and graph checks
docs/                       Project content protocol and copyable template
.github/workflows/pages.yml Refresh and GitHub Pages deployment
dist/                       Generated website, ignored by Git
```

## Add or change projects

Edit `config/projects.json`. Each entry identifies a public or private GitHub repository and its Markdown file. The importer reads only the repositories listed in this file. For example, the current Balance Triangle entry is:

```json
{
  "id": "balance-triangle",
  "repo": "andreaskruger/Balance-Triangle",
  "markdown": "BalanceTriangle.md",
  "allowSnapshotFallback": true
}
```

Keep `id` stable so links such as `/projects/?project=balance-triangle` continue to work. `markdown` defaults to `<repository-name>.md` if omitted. The repository's default branch is used unless you specify `ref`, which may name a branch, tag, or commit.

The initial entries are Balance Triangle (`BalanceTriangle.md`) and BallTable (`BallTable.md`). Their summaries were imported from the local project notes. Local paths and other unrecognized fields were excluded. The source project folders were not modified.

`allowSnapshotFallback` is enabled for the two initial projects because their remote notes are not published yet. A missing remote file or empty repository (HTTP 404 or 409) can use its summary in `config/snapshots.json` and report a warning. With authentication, a repository access failure stops the build. Before falling back for a file-level 404, the importer verifies that the token can read the repository contents, since GitHub also uses 404 for inaccessible private resources. An unauthenticated local refresh can still use a snapshot for an unavailable repository. A successful fetch always takes priority, and the site hides the notes link while using a snapshot. Set this option to `false` or remove it once the notes are published. Rate limits, network errors, explicit authentication failures, and invalid remote metadata stop the refresh.

Use `ignoredTags` to exclude broad categories from connections. It initially contains `project`. Tags still appear in the filters and project details. Matching ignores case, duplicate tags, and extra whitespace. With the current notes, the two projects connect through `control`.

## Project Markdown format

The existing filenames and `Short description` sections are supported. Each file needs a front matter block with `title`, `status`, and `tags`. Supply the description in the named section or as a `description` field in front matter.

```markdown
---
title: Balance Triangle
status: active
tags:
  - control
  - simulation
git: https://github.com/andreaskruger/Balance-Triangle
updated: 2026-10-08
---

# Project: Balance Triangle

## Short description
A reaction-wheel triangle that balances on one vertex.
```

`git` can be empty or omitted. It then uses the configured repository URL. `updated` is optional. Descriptions stop before the next level-one or level-two heading, horizontal rule, or public content marker. Other sections are excluded unless explicitly marked for publication. Unknown metadata, including `folder`, is not exported.

The parser supports this small front matter format, not arbitrary YAML. Text fields can be plain, single-quoted, or JSON-style double-quoted strings. Tags can be an indented list or a JSON array of strings. Descriptions also support indented `>` or `|` blocks. YAML anchors, nested objects, and multiline quoted values are not supported. An empty tag list is allowed and leaves the project unconnected. Unknown fields are ignored.

Descriptions display as text. Simple bold, inline-code, and Markdown-link formatting is removed; raw HTML is never executed. Repository links must use HTTPS. Both public and private GitHub source repositories are supported. The extracted project fields become part of the public website. Repository and source-note links still require access when the repository is private.

## Rich project content

Follow the [project content protocol](docs/project-content-protocol.md) and [copyable template](docs/project-template.md) to add sections, images, videos, lists, tables, links, and code. Keep the short description for the map and put public article content between `<!-- project-space:content v1 -->` and `<!-- /project-space:content -->`. Projects with this content gain a **Read project** link to a dedicated reading page. Existing summary-only projects keep working.

Repository image and video paths resolve relative to the Markdown file, or from the repository root when prefixed with `/`. The importer copies explicitly referenced media into the public site, including media from private repositories. Only referenced cached files are packaged. External HTTPS media stays on its original host. The guide covers formats, size limits, publication boundaries, and offline previews.

Validate local notes and media with `npm.cmd run check:project -- "C:\Projects\Example" "Project.md" "owner/repository"` before committing them. This reads the source files without changing them or contacting GitHub.

## Private repository access

Create a fine-grained personal access token owned by your GitHub account. Select the project repositories listed in `config/projects.json` and set **Contents** to **Read-only**. Add it to the hosting repository under **Settings > Secrets and variables > Actions** as `PROJECTS_READ_TOKEN`. Replace the secret when the token expires or its repository access changes. [GitHub content API permissions](https://docs.github.com/en/rest/repos/contents#get-repository-content)

The refresh step on `main` receives this secret as an environment variable and checks that it is set before building. The importer uses it for authenticated GitHub API reads, including private repositories. It requests only the configured project notes, their commit metadata when publishing rich content, and media explicitly referenced in the public content block. The token stays in the build environment and is not written to the generated data, website assets, or deployment artifact.

Pull requests and manual runs on other branches validate the config and build from the saved project data. They do not receive `PROJECTS_READ_TOKEN` and do not refresh private sources. Live repository and file access are verified when the workflow runs on `main`.

For a local authenticated refresh, supply `PROJECTS_READ_TOKEN` through the process environment using your normal credential tooling, then run `npm run sync` or `npm run build`. Do not put its value in a source file. The importer prefers this variable over `GITHUB_TOKEN`; the latter remains supported for existing local workflows. Without either token, public repository reads and the explicit local snapshot fallbacks remain available.

## Automatic updates and publication

After the files are pushed to `main`, set the repository's **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The workflow tests the metadata and graph code, fetches the latest project notes, packages only the public website into `dist/`, and deploys that artifact. Pull requests test and build from saved data without deploying or reading private sources. [GitHub Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

Remote project edits are picked up by the hourly refresh, scheduled at minute 17, or by manually running **Refresh and publish Project space** in the Actions tab. This is polling, so an edit is not immediate and an already-open page needs reloading after deployment. GitHub may delay scheduled jobs and disables schedules after 60 days without activity in a public hosting repository. Re-enable the workflow if that happens. [GitHub schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

The workflow also accepts `repository_dispatch` with event type `project-updated` for a future immediate trigger from source repositories. That requires an authorized GitHub App or token with access to dispatch to this hosting repository; it is not configured in the source projects. Keep any such credential in GitHub Actions secrets. The site never sends tokens to browsers. [Repository dispatch documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#repository_dispatch)

The custom `PROJECTS_READ_TOKEN` is used only by the refresh step. GitHub Pages deployment continues to use the workflow's normal Pages permissions, not this token. Local unauthenticated public reads remain subject to GitHub API limits. If the secret is missing, authentication fails, or a refresh or validation fails, deployment stops and the previously published site stays available. [GitHub repository content API](https://docs.github.com/en/rest/repos/contents#get-repository-content)

## Motion and interaction

Both welcome moons complete one revolution every 60 seconds of active animation. Change `orbitPeriod` in `assets/js/welcome.js` to adjust this. The earlier 12-second breathing cycle and 1.3-second pointer response remain unchanged.

Every page keeps navigation on the left and Andreas Axén Krüger on the right. On narrow screens the name sits above the navigation. Project space zooms into the welcome planet and enters the map. About me zooms outward to one sparse galaxy containing six small solar systems. Its Back to space link approaches the welcome planet again, and its Project space link zooms into the project map. The map has Back into space and About me links in the upper left corner.

The zoom animates a single rasterized image of the planet, with background motion suspended during navigation to avoid repeatedly rendering the SVG's blur filters. The header stays visible while the departing artwork fades smoothly to 30% opacity at the page handoff. Return departures take 140 ms, the welcome arrival takes 800 ms, and the galaxy reveal takes 700 ms. Destination pages, modules, scene artwork, and project data are prefetched where supported, unless the browser requests data savings. Standard modified clicks still open a new tab. Paused motion and the operating system's reduced-motion preference skip transitions and background motion. Pause is remembered for the browser tab session and applies across pages. If session storage is unavailable, links still navigate normally but cannot request arrival animations on the destination page.

Each About system completes one orbit in 240 seconds of active animation. Hovering or focusing a system slows the whole galaxy to rest over one second, then opens a random engineering quip. The popup stays open while the pointer is over the system or popup, or the system has keyboard focus. Leaving closes it and restores the original speed over one second. Escape dismisses it; on touch screens, tap a system to open it and tap again or outside to close it. Quotes also work with motion paused or reduced. Edit the quips in `assets/js/about.js`, the orbit timing in `assets/js/galaxy-motion.js`, and the two placeholder biography paragraphs in `about/index.html`.

The map uses small planets with very slow drift and connections based on shared tags. Drag the background to pan, drag a planet to reposition it, and use the zoom buttons, wheel, or pinch gesture to zoom. Search and tag filters have a matching keyboard-accessible project list. Selecting a project shows its description, tags, repository link, and related projects. Escape closes the details panel. The URL identifies the selected project and can be shared.

## Learn about control

The welcome page now includes **Learn about control**. A spacecraft follows a curved approach from its central light toward the observer before the page opens at `learn-control/`. **Back into space** in the upper-left corner returns to the welcome page.

The flight lab combines a fixed angled camera, draggable waypoints, individual and remove-all controls, spacecraft mass and inertia, IMU and navigation-reference sensing, PID tuning, stationary and moving asteroids, collision reset, and repeatable run comparisons. The commanded curve passes through intermediate waypoints and stops only at the final point. **Guided example** starts with a working configuration. The numbered lessons separate sensing, feedback, tuning, drift, and route planning. It is a planar teaching model with no gravity or air drag.

See the [flight lab guide](docs/learn-about-control.md) for the controls, model assumptions, measured checks, and file layout. `npm.cmd test` includes the numerical checks. After an offline build, `npm.cmd run check:control-browser` exercises the page using an already installed Chromium browser and a temporary profile. No npm dependencies or browser downloads are required.
