from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details: object | None = None, headers: dict[str, str] | None = None):
        self.status, self.code, self.message, self.details, self.headers = status, code, message, details, headers


class CatalogError(Exception):
    """Raised when the Excel catalog is missing or structurally invalid."""


def _body(code: str, message: str, details: object | None = None) -> dict:
    err = {"code": code, "message": message}
    if details is not None:
        err["details"] = details
    return {"error": err}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api(_: Request, e: ApiError):
        return JSONResponse(_body(e.code, e.message, e.details), status_code=e.status, headers=e.headers)

    @app.exception_handler(RequestValidationError)
    async def _val(_: Request, e: RequestValidationError):
        items = [{"field": ".".join(str(x) for x in err["loc"][1:]) or str(err["loc"][0]),
                  "problem": err["msg"], "type": err["type"]} for err in e.errors()]
        unsupported = [i["field"] for i in items if i["type"] == "extra_forbidden"]
        if unsupported:
            return JSONResponse(_body("UNSUPPORTED_FILTER",
                                      "Unsupported filter(s): " + ", ".join(unsupported)
                                      + ". See GET /api/meta/filters for supported filters.", items),
                                status_code=422)
        return JSONResponse(_body("INVALID_REQUEST", "Request validation failed.", items), status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        return JSONResponse(_body("HTTP_ERROR", str(e.detail)), status_code=e.status_code)
