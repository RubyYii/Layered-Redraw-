"""Bind editor intent to the existing patch engines. No client-supplied file paths over HTTP."""

from __future__ import annotations

import base64
import json
import math
import re
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import unquote
from xml.etree import ElementTree as ET


class EditError(ValueError):
    pass


@contextmanager
def patch_file(data):
    with tempfile.TemporaryDirectory(prefix="redraw-edit-") as directory:
        path = Path(directory) / "selection.json"
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        yield path


def embed_layers(svg: bytes, layers: dict[str, Path]) -> bytes:
    root = ET.fromstring(svg)
    for image in root.iter("{http://www.w3.org/2000/svg}image"):
        layer = unquote(image.get("href", "").removeprefix("/api/layer/"))
        image.set("href", "data:image/png;base64," + base64.b64encode(layers[layer].read_bytes()).decode("ascii"))
    return ET.tostring(root, encoding="utf-8")


def _ids(values):
    return isinstance(values, list) and all(isinstance(value, str) and value for value in values)


def bind_request(request: dict, plan: dict, plan_file: Path) -> dict:
    """Keep the original selection authoritative even if a generated plan omitted it."""
    source = request.get("source", {})
    if not isinstance(source, dict):
        raise EditError("Invalid edit request source.")
    revision = request.get("base_revision", source.get("base_revision"))
    selection = request.get("selection")
    if not isinstance(revision, str) or not revision or not isinstance(selection, dict):
        raise EditError("A bound request requires selection and base_revision.")
    for document in (request, plan):
        src = document.get("source", {})
        if (not isinstance(src, dict) or src.get("base_revision", revision) != revision
                or document.get("base_revision", revision) != revision):
            raise EditError("The patch and edit request refer to different revisions.")
    layers = request.get("expected_changed_layers", selection.get("layer_ids"))
    targets = plan.get("expected_changed_layers", layers)
    if not _ids(layers) or not _ids(targets) or not targets or not set(targets).issubset(layers):
        raise EditError("Resolve the edit request first. Operations must stay within its selected layers.")
    protected = []
    for document in (request, plan):
        context = document.get("ui_context", {})
        if not isinstance(context, dict):
            raise EditError("Invalid ui_context.")
        for values in (context.get("locked_layers", []), document.get("preserve_layers", [])):
            if not _ids(values):
                raise EditError("Invalid protected layer IDs.")
            protected.extend(values)
    operations = plan.get("operations")
    if not isinstance(operations, list) or not all(isinstance(op, dict) for op in operations):
        raise EditError("Invalid patch operations.")
    # The bound document is staged elsewhere. Keep CLI-relative raster source paths intact.
    operations = [dict(op) for op in operations]
    for op in operations:
        if op.get("action") == "replace-layer-file" and isinstance(op.get("source"), str) and op["source"]:
            op["source"] = str((plan_file.resolve().parent / op["source"]).resolve())
    return {**plan, "operations": operations, "source": source, "base_revision": revision, "selection": selection,
            "instruction": request.get("instruction", plan.get("instruction", "Editor selection")),
            "expected_changed_layers": targets, "preserve_layers": sorted(set(protected)),
            "ui_context": request.get("ui_context", {})}


def _safe_attr(key, value):
    if not isinstance(value, str) or len(value) > 240:
        return False
    if key in ("fill", "stroke"):
        return bool(re.fullmatch(r"#[a-fA-F0-9]{6}", value))
    if key == "display":
        return value in ("none", "inline")
    number = r"[+-]?(?:[0-9]*\.[0-9]+|[0-9]+\.?)(?:[eE][+-]?[0-9]+)?"
    if key == "transform" and re.fullmatch(rf"matrix\( *{number}(?:(?: *, *| +){number}){{5}} *\)", value):
        try:
            parts = [float(v) for v in value[7:-1].replace(",", " ").split()]
        except ValueError:
            return False
        return len(parts) == 6 and all(math.isfinite(v) and abs(v) <= 1e7 for v in parts)
    return False


def vector_patch(body: dict, root: ET.Element) -> dict:
    revision = body.get("base_revision")
    if not isinstance(revision, str) or not revision or type(body.get("dry_run")) is not bool:
        raise EditError("Specify the current base_revision and dry_run.")
    selection = body.get("selection")
    if not isinstance(selection, dict) or selection.get("mode") != "layer":
        raise EditError("Select the exact objects to edit.")
    objects, layers = selection.get("object_ids"), selection.get("layer_ids")
    if not _ids(objects) or not objects or not _ids(layers) or not layers:
        raise EditError("Missing object or layer IDs.")
    operations = body.get("operations")
    if not isinstance(operations, list) or not 1 <= len(operations) <= 512:
        raise EditError("Expected 1–512 changes.")
    by_id = {element.get("id"): element for element in root.iter() if element.get("id")}
    clean = []
    for op in operations:
        if not isinstance(op, dict) or not isinstance(op.get("target_id"), str):
            raise EditError("Invalid operation.")
        target = op["target_id"]
        if target not in objects or target not in by_id:
            raise EditError("Operation outside the selected objects.")
        if op.get("action") == "set-attributes":
            attrs = op.get("attributes")
            if not isinstance(attrs, dict) or not attrs or not all(_safe_attr(k, v) for k, v in attrs.items()):
                raise EditError("Only colour, display and finite matrix changes are accepted.")
            clean.append({"action": "set-attributes", "target_id": target, "attributes": attrs})
        elif op.get("action") == "set-text":
            text = op.get("text")
            if (by_id[target].tag.split("}")[-1] not in ("text", "tspan") or len(by_id[target])
                    or not isinstance(text, str) or len(text) > 500
                    or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", text)):
                raise EditError("Choose an existing, plain text object (up to 500 characters).")
            clean.append({"action": "set-text", "target_id": target, "text": text})
        else:
            raise EditError("Unsupported daily edit.")
    return {"base_revision": revision, "instruction": "日常画室 · 调整选中对象",
            "expected_changed_layers": layers, "operations": clean,
            "selection": {"mode": "layer", "layer_ids": layers, "object_ids": objects}}
