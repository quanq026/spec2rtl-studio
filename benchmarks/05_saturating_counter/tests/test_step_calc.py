import json
import unittest
from pathlib import Path


MASK4 = 0xF
ROOT = Path(__file__).resolve().parents[1]
GOLDEN_PATH = ROOT / ".spec2rtl" / "golden" / "step_calc_vectors.json"


def step_calc(count_cur, up, down):
    count_cur &= MASK4
    up &= 1
    down &= 1
    if up and not down:
        return (count_cur + 1) & MASK4 if count_cur != MASK4 else count_cur
    if down and not up:
        return (count_cur - 1) & MASK4 if count_cur != 0 else count_cur
    return count_cur


# Literal expected values cover all control combinations at both limits and midrange.
CASES = [
    (0, 0, 0, 0),
    (0, 0, 1, 0),
    (0, 1, 0, 1),
    (0, 1, 1, 0),
    (7, 0, 0, 7),
    (7, 0, 1, 6),
    (7, 1, 0, 8),
    (7, 1, 1, 7),
    (15, 0, 0, 15),
    (15, 0, 1, 14),
    (15, 1, 0, 15),
    (15, 1, 1, 15),
]


def export_vectors():
    GOLDEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    vectors = [
        {
            "cycle": cycle,
            "inputs": {"count_cur": count_cur, "up": up, "down": down},
            "expected": {"count_next": count_next},
        }
        for cycle, (count_cur, up, down, count_next) in enumerate(CASES)
    ]
    GOLDEN_PATH.write_text(
        json.dumps(
            {"subfunction": "step_calc", "latency_cycles": 0, "vectors": vectors},
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )


class StepCalcTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        export_vectors()

    def test_literal_vectors(self):
        for count_cur, up, down, expected in CASES:
            with self.subTest(count_cur=count_cur, up=up, down=down):
                self.assertEqual(step_calc(count_cur, up, down), expected)

    def test_exhaustive_four_bit_inputs(self):
        for count_cur in range(16):
            for up in range(2):
                for down in range(2):
                    expected = (
                        min(count_cur + 1, MASK4)
                        if (up, down) == (1, 0)
                        else max(count_cur - 1, 0)
                        if (up, down) == (0, 1)
                        else count_cur
                    )
                    self.assertEqual(step_calc(count_cur, up, down), expected)

    def test_vectors_are_exported(self):
        data = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
        self.assertEqual(data["subfunction"], "step_calc")
        self.assertEqual(data["latency_cycles"], 0)
        self.assertGreaterEqual(len(data["vectors"]), 4)
        for vector in data["vectors"]:
            inputs = vector["inputs"]
            self.assertEqual(
                step_calc(inputs["count_cur"], inputs["up"], inputs["down"]),
                vector["expected"]["count_next"],
            )


if __name__ == "__main__":
    unittest.main()
