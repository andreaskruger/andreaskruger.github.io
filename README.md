# andreaskruger.github.io

https://andreaskruger.github.io/

A personal project portfolio with a welcome planet and a connected project map. The site uses plain HTML, a shared stylesheet, and JavaScript modules. Node.js handles repository metadata and packaging. There are no package dependencies to install.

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
