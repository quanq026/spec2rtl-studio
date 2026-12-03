import json
import unittest
from pathlib import Path


MASK4 = 0xF
ROOT = Path(__file__).resolve().parents[1]
GOLDEN_PATH = ROOT / ".spec2rtl" / "golden" / "sat_counter_top_vectors.json"

INPUTS = [
    {"rst_n": 0, "en": 0, "up": 0, "down": 0},
    {"rst_n": 1, "en": 1, "up": 0, "down": 1},
    {"rst_n": 1, "en": 1, "up": 1, "down": 0},
    {"rst_n": 1, "en": 1, "up": 1, "down": 0},
    {"rst_n": 1, "en": 1, "up": 1, "down": 1},
    {"rst_n": 1, "en": 0, "up": 1, "down": 0},
] + [{"rst_n": 1, "en": 1, "up": 1, "down": 0} for _ in range(13)] + [
    {"rst_n": 1, "en": 1, "up": 1, "down": 0},
    {"rst_n": 1, "en": 1, "up": 0, "down": 1},
]
EXPECTED_COUNTS = [0, 0, 1, 2, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15, 14]


def step_calc(count_cur, up, down):
    count_cur &= MASK4
    up &= 1
    down &= 1
    if up == 1 and down == 0:
        return count_cur if count_cur == MASK4 else (count_cur + 1) & MASK4
    if up == 0 and down == 1:
        return count_cur if count_cur == 0 else (count_cur - 1) & MASK4
    return count_cur


def tick(count, rst_n, en, up, down):
    count &= MASK4
    if (rst_n & 1) == 0:
        count = 0
    elif (en & 1) == 1:
        count = step_calc(count, up, down) & MASK4
    return {
        "count": count,
        "at_min": int(count == 0),
        "at_max": int(count == MASK4),
    }


def simulate(inputs):
    count = 0
    vectors = []
    for cycle, sampled in enumerate(inputs):
        outputs = tick(count, **sampled)
        count = outputs["count"]
        vectors.append({"cycle": cycle, "inputs": sampled, "expected": outputs})
    return vectors


def export_vectors():
    GOLDEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "subfunction": "sat_counter_top",
        "latency_cycles": 1,
        "vectors": simulate(INPUTS),
    }
    GOLDEN_PATH.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


class SatCounterTopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        export_vectors()

    def test_required_cycle_trace(self):
        vectors = simulate(INPUTS)
        self.assertEqual([v["cycle"] for v in vectors], list(range(21)))
        self.assertEqual([v["expected"]["count"] for v in vectors], EXPECTED_COUNTS)
        for vector in vectors:
            count = vector["expected"]["count"]
            self.assertEqual(vector["expected"]["at_min"], int(count == 0))
            self.assertEqual(vector["expected"]["at_max"], int(count == 15))

    def test_synchronous_reset_overrides_enable(self):
        self.assertEqual(
            tick(9, rst_n=0, en=1, up=1, down=0),
            {"count": 0, "at_min": 1, "at_max": 0},
        )

    def test_exported_vector_schema_and_trace(self):
        data = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
        self.assertEqual(data["subfunction"], "sat_counter_top")
        self.assertEqual(data["latency_cycles"], 1)
        self.assertEqual(len(data["vectors"]), 21)
        self.assertEqual(data["vectors"], simulate(INPUTS))
        for vector in data["vectors"]:
            self.assertEqual(set(vector), {"cycle", "inputs", "expected"})
            self.assertEqual(set(vector["inputs"]), {"rst_n", "en", "up", "down"})
            self.assertEqual(set(vector["expected"]), {"count", "at_min", "at_max"})


if __name__ == "__main__":
    unittest.main()
