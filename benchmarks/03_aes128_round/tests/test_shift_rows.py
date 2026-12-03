import json
import random
import unittest
from pathlib import Path


MASK128 = (1 << 128) - 1


def shift_rows(state):
    """Shift AES state rows left in FIPS-197 column-major byte order."""
    state &= MASK128
    input_bytes = state.to_bytes(16, "big")
    output_bytes = [0] * 16
    for column in range(4):
        for row in range(4):
            source_column = (column + row) & 0x3
            source_index = ((4 * source_column) + row) & 0xF
            output_index = ((4 * column) + row) & 0xF
            output_bytes[output_index] = input_bytes[source_index] & 0xFF
    return int.from_bytes(bytes(output_bytes), "big") & MASK128


def make_vectors():
    cases = [
        ("all_zero", 0),
        ("all_ones", MASK128),
        ("ascending_bytes", int.from_bytes(bytes(range(16)), "big")),
        ("alternating_bytes", int.from_bytes(bytes.fromhex("aa55" * 8), "big")),
        ("one_hot_first_byte", 1 << 120),
        ("one_hot_row1", 1 << 80),
        ("one_hot_row2", 1 << 40),
        ("one_hot_row3", 1 << 0),
    ]
    rng = random.Random(0x5A1F_7A0)
    cases.extend(
        (f"deterministic_random_{index:02d}", rng.getrandbits(128) & MASK128)
        for index in range(1, 5)
    )
    vectors = [
        {
            "name": name,
            "input_cycle": 0,
            "expected_output_cycle": 0,
            "inputs": {"state_in": f"0x{state & MASK128:032x}"},
            "expected": {"state_out": f"0x{shift_rows(state):032x}"},
        }
        for name, state in cases
    ]
    return {
        "subfunction": "shift_rows",
        "latency_cycles": 0,
        "cycle_convention": "combinational output expected in the input cycle",
        "byte_order": "FIPS-197 column-major; row r shifts left by r columns",
        "vectors": vectors,
    }


class ShiftRowsGoldenTests(unittest.TestCase):
    def test_fips_column_major_mapping(self):
        state = int.from_bytes(bytes(range(16)), "big")
        expected = int.from_bytes(bytes([0, 5, 10, 15, 4, 9, 14, 3, 8, 13, 2, 7, 12, 1, 6, 11]), "big")
        self.assertEqual(shift_rows(state), expected)

    def test_input_is_limited_to_128_bits(self):
        state = int.from_bytes(bytes(range(16)), "big")
        self.assertEqual(shift_rows(state | (1 << 160)), shift_rows(state))

    def test_export_cycle_vectors(self):
        document = make_vectors()
        self.assertEqual(len(document["vectors"]), 12)
        self.assertEqual(
            len({vector["inputs"]["state_in"] for vector in document["vectors"]}),
            12,
        )
        output = Path(__file__).resolve().parents[1] / ".spec2rtl" / "golden" / "shift_rows_vectors.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")

    def test_vectors_match_oracle(self):
        for vector in make_vectors()["vectors"]:
            state = int(vector["inputs"]["state_in"], 16)
            self.assertEqual(int(vector["expected"]["state_out"], 16), shift_rows(state))
            self.assertEqual(vector["input_cycle"], vector["expected_output_cycle"])


if __name__ == "__main__":
    unittest.main()
