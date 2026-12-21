from typing import Any, Callable, Dict, List

from pinako import errors, rest


def get_serialization_options(ctx: rest.Context) -> List[str]:
    return ctx.get_param_as_list("fields", default=[])


class BaseSerializer:
    _fields = {}  # type: Dict[str, Callable[[model.Base], Any]]
    # costly fields, sent only when named in `fields`
    _on_request = ()  # type: Tuple[str, ...]

    def serialize(self, options: List[str]) -> Any:
        field_factories = self._serializers()
        if not options:
            options = [
                key for key in field_factories if key not in self._on_request
            ]
        ret = {}
        for key in options:
            if key not in field_factories:
                raise errors.ValidationError(
                    "Invalid key: %r. Valid keys: %r."
                    % (key, list(sorted(field_factories.keys())))
                )
            factory = field_factories[key]
            ret[key] = factory()
        return ret

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        raise NotImplementedError()
