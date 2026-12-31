# Releasing KodeCMS

How to cut a release from any computer (macOS, Linux, or Windows with WSL).
A release is: a `vX.Y.Z` tag, Docker images on ghcr.io, two server zips on the GitHub
release, and three npm packages.

## One-time setup on a new computer

| Tool | Why | Check |
|---|---|---|
| Git, Node 22, npm | Build and publish | `node -v` |
| Docker Desktop (or Docker Engine) | Build and smoke-test images and zips | `docker info` |
| GitHub CLI | Release page and zip upload | `gh auth login`, then `gh auth status` |
| ghcr.io login | Push images | `docker login ghcr.io` with a GitHub token that has `write:packages` |
| npm access | Publish the packages | A short-lived granular token at publish time (no login needed) |

```bash
git clone https://github.com/buildwithkode/kodecms.git
cd kodecms && npm install
```

## Release steps

1. **Version and changelog.** Set the same version in `package.json`, `backend/`, `frontend/`, `cli/`
   and `client/` `package.json` (and the matching `"version"` lines at the top of the three
   lockfiles), and add a `## [X.Y.Z] — YYYY-MM-DD` entry to `CHANGELOG.md`.
   `node scripts/check-versions.js` must pass. Commit and push to `main` (the pre-push hook runs
   all checks).
2. **Tag.**
   ```bash
   git tag -a vX.Y.Z -m "KodeCMS X.Y.Z" && git push origin vX.Y.Z
   ```
   If GitHub Actions is running, the tag starts `.github/workflows/release.yml`, which does steps
   3–5 by itself. Watch it in the Actions tab and skip to step 6.
3. **Draft release page.**
   ```bash
   awk '/^## \[X\.Y\.Z\]/{f=1;next} /^## \[/{f=0} f' CHANGELOG.md > /tmp/notes.md
   gh release create vX.Y.Z --title "KodeCMS X.Y.Z" --notes-file /tmp/notes.md --draft --verify-tag
   ```
4. **Images** (about 40 minutes; build from a clean copy of the tag):
   ```bash
   git clone --branch vX.Y.Z --depth 1 https://github.com/buildwithkode/kodecms.git /tmp/rel
   cd /tmp/rel && scripts/release-images.sh
   ```
5. **Server zips** (about 20 minutes, same folder): `scripts/release-zips.sh`.
   It builds both zips, smoke-tests one and attaches them to the release.
6. **npm** (same folder): `scripts/publish-npm.sh`, then paste the token when asked.
7. **Make it public:** `gh release edit vX.Y.Z --draft=false --latest`
8. **Check:** `npm view create-kodecms-app version`, the release page shows both zips, and
   `docker pull ghcr.io/buildwithkode/nodepress-backend:X.Y.Z` works.

## If something fails

- Docker Hub or ghcr.io times out: run the same script again; finished layers are reused.
- A smoke test fails: don't publish. Fix on `main`, delete the draft release and the tag
  (`git push --delete origin vX.Y.Z`), and release the next patch version.
- Never re-use a version number that reached npm.
