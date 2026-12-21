from typing import Callable, Dict, List, Tuple, Union

import sqlalchemy as sa

from pinako import db, errors, model, rest
from pinako.func import cache
from pinako.search import parser, tokens
from pinako.search.configs.base_search_config import BaseSearchConfig
from pinako.search.query import SearchQuery
from pinako.search.typing import SaQuery


def _format_dict_keys(source: Dict) -> List[str]:
    return list(sorted(source.keys()))


def _get_order(order: str, default_order: str) -> Union[bool, str]:
    if order == tokens.SortToken.SORT_DEFAULT:
        return default_order or tokens.SortToken.SORT_ASC
    if order == tokens.SortToken.SORT_NEGATED_DEFAULT:
        if default_order == tokens.SortToken.SORT_ASC:
            return tokens.SortToken.SORT_DESC
        elif default_order == tokens.SortToken.SORT_DESC:
            return tokens.SortToken.SORT_ASC
        assert False
    return order


class Executor:
    """
    Class for search parsing and execution. Handles plaintext parsing and
    delegates sqlalchemy filter decoration to SearchConfig instances.
    """

    def __init__(self, search_config: BaseSearchConfig) -> None:
        self.config = search_config
        self.parser = parser.Parser()

    def get_around(
        self, query_text: str, entity_id: int
    ) -> Tuple[model.Base, model.Base]:
        search_query = self.parser.parse(query_text)
        config = self.config.for_query(search_query)
        filter_query = config.create_around_query().options(
            sa.orm.lazyload("*")
        )
        filter_query = self._prepare_db_query(
            config, filter_query, search_query, False
        )
        prev_filter_query = (
            filter_query.filter(config.id_column > entity_id)
            .order_by(None)
            .order_by(sa.func.abs(config.id_column - entity_id).asc())
            .limit(1)
        )
        next_filter_query = (
            filter_query.filter(config.id_column < entity_id)
            .order_by(None)
            .order_by(sa.func.abs(config.id_column - entity_id).asc())
            .limit(1)
        )
        return (
            prev_filter_query.one_or_none(),
            next_filter_query.one_or_none(),
        )

    def get_around_and_serialize(
        self,
        ctx: rest.Context,
        entity_id: int,
        serializer: Callable[[model.Base], rest.Response],
    ) -> rest.Response:
        entities = self.get_around(
            ctx.get_param_as_string("query", default=""), entity_id
        )
        return {
            "prev": serializer(entities[0]),
            "next": serializer(entities[1]),
        }

    def execute(
        self, query_text: str, offset: int, limit: int
    ) -> Tuple[int, List[model.Base]]:
        search_query = self.parser.parse(query_text)
        config = self.config.for_query(search_query)

        if offset < 0:
            limit = max(0, limit + offset)
            offset = 0

        disable_eager_loads = False
        for token in search_query.sort_tokens:
            if token.name == "random":
                disable_eager_loads = True

        # The cache keeps IDs, not the entities: those belong to the request
        # that loaded them, and their unloaded relations (an item's tags'
        # categories, say) can't be loaded once its session is closed.
        # A random order must differ each time, so it is never cached.
        key = (id(self.config), hash(search_query), offset, limit)
        random = disable_eager_loads
        if not random and cache.has(key):
            count, ids = cache.get(key)
            return count, self._load_by_ids(config, ids, disable_eager_loads)

        filter_query = config.create_filter_query(disable_eager_loads)
        filter_query = filter_query.options(sa.orm.lazyload("*"))
        filter_query = self._prepare_db_query(
            config, filter_query, search_query, True
        )
        entities = filter_query.offset(offset).limit(limit).all()

        count_query = config.create_count_query(disable_eager_loads)
        count_query = count_query.options(sa.orm.lazyload("*"))
        count_query = self._prepare_db_query(
            config, count_query, search_query, False
        )
        count_statement = count_query.statement.with_only_columns(
            sa.func.count(), maintain_column_froms=True
        ).order_by(None)
        count = db.session.execute(count_statement).scalar()

        if not random:
            cache.put(key, (count, [sa.inspect(e).identity for e in entities]))
        return count, entities

    def aggregate(self, query_text: str, columns: List) -> Tuple:
        """
        Run SQL aggregates (count, sum, ...) over everything the query
        matches, without loading the entities.
        """
        search_query = self.parser.parse(query_text)
        config = self.config.for_query(search_query)
        query = config.create_count_query(False)
        query = query.options(sa.orm.lazyload("*"))
        query = self._prepare_db_query(config, query, search_query, False)
        statement = query.statement.with_only_columns(
            *columns, maintain_column_froms=True
        ).order_by(None)
        return tuple(db.session.execute(statement).one())

    def _load_by_ids(
        self,
        config: BaseSearchConfig,
        ids: List[Tuple],
        disable_eager_loads: bool,
    ) -> List[model.Base]:
        """Load entities by primary key, in the order of `ids`."""
        if not ids:
            return []
        query = config.create_filter_query(disable_eager_loads)
        query = query.options(sa.orm.lazyload("*"))
        mapper = sa.inspect(query.column_descriptions[0]["entity"])
        assert len(mapper.primary_key) == 1
        pk = mapper.primary_key[0]
        found = {
            sa.inspect(e).identity: e
            for e in query.filter(pk.in_([i[0] for i in ids])).all()
        }
        return [found[i] for i in ids if i in found]

    def execute_and_serialize(
        self,
        ctx: rest.Context,
        serializer: Callable[[model.Base], rest.Response],
    ) -> rest.Response:
        query = ctx.get_param_as_string("query", default="")
        offset = ctx.get_param_as_int("offset", default=0, min=0)
        limit = ctx.get_param_as_int("limit", default=100, min=1, max=100)
        count, entities = self.execute(query, offset, limit)
        return {
            "query": query,
            "offset": offset,
            "limit": limit,
            "total": count,
            "results": list([serializer(entity) for entity in entities]),
        }

    def _prepare_db_query(
        self,
        config: BaseSearchConfig,
        db_query: SaQuery,
        search_query: SearchQuery,
        use_sort: bool,
    ) -> SaQuery:
        for anon_token in search_query.anonymous_tokens:
            if not config.anonymous_filter:
                raise errors.SearchError(
                    "Anonymous tokens are not valid in this context."
                )
            db_query = config.anonymous_filter(
                db_query, anon_token.criterion, anon_token.negated
            )

        for named_token in search_query.named_tokens:
            if named_token.name not in config.named_filters:
                raise errors.SearchError(
                    "Unknown named token: %r. Available named tokens: %r."
                    % (
                        named_token.name,
                        _format_dict_keys(config.named_filters),
                    )
                )
            db_query = config.named_filters[named_token.name](
                db_query, named_token.criterion, named_token.negated
            )

        for sp_token in search_query.special_tokens:
            if sp_token.value not in config.special_filters:
                raise errors.SearchError(
                    "Unknown special token: %r. "
                    "Available special tokens: %r."
                    % (
                        sp_token.value,
                        _format_dict_keys(config.special_filters),
                    )
                )
            db_query = config.special_filters[sp_token.value](
                db_query, None, sp_token.negated
            )

        if use_sort:
            for sort_token in search_query.sort_tokens:
                if sort_token.name not in config.sort_columns:
                    raise errors.SearchError(
                        "Unknown sort token: %r. "
                        "Available sort tokens: %r."
                        % (
                            sort_token.name,
                            _format_dict_keys(config.sort_columns),
                        )
                    )
                column, default_order = config.sort_columns[sort_token.name]
                order = _get_order(sort_token.order, default_order)
                if order == sort_token.SORT_ASC:
                    db_query = db_query.order_by(column.asc().nulls_last())
                elif order == sort_token.SORT_DESC:
                    db_query = db_query.order_by(column.desc().nulls_last())

        db_query = config.finalize_query(db_query)
        return db_query
