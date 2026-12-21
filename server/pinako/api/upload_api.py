from typing import Dict

from pinako import rest
from pinako.func import auth, file_uploads, gallery_dl


@rest.routes.post("/uploads/?")
def create_temporary_file(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "uploads:create")
    content = ctx.get_file("content", allow_tokens=False)
    token = file_uploads.save(content)
    return {"token": token}


@rest.routes.post("/uploads/from-url/?")
def create_temporary_files_from_url(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Fetch the images behind a URL: an image link or a post page that
    gallery-dl knows (Danbooru, Gelbooru, ...), with its tags and sources."""
    auth.verify_privilege(ctx.user, "uploads:create")
    auth.verify_privilege(ctx.user, "uploads:create:from_url")
    url = ctx.get_param_as_string("url")
    found, skipped = gallery_dl.fetch(url)
    files = []
    for fetched in found:
        token = file_uploads.save(fetched.content)
        if fetched.tag_types or fetched.description:
            file_uploads.save_metadata(
                token,
                {
                    "importer": "gallery-dl",
                    "site": fetched.site,
                    "tags": fetched.tag_types,
                    "sources": fetched.sources,
                    "description": fetched.description,
                },
            )
        preview, width, height = gallery_dl.thumbnail(fetched.content)
        files.append(
            {
                "token": token,
                "name": fetched.name,
                "size": len(fetched.content),
                "width": width or None,
                "height": height or None,
                "thumbnail": preview,
                "site": fetched.site,
                "tags": fetched.tags,
                "sources": fetched.sources,
                "description": fetched.description,
            }
        )
    return {"files": files, "skipped": skipped}


@rest.routes.get("/gallery-dl/?")
def get_gallery_dl_status(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "gallery_dl:manage")
    return gallery_dl.get_status()


@rest.routes.post("/gallery-dl/update/?")
def update_gallery_dl(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "gallery_dl:manage")
    version = ctx.get_param_as_string("version", default="") or None
    gallery_dl.update(version)
    return gallery_dl.get_status()
