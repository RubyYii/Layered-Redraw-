"""Local edits must respect the original SVG selection, including in dry runs."""

from __future__ import annotations

import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills" / "redraw-in-layers" / "scripts" / "layered_redraw.py"
SPEC = importlib.util.spec_from_file_location("daily_vector_tools", SCRIPT)
assert SPEC and SPEC.loader
tools = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tools)


def attributes(target: str, **changes: str) -> dict:
    return {"action": "set-attributes", "target_id": target, "attributes": changes}


class VectorSelectionTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.project = Path(temporary.name) / "project"
        self.patch_file = Path(temporary.name) / "patch.json"
        shutil.copytree(ROOT / "examples" / "canal-evening", self.project)
        self.svg = self.project / "artwork.svg"

    def test_follow_names_a_declared_dependency(self):
        svg = self.svg.read_text(encoding="utf-8")
        key = 'id="layer-windows"'
        follow = ' data-follow="layer-brick-buildings"'
        self.svg.write_text(svg.replace(key, key + follow), encoding="utf-8")
        self.assertTrue(any("data-follow" in e for e in tools.validate_project(self.project)["errors"]))
        link = ' data-depends-on="layer-brick-buildings"'
        self.svg.write_text(svg.replace(key, key + follow + link), encoding="utf-8")
        self.assertTrue(tools.validate_project(self.project)["ok"])
        layers = tools.project_manifest(self.project)[1]["layers"]
        self.assertEqual(next(x for x in layers if x["id"] == "layer-windows")["follow"], "layer-brick-buildings")

    def test_pivot_and_follow_mode_require_valid_geometry_and_parent(self):
        svg = self.svg.read_text(encoding="utf-8")
        key = 'id="layer-windows"'
        linked = ' data-depends-on="layer-brick-buildings" data-follow="layer-brick-buildings"'
        pose = ' data-follow-mode="attach" data-pivot="10 203.5"'
        self.svg.write_text(svg.replace(key, key + linked + pose), encoding="utf-8")
        self.assertTrue(tools.validate_project(self.project)["ok"])
        item = next(n for n in tools.project_manifest(self.project)[1]["layers"] if n["id"] == "layer-windows")
        self.assertEqual((item["follow_mode"], item["pivot"]), ("attach", "10 203.5"))
        for attrs in (pose, linked + pose.replace("attach", "bad")):
            self.svg.write_text(svg.replace(key, key + attrs.replace("203.5", "nan")), encoding="utf-8")
            errors = tools.validate_project(self.project)["errors"]
            self.assertTrue(any("data-follow-mode" in e for e in errors))
            self.assertTrue(any("data-pivot" in e for e in errors))

    def test_invalid_contact_is_not_a_position(self):
        svg = self.svg.read_text(encoding="utf-8")
        key = 'id="layer-boat"'
        support = ' data-support="layer-canal" data-depends-on="layer-canal"'
        for point in ("100 203", "", "NaN 203", "2 3 4"):
            attrs = support + f' data-contact="{point}"'
            self.svg.write_text(svg.replace(key, key + attrs), encoding="utf-8")
            errors = tools.validate_project(self.project)["errors"]
            self.assertEqual(any("contact" in e for e in errors), point != "100 203")

    def plan(self, target="boat-cabin", layer="layer-boat") -> dict:
        return {
            "base_revision": tools.project_manifest(self.project)[1]["revision"],
            "selection": {"mode": "layer", "layer_ids": [layer], "object_ids": [target]},
            "expected_changed_layers": [layer],
            "operations": [attributes(target, fill="#30b1c0")],
        }

    def contents(self) -> dict:
        return {p.relative_to(self.project): p.read_bytes() for p in self.project.rglob("*") if p.is_file()}

    def reject(self, plan: dict, why: str) -> None:
        tools.write_json(self.patch_file, plan)
        before = self.contents()
        for dry_run in (True, False):
            with self.subTest(dry_run=dry_run):
                with self.assertRaisesRegex(tools.LayeredRedrawError, why):
                    tools.apply_patch(self.project, self.patch_file, dry_run=dry_run)
                self.assertEqual(before, self.contents())

    def commit(self, plan: dict) -> dict:
        tools.write_json(self.patch_file, plan)
        before = self.contents()
        preview = tools.apply_patch(self.project, self.patch_file, dry_run=True)
        self.assertEqual(before, self.contents())
        saved = tools.apply_patch(self.project, self.patch_file)
        self.assertEqual(preview["preview_revision"], saved["after_revision"])
        self.assertEqual(preview["changed_layers"], saved["changed_layers"])
        return saved

    def test_same_layer_extra_object_denied_but_selected_change_round_trips(self):
        plan = self.plan()
        plan["selection"].update(mode="bbox", bbox=[300, 490, 160, 70])
        plan["operations"].append(attributes("boat-window-band", opacity="0.1"))
        self.reject(plan, "outside selection.object_ids")
        plan["operations"].pop()
        before = self.svg.read_bytes()
        original = tools.index_elements(tools.parse_svg(self.svg))[0]
        result = self.commit(plan)
        self.assertTrue(any("pixels" in message for message in result["warnings"]))
        after = tools.index_elements(tools.parse_svg(self.svg))[0]
        self.assertEqual(after["boat-cabin"].get("fill"), "#30b1c0")
        for target in original.keys() - {"boat-cabin", "layer-boat"}:
            self.assertEqual(ET.tostring(original[target]), ET.tostring(after[target]), target)
        self.reject(plan, "base_revision")
        history = tools.FEATURES.list_history(self.project)
        self.assertEqual(history["count"], 1)
        tools.undo_to_snapshot(self.project, history["snapshots"][0]["id"])
        self.assertEqual(before, self.svg.read_bytes())

    def test_layer_selection_and_explicit_group_transform(self):
        plan = self.plan()
        plan["selection"]["object_ids"] = []
        plan["operations"].append(attributes("boat-window-band", opacity="0.3"))
        self.commit(plan)
        group = self.plan("layer-boat")
        group["operations"] = [attributes("layer-boat", transform="translate(3 4) scale(1.1)")]
        self.assertEqual(self.commit(group)["changed_layers"], ["layer-boat"])

    def test_implicit_parent_and_container_replacement_blocked(self):
        plan = self.plan("window-u1", "layer-windows")
        plan["operations"] = [attributes("upper-window-row", opacity="0.1")]
        self.reject(plan, "outside selection.object_ids")
        plan["selection"]["object_ids"] = ["upper-window-row"]
        for action in ("replace-element", "remove-element"):
            plan["operations"] = [{"action": action, "target_id": "upper-window-row", "svg": "<circle r='5'/>"}]
            self.reject(plan, "unselected descendants")
        plan["operations"] = [attributes("upper-window-row", transform="translate(20 40)")]
        self.commit(plan)

    def test_stable_ids_and_identity_guards(self):
        plan = self.plan()
        for field in ("id", "data-layer", "data-locked"):
            plan["operations"] = [attributes("boat-cabin", **{field: "other"})]
            self.reject(plan, "identity or lock")
            plan["operations"] = [{"action": "remove-attributes", "target_id": "boat-cabin", "attributes": [field]}]
            self.reject(plan, "identity or lock")
        for svg, message in (
            ("<path id='other'/>", "change the target ID"),
            ("<g data-layer='true'><path/></g>", "nested semantic"),
            ("<g><path id='boat-trim'/></g>", "Duplicate id"),
            ("<g><style>path {opacity:0}</style></g>", "Unsafe replacement"),
        ):
            plan["operations"] = [{"action": "replace-element", "target_id": "boat-cabin", "svg": svg}]
            self.reject(plan, message)
        plan["operations"][0]["svg"] = "<path d='M1 2L3 4'/>"
        plan["operations"].append(attributes("boat-cabin", fill="#334455"))
        self.commit(plan)
        cabin = tools.index_elements(tools.parse_svg(self.svg))[0]["boat-cabin"]
        self.assertEqual(cabin.get("d"), "M1 2L3 4")
        self.assertEqual(cabin.get("fill"), "#334455")

    def test_locks_on_targets_ancestors_descendants_and_editor_context(self):
        plan = self.plan()
        plan["ui_context"] = {"locked_layers": ["layer-boat"]}
        self.reject(plan, "locked")
        tree = tools.parse_svg(self.svg)
        ids, _ = tools.index_elements(tree)
        ids["boat-cabin"].set("data-locked", "true")
        ids["upper-window-row"].set("data-locked", "true")
        ids["layer-canal"].set("data-locked", "true")
        tools.write_svg(self.svg, tree, pretty=False)
        for target, layer in (
            ("boat-cabin", "layer-boat"), ("layer-boat", "layer-boat"),
            ("upper-window-row", "layer-windows"), ("window-u1", "layer-windows"),
            ("water-surface", "layer-canal"),
        ):
            plan = self.plan(target, layer)
            self.reject(plan, "locked")
            del plan["selection"]
            self.reject(plan, "locked")
        self.commit(self.plan("boat-window-band"))

    def test_bad_or_ambiguous_selection_never_grants_whole_layer(self):
        for selection in (
            None, {}, {"mode": "invalid"}, {"layer_ids": []}, {"layer_ids": ["layer-walkway"]},
            {"layer_ids": ["layer-boat"], "object_ids": "boat-cabin"},
            {"object_ids": ["no-such-object"]}, {"object_ids": ["boat-cabin", "walkway-edge"]},
            {"mode": "bbox", "layer_ids": ["layer-boat"], "object_ids": []},
            {"mode": "semantic-text", "layer_ids": ["layer-boat"]},
            {"mode": "brush", "layer_ids": ["layer-boat"]},
            {"mode": "lasso", "layer_ids": ["layer-boat"]},
            {"mode": "layer", "mask": {"file": "selection.png"}, "layer_ids": ["layer-boat"]},
        ):
            with self.subTest(selection=selection):
                self.reject({**self.plan(), "selection": selection}, "selection|selected layers|object_ids")

    def test_request_source_revision_and_required_object_resolution(self):
        plan = self.plan()
        valid_revision = plan.pop("base_revision")
        self.reject(plan, "base_revision")
        plan["source"] = {"base_revision": "old"}
        self.reject({**plan, "base_revision": valid_revision}, "base_revision")
        plan["source"]["base_revision"] = valid_revision
        plan["selection"].update(mode="brush", mask={"file": "masks/example.png"})
        self.assertTrue(any("selection hints" in warning for warning in self.commit(plan)["warnings"]))

    def test_write_preserves_concurrent_svg_change_during_snapshot(self):
        tools.write_json(self.patch_file, self.plan())
        external = self.svg.read_bytes().replace(b"boat-cabin", b"other-cabin")
        with mock.patch.object(tools.FEATURES, "create_snapshot", side_effect=lambda *a, **kw: self.svg.write_bytes(external)):
            with self.assertRaisesRegex(tools.LayeredRedrawError, "changed during"):
                tools.apply_patch(self.project, self.patch_file)
        self.assertEqual(self.svg.read_bytes(), external)
        self.assertFalse(list(self.project.glob("layered-redraw-*.svg")))

    def test_design_plan_allows_editing_only_declared_text(self):
        self.project = self.project.parent / "text"
        tools.create_project(self.project, title="Daily edit", layers=8, width=200, height=100)
        self.svg = self.project / "artwork.svg"
        svg = tools.parse_svg(self.svg)
        layers = tools.top_layers(svg)
        for layer in layers:
            ET.SubElement(layer, tools.svg_tag("rect"), width="10", height="10")
        a, b = [layer.get("id") for layer in layers[:2]]
        ET.SubElement(layers[0], tools.svg_tag("text"), id="label-a").text = "Before"
        ET.SubElement(layers[1], tools.svg_tag("text"), id="label-b")
        tools.write_svg(self.svg, svg)
        design_path = self.project / "design-plan.json"
        design = tools.read_json(design_path)
        design["artwork_text"] = True
        design["text_policy"] = {"mode": "allow-declared-layers", "allowed_layers": [a]}
        tools.write_json(design_path, design)
        for layer, target in ((a, "label-a"), (b, "label-b")):
            plan = self.plan(target, layer)
            plan["operations"] = [{"action": "set-text", "target_id": target, "text": "旅途"}]
            if layer == a:
                self.commit(plan)
                self.assertEqual(tools.index_elements(tools.parse_svg(self.svg))[0]["label-a"].text, "旅途")
            else:
                self.reject(plan, "text_policy.allowed_layers")
