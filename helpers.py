"""Small presentation helpers exposed to the Jinja templates."""
import re
from typing import Optional

import segno
from barcode import Code128
from markupsafe import Markup

_NUM = r"(\d+(?:\.\d+)?)"
_RANGE_BETWEEN = re.compile(rf"{_NUM}\s*-\s*{_NUM}")
_RANGE_BELOW = re.compile(rf"<\s*{_NUM}")
_RANGE_ABOVE = re.compile(rf">\s*{_NUM}")

_UAE_LOCAL = re.compile(r"05\d{8}")
_UAE_INTL = re.compile(r"9715\d{8}")
_PK_LOCAL = re.compile(r"03\d{9}")
_PK_INTL = re.compile(r"923\d{9}")
_E164 = re.compile(r"[1-9]\d{7,14}")
_LAB_NO = re.compile(r"(?:[A-Za-z]+\s*[-#.:]?\s*)?0*(\d{1,9})")


def money(value) -> str:
    return f"{value or 0:,.0f}"


def whatsapp_number(phone) -> Optional[str]:
    """Return the phone as digits-only international format for wa.me
    ("971501234567"), or None if it is missing or invalid. Local UAE (05x)
    and Pakistan (03x) mobiles get their country code added; other countries
    are only accepted when written with a leading + or 00."""
    raw = (phone or "").strip()
    digits = re.sub(r"\D", "", raw)
    if _UAE_LOCAL.fullmatch(digits):
        return "971" + digits[1:]
    if _PK_LOCAL.fullmatch(digits):
        return "92" + digits[1:]

    explicit_international = raw.startswith("+") or digits.startswith("00")
    if digits.startswith("00"):
        digits = digits[2:]
    if _UAE_INTL.fullmatch(digits) or _PK_INTL.fullmatch(digits):
        return digits
    if explicit_international and not digits.startswith(("971", "92")) and _E164.fullmatch(digits):
        return digits
    return None


def result_flag(value, reference_range) -> str:
    """Return "H" / "L" when a numeric result falls outside its reference
    range ("4-10", "<5", ">90"), otherwise "". Mirrors resultFlag() in app.js."""
    try:
        v = float(str(value).strip())
    except (TypeError, ValueError):
        return ""
    ref = (reference_range or "").strip()
    if m := _RANGE_BETWEEN.fullmatch(ref):
        low, high = float(m[1]), float(m[2])
        return "L" if v < low else "H" if v > high else ""
    if m := _RANGE_BELOW.fullmatch(ref):
        return "H" if v >= float(m[1]) else ""
    if m := _RANGE_ABOVE.fullmatch(ref):
        return "L" if v <= float(m[1]) else ""
    return ""


def group_order_items(order):
    """Group an order's items by the panel they were ordered with; tests
    ordered individually are collected into a trailing "Other Tests" group."""
    groups, by_panel_order, others = [], {}, []
    for item in order.items:
        if item.panel_order_id:
            group = by_panel_order.get(item.panel_order_id)
            if group is None:
                group = {"label": item.panel_order.panel.name, "items": []}
                by_panel_order[item.panel_order_id] = group
                groups.append(group)
            group["items"].append(item)
        else:
            others.append(item)
    if others:
        groups.append({"label": "Other Tests", "items": others})
    return groups


def report_sections(order):
    """Group an order's items by department (test category), then by the test
    group they were ordered with, e.g. Haematology → CBC → Haemoglobin.
    Single-test groups named after their test get no sub-heading."""
    sections = {}
    for item in sorted(order.items, key=lambda i: i.id):
        department = item.test.category.name
        section = sections.setdefault(department, {"title": department, "groups": {}})
        label = item.panel_order.panel.name if item.panel_order_id else ""
        section["groups"].setdefault(label, []).append(item)
    return [
        {
            "title": s["title"],
            "groups": [
                {"label": "" if len(items) == 1 and items[0].test.name.lower() == label.lower() else label, "items": items}
                for label, items in s["groups"].items()
            ],
        }
        for s in sections.values()
    ]


def parse_lab_no(text) -> Optional[int]:
    """Read an order id from a scanned or typed Lab No. such as "00042",
    "42", "ORD-42" or "RPT 42"; None if the text is not a Lab No."""
    m = _LAB_NO.fullmatch((text or "").strip())
    return int(m[1]) if m and int(m[1]) > 0 else None


def barcode_svg(value: str) -> Markup:
    """Code 128 barcode as an inline SVG that stretches to fill its box."""
    modules = Code128(value).build()[0]
    quiet = 10
    bars = "".join(
        f'<rect x="{m.start() + quiet}" width="{len(m[0])}" height="1"/>'
        for m in re.finditer(r"1+", modules)
    )
    return Markup(
        f'<svg class="barcode" viewBox="0 0 {len(modules) + 2 * quiet} 1" preserveAspectRatio="none" '
        f'xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Barcode {value}">{bars}</svg>'
    )


def qr_svg(text: str) -> Markup:
    return Markup(segno.make(text, error="m").svg_inline(omitsize=True, border=0, svgclass="qrcode", lineclass=None))
