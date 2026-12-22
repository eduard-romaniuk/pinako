# Pinako

Pinako is a self-hosted library for collecting, sorting and finding art. It is
built for the owner's own library first, and is open source so others can
run it too. This file holds the rules for working on it.

## Principles

- **Its own product.** Pinako follows its own vision. When a task points to
  another app as an example, take the idea it shows, not the whole design, and
  don't copy other apps' features or looks unless asked.
- **No backward compatibility.** Change the API, config and data model freely.
  Delete old code instead of keeping it alongside the new. Don't add shims,
  deprecation paths or settings to preserve old behaviour.
- **Images only.** Stills plus animated GIF/WebP. No video, Flash or audio.
- **A library, not a community site.** Features serve people sorting and finding
  their own art. Comments, voting, safety ratings and similar features were
  left out on purpose.
- **Multi-user stays.** Users, ranks and permissions are kept so the app can be
  released and used by more than one person. Don't assume a single user: keep
  per-user data per user (e.g. preferences), and put new actions behind privileges
  in `config.yaml.dist`.
- **Modern and dark.** Dark theme by default with a light option.
  Use the design tokens in `client/src/styles/tokens.css` (dark `#161616`,
  ochre accent `#d9a441`, kept for selection and the practice timer; Inter
  and Space Grotesk) and the shared components in
  `client/src/components/ui` rather than one-off styles.

## How we work

- **Discuss first.** Talk through a feature and agree on it before writing code.
  When a choice changes how the feature behaves, ask the owner; for small details,
  pick a sensible default and say which one you picked.
- **Spec before code.** Once the discussion settles, write a short spec for
  approval: what the feature does and how it looks, edge cases, defaults, and a
  brief technical outline (schema, API, worker and client changes). Post it on
  the feature's task. Build only after the owner approves it; if the plan
  changes much while building, update the spec and say so.
- **Mockups before new screens.** A new page or a big new panel gets a mockup
  for approval before it is built.
- **One feature per branch and PR.** Keep PRs focused; split a large feature
  into a few commits that each make sense on their own.
- **Rebase and merge.** Master stays linear: no merge commits, no squash merges.
- **Commit messages** are one short sentence in the imperative, e.g.
  "Add the Duplicates page". They are the changelog, so write the title for
  someone who uses Pinako.
- **Every push to master is a release.** CI gives it the next version, by
  default a patch (1.2.0 -> 1.2.1). Add a line to the commit message's body for
  more: `Version: minor` for a new feature (one commit of the PR is enough),
  or `Upgrade-Note: <what to do>` when whoever updates has to do something by
  hand, such as edit `.env` or `config.yaml`; that makes it a major version.
  `scripts/release.py` reads these lines and the PR check catches typos. Never
  write a version number into a file: the git tag is the only place it lives.
- **Close the task when it ships.** When work done in a PR finishes a task from
  the task list, close or tick it.
- **Server and client together.** A feature that needs both ships both in the
  same PR, with `doc/API.md` updated for any API change.

## Local-only files

- Put scripts, notes, data and config that must never be committed in `local/`
  at the repo root. It is in `.gitignore`. It holds `local/config.yaml`
  (server config overrides and secrets, e.g. the SauceNAO key), which Docker
  Compose mounts into the server and worker.
- `.env` stays at the repo root, where Docker Compose reads it; it is
  gitignored too. `doc/example.env` is the committed template.

## Stack and layout

- `server/`: Python, a custom REST layer on SQLAlchemy + PostgreSQL, Alembic
  migrations in `server/pinako/migrations/versions/`. Admin CLI:
  `server/pinako-admin` (must keep LF line endings).
- `server/pinako/worker/`: the background worker (job queue in the
  database): import folder, auto-tagging (WD tagger, ONNX), SauceNAO,
  thumbnail rebuilds, disk usage and backups. Runs as its own image.
- `client/`: React + TypeScript + Vite, TanStack Query, React Router, CSS
  modules. Code is grouped by feature in `client/src/features/`.
- `extension/`: the browser extension (Manifest V3, React + TypeScript +
  Vite). It imports the client's design tokens and helpers, and its zip is
  built into the client image.
- Deploy: Docker Compose; on every push to master CI runs the checks, publishes
  the server, worker and client images to GHCR (`pinako-server`,
  `pinako-worker`, `pinako-client`) and creates a GitHub release.

## Database migrations

The whole 1.0 schema is one migration, `0001_initial_schema.py`. New schema
changes stack on top as new numbered migrations (`0002_...`); don't edit
migrations that have already been merged.

## Commands

```sh
# Full stack (PostgreSQL, server, worker, client) on PORT from .env
docker compose -f docker-compose.dev.yml up -d --build
docker compose -f docker-compose.dev.yml restart worker   # after worker changes

# Client, with hot reload against the running stack
cd client && npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (vitest)
npm run build      # type check + production build

# Server tests and lint
scripts/run-server-tests.sh [pinako/tests/api/test_info.py]
cd server && ruff check pinako pinako-admin

# Version and release notes script
python scripts/test_release.py
```

Before opening a PR, run the server tests and `ruff check` for server
changes and `npm test` + `npm run build` for client changes.
