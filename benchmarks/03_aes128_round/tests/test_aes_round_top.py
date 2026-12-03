import json
import random
import unittest
from pathlib import Path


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


def xtime(value):
    value &= 0xFF
    return ((value << 1) ^ (0x1B if value & 0x80 else 0)) & 0xFF


def aes_round(state, round_key):
    """Pure AES round, with byte i at state[4*column + row]."""
    state_bytes = list(state.to_bytes(16, "big"))
    key_bytes = round_key.to_bytes(16, "big")

    substituted = [SBOX[byte] for byte in state_bytes]
    shifted = [0] * 16
    for column in range(4):
        for row in range(4):
            shifted[4 * column + row] = substituted[4 * ((column + row) % 4) + row]

    mixed = [0] * 16
    for column in range(4):
        i = 4 * column
        a0, a1, a2, a3 = shifted[i : i + 4]
        mixed[i] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3
        mixed[i + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3
        mixed[i + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3)
        mixed[i + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3)

    result = bytes(value ^ key for value, key in zip(mixed, key_bytes))
    return int.from_bytes(result, "big") & ((1 << 128) - 1)


def make_vectors():
    vectors = []
    cases = [
        (
            "nist_fips197_appendix_b_round1",
            int("193de3bea0f4e22b9ac68d2ae9f84808", 16),
            int("a0fafe1788542cb123a339392a6c7605", 16),
        )
    ]
    rng = random.Random(0xA35_128)
    cases.extend(
        (f"deterministic_random_{index:02d}", rng.getrandbits(128), rng.getrandbits(128))
        for index in range(1, 8)
    )

    for name, state, key in cases:
        vectors.append(
            {
                "name": name,
                "input_cycle": 0,
                "expected_output_cycle": 1,
                "inputs": {
                    "rst_n": 1,
                    "valid_in": 1,
                    "state_in": f"0x{state:032x}",
                    "round_key": f"0x{key:032x}",
                },
                "expected": {
                    "valid_out": 1,
                    "state_out": f"0x{aes_round(state, key):032x}",
                },
            }
        )

    return {
        "subfunction": "aes_round_top",
        "latency_cycles": 1,
        "handshake": "enable: valid_in -> registered valid_out",
        "cycle_convention": "valid input sampled at cycle 0; registered result expected at cycle 1",
        "unspecified_behavior": {
            "reset_asserted": "state_out and valid_out are unspecified; no values asserted",
            "valid_in_low": "state_out and valid_out are unspecified; no values asserted",
            "pre_latency_output": "not specified",
        },
        "vectors": vectors,
    }


class AesRoundTopGoldenTests(unittest.TestCase):
    def test_nist_appendix_b_vector(self):
        state = int("193de3bea0f4e22b9ac68d2ae9f84808", 16)
        key = int("a0fafe1788542cb123a339392a6c7605", 16)
        self.assertEqual(aes_round(state, key), int("a49c7ff2689f352b6b5bea43026a5049", 16))

    def test_export_cycle_vectors(self):
        document = make_vectors()
        self.assertEqual(len(document["vectors"]), 8)
        self.assertEqual(document["vectors"][0]["expected"]["state_out"], "0xa49c7ff2689f352b6b5bea43026a5049")
        self.assertEqual(len({v["inputs"]["state_in"] for v in document["vectors"][1:]}), 7)
        output = Path(__file__).resolve().parents[1] / ".spec2rtl" / "golden" / "aes_round_top_vectors.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")

    def test_vector_expected_values_match_oracle(self):
        for vector in make_vectors()["vectors"]:
            inputs = vector["inputs"]
            self.assertEqual(
                int(vector["expected"]["state_out"], 16),
                aes_round(int(inputs["state_in"], 16), int(inputs["round_key"], 16)),
            )
            self.assertEqual(vector["input_cycle"] + 1, vector["expected_output_cycle"])


if __name__ == "__main__":
    unittest.main()

    # ponytail: software oracle models only the specified valid transaction; add cycle-state behavior only if the contract specifies it.


# ponytail: reset and invalid-cycle outputs remain intentionally unmodeled until the contract defines them.
