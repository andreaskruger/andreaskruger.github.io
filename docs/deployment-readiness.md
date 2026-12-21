# Deployment readiness

Checked locally on 2026-12-21.

The website code passes its checks and can be committed. All nine configured local project articles pass the content and media checks. Authenticated GitHub access and repository settings have not been verified, and the updated source articles and media still need publishing.

## Verified locally

- The hosting repository is `andreaskruger/andreaskruger.github.io`, on branch `main`, inside the `Project_Manager` folder.
- All 54 Node tests pass, including the control simulator, metadata importer, media validation and preview server.
- The installed-browser integration check passes for desktop and mobile layouts, waypoint editing, flight controls, collisions, the spacecraft entrance, reduced motion and navigation. It reports no JavaScript exceptions or failed local asset requests.
- The offline build succeeds. Its saved snapshot contains two projects, while the configuration lists nine. It therefore does not preview the seven added projects or their new media yet.
- All configured local articles pass the content and media check. This includes `BotSimulator.md`, which references two screenshots and a SLAM video.
- The generated MP4s use browser-compatible H.264/YUV420p and remain below the importer's 25 MiB per-video limit. Images remain below 8 MiB each.
- The existing workflow builds `dist/` and deploys it through GitHub Pages. No npm dependencies need installing for the current site scripts.

Most website files are still untracked. Commit the website source, workflow, configuration, scripts, tests and saved data in this nested repository. `dist/` is generated and ignored. No commit or push was performed during this check.

## Source content

The missing media references have been resolved locally. String Art now uses the existing `page_resources/string_art.png`, with a caption describing the generated portrait. Ten other references with no matching media were removed from the Triangle, Ball Table, Cube, Research Agent and String Art articles. Empty demonstration sections and obsolete placeholder notes were removed. The existing triangle and cube simulation videos remain referenced.

Publish the updated source articles and their referenced media to the corresponding GitHub repositories. Keeping files in local `page_resources` folders does not make them available to GitHub Actions. These local source folders have no Git repository metadata, so use their actual repository checkouts or upload the files through GitHub.

The new bot_simulator article is `BotSimulator.md`. It documents the simulator and the captured lidar SLAM run and references all three demo media files. It is registered as `bot-simulator` with source repository `andreaskruger/bot_simulator`, using the URL confirmed by the user. The entry reads `BotSimulator.md` from the default branch and does not allow snapshot fallback. Remote access has not been verified.

## GitHub setup and first deployment

1. In `andreaskruger/andreaskruger.github.io`, set **Settings > Pages > Build and deployment > Source** to **GitHub Actions**. See [GitHub's custom workflow instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
2. Add the Actions secret `PROJECTS_READ_TOKEN`. Use a fine-grained token with **Contents: Read-only** on every source repository listed in `config/projects.json`, including the newly added `andreaskruger/bot_simulator`. This workflow requires that secret even for public sources. See [repository content API permissions](https://docs.github.com/en/rest/repos/contents#get-repository-content).
3. Ensure each configured article and all its referenced media are committed to that source repository's default branch. The current configuration does not override the source branch.
4. Commit and push the website files to `main`. Review the **Refresh and publish Project space** run in Actions. It refreshes all nine sources before deploying, so both refresh and deployment must succeed.
5. Afterward, source updates are picked up by the scheduled refresh or by manually running that workflow. New local captures still need publishing to their source repositories first.

Neither `PROJECTS_READ_TOKEN` nor `GITHUB_TOKEN` was present in the local process. No authenticated refresh was attempted, and the repository's existing Actions secrets, Pages configuration and live deployment remain unverified. Do not put a token in committed files.

With a token supplied securely through the environment, `npm run build` refreshes and builds the complete site. `npm run build:offline` uses only the saved snapshot and cannot establish that source access or deployment works.
