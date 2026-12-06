"""
Generate offline-verifiable Pro license keys for WoodPro Cut-List.
Upload the generated .txt/.csv list to Gumroad or LemonSqueezy.

Usage:
    python tools/generate_keys.py 500 > pro_keys.txt
"""

import secrets
import sys

ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
APP_SALT = "WOODPRO_CUTLIST_2026_OFFLINE_KEY_V1"


def keyed_hash(inp: str) -> int:
    h1 = 0x811C9DC5
    h2 = 0x9E3779B9
    full = f"{APP_SALT}::{inp}"
    for i, ch in enumerate(full):
        c = ord(ch)
        h1 ^= c
        h1 = (h1 * 0x01000193) & 0xFFFFFFFF
        h2 ^= (c + i * 17) & 0xFF
        h2 = (h2 * 0x85EBCA6B) & 0xFFFFFFFF
    return (h1 ^ (h2 >> 13)) & 0xFFFFFFFF


def compute_tag(payload8: str) -> str:
    h = keyed_hash(payload8)
    tag = []
    for i in range(4):
        tag.append(ALPHABET[h % len(ALPHABET)])
        h = ((h // len(ALPHABET)) ^ (i * 7)) & 0xFFFFFFFF
    return "".join(tag)


def generate_key() -> str:
    p1 = "".join(secrets.choice(ALPHABET) for _ in range(4))
    p2 = "".join(secrets.choice(ALPHABET) for _ in range(4))
    tag = compute_tag(p1 + p2)
    return f"WOOD-{p1}-{p2}-{tag}"


if __name__ == "__main__":
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    seen = set()
    while len(seen) < count:
        k = generate_key()
        if k not in seen:
            seen.add(k)
            print(k)
