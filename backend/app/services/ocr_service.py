import base64
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Dict, List, Optional, Tuple

import pypdf
from PIL import Image, ImageOps


_WINDOWS_OCR_PS_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
$targetPath = $env:ETHIOOFFICE_OCR_PATH
if (-not $targetPath -or -not (Test-Path $targetPath)) { exit 1 }

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($op, $resultType) {
    $method = $asTaskGeneric.MakeGenericMethod($resultType)
    $task = $method.Invoke($null, @($op))
    $task.Wait()
    return $task.Result
}

$stream = $null
try {
    $file = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($targetPath)) ([Windows.Storage.StorageFile])
    $stream = Await-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if ($null -eq $engine) { exit 2 }
    $result = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    if ($null -ne $result -and $result.Text) {
        [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
        Write-Output $result.Text
    }
} finally {
    if ($null -ne $stream) { $stream.Dispose() }
}
""".strip()

_WINDOWS_OCR_B64 = base64.b64encode(_WINDOWS_OCR_PS_SCRIPT.encode("utf-16le")).decode("ascii")


class OcrService:
    """
    Document scanning and OCR service supporting:
    1. Merging multi-page scanned images and/or PDFs into a single optimized PDF (via Pillow + pypdf).
    2. Running OCR via Tesseract CLI (amh+eng if installed) or Windows built-in WinRT OCR.
    3. Extracting letter metadata hints (reference number, subject, sender) from recognized text.
    """

    IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}
    MAX_OCR_PAGES = 15

    @classmethod
    def _find_tesseract(cls) -> Optional[str]:
        found = shutil.which("tesseract")
        if found:
            return found
        for candidate in (
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        ):
            if os.path.exists(candidate):
                return candidate
        return None

    @classmethod
    def _tesseract_langs(cls, tesseract_bin: str) -> str:
        try:
            res = subprocess.run(
                [tesseract_bin, "--list-langs"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            langs = {line.strip() for line in (res.stdout or "").splitlines()}
            if "amh" in langs and "eng" in langs:
                return "amh+eng"
            if "amh" in langs:
                return "amh"
        except Exception:
            pass
        return "eng"

    @classmethod
    def is_available(cls) -> bool:
        if cls._find_tesseract():
            return True
        return sys.platform == "win32"

    @classmethod
    def _normalize_image_for_ocr(cls, image_bytes: bytes) -> Optional[bytes]:
        try:
            with Image.open(io.BytesIO(image_bytes)) as img:
                img = ImageOps.exif_transpose(img)
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                # Windows OCR & Tesseract struggle on very tiny images; upscale small snippets cleanly
                w, h = img.size
                if w > 0 and h > 0 and max(w, h) < 800:
                    scale = min(2.0, 1000.0 / max(w, h))
                    img = img.resize((int(w * scale), int(h * scale)), Image.Resampling.BICUBIC)
                out = io.BytesIO()
                img.save(out, format="PNG")
                return out.getvalue()
        except Exception:
            return None

    @classmethod
    def extract_text_from_image_bytes(cls, image_bytes: bytes) -> Tuple[str, bool]:
        """
        Recognizes text inside a single raster image buffer.
        Returns (recognized_text, ocr_executed).
        """
        if not image_bytes:
            return "", False

        png_bytes = cls._normalize_image_for_ocr(image_bytes)
        if not png_bytes:
            return "", False

        tesseract_bin = cls._find_tesseract()
        tmp_path: Optional[str] = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
                tmp.write(png_bytes)
                tmp_path = tmp.name

            if tesseract_bin:
                langs = cls._tesseract_langs(tesseract_bin)
                res = subprocess.run(
                    [tesseract_bin, tmp_path, "stdout", "-l", langs, "--psm", "6"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="ignore",
                    timeout=25,
                )
                if res.returncode == 0:
                    return (res.stdout or "").strip(), True

            if sys.platform == "win32":
                env = os.environ.copy()
                env["ETHIOOFFICE_OCR_PATH"] = tmp_path
                res = subprocess.run(
                    ["powershell", "-NoProfile", "-EncodedCommand", _WINDOWS_OCR_B64],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="ignore",
                    env=env,
                    timeout=25,
                )
                if res.returncode == 0:
                    return (res.stdout or "").strip(), True

            return "", False
        except Exception:
            return "", False
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    @classmethod
    def extract_text_from_scanned_pdf(cls, content_bytes: bytes) -> Tuple[str, bool]:
        """
        Extracts embedded page images from a scanned/image-only PDF via pypdf and runs OCR.
        Returns (combined_text, ocr_executed).
        """
        if not content_bytes:
            return "", False

        reader = pypdf.PdfReader(io.BytesIO(content_bytes))
        page_texts: List[str] = []
        any_ocr = False

        for page_idx, page in enumerate(reader.pages[: cls.MAX_OCR_PAGES], start=1):
            try:
                images = list(page.images)
            except Exception:
                images = []

            for img_file in images:
                txt, ok = cls.extract_text_from_image_bytes(img_file.data)
                if ok:
                    any_ocr = True
                if txt and txt.strip():
                    page_texts.append(f"[Page {page_idx}]\n{txt.strip()}")

        return "\n\n".join(page_texts), any_ocr

    @classmethod
    def assemble_pdf(cls, file_items: List[Tuple[str, bytes]]) -> Tuple[bytes, int]:
        """
        Combines one or more uploaded scanned images (PNG/JPG/WEBP/TIFF/BMP) and/or PDFs
        into a single multi-page PDF byte buffer.
        Returns (pdf_bytes, total_page_count).
        """
        if not file_items:
            raise ValueError("No files or scanned pages provided.")

        writer = pypdf.PdfWriter()
        total_pages = 0
        pending_pil_images: List[Image.Image] = []

        def flush_images():
            nonlocal total_pages
            if not pending_pil_images:
                return
            buf = io.BytesIO()
            first = pending_pil_images[0]
            rest = pending_pil_images[1:]
            first.save(buf, format="PDF", resolution=150.0, save_all=True, append_images=rest)
            buf.seek(0)
            img_reader = pypdf.PdfReader(buf)
            for p in img_reader.pages:
                writer.add_page(p)
                total_pages += 1
            for im in pending_pil_images:
                try:
                    im.close()
                except Exception:
                    pass
            pending_pil_images.clear()

        for filename, raw_bytes in file_items:
            ext = os.path.splitext(filename or "")[1].lower()
            if ext == ".pdf":
                flush_images()
                try:
                    pdf_reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
                    for page in pdf_reader.pages:
                        writer.add_page(page)
                        total_pages += 1
                except Exception as exc:
                    raise ValueError(f"Invalid PDF scan '{filename}': {exc}") from exc
            else:
                try:
                    img = Image.open(io.BytesIO(raw_bytes))
                    img = ImageOps.exif_transpose(img)
                    if img.mode in ("RGBA", "LA", "P"):
                        bg = Image.new("RGB", img.size, (255, 255, 255))
                        if img.mode == "P":
                            img = img.convert("RGBA")
                        bg.paste(img, mask=img.split()[-1] if "A" in img.mode else None)
                        img.close()
                        img = bg
                    elif img.mode != "RGB":
                        img = img.convert("RGB")
                    pending_pil_images.append(img)
                except Exception as exc:
                    raise ValueError(f"Unsupported or corrupt image '{filename}': {exc}") from exc

        flush_images()

        if total_pages == 0:
            raise ValueError("No valid PDF or image pages found to assemble.")

        out_buf = io.BytesIO()
        writer.write(out_buf)
        return out_buf.getvalue(), total_pages

    @classmethod
    def suggest_letter_metadata(cls, text: str) -> Dict[str, Optional[str]]:
        """
        Parses recognized OCR text to suggest candidate subject, external reference number,
        and sender entity when registering a scanned physical letter.
        """
        suggestions: Dict[str, Optional[str]] = {
            "subject": None,
            "external_reference_number": None,
            "sender_entity": None,
        }
        if not text or not text.strip():
            return suggestions

        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

        # 1. External Reference Number patterns (English + Amharic)
        ref_patterns = [
            r"(?:Our\s+Ref|Ref\.?\s*No\.?|Reference|ቁጥር)\s*[:#\-]?\s*([A-Za-z0-9\u1200-\u137F][A-Za-z0-9\u1200-\u137F/\-_]{2,32})",
            r"\b([A-Z]{2,8}/[A-Z0-9]{1,8}/[0-9]{2,6}(?:/[0-9]{1,6})?)\b",
        ]
        for pat in ref_patterns:
            m = re.search(pat, text, flags=re.IGNORECASE)
            if m:
                suggestions["external_reference_number"] = m.group(1).strip()
                break

        # 2. Subject line patterns
        subj_patterns = [
            r"(?:Subject|RE|Re|ጉዳዩ)\s*[:\-]\s*(.{4,160})",
        ]
        for ln in lines:
            for pat in subj_patterns:
                m = re.match(pat, ln, flags=re.IGNORECASE)
                if m:
                    suggestions["subject"] = m.group(1).strip(" .:-")[:160]
                    break
            if suggestions["subject"]:
                break

        # 3. Sender hint
        for ln in lines[:10]:
            m = re.match(r"(?:From|Sender|ከ)\s*[:\-]\s*(.{3,120})", ln, flags=re.IGNORECASE)
            if m:
                suggestions["sender_entity"] = m.group(1).strip()[:120]
                break

        # Fallback: top header line if short & organization-like and no explicit From found
        if not suggestions["sender_entity"]:
            for ln in lines[:4]:
                if (
                    4 <= len(ln) <= 90
                    and not ln.lower().startswith(("[page", "date", "ref", "to:", "subject"))
                    and any(ch.isalpha() for ch in ln)
                ):
                    suggestions["sender_entity"] = ln
                    break

        return suggestions
