"""One requirement/filter model shared by GET /products, POST /recommend."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import Category

FEATURES: dict[str, str] = {  # filter key -> catalog attribute (value must be exactly "Yes")
    "poe": "PoE", "hdmi": "HDMI", "mpcie": "mPCIe", "can_bus": "CAN Bus", "m2": "M.2 Slot",
    "sim": "SIM Slot", "wifi_bluetooth": "WiFi/Bluetooth", "displayport": "DisplayPort",
    "serial": "Serial COM", "digital_io": "Digital IO", "sd_card": "SD/TF Card",
}
FeatureKey = Literal["poe", "hdmi", "mpcie", "can_bus", "m2", "sim", "wifi_bluetooth", "displayport",
                     "serial", "digital_io", "sd_card"]
AiMetric = Literal["AI_TOPS", "FP4_TFLOPS", "FP32_TFLOPS"]


class QuerySpec(BaseModel):
    """Requirements. Every field is optional; all given fields must hold (AND)."""
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, str_strip_whitespace=True)

    category: list[Category] | None = Field(None, description="module | developer_kit | board_kit | system")
    platform: str | None = Field(None, max_length=100, description="Substring of 'Compute Platforms', e.g. 'Jetson', 'IGX'")
    manufacturer: str | None = Field(None, max_length=100, description="Substring of 'Manufacturer' (third-party systems only)")
    lifecycle: str | None = Field(None, max_length=50, description="Exact 'Lifecycle Status', e.g. Active, EOL")

    ai_metric: AiMetric | None = Field(None, description="Which performance metric the AI bounds refer to. "
                                       "AI_TOPS, FP4_TFLOPS and FP32_TFLOPS are never treated as equivalent.")
    min_ai_performance: float | None = Field(None, ge=0)
    max_ai_performance: float | None = Field(None, ge=0)
    ai_precision: Literal["INT8", "FP4", "FP8", "FP16", "FP32"] | None = Field(
        None, description="Require this precision to be STATED for the figure (else UNVERIFIED)")
    ai_sparsity: Literal["sparse", "dense"] | None = Field(None, description="Require stated sparse/dense basis")
    mode: Literal["any", "base", "super"] = Field("any", description="Which rows qualify: 'super' = rows labelled "
                                                  "Super mode, 'base' = rows not labelled Super, 'any' = either")

    min_ram_gb: float | None = Field(None, ge=0)
    max_ram_gb: float | None = Field(None, ge=0)
    max_power_w: float | None = Field(None, ge=0, description="Upper end of the listed power figure must be <= this")

    min_temp_c_lt: float | None = Field(None, description="Min operating temp must be strictly below this (°C)")
    min_temp_c_lte: float | None = Field(None, description="Min operating temp must be <= this (°C)")
    max_temp_c_gte: float | None = Field(None, description="Max operating temp must be >= this (°C)")

    features: list[FeatureKey] | None = Field(None, description="Catalog attributes that must read 'Yes'")
    cellular: str | None = Field(None, max_length=30, description="'any', '5G' or '4G/LTE' (substring of 'Cellular')")
    min_gmsl_inputs: int | None = Field(None, ge=0)
    min_mipi_inputs: int | None = Field(None, ge=0)
    min_ethernet_ports: int | None = Field(None, ge=0)

    @model_validator(mode="after")
    def _check(self):
        has_ai = self.min_ai_performance is not None or self.max_ai_performance is not None
        if has_ai and not self.ai_metric:
            raise ValueError("ai_metric is required with min/max_ai_performance (AI_TOPS, FP4_TFLOPS and "
                             "FP32_TFLOPS are not interchangeable)")
        if (self.ai_precision or self.ai_sparsity) and not self.ai_metric:
            raise ValueError("ai_metric is required with ai_precision/ai_sparsity")
        for lo, hi, n in ((self.min_ai_performance, self.max_ai_performance, "ai_performance"),
                          (self.min_ram_gb, self.max_ram_gb, "ram_gb")):
            if lo is not None and hi is not None and lo > hi:
                raise ValueError(f"min_{n} is greater than max_{n}")
        return self

    def active(self) -> dict:
        d = self.model_dump(exclude_none=True)
        d.pop("mode", None)
        return d


class ProductQuery(QuerySpec):
    """GET /api/products query parameters."""
    q: str | None = Field(None, max_length=200, description="Free-text search (name, manufacturer, platform, specs)")
    sort: Literal["name", "relevance", "ai_tops", "fp4_tflops", "fp32_tflops", "ram_gb", "power_w"] = "name"
    order: Literal["asc", "desc"] = "asc"
    include_unverified: bool = Field(False, description="Also return products whose catalog lacks the data to "
                                     "confirm a requirement (they are listed under `unverified` otherwise)")
    limit: Annotated[int, Field(ge=1, le=100)] = 50
    offset: Annotated[int, Field(ge=0)] = 0
