from datetime import datetime

import pytest

from pinako import db, errors, model, search


@pytest.fixture
def note_factory():
    def factory(text="..."):
        return model.ItemNote(polygon="...", text=text)

    return factory


@pytest.fixture
def executor():
    return search.Executor(search.configs.ItemSearchConfig())


@pytest.fixture
def verify_unpaged(executor):
    def verify(input, expected_item_ids, test_order=False):
        actual_count, actual_items = executor.execute(
            input, offset=0, limit=100
        )
        actual_item_ids = list([p.item_id for p in actual_items])
        if not test_order:
            actual_item_ids = sorted(actual_item_ids)
            expected_item_ids = sorted(expected_item_ids)
        assert actual_item_ids == expected_item_ids
        assert actual_count == len(expected_item_ids)

    return verify


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("id:1", [1]),
        ("id:3", [3]),
        ("id:1,3", [1, 3]),
    ],
)
def test_filter_by_id(verify_unpaged, item_factory, input, expected_item_ids):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("tag:t1", [1]),
        ("tag:t2", [2]),
        ("tag:t1,t2", [1, 2]),
        ("tag:t4a", [4]),
        ("tag:t4b", [4]),
    ],
)
def test_filter_by_tag(
    verify_unpaged, item_factory, tag_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.tags = [tag_factory(names=["t1"])]
    item2.tags = [tag_factory(names=["t2"])]
    item3.tags = [tag_factory(names=["t3"])]
    item4.tags = [tag_factory(names=["t4a", "t4b"])]
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("source:pixiv", [1, 2]),
        ("source:page", [2]),
        ("source:pixiv*/2", [2]),
        ("-source:pixiv", [3]),
    ],
)
def test_filter_by_source(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.sources = [model.ItemSource(position=0, text="https://pixiv.net/1")]
    item2.sources = [
        model.ItemSource(position=0, text="Artbook, page 12"),
        model.ItemSource(position=1, text="https://pixiv.net/2"),
    ]
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("site:pixiv", [1, 2]),
        ("site:x", [2]),
        ("site:other", [3]),
        ("site:x,other", [2, 3]),
        ("-site:x", [1, 3, 4]),
        ("site:pixiv -site:x", [1]),
        ("source-count:0", [4]),
        ("source-count:1..", [1, 2, 3]),
        ("-source-count:0", [1, 2, 3]),
    ],
)
def test_filter_by_site(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.sources = [model.ItemSource(position=0, text="https://pixiv.net/1")]
    item2.sources = [
        model.ItemSource(position=0, text="https://i.pximg.net/2.png"),
        model.ItemSource(position=1, text="https://twitter.com/a/status/2"),
    ]
    item3.sources = [model.ItemSource(position=0, text="Artbook, page 12")]
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("uploader:", [4]),
        ("uploader:u1", [1]),
        ("uploader:u3", [3]),
        ("uploader:u1,u3", [1, 3]),
        ("upload:", [4]),
        ("upload:u1", [1]),
        ("upload:u3", [3]),
        ("upload:u1,u3", [1, 3]),
        ("submit:", [4]),
        ("submit:u1", [1]),
        ("submit:u3", [3]),
        ("submit:u1,u3", [1, 3]),
    ],
)
def test_filter_by_uploader(
    verify_unpaged, item_factory, user_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.user = user_factory(name="u1")
    item2.user = user_factory(name="u2")
    item3.user = user_factory(name="u3")
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("tag-count:1", [1]),
        ("tag-count:3", [3]),
        ("tag-count:1,3", [1, 3]),
    ],
)
def test_filter_by_tag_count(
    verify_unpaged, item_factory, tag_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.tags = [tag_factory()]
    item2.tags = [tag_factory(), tag_factory()]
    item3.tags = [tag_factory(), tag_factory(), tag_factory()]
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("note-count:1", [1]),
        ("note-count:3", [3]),
        ("note-count:1,3", [1, 3]),
    ],
)
def test_filter_by_note_count(
    verify_unpaged, item_factory, note_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.notes = [note_factory()]
    item2.notes = [note_factory(), note_factory()]
    item3.notes = [note_factory(), note_factory(), note_factory()]
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("note-text:*", [1, 2, 3]),
        ("note-text:text2", [2]),
        ("note-text:text3*", [3]),
        ("note-text:text3a,text2", [2, 3]),
    ],
)
def test_filter_by_note_text(
    verify_unpaged, item_factory, note_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.notes = [note_factory(text="text1")]
    item2.notes = [note_factory(text="text2"), note_factory(text="text2")]
    item3.notes = [note_factory(text="text3a"), note_factory(text="text3b")]
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("type:image", [1]),
        ("type:anim", [2]),
        ("type:animation", [2]),
        ("type:gif", [2]),
    ],
)
def test_filter_by_type(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item1.type = model.Item.TYPE_IMAGE
    item2.type = model.Item.TYPE_ANIMATION
    db.session.add_all([item1, item2])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


def test_filter_by_invalid_type(executor):
    with pytest.raises(errors.SearchError):
        executor.execute("type:invalid", offset=0, limit=100)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("ext:png", [1]),
        ("ext:PNG", [1]),
        ("extension:png", [1]),
        ("ext:jpg", [2]),
        ("ext:jpeg", [2]),
        ("ext:png,gif", [1, 3]),
        ("-ext:gif", [1, 2]),
        ("ext:webp", []),
    ],
)
def test_filter_by_extension(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.mime_type = "image/png"
    item2.mime_type = "image/jpeg"
    item3.mime_type = "image/gif"
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


def test_filter_by_invalid_extension(executor):
    with pytest.raises(errors.SearchError):
        executor.execute("ext:xyz", offset=0, limit=100)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("content-checksum:checksum1", [1]),
        ("content-checksum:checksum3", [3]),
        ("content-checksum:checksum1,checksum3", [1, 3]),
    ],
)
def test_filter_by_content_checksum(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.checksum = "checksum1"
    item2.checksum = "checksum2"
    item3.checksum = "checksum3"
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("file-size:100", [1]),
        ("file-size:102", [3]),
        ("file-size:100,102", [1, 3]),
    ],
)
def test_filter_by_file_size(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.file_size = 100
    item2.file_size = 101
    item3.file_size = 102
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("image-width:100", [1]),
        ("image-width:200", [2]),
        ("image-width:100,300", [1, 3]),
        ("image-height:200", [1]),
        ("image-height:100", [2]),
        ("image-height:200,300", [1, 3]),
        ("image-area:20000", [1, 2]),
        ("image-area:90000", [3]),
        ("image-area:20000,90000", [1, 2, 3]),
        ("image-ar:1", [3]),
        ("image-ar:..0.9", [1, 4]),
        ("image-ar:1.1..", [2]),
        ("image-ar:1/1..1/1", [3]),
        ("image-ar:1:1..1:1", [3]),
        ("image-ar:0.62..0.63", [4]),
    ],
)
def test_filter_by_image_size(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.canvas_width = 100
    item1.canvas_height = 200
    item2.canvas_width = 200
    item2.canvas_height = 100
    item3.canvas_width = 300
    item3.canvas_height = 300
    item4.canvas_width = 480
    item4.canvas_height = 767
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


def test_filter_by_invalid_aspect_ratio(executor):
    with pytest.raises(errors.SearchError):
        executor.execute("image-ar:1:1:1", offset=0, limit=100)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("creation-date:2014", [1]),
        ("creation-date:2016", [3]),
        ("creation-date:2014,2016", [1, 3]),
        ("creation-time:2014", [1]),
        ("creation-time:2016", [3]),
        ("creation-time:2014,2016", [1, 3]),
        ("date:2014", [1]),
        ("date:2016", [3]),
        ("date:2014,2016", [1, 3]),
        ("time:2014", [1]),
        ("time:2016", [3]),
        ("time:2014,2016", [1, 3]),
    ],
)
def test_filter_by_creation_time(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.creation_time = datetime(2014, 1, 1)
    item2.creation_time = datetime(2015, 1, 1)
    item3.creation_time = datetime(2016, 1, 1)
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("date:today", [1]),
        ("date:7d", [1, 2]),
        ("date:30d", [1, 2, 3]),
        ("date:this-year", [1, 2, 3]),
        ("date:2016-12-01..2016-12-31", [1, 2, 3]),
        ("date:2016-12-20..", [1, 2]),
        ("date:..2016-12-24", [3, 4]),
        ("-date:7d", [3, 4]),
    ],
)
def test_filter_by_relative_creation_time(
    verify_unpaged, item_factory, fake_datetime, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.creation_time = datetime(2016, 12, 31, 23, 59, 59, 500000)
    item2.creation_time = datetime(2016, 12, 25)
    item3.creation_time = datetime(2016, 12, 5)
    item4.creation_time = datetime(2015, 12, 31)
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    with fake_datetime("2016-12-31 23:59:59.9"):
        verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("last-edit-date:2014", [1]),
        ("last-edit-date:2016", [3]),
        ("last-edit-date:2014,2016", [1, 3]),
        ("last-edit-time:2014", [1]),
        ("last-edit-time:2016", [3]),
        ("last-edit-time:2014,2016", [1, 3]),
        ("edit-date:2014", [1]),
        ("edit-date:2016", [3]),
        ("edit-date:2014,2016", [1, 3]),
        ("edit-time:2014", [1]),
        ("edit-time:2016", [3]),
        ("edit-time:2014,2016", [1, 3]),
    ],
)
def test_filter_by_last_edit_time(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.last_edit_time = datetime(2014, 1, 1)
    item2.last_edit_time = datetime(2015, 1, 1)
    item3.last_edit_time = datetime(2016, 1, 1)
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input",
    [
        "sort:random",
        "sort:id",
        "sort:name",
        "sort:extension",
        "sort:ext",
        "sort:tag-count",
        "sort:note-count",
        "sort:file-size",
        "sort:image-width",
        "sort:width",
        "sort:image-height",
        "sort:height",
        "sort:image-area",
        "sort:area",
        "sort:creation-date",
        "sort:creation-time",
        "sort:date",
        "sort:time",
        "sort:last-edit-date",
        "sort:last-edit-time",
        "sort:edit-date",
        "sort:edit-time",
    ],
)
def test_sort_tokens(verify_unpaged, item_factory, input):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, [1, 2, 3])


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("sort:name", [3, 1, 2, 4]),
        ("sort:name,asc", [3, 1, 2, 4]),
        ("sort:name,desc", [2, 1, 3, 4]),
    ],
)
def test_sort_by_name(verify_unpaged, item_factory, input, expected_item_ids):
    names = {1: "beta", 2: "Gamma", 3: "alpha", 4: None}
    items = []
    for item_id, name in names.items():
        item = item_factory(id=item_id)
        item.name = name
        items.append(item)
    db.session.add_all(items)
    db.session.flush()
    verify_unpaged(input, expected_item_ids, test_order=True)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("sort:extension", [3, 2, 1, 4]),
        ("sort:ext,desc", [4, 1, 2, 3]),
    ],
)
def test_sort_by_extension(
    verify_unpaged, item_factory, input, expected_item_ids
):
    mime_types = {
        1: "image/png",
        2: "application/x-krita",
        3: "image/gif",
        4: "image/vnd.adobe.photoshop",
    }
    items = []
    for item_id, mime_type in mime_types.items():
        item = item_factory(id=item_id)
        item.mime_type = mime_type
        items.append(item)
    db.session.add_all(items)
    db.session.flush()
    verify_unpaged(input, expected_item_ids, test_order=True)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("", [1, 2, 3, 4]),
        ("t1", [1]),
        ("t2", [2]),
        ("t1,t2", [1, 2]),
        ("t4a", [4]),
        ("t4b", [4]),
    ],
)
def test_anonymous(
    verify_unpaged, item_factory, tag_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.tags = [tag_factory(names=["t1"])]
    item2.tags = [tag_factory(names=["t2"])]
    item3.tags = [tag_factory(names=["t3"])]
    item4.tags = [tag_factory(names=["t4a", "t4b"])]
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("category:cat1", [1, 2, 3]),
        ("category:cat2", [3, 4]),
    ],
)
def test_search_by_tag_category(
    verify_unpaged,
    item_factory,
    tag_factory,
    tag_category_factory,
    input,
    expected_item_ids,
):
    cat1 = tag_category_factory(name="cat1")
    cat2 = tag_category_factory(name="cat2")
    tag1 = tag_factory(names=["t1"], category=cat1)
    tag2 = tag_factory(names=["t2"], category=cat1)
    tag3 = tag_factory(names=["t3"], category=cat2)

    item1 = item_factory(id=1)
    item1.tags.append(tag1)

    item2 = item_factory(id=2)
    item2.tags.append(tag2)

    item3 = item_factory(id=3)
    item3.tags.append(tag1)
    item3.tags.append(tag3)

    item4 = item_factory(id=4)
    item4.tags.append(tag3)

    item5 = item_factory(id=5)

    db.session.add_all(
        [
            tag1,
            tag2,
            tag3,
            item1,
            item2,
            item3,
            item4,
            item5,
        ]
    )
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("description:sketch", [1, 2]),
        ("description:SKETCH", [1, 2]),
        ("desc:colour*study", [2]),
        ("-description:sketch", [3]),
    ],
)
def test_filter_by_description(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.description = "A quick sketch"
    item2.description = "Sketch for a\ncolour study"
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("name:frieren", [1, 2]),
        ("name:FRIEREN", [1, 2]),
        ("name:field*flowers", [1]),
        ("-name:frieren", [3, 4]),
    ],
)
def test_filter_by_name(
    verify_unpaged, item_factory, input, expected_item_ids
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item1.name = "frieren_field_of_flowers"
    item2.name = "Frieren sketch"
    item3.name = "hand_study"
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


def _set_colors(item, *entries, primary=()):
    from pinako.func import colors

    item.colors = [
        model.ItemColor(
            rank=rank,
            primary=color in primary,
            color=color,
            lab_l=colors.hex_to_lab(color)[0],
            lab_a=colors.hex_to_lab(color)[1],
            lab_b=colors.hex_to_lab(color)[2],
            ratio=ratio,
        )
        for rank, (color, ratio) in enumerate(entries)
    ]


@pytest.fixture
def colored_items(item_factory):
    item1 = item_factory(id=1)  # mostly blue
    item2 = item_factory(id=2)  # red with a little blue
    item3 = item_factory(id=3)  # dark blue
    item4 = item_factory(id=4)  # no colours yet
    _set_colors(item1, ("#1e64c8", 0.7), ("#ffffff", 0.3))
    _set_colors(item2, ("#d32f2f", 0.98), ("#1e64c8", 0.02))
    _set_colors(item3, ("#0b2a66", 0.6), ("#d32f2f", 0.4))
    db.session.add_all([item1, item2, item3, item4])
    db.session.flush()


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("color:1e64c8", [1]),
        ("color:#1e64c8", [1]),
        ("color:1f66ca", [1]),
        ("color:blue", [1]),
        ("color:blue~50", [1, 3]),
        ("colour:red", [2, 3]),
        ("color:red,white", [1, 2, 3]),
        ("color:red color:0b2a66", [3]),
        ("-color:red", [1, 4]),
        ("color:fff", [1]),
    ],
)
def test_filter_by_color(
    verify_unpaged, colored_items, input, expected_item_ids
):
    verify_unpaged(input, expected_item_ids)


@pytest.mark.parametrize(
    "input",
    ["color:nope", "color:12345", "color:red~0", "color:red~x", "color:1..2"],
)
def test_filter_by_invalid_color(executor, input):
    with pytest.raises(errors.SearchError):
        executor.execute(input, offset=0, limit=100)


def test_sort_by_color(verify_unpaged, colored_items):
    verify_unpaged("color:red sort:color", [2, 3], test_order=True)
    verify_unpaged("color:1e64c8~40 sort:color", [1, 3], test_order=True)


def test_sort_by_color_needs_a_color_filter(executor):
    with pytest.raises(errors.SearchError):
        executor.execute("sort:color", offset=0, limit=100)


def test_primary_colour_matches_whatever_its_share(
    item_factory, verify_unpaged
):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    _set_colors(item1, ("#ffffff", 0.995), ("#d32f2f", 0.005))
    _set_colors(
        item2, ("#ffffff", 0.995), ("#d32f2f", 0.005), primary=("#d32f2f",)
    )
    _set_colors(item3, ("#d32f2f", 0.5), ("#ffffff", 0.5))
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    verify_unpaged("color:red", [2, 3])
    # a primary colour sorts as if it covered the whole image
    verify_unpaged("color:red sort:color", [2, 3], test_order=True)


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        ("ext:psd", [1]),
        ("ext:clip", [2]),
        ("ext:kra,ora", [3, 4]),
        ("ext:png", [5]),
    ],
)
def test_filter_by_extension_of_art_files(
    verify_unpaged, item_factory, input, expected_item_ids
):
    for item_id, mime_type in enumerate(
        [
            "image/vnd.adobe.photoshop",
            "application/x-clip-studio-paint",
            "application/x-krita",
            "image/openraster",
            "image/png",
        ],
        1,
    ):
        item = item_factory(id=item_id)
        item.mime_type = mime_type
        db.session.add(item)
    db.session.flush()
    verify_unpaged(input, expected_item_ids)


def test_random_order_is_not_cached(executor, item_factory):
    db.session.add_all([item_factory(id=i) for i in range(1, 21)])
    db.session.flush()
    orders = {
        tuple(p.item_id for p in executor.execute("sort:random", 0, 5)[1])
        for _ in range(10)
    }
    assert len(orders) > 1


@pytest.fixture
def text_items(item_factory, note_factory):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item4 = item_factory(id=4)
    item5 = item_factory(id=5)
    item1.name = "dragon_sketch_02"
    item2.name = "Dragon"
    item2.description = "A rough Sketch of a 50% scale"
    item3.name = "castle"
    item3.notes = [note_factory(text="the dragon sleeps here")]
    item4.name = "cats"
    item5.name = "wagon.wheel"
    db.session.add_all([item1, item2, item3, item4, item5])
    db.session.flush()


@pytest.mark.parametrize(
    "input,expected_item_ids",
    [
        # name, description or note text, any case
        ("text:dragon", [1, 2, 3]),
        ("text:DRAGON", [1, 2, 3]),
        ("text:sleeps", [3]),
        ("text:rough", [2]),
        # every word must match, in any of the places
        ("text:dragon text:sketch", [1, 2]),
        ("text:sketch text:castle", []),
        # typos in name words (4+ letters), none elsewhere
        ("text:dargon", [1, 2]),
        ("text:castel", [3]),
        ("text:sleps", []),
        ("text:cars", [4]),
        ("text:cst", []),
        ("text:wheal", [5]),
        # parts of the name split on punctuation count as words
        ("text:wagon", [5]),
        # LIKE wildcards and search syntax characters are plain text
        ("text:50%", [2]),
        ("text:%", [2]),
        ("text:_", [1]),
        ("text:wagon.wheel", [5]),
        ("text:wagon\\.wheel", [5]),
        ("text:wagon,wheel", []),
        ("-text:dragon", [4, 5]),
    ],
)
def test_filter_by_text(verify_unpaged, text_items, input, expected_item_ids):
    verify_unpaged(input, expected_item_ids)


def test_text_matches_items_without_name(verify_unpaged, item_factory):
    item = item_factory(id=1)
    item.description = "dragon"
    db.session.add_all([item, item_factory(id=2)])
    db.session.flush()
    verify_unpaged("text:dragon", [1])
    verify_unpaged("-text:dragon", [2])


def test_sort_by_relevance(verify_unpaged, text_items):
    # name, then name with typos, then description or notes;
    # newest first inside each
    verify_unpaged("text:dragon sort:relevance", [2, 1, 3], test_order=True)
    verify_unpaged("text:dargon sort:relevance", [2, 1], test_order=True)
    verify_unpaged(
        "text:dragon text:sketch sort:relevance", [1, 2], test_order=True
    )


def test_sort_by_relevance_needs_a_text_filter(executor):
    with pytest.raises(errors.SearchError):
        executor.execute("sort:relevance", offset=0, limit=100)


def test_concurrent_trash_search_does_not_leak(
    executor, item_factory, monkeypatch
):
    # The API shares one executor between its request threads. Another
    # request for special:trash can run while an All items search is
    # half done (the sidebar asks for both at once); the All items count
    # must still leave the trashed item out.
    kept = item_factory(id=1)
    trashed = item_factory(id=2)
    trashed.trashed_time = datetime(2026, 12, 20)
    db.session.add_all([kept, trashed])
    db.session.flush()

    has = search.executor.cache.has
    interrupted = []

    def has_and_interrupt(key):
        if not interrupted:
            interrupted.append(True)
            assert executor.execute("special:trash", 0, 100)[0] == 1
        return has(key)

    monkeypatch.setattr(search.executor.cache, "has", has_and_interrupt)
    count, items = executor.execute("", 0, 100)
    assert interrupted
    assert count == 1
    assert [i.item_id for i in items] == [1]
