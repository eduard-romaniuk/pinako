from datetime import datetime
from io import BytesIO
from unittest.mock import patch

import numpy as np
import pytest
from PIL import Image

from pinako import api, db, errors, model
from pinako.func import duplicates, image_hash, items


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "delete_source_files": False,
            "privileges": {
                "items:duplicates:list": model.User.RANK_REGULAR,
                "items:duplicates:dismiss": model.User.RANK_REGULAR,
            }
        }
    )


def _image(seed, size=(450, 600), fmt="PNG", crop=None):
    rng = np.random.default_rng(seed)
    pixels = (rng.random((12, 9, 3)) * 255).astype("uint8")
    image = Image.fromarray(pixels).resize((900, 1200), Image.BICUBIC)
    if crop:
        image = image.crop(crop)
    image = image.resize(size)
    out = BytesIO()
    image.save(out, fmt)
    return out.getvalue()


@pytest.fixture
def signed_item(item_factory):
    def factory(content, trashed=False):
        item = item_factory()
        item.checksum = str(id(content))
        if trashed:
            item.trashed_time = datetime(2026, 12, 1)
        db.session.add(item)
        db.session.flush()
        items.generate_item_signature(item, content)
        db.session.flush()
        return item

    return factory


def _get(context_factory, user, **params):
    with patch("pinako.func.items.serialize_item") as serialize:
        serialize.side_effect = lambda item, *_args, **_kw: item.item_id
        return api.duplicate_api.get_duplicates(
            context_factory(params={"rescan": "1", **params}, user=user)
        )


def test_finds_resized_copies(user_factory, context_factory, signed_item):
    a = signed_item(_image(1))
    b = signed_item(_image(1, size=(300, 400), fmt="JPEG"))
    signed_item(_image(2))
    result = _get(context_factory, user_factory())
    assert result["total"] == 1
    assert result["scanned"] == 3
    assert result["results"][0]["items"] == [a.item_id, b.item_id]
    assert result["results"][0]["distance"] < duplicates.LEVELS["strict"]


def test_levels(user_factory, context_factory, signed_item):
    signed_item(_image(1))
    signed_item(_image(1, crop=(30, 40, 870, 1160)))
    distance = _get(context_factory, user_factory(), level="loose")[
        "results"
    ][0]["distance"]
    for level, cutoff in duplicates.LEVELS.items():
        result = _get(context_factory, user_factory(), level=level)
        assert result["total"] == (1 if distance < cutoff else 0)


def test_bad_level(user_factory, context_factory):
    with pytest.raises(errors.ValidationError):
        _get(context_factory, user_factory(), level="fuzzy")


def test_skips_trashed_and_dismissed(
    user_factory, context_factory, signed_item
):
    user = user_factory()
    a = signed_item(_image(1))
    b = signed_item(_image(1, size=(300, 400)))
    c = signed_item(_image(3))
    d = signed_item(_image(3, size=(300, 400)))
    signed_item(_image(4))
    signed_item(_image(4, size=(300, 400)), trashed=True)
    assert _get(context_factory, user)["total"] == 2

    api.duplicate_api.dismiss_duplicate(
        context_factory(params={"ids": [d.item_id, c.item_id]}, user=user)
    )
    result = _get(context_factory, user)
    assert result["total"] == 1
    assert result["results"][0]["items"] == [a.item_id, b.item_id]
    assert result["dismissed"] == 1
    assert db.session.query(model.ItemDuplicateDismissal).one().item1_id == (
        c.item_id
    )

    # dismissing twice is fine
    api.duplicate_api.dismiss_duplicate(
        context_factory(params={"ids": [c.item_id, d.item_id]}, user=user)
    )
    assert (
        api.duplicate_api.clear_dismissed_duplicates(
            context_factory(user=user)
        )["cleared"]
        == 1
    )
    assert _get(context_factory, user)["total"] == 2


def test_paging(user_factory, context_factory, signed_item):
    for seed in range(5):
        signed_item(_image(seed))
        signed_item(_image(seed, size=(300, 400)))
    user = user_factory()
    result = _get(context_factory, user, offset=3, limit=10)
    assert result["total"] == 5
    assert len(result["results"]) == 2
    distances = [
        pair["distance"]
        for pair in _get(context_factory, user, limit=10)["results"]
    ]
    assert distances == sorted(distances)


def test_dismiss_needs_two_items(user_factory, context_factory, item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with pytest.raises(errors.ValidationError):
        api.duplicate_api.dismiss_duplicate(
            context_factory(
                params={"ids": [item.item_id]}, user=user_factory()
            )
        )
    with pytest.raises(errors.ValidationError):
        api.duplicate_api.dismiss_duplicate(
            context_factory(
                params={"ids": [item.item_id, item.item_id]},
                user=user_factory(),
            )
        )
    with pytest.raises(items.ItemNotFoundError):
        api.duplicate_api.dismiss_duplicate(
            context_factory(
                params={"ids": [item.item_id, 999]}, user=user_factory()
            )
        )


def test_dismissal_goes_with_the_item(
    user_factory, context_factory, signed_item
):
    a = signed_item(_image(1))
    b = signed_item(_image(1, size=(300, 400)))
    duplicates.dismiss(a.item_id, b.item_id)
    db.session.flush()
    items.delete(b)
    db.session.flush()
    db.session.expire_all()
    assert duplicates.count_dismissed() == 0


def test_trying_without_privileges(user_factory, context_factory):
    user = user_factory(rank=model.User.RANK_RESTRICTED)
    with pytest.raises(errors.AuthError):
        api.duplicate_api.get_duplicates(context_factory(user=user))
    with pytest.raises(errors.AuthError):
        api.duplicate_api.dismiss_duplicate(
            context_factory(params={"ids": [1, 2]}, user=user)
        )


def test_unpack_all_matches_unpack_signature():
    rng = np.random.default_rng(0)
    sigs = [
        rng.integers(-2, 3, image_hash.SIG_NUMS).astype("int8")
        for _ in range(4)
    ]
    packed = [image_hash.pack_signature(sig) for sig in sigs]
    unpacked = duplicates._unpack_all(packed)
    for i, sig in enumerate(sigs):
        assert (unpacked[i] == sig).all()
        assert (unpacked[i] == image_hash.unpack_signature(packed[i])).all()


def test_result_is_cached_until_rescan(
    user_factory, context_factory, signed_item
):
    user = user_factory()
    signed_item(_image(1))
    signed_item(_image(1, size=(300, 400)))
    assert duplicates.find_pairs(0.3) == duplicates.find_pairs(0.3)
    signed_item(_image(2))
    signed_item(_image(2, size=(300, 400)))
    assert len(duplicates.find_pairs(0.3)) == 1
    assert len(duplicates.find_pairs(0.3, rescan=True)) == 2
    assert _get(context_factory, user)["total"] == 2
