"""The stored launch pick never starts a session on a Team or Enterprise seat that New on does not name (puma-b0fl1.1).

Review SEAT-LAUNCH-BYPASS (PR #202 round 1): a session from before the change may have stored a seat under
`launch-slot2`, and every bin read it through `launch_pick` unchecked.
"""
import importlib.util
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEAT = {"id": "8", "slot": "/tmp/accounts/8", "plan": "team"}
PICK = {"id": "8", "slot": SEAT["slot"], "why": "it has the most room"}


def _store_module():
    spec = importlib.util.spec_from_file_location("launch_pick_store", ROOT / "bin" / "account_rotator_store.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class LaunchPickSeats(unittest.TestCase):
    def test_a_stored_seat_pick_new_on_does_not_name_starts_nothing(self):
        with tempfile.TemporaryDirectory() as folder:
            store = Path(folder) / "store.json"
            store.write_text(json.dumps({"accounts": [SEAT], "launch-slot2": PICK}))
            result = subprocess.run([sys.executable, str(ROOT / "bin" / "account-rotator-launch"), "--store", str(store)],
                                    capture_output=True, text=True, check=False)
        self.assertEqual((result.returncode, result.stdout), (1, ""), "account-rotator-launch used an unnamed seat pick")

    def test_every_launch_pick_consumer_refuses_an_unnamed_seat_and_keeps_a_named_one(self):
        """The class: every bin that reads the pick reads it through launch_pick, and launch_pick refuses a seat New on
        does not name, whatever its plan word, and keeps one it names."""
        module = _store_module()
        sites = [path.name for path in (ROOT / "bin").iterdir()
                 if path.is_file() and path.name != "account_rotator_store.py"
                 and re.search(r"\blaunch_pick\s*\(", path.read_text(errors="replace"))]
        self.assertTrue(sites, "the sweep found no bin that reads the launch pick")
        offenders = []
        for plan in ("team", "enterprise"):
            accounts = [{**SEAT, "plan": plan}]
            if module.launch_pick({"accounts": accounts, "launch-slot2": PICK}) is not None:
                offenders.extend(f"{site}: an unnamed {plan} seat" for site in sites)
            if module.launch_pick({"accounts": accounts, "launch-slot2": PICK, "launch-on": "account:8"}) != PICK:
                offenders.append(f"launch_pick: a {plan} seat New on names was refused")
        self.assertEqual(offenders, [], "; ".join(offenders))


if __name__ == "__main__":
    unittest.main()
