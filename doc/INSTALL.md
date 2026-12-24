# Installing Pinako

This guide is for running Pinako on your own machine, such as a home server
or a mini PC on your network.

## What you get

Pinako runs as four Docker containers, managed together by Docker Compose:

| Container | What it does | Needed |
|---|---|---|
| `sql` | PostgreSQL database | yes |
| `server` | the API | yes |
| `client` | the web app; also serves the image files | yes |
| `worker` | watched import folder, auto-tagging, SauceNAO | optional |

## What you need

- Docker with Docker Compose v2, on a 64-bit Intel/AMD or ARM machine.
- Memory: about 1 GB without the worker, about 4 GB with it (auto-tagging
  uses about 3 GB while it runs).
- Disk: your library, plus about 1.3 GB for the tagger model and a few GB
  for the Docker images.

## Install

1. Download Pinako:

    ```sh
    git clone https://github.com/eduard-romaniuk/pinako.git
    cd pinako
    ```

2. Create the config file and set the secret:

    ```sh
    mkdir -p local import backups
    cp server/config.yaml.dist local/config.yaml
    openssl rand -hex 32     # prints a random string to use as the secret
    ```

    Open `local/config.yaml` and replace `change` in the `secret:` line with
    that string.

    **Set the secret before you create the first account and never change it
    afterwards.** It is mixed into the stored passwords, so changing it
    later locks everyone out. Pinako doesn't start while it is still
    `change`.

    The `smtp` section is only needed for password reset e-mails; they
    also need `domain`, the address the links in them lead to. You can
    delete lines from this file to keep their defaults. Create the file
    before the first start, or Docker creates an empty folder in its place.

    `import` is the watched import folder (see
    [Watched import folder](#watched-import-folder)) and `backups` is where
    automatic backups go (see [Automatic backups](#automatic-backups)).
    Creating them yourself lets the worker, which runs as user id 1000,
    write to them; if your own user id is different (`id -u`), also run
    `sudo chown 1000:1000 import backups`.

3. Create `.env` and set the database password:

    ```sh
    cp doc/example.env .env
    ```

    Open `.env` and change `POSTGRES_PASSWORD`. Everything else in the file
    is optional: the port (8080) and where the data is kept (see
    [Where your data is](#where-your-data-is)).

4. Get the images. Either pull the published ones of the newest
    [release](https://github.com/eduard-romaniuk/pinako/releases):

    ```sh
    docker compose pull
    ```

    or build them from the source you downloaded:

    ```sh
    APP_VERSION=$(git describe --tags) docker compose build
    ```

    `APP_VERSION` is what Settings -> About shows. Without it the build
    calls itself a development build and doesn't tell you about updates.

    `docker compose build server` (or `worker`, `client`) builds only one
    image. If a change doesn't show up, build with `--no-cache`.

5. Start it:

    ```sh
    docker compose up -d
    docker compose ps          # all four should be running, sql "healthy"
    docker compose logs -f     # watch the logs, Ctrl + C to leave
    ```

6. Open `http://<address of the machine>:8080` from any computer on your
    network (`hostname -I` on the machine prints its address) and create
    the first account. It becomes the administrator. After that
    registration is closed: add people in Settings -> Users, or turn on
    registration there to let them create their own accounts. Nothing in
    the library, image files included, can be seen without signing in.

The containers start again by themselves after a reboot, as long as Docker
itself starts on boot (`sudo systemctl enable docker`).

## Running without the worker

Without the worker there is no auto-tagging, no watched import folder and no
SauceNAO lookup; everything else works. To leave it out, start the client,
which brings the server and the database with it:

```sh
docker compose up -d client
```

## On a phone or tablet

In Chrome on Android, open Pinako and choose **Install app** (or **Add to
home screen**, then **Install**) in Chrome's menu. Pinako then has its own
icon and opens without the browser's bars.

Installed, it is also in Android's Share menu: share an image, or the link of
a post on Pixiv, X and other sites, to Pinako, pick a folder and tags, and
save. A link is fetched like on the Upload page: the original image, with its
source.

This needs HTTPS with a certificate the phone trusts, for example from a
[reverse proxy](#behind-a-reverse-proxy-optional). Without it Pinako works in
the browser, but can't be installed or shared to. If you only had a shortcut
to Pinako on the home screen, remove it and install the app.

## Updating

Settings -> About shows administrators which version runs, what changed in
newer ones, and whether one of them needs something done by hand first. A mark
next to Settings in the sidebar says when there is a newer version. For this
the server asks GitHub once a day for the public list of releases; nothing
about your library is sent, and Check for updates in the same place (or
`updates.check` in `config.yaml`) turns it off.

```sh
git pull
docker compose pull        # or build, as in step 4 of Install
docker compose up -d
```

In a version number such as 1.4.2, the last part goes up for fixes, the middle
one for new features, and the first one when updating needs something from you.

To stay on one version, set it in `.env`, e.g. `PINAKO_VERSION=1.4.2`; remove
the line to follow the newest again. Going back to an older version may need a
database backup from that time, because newer versions change the database.

The server brings the database up to date when it starts. Make a backup
first (see [Backing up by hand](#backing-up-by-hand)).

## Where your data is

Each `MOUNT_...` value in `.env` is optional. Left out, Docker keeps that
data in a volume of its own (`docker volume ls`). Set to a path starting
with `/` or `./`, the data is in that folder on the machine; the data, model
and gallery-dl folders must then be writable by user id 1000
(`sudo chown -R 1000:1000 <folder>`).

| What | Where | Back up? |
|---|---|---|
| Database (items, tags, folders, users, settings changed in the app) | `MOUNT_SQL`, or volume `sql` | yes, as an export, not by copying the folder |
| Image files and thumbnails | `MOUNT_DATA`, or volume `data` | yes |
| Config and the secret | `local/config.yaml` | yes |
| Docker Compose settings | `.env` | yes |
| gallery-dl site logins (`config.json`) | `MOUNT_GALLERY_DL`, or volume `gallery-dl` | if you use them |
| Tagger model | `MOUNT_MODELS`, or volume `models` | no, it is downloaded again |
| Import folder | `MOUNT_IMPORT`, or `./import` | no, it empties as files are imported |
| Automatic backups | `MOUNT_BACKUP`, or `./backups` | it *is* the backup: keep it on another disk |

## Automatic backups

The worker backs up the library on its own, every day at 03:00 unless you
change it in **Settings → Backups** (admins). The first one runs at the
first scheduled time after backups are on; **Back up now** makes one right
away. Each backup exports the
database, then copies new and changed image files, then `local/config.yaml`
and gallery-dl's `config.json`. It keeps the newest database copy of each of
the last 7 days, 4 weeks and 6 months; image files deleted from the library
stay in the backup until no kept database copy needs them.

Set `MOUNT_BACKUP` in `.env` to a folder on **another disk**, such as a USB
disk or a shared folder from another computer, and run `docker compose up
-d` again. Without it backups go to `./backups` next to
`docker-compose.yml`, on the same disk as Pinako, which doesn't help when
that disk breaks. On Linux the worker (user id 1000) needs write access:
`sudo chown -R 1000:1000 <folder>`.

The first backup leaves a file named `.pinako-backup` in the folder. If that
file is gone later, for example because the USB disk isn't plugged in and
the folder is an empty mount point, scheduled backups stop with a warning
instead of filling up the disk under it. **Back up now** in Settings starts
over in such a folder.

The backup folder holds the secret from `config.yaml`, the SMTP password
and the SauceNAO key: keep it private.

What is in it:

```text
.pinako-backup                         marker, see above
database/pinako-20261221-030000.dump   database export (UTC time), for pg_restore
database/pinako-20261221-030000.dump.files.txt   the image files that export needs
files/                                 copy of the data folder (MOUNT_DATA)
config/config.yaml                     your local/config.yaml
config/gallery-dl-config.json          gallery-dl's config.json, if you have one
```

### Restoring from an automatic backup

Follow [Restoring, or moving to another machine](#restoring-or-moving-to-another-machine)
with these files from the backup folder:

- `config/config.yaml` is your `local/config.yaml`. `.env` is not in the
  backup; write a new one from `doc/example.env` (the database password can
  be a new one, since the database is created again).
- In step 2, `files/` is the data folder: use `/path/to/backup/files`
  where the steps say `/path/to/backup/data`.
- In step 4, the export is the newest `database/pinako-*.dump` (or an older
  one, to go back in time).
- To keep your gallery-dl site logins, copy `config/gallery-dl-config.json`
  to `config.json` in the gallery-dl folder (`MOUNT_GALLERY_DL`, or volume
  `gallery-dl`).

## Backing up by hand

```sh
# 1. Export the database into pinako.dump
docker compose exec -T sql sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_USER" -Fc -f /tmp/pinako.dump'
docker compose cp sql:/tmp/pinako.dump ./pinako.dump

# 2. Copy the image files, after the export, so every item in it has its file
#    a) MOUNT_DATA is a folder on the machine: copy that folder
sudo cp -a /var/local/pinako/data /path/to/backup/
#    b) MOUNT_DATA is not set (Docker volume): copies it to /path/to/backup/data
docker compose run --rm --no-deps -v /path/to/backup:/backup --entrypoint sh client -c 'cp -a /data /backup/'

# 3. Copy pinako.dump, local/config.yaml and .env to the same place
```

The database is exported instead of copied as a folder because the files of
a running database can't be copied safely.

## Restoring, or moving to another machine

1. On the new machine do steps 1 to 4 of [Install](#install), but copy
    `local/config.yaml` and `.env` from the backup instead of creating new
    ones. The secret and the database password have to be the same as
    before.

2. Put the image files back:

    ```sh
    # a) MOUNT_DATA is a folder on the machine
    sudo cp -a /path/to/backup/data /var/local/pinako/
    sudo chown -R 1000:1000 /var/local/pinako/data
    # b) MOUNT_DATA is not set (Docker volume)
    docker compose run --rm --no-deps --user root -v /path/to/backup:/backup --entrypoint sh server -c 'cp -a /backup/data/. /data/ && chown -R 1000:1000 /data'
    ```

3. Start only the database and wait until it is "healthy":

    ```sh
    docker compose up -d sql
    docker compose ps
    ```

4. Import the export:

    ```sh
    docker compose cp ./pinako.dump sql:/tmp/pinako.dump
    docker compose exec -T sql sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_USER" --no-owner /tmp/pinako.dump'
    ```

5. Start the rest:

    ```sh
    docker compose up -d
    ```

Import the database **before** the server starts for the first time. If the
server ran first, it created empty tables and the import fails with "already
exists" errors. In that case run `docker compose down`, remove the database
volume or folder of the new install (`docker volume rm pinako_sql`), and
start again from step 3.

## Features

### Auto-tagging

The `worker` container runs auto-tagging in the background: the WD
EVA02 large tagger (on the CPU) and, if you turn it on, a SauceNAO
lookup for the source, artist and booru tags.

- On its first start the worker downloads the tagger model from Hugging
  Face (about 1.3 GB). The Auto-tagging page shows
  the progress. Plan for about 3 GB of RAM while it runs.
- Thresholds, allow/block lists, aliases and the tag -> category map
  are in the `autotag` section of `local/config.yaml` (see
  `config.yaml.dist`); the common ones are also in Settings ->
  Auto-tagging. The built-in category map comes from Danbooru's
  tag groups; rebuild it with `scripts/fetch-danbooru-tag-groups.py`
  and `scripts/build-tag-category-map.py`.
- SauceNAO: turn it on and enter the API key (from
  https://saucenao.com/user.php) in Settings -> Auto-tagging, or set
  `saucenao.enabled: yes` and `saucenao.api_key` in `local/config.yaml`. It sends each image to saucenao.com.
  The worker keeps to the free account's limits; what's left waits for
  the quota to free up.
- After changing `config.yaml`, restart both `server` and `worker`.

### Watched import folder

The `worker` container also watches a folder: images you drop into it
(subfolders included) are added to the Inbox, and the file is deleted
once the stored copy is checked.

- By default it is the `import` folder next to `docker-compose.yml`. To
  use another one, set `MOUNT_IMPORT` in `.env`, e.g.
  `MOUNT_IMPORT=/home/me/media/art-inbox`. The worker runs as user id
  1000 and needs write access to it.
- Files that can't be imported move to `failed/` in that folder with a
  `.error.txt` note. The Import folder page lists them with a Retry
  button; deleting a file from `failed/` also clears it from the list.
- A file identical to one already in the library is deleted without a
  new item. Lookalikes are imported and noted (or failed, with
  `import_folder.similar: fail`). These settings are in Settings ->
  Import & downloads; the rest are in the `import_folder` section of
  `config.yaml`.

### Uploads from page URLs (gallery-dl)

Paste a post URL from Danbooru, Gelbooru and other sites gallery-dl
supports into the Upload page: the server fetches the original image
with its tags (by type: artist, series, character, general, meta) and
source. Plain image links work too.

- gallery-dl is built into the server image (a pinned, known-good
  version). Newer versions are installed into the gallery-dl storage, so
  a site change doesn't need a new Pinako release: use Settings ->
  Import & downloads, `docker compose run server ./pinako-admin
  --update-gallery-dl`, or `gallery_dl.auto_update` (`weekly` by
  default) in `config.yaml`.
- Site logins and options go into `config.json` in the gallery-dl
  storage (`MOUNT_GALLERY_DL`, see [Where your data is](#where-your-data-is)),
  in gallery-dl's own format; for example a Gelbooru API key:

  ```json
  {"extractor": {"gelbooru": {"api-key": "...", "user-id": "..."}}}
  ```

- Pixiv artworks work without a login: Pinako gets the originals from
  Pixiv itself. A login is needed for artist pages, bookmarks, and
  artworks Pixiv only shows to people who are signed in.
- Sites with an OAuth login (Pixiv, DeviantArt, Tumblr, ...) give you a
  refresh token with `docker compose exec server ./gallery-dl
  oauth:pixiv`; put it into `config.json`. `./gallery-dl` runs the same
  gallery-dl the server uses, with the same config, so it also helps
  to test a URL (`./gallery-dl -j <url>`).
- The artist's commentary (Danbooru, with its translation) or the post
  caption (Pixiv, X, ...) goes into the description;
  `gallery_dl.import_description: no` turns that off.
- If `MOUNT_GALLERY_DL` is set to a folder on the host, it must be
  writable by user id 1000 (`chown 1000:1000`).

### Command line tools

You can use the included `pinako-admin` script to perform various
administrative tasks such as changing or resetting a user password. To
run from docker:

```sh
docker compose run server ./pinako-admin --help
```

will give you a breakdown on all available commands, e.g.
`--backup-now` to queue a backup from a script.

## Behind a reverse proxy (optional)

Pinako is built for a home network and needs no proxy there. If you put it
behind one, for example to add HTTPS, set `PORT=127.0.0.1:8080` in `.env` so
only the proxy can reach it, and forward everything to it. For nginx:

```nginx
server {
    server_name pinako.example.com;
    client_max_body_size 1G;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Pinako has to be at the root of its address; a sub-path such as
`example.com/pinako/` is not supported.
