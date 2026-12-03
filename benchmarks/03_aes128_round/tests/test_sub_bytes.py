import json
import unittest
from pathlib import Path


MASK128 = (1 << 128) - 1
SBOX = bytes.fromhex(
    "637c777bf26b6fc53001672bfed7ab76"
    "ca82c97dfa5947f0add4a2af9ca472c0"
    "b7fd9326363ff7cc34a5e5f171d83115"
    "04c723c31896059a071280e2eb27b275"
    "09832c1a1b6e5aa0523bd6b329e32f84"
    "53d100ed20fcb15b6acbbe394a4c58cf"
    "d0efaafb434d338545f9027f503c9fa8"
    "51a3408f929d38f5bcb6da2110fff3d2"
    "cd0c13ec5f974417c4a77e3d645d1973"
    "60814fdc222a908846eeb814de5e0bdb"
    "e0323a0a4906245cc2d3ac629195e479"
    "e7c8376d8dd54ea96c56f4ea657aae08"
    "ba78252e1ca6b4c6e8dd741f4bbd8b8a"
    "703eb5664803f60e613557b986c11d9e"
    "e1f8981169d98e949b1e87e9ce5528df"
    "8ca1890dbfe6426841992d0fb054bb16"
)


def sub_bytes(state_in):
    """Substitute each packed AES state byte without changing FIPS byte order."""
    state_in &= MASK128
    state_bytes = state_in.to_bytes(16, "big")
    state_out = bytes(SBOX[byte] for byte in state_bytes)
    return int.from_bytes(state_out, "big") & MASK128


def make_vectors():
    cases = [
        (f"sbox_sweep_{start:02x}_{start + 15:02x}", int.from_bytes(bytes(range(start, start + 16)), "big"))
        for start in range(0, 256, 16)
    ]
    cases.extend(
        [
            ("all_zero", 0),
            ("all_ones", MASK128),
            ("fips_mixed_bytes", int("00102030405060708090a0b0c0d0e0f0", 16)),
            ("fips_19_d4_position", int("00000000000000000000000000000019", 16)),
        ]
    )
    vectors = [
        {
            "name": name,
            "input_cycle": 0,
            "expected_output_cycle": 0,
            "inputs": {"state_in": f"0x{state:032x}"},
            "expected": {"state_out": f"0x{sub_bytes(state):032x}"},
        }
        for name, state in cases
    ]
    return {
        "subfunction": "sub_bytes",
        "latency_cycles": 0,
        "handshake": "none",
        "cycle_convention": "combinational output corresponds to the input in the same cycle",
        "vectors": vectors,
    }


class SubBytesGoldenTests(unittest.TestCase):
    def test_fips_known_entries_and_byte_order(self):
        self.assertEqual(SBOX[0x00], 0x63)
        self.assertEqual(SBOX[0x19], 0xD4)
        self.assertEqual(sub_bytes(int("00112233445566778899aabbccddeeff", 16)), int("638293c31bfc33f5c4eeacea4bc12816", 16))

    def test_all_sbox_entries_in_exported_cycle_vectors(self):
        document = make_vectors()
        sweep = document["vectors"][:16]
        self.assertEqual(len(sweep), 16)
        for vector in sweep:
            state_in = int(vector["inputs"]["state_in"], 16)
            state_out = int(vector["expected"]["state_out"], 16)
            self.assertEqual(state_out, sub_bytes(state_in))
        observed_inputs = [byte for vector in sweep for byte in int(vector["inputs"]["state_in"], 16).to_bytes(16, "big")]
        self.assertEqual(observed_inputs, list(range(256)))

    def test_export_cycle_vectors(self):
        document = make_vectors()
        self.assertGreaterEqual(len(document["vectors"]), 8)
        self.assertEqual(len({vector["name"] for vector in document["vectors"]}), len(document["vectors"]))
        output = Path(__file__).resolve().parents[1] / ".spec2rtl" / "golden" / "sub_bytes_vectors.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
