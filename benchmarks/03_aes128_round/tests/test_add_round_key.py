import json
import random
import unittest
from pathlib import Path


MASK128 = (1 << 128) - 1


def add_round_key(state_in, round_key):
    """128-bit combinational XOR with FIPS-197 byte packing unchanged."""
    return ((state_in & MASK128) ^ (round_key & MASK128)) & MASK128


def make_vectors():
    cases = [
        ("all_zero", 0, 0),
        ("key_is_all_ones", 0, MASK128),
        ("state_is_all_ones", MASK128, 0),
        ("identical_inputs_cancel", int("0123456789abcdeffedcba9876543210", 16), int("0123456789abcdeffedcba9876543210", 16)),
        ("walking_state_bit_0", 1, 0),
        ("walking_key_bit_127", 0, 1 << 127),
        ("alternating_bytes", int("00112233445566778899aabbccddeeff", 16), int("ffeeddccbbaa99887766554433221100", 16)),
    ]
    rng = random.Random(0xADD_128)
    cases.extend((f"deterministic_random_{i:02d}", rng.getrandbits(128), rng.getrandbits(128)) for i in range(1, 4))

    vectors = [
        {
            "name": name,
            "input_cycle": 0,
            "expected_output_cycle": 0,
            "inputs": {"state_in": f"0x{state:032x}", "round_key": f"0x{key:032x}"},
            "expected": {"state_out": f"0x{add_round_key(state, key):032x}"},
        }
        for name, state, key in cases
    ]
    return {
        "subfunction": "add_round_key",
        "latency_cycles": 0,
        "handshake": "none",
        "cycle_convention": "combinational output expected in the same cycle as its inputs",
        "vectors": vectors,
    }


class AddRoundKeyGoldenTests(unittest.TestCase):
    def test_xor_and_128_bit_masking(self):
        self.assertEqual(add_round_key(0, MASK128), MASK128)
        self.assertEqual(add_round_key(MASK128, MASK128), 0)
        self.assertEqual(add_round_key((1 << 128) | 0x55, 0xAA), 0xFF)

    def test_export_and_check_cycle_vectors(self):
        document = make_vectors()
        self.assertGreaterEqual(len(document["vectors"]), 8)
        self.assertEqual(len({v["name"] for v in document["vectors"]}), len(document["vectors"]))
        for vector in document["vectors"]:
            state = int(vector["inputs"]["state_in"], 16)
            key = int(vector["inputs"]["round_key"], 16)
            self.assertEqual(int(vector["expected"]["state_out"], 16), add_round_key(state, key))
            self.assertEqual(vector["input_cycle"], vector["expected_output_cycle"])

        output = Path(__file__).resolve().parents[1] / ".spec2rtl" / "golden" / "add_round_key_vectors.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
