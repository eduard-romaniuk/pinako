"""The user's own drawings in their drawing practice history."""

import secrets
from io import BytesIO
from typing import Any, Dict, List, Optional, Tuple

import sqlalchemy as sa
from PIL import Image as PILImage
from PIL import ImageOps

from pinako import db, errors, model

# images registers the HEIF and AVIF readers Pillow needs here
from pinako.func import files, images, mime, util  # noqa: F401


class PracticeDrawingNotFoundError(errors.NotFoundError):
    pass


class InvalidPracticeDrawingIdError(errors.ValidationError):
    pass


class InvalidPracticeDrawingError(errors.ValidationError):
    pass


MIME_TYPES = (
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
    "image/avif",
)
MAX_BYTES = 50 * 1024 * 1024
MAX_PAGES = 50
# longest sides of the kept picture and its thumbnail, in pixels
MAX_SIDE = 3000
THUMBNAIL_SIDE = 480


def _path(token: str) -> str:
    return "practice-drawings/%s.webp" % token


def _thumbnail_path(token: str) -> str:
    return "practice-drawings/thumbnails/%s.webp" % token


def _url(path: str) -> str:
    return files.get_url(path)


def serialize_drawing(drawing: model.PracticeDrawing) -> Dict[str, Any]:
    return {
        "id": drawing.drawing_id,
        "sessionId": drawing.session_id,
        "position": drawing.position,
        "url": _url(_path(drawing.token)),
        "thumbnailUrl": _url(_thumbnail_path(drawing.token)),
        "width": drawing.width,
        "height": drawing.height,
        "creationTime": drawing.creation_time,
    }


def _webp(img: PILImage.Image) -> bytes:
    out = BytesIO()
    # Pillow leaves out EXIF and XMP unless they are passed here
    img.save(out, format="WEBP", quality=88, method=4)
    return out.getvalue()


def _save_picture(drawing: model.PracticeDrawing, img: PILImage.Image) -> None:
    """Saves the picture under a new name, so browsers don't show the old one.
    The old files are left for the caller to delete after committing."""
    token = secrets.token_hex(16)
    files.save(_path(token), _webp(img))
    thumbnail = img.copy()
    thumbnail.thumbnail((THUMBNAIL_SIDE, THUMBNAIL_SIDE), PILImage.LANCZOS)
    files.save(_thumbnail_path(token), _webp(thumbnail))
    drawing.token = token
    drawing.width, drawing.height = img.size


def set_content(drawing: model.PracticeDrawing, content: bytes) -> None:
    """Keeps a photo upright, at most MAX_SIDE px and without its metadata
    (phone photos carry the place they were taken)."""
    if len(content) > MAX_BYTES:
        raise InvalidPracticeDrawingError(
            "The picture is too large (at most %d MB)."
            % (MAX_BYTES // (1024 * 1024))
        )
    if mime.get_mime_type(content) not in MIME_TYPES:
        raise InvalidPracticeDrawingError(
            "A drawing must be a JPEG, PNG, WebP, HEIC or AVIF image."
        )
    try:
        img = PILImage.open(BytesIO(content))
        img.seek(0)
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info:
            # a drawing exported without its paper
            rgba = img.convert("RGBA")
            img = PILImage.new("RGB", rgba.size, "white")
            img.paste(rgba, mask=rgba.getchannel("A"))
        elif img.mode != "RGB":
            img = img.convert("RGB")
            # a profile of the old mode doesn't fit the converted pixels
            img.info.pop("icc_profile", None)
        img.thumbnail((MAX_SIDE, MAX_SIDE), PILImage.LANCZOS)
    except Exception as ex:  # noqa: BLE001
        raise InvalidPracticeDrawingError(
            "The picture could not be read."
        ) from ex
    _save_picture(drawing, img)


def rotate(drawing: model.PracticeDrawing) -> None:
    """Turns the picture 90 degrees clockwise."""
    content = files.get(_path(drawing.token))
    if content is None:
        raise PracticeDrawingNotFoundError("The drawing's file is missing.")
    img = PILImage.open(BytesIO(content))
    profile = img.info.get("icc_profile")
    img = img.transpose(PILImage.ROTATE_270)
    if profile:
        img.info["icc_profile"] = profile
    _save_picture(drawing, img)


def add_drawing(
    session: model.PracticeSession, content: bytes, position: Optional[int]
) -> Tuple[model.PracticeDrawing, Optional[str]]:
    """The new drawing, and the token of the one it replaced (if any), whose
    files the caller deletes after committing."""
    if position is not None and not 0 <= position < session.pose_count:
        raise InvalidPracticeDrawingError(
            "The session has no pose %r." % position
        )
    # one upload per session at a time, so two can't take the same pose
    db.session.query(model.PracticeSession.session_id).filter(
        model.PracticeSession.session_id == session.session_id
    ).with_for_update().one()
    query = db.session.query(model.PracticeDrawing).filter(
        model.PracticeDrawing.session_id == session.session_id
    )
    drawing = None
    if position is not None:
        drawing = query.filter(
            model.PracticeDrawing.position == position
        ).one_or_none()
    elif (
        query.filter(model.PracticeDrawing.position.is_(None)).count()
        >= MAX_PAGES
    ):
        raise InvalidPracticeDrawingError(
            "A session has at most %d pages." % MAX_PAGES
        )
    old_token = drawing.token if drawing else None
    if drawing is None:
        drawing = model.PracticeDrawing()
        drawing.session_id = session.session_id
        drawing.position = position
    set_content(drawing, content)
    drawing.creation_time = util.utcnow()
    db.session.add(drawing)
    db.session.flush()
    return drawing, old_token


def get_drawing(user: model.User, drawing_id: int) -> model.PracticeDrawing:
    """One of the user's drawings; other users' drawings are not found."""
    drawing = (
        db.session.query(model.PracticeDrawing)
        .join(
            model.PracticeSession,
            model.PracticeSession.session_id
            == model.PracticeDrawing.session_id,
        )
        .filter(model.PracticeDrawing.drawing_id == drawing_id)
        .filter(model.PracticeSession.user_id == user.user_id)
        .one_or_none()
    )
    if not drawing:
        raise PracticeDrawingNotFoundError(
            "Drawing %r not found." % drawing_id
        )
    return drawing


def get_drawings_of_item(
    user: model.User, item_id: int
) -> List[Dict[str, Any]]:
    """The user's drawings of poses of this item, oldest session first, with
    when they were drawn and whether the item was flipped."""
    rows = (
        db.session.query(
            model.PracticeDrawing, model.PracticeSession, model.PracticePose
        )
        .join(
            model.PracticeSession,
            model.PracticeSession.session_id
            == model.PracticeDrawing.session_id,
        )
        .join(
            model.PracticePose,
            sa.and_(
                model.PracticePose.session_id
                == model.PracticeDrawing.session_id,
                model.PracticePose.position == model.PracticeDrawing.position,
            ),
        )
        .filter(model.PracticeSession.user_id == user.user_id)
        .filter(model.PracticePose.item_id == item_id)
        .order_by(
            model.PracticeSession.started_at,
            model.PracticeSession.session_id,
            model.PracticePose.position,
        )
        .all()
    )
    return [
        {
            **serialize_drawing(drawing),
            "startedAt": session.started_at,
            "utcOffset": session.utc_offset,
            "flipped": pose.flipped,
        }
        for drawing, session, pose in rows
    ]


def count_by_session(session_ids: List[int]) -> Dict[int, Tuple[int, int]]:
    """(drawings of poses, sketchbook pages) of each session that has any."""
    if not session_ids:
        return {}
    return {
        session_id: (drawings, total - drawings)
        for session_id, drawings, total in db.session.query(
            model.PracticeDrawing.session_id,
            sa.func.count(model.PracticeDrawing.position),
            sa.func.count(),
        )
        .filter(model.PracticeDrawing.session_id.in_(session_ids))
        .group_by(model.PracticeDrawing.session_id)
    }


def get_tokens_of_user(user: model.User) -> List[str]:
    return [
        token
        for (token,) in db.session.query(model.PracticeDrawing.token)
        .join(
            model.PracticeSession,
            model.PracticeSession.session_id
            == model.PracticeDrawing.session_id,
        )
        .filter(model.PracticeSession.user_id == user.user_id)
    ]


def delete_files(tokens: List[str]) -> None:
    for token in tokens:
        files.delete(_path(token))
        files.delete(_thumbnail_path(token))
