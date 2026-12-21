import os
from io import BytesIO

import pytest
from PIL import Image

from pinako import api, db, errors, model
from pinako.func import practice, practice_drawings, users


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "secret": "test",
            "data_dir": str(tmpdir),
            "privileges": {
                "practice:use": model.User.RANK_REGULAR,
                "users:delete:self": model.User.RANK_REGULAR,
            },
        }
    )


@pytest.fixture
def make_ctx(context_factory, user_factory):
    users = {}

    def factory(
        params=None, files=None, who="me", rank=model.User.RANK_REGULAR
    ):
        if who not in users:
            user = user_factory(rank=rank)
            db.session.add(user)
            db.session.flush()
            users[who] = user
        return context_factory(
            params=params or {}, files=files or {}, user=users[who]
        )

    return factory


@pytest.fixture
def save(make_ctx, item_factory):
    db.session.add_all([item_factory(id=i) for i in range(1, 4)])
    db.session.flush()

    def factory(started="2026-12-09T08:30:00Z", items=(1, 2, 3), who="me"):
        return api.practice_api.create_session(
            make_ctx(
                {
                    "startedAt": started,
                    "utcOffset": 60,
                    "type": "classic",
                    "title": "Classic",
                    "settings": {},
                    "poses": [
                        {"itemId": i, "seconds": 60, "flipped": i == 2}
                        for i in items
                    ],
                },
                who=who,
            )
        )["id"]

    return factory


@pytest.fixture
def add(make_ctx):
    def factory(session_id, position=None, content=None, who="me"):
        params = {} if position is None else {"position": position}
        return api.practice_api.create_drawing(
            make_ctx(params, {"content": content or picture()}, who=who),
            {"session_id": session_id},
        )

    return factory


def picture(size=(40, 20), color="red", fmt="JPEG", mode="RGB", **kwargs):
    out = BytesIO()
    Image.new(mode, size, color).save(out, format=fmt, **kwargs)
    return out.getvalue()


def stored(tmpdir):
    """The names of the kept pictures; each has a thumbnail."""
    folder = tmpdir.join("practice-drawings")
    if not folder.check():
        return []
    names = sorted(n for n in os.listdir(str(folder)) if n != "thumbnails")
    assert names == sorted(os.listdir(str(folder.join("thumbnails"))))
    return names


def opened(tmpdir, drawing):
    name = drawing["url"].rsplit("/", 1)[1]
    return Image.open(str(tmpdir.join("practice-drawings", name)))


def get(make_ctx, session_id):
    return api.practice_api.get_session(make_ctx(), {"session_id": session_id})


def test_adding_drawings_and_pages(make_ctx, save, add, tmpdir):
    session_id = save()
    page = add(session_id)
    second = add(session_id, 1)
    first = add(session_id, 0)
    assert page["position"] is None
    assert (first["width"], first["height"]) == (40, 20)
    assert first["url"].startswith("data/practice-drawings/")
    assert [d["id"] for d in get(make_ctx, session_id)["drawings"]] == [
        first["id"],
        second["id"],
        page["id"],
    ]
    assert len(stored(tmpdir)) == 3
    listed = api.practice_api.get_sessions(make_ctx())["results"][0]
    assert (listed["drawingCount"], listed["pageCount"]) == (2, 1)
    assert "drawings" not in listed


def test_sessions_without_drawings(make_ctx, save):
    session_id = save()
    assert get(make_ctx, session_id)["drawings"] == []
    listed = api.practice_api.get_sessions(make_ctx())["results"][0]
    assert (listed["drawingCount"], listed["pageCount"]) == (0, 0)


def test_a_pose_keeps_one_drawing(make_ctx, save, add, tmpdir):
    session_id = save()
    old = add(session_id, 0)
    new = add(session_id, 0, picture((30, 30)))
    assert new["id"] == old["id"]
    assert new["url"] != old["url"]
    assert len(get(make_ctx, session_id)["drawings"]) == 1
    assert len(stored(tmpdir)) == 1


def test_replacing_a_page(make_ctx, save, add, tmpdir):
    page = add(save())
    new = api.practice_api.update_drawing(
        make_ctx(files={"content": picture((10, 50))}),
        {"drawing_id": page["id"]},
    )
    assert (new["id"], new["width"], new["height"]) == (page["id"], 10, 50)
    assert len(stored(tmpdir)) == 1


def test_photos_are_turned_upright_without_metadata(save, add, tmpdir):
    exif = Image.Exif()
    exif[0x0112] = 6  # turn 90 degrees clockwise to view
    exif[0x010F] = "Camera"
    drawing = add(save(), 0, picture(exif=exif))
    assert (drawing["width"], drawing["height"]) == (20, 40)
    assert not dict(opened(tmpdir, drawing).getexif())


def test_large_photos_are_scaled_down(save, add, tmpdir):
    drawing = add(save(), 0, picture((6000, 3000)))
    assert (drawing["width"], drawing["height"]) == (3000, 1500)
    assert opened(tmpdir, drawing).size == (3000, 1500)


def test_transparent_drawings_get_white_paper(save, add, tmpdir):
    drawing = add(
        save(), 0, picture(color=(0, 0, 0, 0), fmt="PNG", mode="RGBA")
    )
    assert min(opened(tmpdir, drawing).convert("RGB").getpixel((5, 5))) > 250


@pytest.mark.parametrize("name", ["png.png", "webp.webp", "heic.heic"])
def test_other_formats(save, add, read_asset, name):
    assert add(save(), 0, read_asset(name))["width"] > 0


def test_rotating(make_ctx, save, add, tmpdir):
    img = Image.new("RGB", (40, 20), "white")
    img.paste("black", (0, 0, 20, 20))  # the left half
    out = BytesIO()
    img.save(out, format="PNG")
    old = add(save(), 0, out.getvalue())
    new = api.practice_api.rotate_drawing(
        make_ctx(), {"drawing_id": old["id"]}
    )
    assert (new["width"], new["height"]) == (20, 40)
    assert new["url"] != old["url"]
    turned = opened(tmpdir, new).convert("L")
    # clockwise: the left half is on top now
    assert turned.getpixel((10, 5)) < 50 < 200 < turned.getpixel((10, 35))
    assert len(stored(tmpdir)) == 1


def test_deleting_a_drawing(make_ctx, save, add, tmpdir):
    session_id = save()
    drawing = add(session_id, 0)
    api.practice_api.delete_drawing(make_ctx(), {"drawing_id": drawing["id"]})
    assert get(make_ctx, session_id)["drawings"] == []
    assert stored(tmpdir) == []


def test_drawings_go_with_their_session(make_ctx, save, add, tmpdir):
    session_id = save()
    add(session_id, 0)
    add(session_id)
    kept = add(save(), 0)
    db.session.expire_all()
    api.practice_api.delete_session(make_ctx(), {"session_id": session_id})
    assert db.session.query(model.PracticeDrawing).count() == 1
    assert stored(tmpdir) == [kept["url"].rsplit("/", 1)[1]]


def test_drawings_go_with_their_user(make_ctx, save, add, tmpdir, monkeypatch):
    monkeypatch.setattr(users, "verify_password", lambda *_: None)
    add(save(), 0)
    add(save(who="other"), 0, who="other")
    user = make_ctx().user
    api.user_api.delete_user(
        make_ctx({"version": user.version}), {"user_name": user.name}
    )
    assert db.session.query(model.PracticeDrawing).count() == 1
    assert len(stored(tmpdir)) == 1


def test_drawings_of_an_item_over_time(make_ctx, save, add):
    late = save("2026-12-09T08:00:00Z", items=(1, 2))
    early = save("2026-10-12T08:00:00Z", items=(3, 2))
    theirs = save(who="other")
    newest = add(late, 1)
    oldest = add(early, 1)
    add(early, 0)
    add(early)
    add(theirs, 1, who="other")
    results = api.practice_api.get_drawings(make_ctx({"item": 2}))["results"]
    assert [d["id"] for d in results] == [oldest["id"], newest["id"]]
    assert results[0]["sessionId"] == early
    assert results[0]["flipped"] is True
    assert results[0]["utcOffset"] == 60
    assert results[0]["startedAt"].year == 2026


def test_a_drawing_stays_when_its_item_is_deleted(make_ctx, save, add):
    session_id = save()
    add(session_id, 0)
    db.session.query(model.Item).filter(model.Item.item_id == 1).delete()
    db.session.expire_all()
    got = get(make_ctx, session_id)
    assert got["poses"][0]["itemId"] is None
    assert len(got["drawings"]) == 1


@pytest.mark.parametrize("position", [-1, 3])
def test_unknown_poses(save, add, position, tmpdir):
    with pytest.raises(practice_drawings.InvalidPracticeDrawingError):
        add(save(), position)
    assert stored(tmpdir) == []


@pytest.mark.parametrize(
    "name", ["text.txt", "gif.gif", "mp4.mp4", "png-broken.png"]
)
def test_bad_files(save, add, read_asset, name, tmpdir):
    with pytest.raises(practice_drawings.InvalidPracticeDrawingError):
        add(save(), 0, read_asset(name))
    assert stored(tmpdir) == []


def test_a_bad_replacement_keeps_the_old_drawing(make_ctx, save, add, tmpdir):
    drawing = add(save(), 0)
    with pytest.raises(practice_drawings.InvalidPracticeDrawingError):
        api.practice_api.update_drawing(
            make_ctx(files={"content": b"nope"}),
            {"drawing_id": drawing["id"]},
        )
    assert stored(tmpdir) == [drawing["url"].rsplit("/", 1)[1]]


def test_limits(save, add, monkeypatch):
    session_id = save()
    monkeypatch.setattr(practice_drawings, "MAX_PAGES", 1)
    add(session_id)
    with pytest.raises(practice_drawings.InvalidPracticeDrawingError):
        add(session_id)
    monkeypatch.setattr(practice_drawings, "MAX_BYTES", 10)
    with pytest.raises(practice_drawings.InvalidPracticeDrawingError):
        add(session_id, 0)


def test_drawings_are_private(make_ctx, save, add):
    session_id = save()
    drawing = add(session_id, 0)
    with pytest.raises(practice.PracticeSessionNotFoundError):
        add(session_id, 0, who="other")
    params = {"drawing_id": drawing["id"]}
    for endpoint in (
        api.practice_api.rotate_drawing,
        api.practice_api.update_drawing,
        api.practice_api.delete_drawing,
    ):
        with pytest.raises(practice_drawings.PracticeDrawingNotFoundError):
            endpoint(
                make_ctx(files={"content": picture()}, who="other"), params
            )


def test_privilege(make_ctx):
    anon = dict(who="anon", rank=model.User.RANK_RESTRICTED)
    with pytest.raises(errors.AuthError):
        api.practice_api.get_drawings(make_ctx({"item": 1}, **anon))
    for endpoint in (
        api.practice_api.create_drawing,
        api.practice_api.update_drawing,
        api.practice_api.rotate_drawing,
        api.practice_api.delete_drawing,
    ):
        with pytest.raises(errors.AuthError):
            endpoint(make_ctx(**anon), {"session_id": 1, "drawing_id": 1})
