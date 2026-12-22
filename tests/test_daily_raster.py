"""Physical edit boundaries for the same raster layer, tested on isolated projects."""

from __future__ import annotations

import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills" / "redraw-in-layers" / "scripts"))
import raster_project as raster  # noqa: E402

Image = raster.Image
SIZE = (8, 6)
SKY = "layer-sky"


@unittest.skipUnless(Image, "Pillow is required for raster tests")
class RasterScopeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.project = Path(temp.name) / "drawing"
        raster.create_project(self.project, title="Daily", layers=5, width=SIZE[0], height=SIZE[1])
        self.index_path = self.project / "layers/index.json"
        self.index = json.loads(self.index_path.read_text(encoding="utf-8"))
        for n, entry in enumerate(self.index["layers"]):
            image = Image.new("RGBA", SIZE, (5, 9, 12, 255) if not n else (0, 0, 0, 0))
            image.putpixel((n, 1), (10 + n, 20, 30, 255))
            image.save(self.project / entry["file"])
        self.layer = self.project / self.index["layers"][1]["file"]
        self.candidate = self.project / "staging/sky.png"
        self.patch_file = self.project / "edit.json"
        self.patch = {
            "source": {"base_revision": raster.build_manifest(self.project)["revision"]},
            "expected_changed_layers": [SKY],
            "operations": [{"action": "replace-layer-file", "target_id": SKY, "source": "staging/sky.png"}],
        }
        self.selection = {"mode": "bbox", "bbox": [1, 1, 1, 1], "layer_ids": [SKY], "object_ids": []}
        self.patch["selection"] = self.selection
        self.candidate_at((1, 1), (25, 20, 30, 255))

    def test_follow_is_opt_in_metadata_and_changes_revision(self):
        item = self.index["layers"][2]
        item["depends_on"] = [SKY]
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        original = raster.build_manifest(self.project)["revision"]
        self.assertNotIn(b"data-follow=", raster.viewer_svg(self.project))
        item["follow"] = SKY
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        doc = raster.build_manifest(self.project)
        self.assertNotEqual(original, doc["revision"])
        self.assertEqual(doc["layers"][2]["follow"], SKY)
        self.assertIn(b'data-follow="layer-sky"', raster.viewer_svg(self.project))
        self.assertFalse(any("follow" in e for e in raster.validate_project(self.project)["errors"]))
        item["follow"] = self.index["layers"][0]["id"]
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        self.assertTrue(any("follow" in e for e in raster.validate_project(self.project)["errors"]))

    def test_pose_metadata_validation_and_roundtrip(self):
        item = self.index["layers"][2]
        item.update(depends_on=[SKY], follow=SKY, follow_mode="floor", pivot=[4, 1.5])
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        manifest = raster.build_manifest(self.project)
        self.assertEqual(manifest["layers"][2]["pivot"], [4, 1.5])
        self.assertIn(b'data-follow-mode="floor" data-pivot="4 1.5"', raster.viewer_svg(self.project))
        self.assertTrue(raster.validate_project(self.project)["ok"])
        item["follow_mode"] = "attach"
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        self.assertNotEqual(manifest["revision"], raster.build_manifest(self.project)["revision"])
        for mode, pivot in ((["floor"], [0, True]), ("mirror", [1]), ("invalid", [0, 1e8])):
            item.update(follow_mode=mode, pivot=pivot)
            self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
            errors = raster.validate_project(self.project)["errors"]
            self.assertTrue(any("follow_mode" in e for e in errors))
            self.assertTrue(any("pivot" in e for e in errors))

    def test_surface_and_contact_are_a_pair(self):
        item = self.index["layers"][2]
        item.update(depends_on=[SKY], support=SKY, contact=[2, 1])
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        self.assertIn(b'data-support="layer-sky" data-contact="2 1"', raster.viewer_svg(self.project))
        self.assertFalse(any("contact" in e for e in raster.validate_project(self.project)["errors"]))
        for point in ([False, 3], [2], None, [2, "3"]):
            item["contact"] = point
            self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
            self.assertTrue(any("contact" in e for e in raster.validate_project(self.project)["errors"]))

    def candidate_at(self, point, value):
        with Image.open(self.layer) as image:
            image.putpixel(point, value)
            image.save(self.candidate)

    def run_patch(self, dry_run):
        self.patch_file.write_text(json.dumps(self.patch), encoding="utf-8")
        return raster.apply_patch(self.project, self.patch_file, dry_run=dry_run)

    def rejected(self, reason):
        old = self.layer.read_bytes()
        for dry_run in (True, False):
            with self.assertRaisesRegex(raster.RasterLayeredError, reason):
                self.run_patch(dry_run)
        self.assertEqual(old, self.layer.read_bytes())
        self.assertFalse((self.project / "history/index.json").exists())
        self.assertFalse(any((self.project / "patches").glob("*.json")))

    def brush(self):
        binary = Image.new("RGBA", SIZE, (0, 0, 0, 0))
        binary.putpixel((1, 1), (169, 86, 73, 255))
        buf = io.BytesIO()
        binary.save(buf, format="PNG")
        meta = raster.FEATURES.save_selection_mask(
            self.project, buf.getvalue(), canvas=SIZE, selection_mode="brush"
        )
        self.patch["selection"] = {"mode": "brush", "mask": meta, "layer_ids": [SKY]}
        return meta

    def test_cat_mask_cannot_be_replaced_with_off_mask_treasure(self):
        copied = self.project.parent / "cat"
        shutil.copytree(ROOT / "examples/cat-cave-npc", copied)
        self.project = copied
        self.layer = copied / "layers/06-cat-npc.png"
        self.patch = {
            "base_revision": raster.build_manifest(copied)["revision"],
            "expected_changed_layers": ["layer-cat-npc"],
            "selection": {"mode": "lasso", "mask": {"file": "masks/layer-cat-npc.png"}},
            "operations": [{
                "action": "replace-layer-file", "target_id": "layer-cat-npc",
                "source": str(copied / "layers/04-treasure-chest.png"),
            }],
        }
        self.rejected("outside")

    def test_valid_registered_brush_applies_only_inside_and_can_be_restored(self):
        original = self.layer.read_bytes()
        self.brush()
        self.assertEqual(self.run_patch(True)["changed_layers"], [SKY])
        self.assertEqual(original, self.layer.read_bytes())
        self.assertEqual(self.run_patch(False)["changed_layers"], [SKY])
        self.assertEqual(self.layer.read_bytes(), self.candidate.read_bytes())
        snapshot = raster.FEATURES.list_history(self.project)["snapshots"][0]
        raster.FEATURES.restore_snapshot(self.project, snapshot["id"])
        self.assertEqual(self.layer.read_bytes(), original)

    def test_every_rgba_channel_counts_even_for_hidden_rgb(self):
        self.brush()
        for value in ((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)):
            with self.subTest(value=value):
                self.candidate_at((0, 0), value)
                self.rejected("outside")
        self.selection["bbox"] = [0, 0, 1, 1]
        self.patch["selection"] = self.selection
        self.candidate_at((1, 1), (26, 20, 30, 255))
        self.rejected("outside")

    def test_indexed_mask_hash_is_checked_even_if_patch_omits_it(self):
        meta = self.brush()
        meta.pop("sha256")
        Image.new("L", SIZE, 255).save(self.project / meta["file"])
        self.rejected("hash|sha256")

    def test_mask_file_and_metadata_must_match(self):
        meta = self.brush()
        for changed in (
            {"id": "wrong"}, {"sha256": "0" * 64}, {"canvas": {"width": 8, "height": 3}},
            {"selection_mode": "lasso"}, {"file": "../not-a-mask.png"}, {"file": "staging/sky.png"},
            {"file": str(self.project / meta["file"])},
        ):
            with self.subTest(changed=changed):
                self.patch["selection"]["mask"] = {**meta, **changed}
                self.rejected("mask")

    def test_legacy_masks_must_be_binary_nonempty_canvas_size(self):
        self.patch["selection"] = {"mode": "lasso", "mask": {"file": "masks/test.png"}}
        for mode, size, value in (("L", SIZE, 0), ("L", SIZE, 64), ("1", (3, 2), 1), ("RGB", SIZE, "white")):
            with self.subTest(mode=mode, size=size, value=value):
                Image.new(mode, size, value).save(self.project / "masks/test.png")
                self.rejected("mask")
        Image.new("1", SIZE, 1).save(self.project / "masks/test.png")
        self.assertTrue(self.run_patch(True)["ok"])

    def test_bbox_pixel_centers_are_half_open_with_rounded_normalized_hint(self):
        self.selection.update(bbox=[1.5, 1.5, 1, 1], bbox_normalized=[0.1875, 0.25, 0.125, 0.166667])
        self.assertTrue(self.run_patch(True)["ok"])
        self.candidate_at((2, 1), (46, 0, 0, 255))
        self.rejected("outside")

    def test_batch_with_one_escaped_layer_rejects_all_before_snapshot(self):
        second = "layer-distant-forms"
        self.patch["expected_changed_layers"].append(second)
        self.selection["layer_ids"].append(second)
        self.patch["operations"].append({
            "action": "replace-layer-file", "target_id": second, "source": "staging/sky.png"
        })
        self.rejected("outside")

    def test_reject_high_depth_input_instead_of_quantizing_out_of_scope_changes(self):
        self.patch["expected_changed_layers"] = ["layer-background"]
        self.selection["layer_ids"] = ["layer-background"]
        self.patch["operations"][0]["target_id"] = "layer-background"
        Image.new("I;16", SIZE, 2000).save(self.candidate)
        self.rejected("8 bits")

    def test_reject_ambiguous_missing_or_inconsistent_selection(self):
        for selection in (
            None, {}, {"mode": "bbox"}, {"mode": "lasso"}, {"mode": "brush", "mask": None},
            {"mode": "layer", "layer_ids": []}, {"layer_ids": ["layer-midground"]},
            {"mode": "layer", "object_ids": ["not-a-raster-object"]},
            {"mode": "bbox", "bbox": [0, 0, 2, 2], "mask": {"file": "masks/test.png"}},
            {"bbox": [0, 0, 2, 2], "bbox_normalized": [0, 0, 1, 1]},
            {"bbox": [-1, 0, 1, 1]}, {"bbox": [1, 1, 8, 10]}, {"bbox": [1, 1, 0.125, 0.125]},
            {"bbox": [0, False, 3, 3]}, {"bbox": [1, 1, float("nan"), 2]},
        ):
            with self.subTest(selection=selection):
                self.patch["selection"] = selection
                self.rejected("selection|bbox")

    def test_locked_layers_are_rejected_without_selection_too(self):
        self.index["layers"][1]["locked"] = True
        self.index_path.write_text(json.dumps(self.index), encoding="utf-8")
        del self.patch["source"]
        del self.patch["selection"]
        self.rejected("locked")

    def test_revision_in_editor_request_cannot_be_overridden(self):
        self.patch["base_revision"] = self.patch["source"]["base_revision"]
        self.patch["source"]["base_revision"] = "stale"
        self.rejected("revision")
        del self.patch["source"]
        del self.patch["base_revision"]
        self.rejected("revision")

    def test_temporary_layer_lock_from_editor_is_respected(self):
        self.patch["ui_context"] = {"locked_layers": [SKY]}
        self.rejected("locked")

    def test_late_replacement_change_cannot_bypass_validation(self):
        validated = self.candidate.read_bytes()
        snapshot = raster.FEATURES.create_snapshot

        def changed_after_validation(*args, **kwargs):
            self.candidate_at((6, 5), (255, 0, 0, 255))
            return snapshot(*args, **kwargs)

        with mock.patch.object(raster.FEATURES, "create_snapshot", changed_after_validation):
            self.run_patch(False)
        self.assertEqual(self.layer.read_bytes(), validated)

    def test_newer_destination_survives_stale_commit(self):
        snapshot = raster.FEATURES.create_snapshot

        def newer_edit(*args, **kwargs):
            result = snapshot(*args, **kwargs)
            self.candidate_at((4, 5), (42, 0, 0, 255))
            shutil.copyfile(self.candidate, self.layer)
            return result

        with mock.patch.object(raster.FEATURES, "create_snapshot", newer_edit):
            with self.assertRaisesRegex(raster.RasterLayeredError, "changed during"):
                self.run_patch(False)
        self.assertEqual(self.layer.read_bytes(), self.candidate.read_bytes())
