# Releasing

`@canup/ui` and `@canup/cli` publish to npm via
[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers) (OIDC).
**No npm token is involved** — GitHub Actions authenticates with a short-lived
OIDC credential, and packages publish with
[provenance](https://docs.npmjs.com/generating-provenance-statements).

The two packages version in lockstep: bump them to the same version and release
them together. A release reaches developers in two steps, both run from the
**Release** workflow in the Actions tab, so a version can be tried from npm
before anyone gets it by default.

## Before a release

- The CanUp server already answers the new version, and still answers every
  version before it: Canva apps keep the `@canup/ui` they were built with.
- `packages/ui/docs/` describes the new version. It is a copy of the docs on
  canup.link, written there and pulled here, never edited by hand:

  ```sh
  pnpm docs:pull <address where the new docs are served>
  ```

  Its `llms.txt` names the version the docs are for; the tests fail when that
  is not the version in `packages/ui/package.json`, when a link leads outside
  the folder, or when a page has a picture (an agent reading the folder can't
  open one).

## Cutting a release

1. On a branch, bump the `version` in both `packages/ui/package.json` and
   `packages/cli/package.json`, update each package's `CHANGELOG.md`, and pull
   the docs. Merge to `main`.
2. Run **Release** with step `publish`. It builds, tests, and publishes both
   packages under the `next` tag, then installs them from npm into a fresh copy
   of Canva's starter kit (`scripts/try-from-npm.sh`): the versions, the docs in
   the package, each action template, and an app's code through the kit's type
   check and lint. `latest` doesn't move: `npm install @canup/ui` still gives
   the previous version. pnpm skips a version already on npm, so a re-run is
   safe.
3. Once canup.link shows the new version's docs, run **Release** with step
   `promote` and the version. It checks that the docs in the published package
   are the docs the site shows, then moves `latest` for both packages. Setting a
   tag already set changes nothing, so if one package moved and the other
   didn't, run it again.

## Rolling back

| What went wrong                   | What to do                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| The version under `next` is bad   | Fix it in a new patch version and publish that. Never unpublish: anyone who installed it would break.                          |
| The version under `latest` is bad | Put the site's docs back to the previous version, then run `promote` with that version: `latest` moves back for both packages. |

## First publish (one-time, per package)

npm Trusted Publishing can't bootstrap a package name that doesn't exist yet, so
the **first** publish of each package is manual and requires your npm 2FA:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @canup/ui publish --access public
pnpm --filter @canup/cli publish --access public
```

Then configure the trusted publisher for **each** package at
`https://www.npmjs.com/package/<name>/access` → **Trusted Publisher** →
**GitHub Actions**:

| Field                | Value                                       |
| -------------------- | ------------------------------------------- |
| Organization or user | `sparkncraft`                               |
| Repository           | `canup`                                     |
| Workflow filename    | `release.yml` _(filename only, not a path)_ |
| Environment          | _(leave blank)_                             |
| Allow npm dist-tag   | ticked _(`promote` moves `latest` with it)_ |

After that, the `release.yml` workflow publishes on its own — no token needed.

## Requirements (handled by the workflow)

- npm **≥ 11.5.1** and Node **≥ 22** — the workflow installs `npm@latest`
  because runners ship an older npm and pnpm delegates the publish to the npm CLI.
- `id-token: write` permission on the release job.
