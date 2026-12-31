# Project space

[My page](andreaskruger.github.io)

A personal portfolio with a connected project map and an interactive spacecraft control lab.

## Overview

The site uses HTML, CSS and JavaScript modules. Node.js imports project articles and builds the deployable site, with no npm dependencies to install. **Learn about control** uses the same planet zoom as the project page.

Project repositories are listed in `config/projects.json`. Each supplies `page_resources/README.md` and the images or videos it references. Use the [article template](docs/project-template/README.md) when adding a project. Only content inside the article's `project-space:content v1` markers becomes public.

## Status

Project browsing, article media and the control lab are implemented. Nine projects are configured. The saved offline snapshot currently contains only two summaries; a successful source refresh is needed to show all nine articles.

## Setup

Use Node.js 24. From this directory:

```sh
npm test
npm run build:offline
npm run preview
```

Open `http://127.0.0.1:4173`. Use `npm.cmd` if PowerShell blocks `npm.ps1`. `npm run build` refreshes the source repositories and creates `dist/`; the offline build uses saved data.

For GitHub Pages, publish each source article and its media first. In the website repository, select **GitHub Actions** as the Pages source and add the `PROJECTS_READ_TOKEN` Actions secret with Contents read access to all configured repositories. The workflow requires this secret. Push the site source to `main` and check the deployment run. Remote access and Pages settings have not been verified locally.
