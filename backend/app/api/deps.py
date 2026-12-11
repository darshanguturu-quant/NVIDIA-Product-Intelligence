from fastapi import Request

from app.core.errors import ApiError
from app.models.domain import Product
from app.services.catalog import Catalog


def get_catalog(request: Request) -> Catalog:
    return request.app.state.catalog


def require_product(catalog: Catalog, product_id: str) -> Product:
    p = catalog.products.get(product_id)
    if not p:
        raise ApiError(404, "PRODUCT_NOT_FOUND", f"No product with id '{product_id}'.",
                       {"valid_ids_hint": "GET /api/products", "product_id": product_id})
    return p
