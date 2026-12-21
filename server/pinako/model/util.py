from typing import Any, Tuple

import sqlalchemy as sa

from pinako.model.base import Base


def get_resource_info(entity: Base) -> Tuple[Any, Any, str]:
    serializers = {
        "tag": lambda tag: tag.first_name,
        "tag_category": lambda category: category.name,
        "item": lambda item: item.item_id,
        "folder": lambda folder: folder.folder_id,
    }  # type: Dict[str, Callable[[Base], Any]]

    resource_type = entity.__table__.name
    assert resource_type in serializers

    primary_key = sa.inspection.inspect(entity).identity  # type: Any
    assert primary_key is not None
    assert len(primary_key) == 1

    resource_name = str(serializers[resource_type](entity))  # type: str
    assert resource_name

    resource_pkey = primary_key[0]  # type: Any
    assert resource_pkey

    return (resource_type, resource_pkey, resource_name)


