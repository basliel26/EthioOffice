"""
Enterprise Upload Content Inspection, Optional ClamAV Scanning, and
Streaming AES-256-GCM At-Rest File Encryption.
"""

import hashlib
import os
import socket
import struct
from typing import BinaryIO, Iterator, Optional, Tuple

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import settings


ENCRYPTED_MAGIC = b"EOENC01\x00"
CHUNK_SIZE = 64 * 1024

# Document, image, text, and archive extensions that must never contain disguised native executables
NON_EXECUTABLE_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".odt", ".ods", ".odp", ".rtf", ".txt", ".md", ".csv", ".json", ".xml",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".tif", ".tiff", ".bmp", ".svg",
    ".zip", ".rar", ".7z", ".tar", ".gz",
}

BINARY_DOCUMENT_AND_IMAGE_EXTENSIONS = {
    ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".tif", ".tiff", ".bmp",
    ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp",
}

EXECUTABLE_MAGIC_SIGNATURES = (
    (b"MZ", "Windows PE/DOS executable payload"),
    (b"\x7fELF", "Linux/Unix ELF executable payload"),
    (b"\xfe\xed\xfa\xce", "Mach-O executable payload"),
    (b"\xfe\xed\xfa\xcf", "Mach-O 64-bit executable payload"),
    (b"\xce\xfa\xed\xfe", "Mach-O executable payload"),
    (b"\xcf\xfa\xed\xfe", "Mach-O 64-bit executable payload"),
    (b"\xca\xfe\xba\xbe", "Universal Mach-O / Java class binary"),
)

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".tif", ".tiff", ".bmp"}


def inspect_file_content(filename: str, head_bytes: bytes) -> Optional[str]:
    """
    Inspects leading content bytes to detect disguised executables or active scripts
    masquerading as safe documents or images. Returns a violation message or None if clean.
    """
    if not head_bytes:
        return None

    ext = os.path.splitext(filename.strip())[1].lower()
    if ext in NON_EXECUTABLE_EXTENSIONS:
        for magic, label in EXECUTABLE_MAGIC_SIGNATURES:
            if head_bytes.startswith(magic):
                return f"Content inspection blocked {label} disguised as '{ext}'"

    stripped_lower = head_bytes.lstrip()[:256].lower()
    if ext in BINARY_DOCUMENT_AND_IMAGE_EXTENSIONS and stripped_lower.startswith(b"#!"):
        return f"Content inspection blocked shell/script header disguised as '{ext}'"

    if ext in IMAGE_EXTENSIONS or ext == ".pdf":
        for marker in (b"<?php", b"<script", b"<!doctype html", b"<html"):
            if stripped_lower.startswith(marker):
                return f"Content inspection blocked embedded script/HTML markup disguised as '{ext}'"

    return None


def scan_chunks_with_clamav(
    chunks: Iterator[bytes],
    host: Optional[str] = None,
    port: Optional[int] = None,
    timeout: Optional[int] = None,
) -> Tuple[bool, str]:
    """
    Streams chunks to a clamd daemon over TCP using zINSTREAM protocol.
    Returns (is_clean, detail_message).
    """
    target_host = host or settings.CLAMAV_HOST
    target_port = port or settings.CLAMAV_PORT
    target_timeout = timeout or settings.CLAMAV_TIMEOUT_SECONDS

    try:
        with socket.create_connection((target_host, target_port), timeout=target_timeout) as sock:
            sock.settimeout(target_timeout)
            sock.sendall(b"zINSTREAM\x00")
            for piece in chunks:
                if not piece:
                    continue
                sock.sendall(struct.pack(">I", len(piece)))
                sock.sendall(piece)
            sock.sendall(struct.pack(">I", 0))

            replies = []
            while True:
                buf = sock.recv(4096)
                if not buf:
                    break
                replies.append(buf)
                if b"\x00" in buf or b"\n" in buf:
                    break

        reply = b"".join(replies).rstrip(b"\x00\r\n").decode("utf-8", errors="replace").strip()
        if reply.endswith("OK"):
            return True, reply
        if "FOUND" in reply:
            return False, reply
        return settings.CLAMAV_FAIL_OPEN, f"Unexpected ClamAV response: {reply}"
    except Exception as exc:
        if settings.CLAMAV_FAIL_OPEN:
            return True, f"ClamAV unreachable (fail-open): {exc}"
        return False, f"ClamAV scan unavailable: {exc}"


def scan_bytes_with_clamav(
    data: bytes,
    host: Optional[str] = None,
    port: Optional[int] = None,
    timeout: Optional[int] = None,
) -> Tuple[bool, str]:
    def _chunk_iter() -> Iterator[bytes]:
        view = memoryview(data)
        for offset in range(0, len(data), CHUNK_SIZE):
            yield bytes(view[offset : offset + CHUNK_SIZE])

    return scan_chunks_with_clamav(_chunk_iter(), host=host, port=port, timeout=timeout)


def derive_aes256_key(secret: str) -> bytes:
    return hashlib.sha256(secret.encode("utf-8")).digest()


def is_encrypted_payload(file_path: str) -> bool:
    if not os.path.exists(file_path):
        return False
    with open(file_path, "rb") as f:
        return f.read(len(ENCRYPTED_MAGIC)) == ENCRYPTED_MAGIC


def encrypt_chunked_file(
    plain_chunks: Iterator[bytes],
    dest_path: str,
    encryption_secret: str,
) -> int:
    """
    Writes plaintext chunks encrypted in AES-256-GCM frames (`ENCRYPTED_MAGIC` + [4B len][12B nonce][ciphertext+tag]).
    Returns total plaintext bytes written.
    """
    aesgcm = AESGCM(derive_aes256_key(encryption_secret))
    total_plain_bytes = 0
    with open(dest_path, "wb") as f_out:
        f_out.write(ENCRYPTED_MAGIC)
        for chunk in plain_chunks:
            if not chunk:
                continue
            total_plain_bytes += len(chunk)
            nonce = os.urandom(12)
            encrypted = aesgcm.encrypt(nonce, chunk, None)
            f_out.write(struct.pack(">I", len(encrypted)))
            f_out.write(nonce)
            f_out.write(encrypted)
    return total_plain_bytes


def iter_decrypted_file_chunks(file_path: str, encryption_secret: Optional[str]) -> Iterator[bytes]:
    """
    Streams file chunks transparently, decrypting `EOENC01` payloads or yielding raw plaintext chunks.
    """
    with open(file_path, "rb") as f_in:
        header = f_in.read(len(ENCRYPTED_MAGIC))
        if header != ENCRYPTED_MAGIC:
            if header:
                yield header
            while True:
                block = f_in.read(CHUNK_SIZE)
                if not block:
                    break
                yield block
            return

        if not encryption_secret:
            raise ValueError("Encrypted file payload encountered but STORAGE_ENCRYPTION_KEY is not configured")

        aesgcm = AESGCM(derive_aes256_key(encryption_secret))
        while True:
            len_bytes = f_in.read(4)
            if not len_bytes:
                break
            if len(len_bytes) != 4:
                raise ValueError("Corrupted encrypted storage frame header")
            (cipher_len,) = struct.unpack(">I", len_bytes)
            nonce = f_in.read(12)
            encrypted = f_in.read(cipher_len)
            if len(nonce) != 12 or len(encrypted) != cipher_len:
                raise ValueError("Truncated encrypted storage frame")
            yield aesgcm.decrypt(nonce, encrypted, None)


def read_file_bytes_transparent(file_path: str, encryption_secret: Optional[str] = None) -> bytes:
    key = encryption_secret if encryption_secret is not None else settings.STORAGE_ENCRYPTION_KEY
    return b"".join(iter_decrypted_file_chunks(file_path, key))
