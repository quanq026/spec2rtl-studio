import json
import random
import unittest
from pathlib import Path


MASK_8 = 0xFF
MASK_128 = (1 << 128) - 1


def xtime(value):
    value &= MASK_8
    return ((value << 1) ^ (0x1B if value & 0x80 else 0)) & MASK_8


def mix_columns(state_in):
    """AES MixColumns; byte i is row i % 4 in column i // 4."""
    state_in &= MASK_128
    source = state_in.to_bytes(16, "big")
    result = [0] * 16
    for column in range(4):
        offset = 4 * column
        s0, s1, s2, s3 = source[offset : offset + 4]
        result[offset] = xtime(s0) ^ (xtime(s1) ^ s1) ^ s2 ^ s3
        result[offset + 1] = s0 ^ xtime(s1) ^ (xtime(s2) ^ s2) ^ s3
        result[offset + 2] = s0 ^ s1 ^ xtime(s2) ^ (xtime(s3) ^ s3)
        result[offset + 3] = (xtime(s0) ^ s0) ^ s1 ^ s2 ^ xtime(s3)
    return int.from_bytes(bytes(value & MASK_8 for value in result), "big") & MASK_128


def make_vectors():
    cases = [
        ("all_zero", 0),
        ("all_ones", MASK_128),
        ("fips_197_mix_columns", int("d4bf5d30e0b452aeb84111f11e2798e5", 16)),
        ("ascending_bytes", int("000102030405060708090a0b0c0d0e0f", 16)),
        ("descending_bytes", int("fffefdfcfbfaf9f8f7f6f5f4f3f2f1f0", 16)),
        ("high_bit_bytes", int("80ff01807f0081fe1020304050607080", 16)),
        ("column_patterns", int("010203040b0c0d0e80818283fdfefeff", 16)),
    ]
    rng = random.Random(0x11B_C01)
    cases.extend((f"deterministic_random_{index:02d}", rng.getrandbits(128)) for index in range(1, 5))
    return {
        "subfunction": "mix_columns",
        "latency_cycles": 0,
        "handshake": "none",
        "cycle_convention": "combinational output expected in the same cycle as the input",
        "gf_polynomial": "0x11b",
        "byte_order": "column-major; byte i is state_in[127 - 8*i -: 8]",
        "vectors": [
            {
                "name": name,
                "input_cycle": 0,
                "expected_output_cycle": 0,
                "inputs": {"state_in": f"0x{state:032x}"},
                "expected": {"state_out": f"0x{mix_columns(state):032x}"},
            }
            for name, state in cases
        ],
    }


class MixColumnsGoldenTests(unittest.TestCase):
    def test_fips_197_known_vector(self):
        state = int("d4bf5d30e0b452aeb84111f11e2798e5", 16)
        expected = int("046681e5e0cb199a48f8d37a2806264c", 16)
        self.assertEqual(mix_columns(state), expected)

    def test_xtime_reduces_with_aes_polynomial(self):
        self.assertEqual(xtime(0x80), 0x1B)
        self.assertEqual(xtime(0xFF), 0xE5)

    def test_oracle_masks_input_to_128_bits(self):
        self.assertEqual(mix_columns((1 << 128) | 0x1234), mix_columns(0x1234))

    def test_export_cycle_vectors(self):
        document = make_vectors()
        self.assertGreaterEqual(len(document["vectors"]), 8)
        output = Path(__file__).resolve().parents[1] / ".spec2rtl" / "golden" / "mix_columns_vectors.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")

    def test_exported_expected_values_match_oracle(self):
        for vector in make_vectors()["vectors"]:
            state = int(vector["inputs"]["state_in"], 16)
            self.assertEqual(int(vector["expected"]["state_out"], 16), mix_columns(state))
            self.assertEqual(vector["input_cycle"], vector["expected_output_cycle"])


if __name__ == "__main__":
    unittest.main()
