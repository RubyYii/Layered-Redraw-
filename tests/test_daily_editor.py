"""Exercise the daily editor over loopback and bind exported selections using the CLI."""

from __future__ import annotations

import base64
import http.client
import json
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills" / "redraw-in-layers" / "scripts" / "layered_redraw.py"
sys.path.insert(0, str(SCRIPT.parent))
import layered_redraw as tools  # noqa: E402


def attrs(target, **changes):
    return {"action": "set-attributes", "target_id": target, "attributes": changes}


class DailyEditorTests(unittest.TestCase):
    def fixture(self, name):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.project = Path(temp.name) / name
        shutil.copytree(ROOT / "examples" / name, self.project)

    def contents(self):
        return {p.relative_to(self.project): p.read_bytes() for p in self.project.rglob("*") if p.is_file()}

    def launch(self, name):
        self.fixture(name)
        ready = threading.Event()

        def started(server, url):
            self.server, self.url = server, url
            ready.set()

        thread = threading.Thread(
            target=tools.serve_editor, daemon=True,
            kwargs=dict(raw_target=self.project, host="127.0.0.1", port=0,
                        open_browser=False, daily=True, _ready_callback=started),
        )
        thread.start()
        self.assertTrue(ready.wait(10), "Editor failed to start")
        self.addCleanup(thread.join, 5)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.assertEqual(self.url, self.origin + "/daily.html")
        self.session = self.request("/api/session")
        return self.request("/api/daily")

    def request(self, path, body=None, status=200, token=True):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=10)
        try:
            if body is None:
                conn.request("GET", path)
            else:
                headers = {"Origin": self.origin, "Content-Type": "application/json"}
                if token:
                    headers[self.session["header"]] = self.session["token"]
                conn.request("POST", path, body=json.dumps(body), headers=headers)
            response = conn.getresponse()
            data = response.read()
            self.assertEqual(response.status, status, data[:400])
            result = json.loads(data)
            self.assertEqual(result["ok"], status == 200)
            return result
        finally:
            conn.close()

    def test_preview_apply_stale_and_exact_undo(self):
        initial = self.launch("travel-cat")
        self.assertEqual(initial["mode"], "vector-strict")
        self.assertIsNone(initial["previous"])
        before = self.contents()
        self.assertEqual(initial["svg"].encode(), before[Path("artwork.svg")])
        transform = "matrix(1 0 0 1 530 450)"
        changes = {
            "base_revision": initial["revision"], "dry_run": True,
            "selection": {
                "mode": "layer", "layer_ids": ["layer-cat", "layer-sea", "layer-snow"],
                "object_ids": ["layer-cat", "scarf", "layer-sea", "layer-snow"],
            },
            "operations": [
                attrs("scarf", fill="#228477"), attrs("layer-cat", transform=transform),
                attrs("layer-sea", display="none"), attrs("layer-snow", display="inline"),
            ],
        }
        preview = self.request("/api/daily/apply", changes)
        self.assertTrue(preview["dry_run"])
        self.assertCountEqual(preview["changed_layers"], changes["selection"]["layer_ids"])
        changes["dry_run"] = False
        self.request("/api/daily/apply", changes, status=403, token=False)
        self.assertEqual(self.contents(), before)

        result = self.request("/api/daily/apply", changes)
        edited = self.request("/api/daily")
        self.assertEqual(edited["revision"], result["after_revision"])
        self.assertEqual(edited["revision"], preview["preview_revision"])
        self.assertNotEqual(edited["revision"], initial["revision"])
        nodes = {e.get("id"): e for e in ET.fromstring(edited["svg"]).iter()}
        self.assertEqual(nodes["scarf"].get("fill"), "#228477")
        self.assertEqual(nodes["layer-cat"].get("transform"), transform)
        self.assertEqual(nodes["layer-snow"].get("display"), "inline")
        self.assertEqual(nodes["layer-sea"].get("display"), "none")
        self.assertEqual(nodes["layer-canal"].get("display"), "none")
        self.assertTrue(edited["previous"])

        committed = self.contents()
        self.request("/api/daily/apply", changes, status=400)
        undo = {"snapshot_id": edited["previous"], "base_revision": initial["revision"]}
        self.request("/api/undo", undo, status=409)
        undo["base_revision"] = edited["revision"]
        self.request("/api/undo", undo, status=403, token=False)
        self.assertEqual(self.contents(), committed)
        self.request("/api/undo", undo)
        restored = self.request("/api/daily")
        self.assertEqual(restored["revision"], initial["revision"])
        self.assertEqual((self.project / "artwork.svg").read_bytes(), before[Path("artwork.svg")])

    def test_object_scope_and_http_allowlist(self):
        initial = self.launch("canal-evening")
        before = self.contents()
        body = {
            "base_revision": initial["revision"], "dry_run": False,
            "selection": {"mode": "layer", "layer_ids": ["layer-boat"], "object_ids": ["boat-cabin"]},
        }
        valid = attrs("boat-cabin", fill="#112233")
        for operation in (
            attrs("boat-window-band", fill="#334455"),
            attrs("boat-cabin", id="different"),
            attrs("boat-cabin", fill="red"),
            attrs("boat-cabin", transform="matrix(1 0 0 1 2 1e999)"),
            attrs("boat-cabin", transform="matrix(1,,0,0,1,2,0)"),
            {"action": "set-text", "target_id": "boat-cabin", "text": "text"},
            {"action": "replace-layer-file", "target_id": "boat-cabin", "source": str(self.project / "project.json")},
        ):
            with self.subTest(operation=operation):
                self.request("/api/daily/apply", {**body, "operations": [valid, operation]}, status=400)
        self.request("/api/daily/apply", {**body, "operations": [valid], "dry_run": "false"}, status=400)
        self.assertEqual(self.contents(), before)
        body["selection"].update(layer_ids=["layer-atmosphere"], object_ids=["editorial-caption"])
        body["operations"] = [{"action": "set-text", "target_id": "editorial-caption", "text": "雨后 <01> & 02"}]
        self.request("/api/daily/apply", body)
        root = ET.fromstring(self.request("/api/daily")["svg"])
        self.assertEqual(root.find(".//*[@id='editorial-caption']").text, "雨后 <01> & 02")

    @unittest.skipUnless(tools.RASTER.Image, "Pillow is required for layered PNG fixtures")
    def test_raster_daily_view_is_self_contained_and_read_only(self):
        daily = self.launch("cat-cave-npc")
        self.assertEqual(daily["mode"], "raster-layered")
        self.assertTrue(daily["pixel_art"])
        before = self.contents()
        index = json.loads(before[Path("layers/index.json")])
        root = ET.fromstring(daily["svg"])
        images = root.findall(".//{http://www.w3.org/2000/svg}image")
        self.assertEqual(len(images), len(index["layers"]))
        for image, layer in zip(images, index["layers"]):
            prefix, data = image.get("href").split(",", 1)
            self.assertEqual(prefix, "data:image/png;base64")
            self.assertEqual(base64.b64decode(data, validate=True), before[Path(layer["file"])])
        target = "layer-cat-npc"
        self.request("/api/daily/apply", {
            "base_revision": daily["revision"], "dry_run": False,
            "selection": {"mode": "layer", "layer_ids": [target], "object_ids": [target]},
            "operations": [{"action": "replace-layer-file", "target_id": target,
                            "source": str(self.project / "layers/04-treasure-chest.png")}],
        }, status=400)
        self.assertEqual(self.contents(), before)

    def cli(self, request, plan, *, dry_run=False, error=None):
        work = self.project.parent
        request_file = work / "edit-request.json"
        plan_file = work / "plans" / "patch.json"
        plan_file.parent.mkdir(exist_ok=True)
        request_file.write_text(json.dumps(request), encoding="utf-8")
        plan_file.write_text(json.dumps(plan), encoding="utf-8")
        args = [sys.executable, "-B", "-X", "utf8", SCRIPT, "apply-patch", self.project,
                plan_file, "--request", request_file]
        if dry_run:
            args.append("--dry-run")
        proc = subprocess.run(args, cwd=work, capture_output=True, encoding="utf-8", timeout=30)
        if error:
            self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
            self.assertRegex(proc.stderr, error)
        else:
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertTrue(json.loads(proc.stdout)["ok"])

    def test_cli_bound_request_wins_over_a_broader_plan(self):
        self.fixture("canal-evening")
        before = self.contents()
        request = json.loads(before[Path("edit-request.example.json")])
        request["source"]["base_revision"] = tools.project_manifest(self.project)[1]["revision"]
        plan = {"operations": [attrs("water-surface", fill="#226633")]}
        self.cli(request, plan, dry_run=True)
        self.cli(request, {**plan, "expected_changed_layers": ["layer-boat"]}, error="selected layers")
        self.cli(request, {**plan, "base_revision": "stale"}, error="revision")
        self.cli(request, {
            "selection": {"layer_ids": ["layer-canal"], "object_ids": ["water-soft-bank"]},
            "operations": [attrs("water-soft-bank", stroke="#334455")],
        }, error="object_ids")
        self.assertEqual(self.contents(), before)
        self.cli(request, plan)
        svg = ET.parse(self.project / "artwork.svg")
        self.assertEqual(svg.find(".//*[@id='water-surface']").get("fill"), "#226633")
        self.cli(request, plan, error="revision")

    @unittest.skipUnless(tools.RASTER.Image, "Pillow is required for layered PNG fixtures")
    def test_cli_binds_original_mask_and_resolves_relative_png_next_to_plan(self):
        self.fixture("cat-cave-npc")
        before = self.contents()
        layer = "layer-cat-npc"
        request = {
            "source": {"base_revision": tools.project_manifest(self.project)[1]["revision"]},
            "selection": {"mode": "layer", "layer_ids": [layer], "object_ids": []},
        }
        plan = {"operations": [{"action": "replace-layer-file", "target_id": layer,
                                "source": "../cat-cave-npc/layers/04-treasure-chest.png"}]}
        self.cli(request, plan, dry_run=True)
        request["selection"].update(mode="lasso", mask={"file": "masks/layer-cat-npc.png"})
        self.cli(request, plan, error="outside the selection")
        self.assertEqual(self.contents(), before)
