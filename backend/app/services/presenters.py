"""Domain -> API schema mapping. Every value keeps its source reference."""
from __future__ import annotations

from app.models.domain import Figure, Flag, Product, Spec
from app.schemas.common import BasisOut, FigureOut, FlagOut, ProductSummary, SourceRef, SpecOut
from app.schemas.results import CriterionOut, ProductDetail
from app.services.catalog import Catalog
from app.services.criteria import Result

KEY_ATTRS = ("Memory", "Power Envelope", "Power Envelope, Super mode", "Max Power Consumption",
             "Min Operating Temp (device)", "Max Operating Temp (device)", "Form Factor")


def source_ref(s: Spec) -> SourceRef:
    return SourceRef(datasheet=s.source_pdf, page=s.page, attribute=s.attribute, value=s.value, spec_id=s.spec_id)


def spec_out(s: Spec) -> SpecOut:
    return SpecOut(spec_id=s.spec_id, spec_type=s.spec_type, attribute=s.attribute, value=s.value,
                   source=source_ref(s), flag_ids=list(s.flag_ids))


def flag_out(f: Flag) -> FlagOut:
    return FlagOut(**f.__dict__)


def figure_out(f: Figure) -> FigureOut:
    b = f.basis
    return FigureOut(metric=f.metric, attribute=f.spec.attribute, value=f.spec.value, number=f.number, unit=f.unit,
                     mode=f.mode, basis=BasisOut(precision=b.precision, sparsity=b.sparsity, mode=b.mode,
                                                 source=b.source, text=b.text), spec=spec_out(f.spec))


def summary(p: Product) -> ProductSummary:
    return ProductSummary(
        product_id=p.product_id, name=p.name, category=p.category, category_basis=p.category_basis,
        device_type=p.value("Device Type"), manufacturer=p.value("Manufacturer"),
        platform=p.value("Compute Platforms"), module_family=p.value("Compute Module Families"),
        product_line=p.value("Product Line"), lifecycle=p.value("Lifecycle Status"),
        datasheet=p.source_pdf, pages=p.pages, flag_count=len(p.flags),
        key_specs=[spec_out(s) for a in KEY_ATTRS for s in p.all(a)],
        figures=[figure_out(f) for f in p.figures])


def detail(p: Product) -> ProductDetail:
    return ProductDetail(**summary(p).model_dump(), summary=spec_out(p.summary) if p.summary else None,
                         specs=[spec_out(s) for s in p.specs], flags=[flag_out(f) for f in p.flags])


def criterion_out(r: Result) -> CriterionOut:
    return CriterionOut(requirement=r.requirement, label=r.label, status=r.status, detail=r.detail,
                        evidence=[spec_out(s) for s in r.evidence], caveats=r.caveats, flag_ids=r.flag_ids)
