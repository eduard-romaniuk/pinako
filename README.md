# Pinako

Pinako is a self-hosted library for collecting, sorting and finding art.

It is a Python/PostgreSQL server with a REST API, a background worker for
imports and auto-tagging, a React + TypeScript client in `client/` and a
browser extension in `extension/`. The API is documented in
[doc/API.md](doc/API.md).

## Install

To run Pinako on your own machine with Docker Compose, follow
[doc/INSTALL.md](doc/INSTALL.md). It also covers updating, backups and moving
a library to another machine.

## Changelog

Every version and what changed in it is on the
[releases page](https://github.com/eduard-romaniuk/pinako/releases).

## Development

```sh
docker compose -f docker-compose.dev.yml up -d --build
```

This starts PostgreSQL, the API server, the background worker and the web
client on `PORT` from `.env` (see [doc/example.env](doc/example.env)). The
client's nginx serves the app, proxies `/api/` to the server and serves image
files from `/data/` to people who are signed in.

For client work with hot reload, keep that stack running and start the Vite
dev server, which forwards `/api` and `/data` to it:

```sh
cd client
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests
npm run build    # type check + production build
```

Server tests:

```sh
scripts/run-server-tests.sh [pinako/tests/api/test_info.py]
```

## License

[GPLv3](LICENSE.md). Based on [szurubooru](https://github.com/rr-/szurubooru),
copyright its authors.
