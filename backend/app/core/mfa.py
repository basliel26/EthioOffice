"""
Enterprise Multi-Factor Authentication (RFC 6238 TOTP), Recovery Codes,
and Symmetric Secret Encryption utilities.
"""

import base64
import hashlib
import hmac
import io
import secrets
import struct
import time
from typing import List, Tuple
from urllib.parse import quote

import qrcode
import qrcode.image.svg
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


def _get_fernet() -> Fernet:
    digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
    key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_secret(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt stored secret") from exc


def generate_totp_secret() -> str:
    """Generates a 160-bit Base32 TOTP secret without padding."""
    raw = secrets.token_bytes(20)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def _totp_at_counter(secret: str, counter: int, digits: int = 6) -> str:
    padded = secret.strip().upper()
    pad_len = (-len(padded)) % 8
    key = base64.b32decode(padded + ("=" * pad_len), casefold=True)
    msg = struct.pack(">Q", counter)
    hmac_digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = hmac_digest[-1] & 0x0F
    code_int = (struct.unpack(">I", hmac_digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10**digits)
    return f"{code_int:0{digits}d}"


def current_totp_code(secret: str, timestamp: float | None = None, step_seconds: int = 30) -> str:
    ts = time.time() if timestamp is None else timestamp
    return _totp_at_counter(secret, int(ts // step_seconds))


def verify_totp_code(
    secret: str,
    code: str,
    timestamp: float | None = None,
    step_seconds: int = 30,
    valid_window: int = 1,
) -> bool:
    clean = (code or "").strip().replace(" ", "").replace("-", "")
    if not clean.isdigit() or len(clean) != 6:
        return False

    ts = time.time() if timestamp is None else timestamp
    current_counter = int(ts // step_seconds)
    for offset in range(-valid_window, valid_window + 1):
        expected = _totp_at_counter(secret, current_counter + offset)
        if hmac.compare_digest(clean, expected):
            return True
    return False


def build_otpauth_uri(secret: str, account_email: str, issuer: str = "EthioOffice") -> str:
    label = quote(f"{issuer}:{account_email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def render_qr_svg_data_uri(uri: str) -> str:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=6,
        border=2,
    )
    qr.add_data(uri)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


def generate_backup_codes(count: int = 8) -> Tuple[List[str], List[str]]:
    """
    Returns (plaintext_codes, sha256_hashed_codes).
    Codes format: XXXX-XXXX (uppercase alphanumeric without ambiguous chars).
    """
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    plaintext: List[str] = []
    hashed: List[str] = []
    for _ in range(count):
        left = "".join(secrets.choice(alphabet) for _ in range(4))
        right = "".join(secrets.choice(alphabet) for _ in range(4))
        code = f"{left}-{right}"
        plaintext.append(code)
        hashed.append(hash_backup_code(code))
    return plaintext, hashed


def hash_backup_code(code: str) -> str:
    normalized = (code or "").strip().upper().replace("-", "").replace(" ", "")
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def consume_backup_code(code: str, existing_hashes: List[str] | None) -> Tuple[bool, List[str]]:
    if not existing_hashes:
        return False, []
    candidate = hash_backup_code(code)
    for idx, stored in enumerate(existing_hashes):
        if hmac.compare_digest(candidate, stored):
            remaining = existing_hashes[:idx] + existing_hashes[idx + 1 :]
            return True, remaining
    return False, list(existing_hashes)
