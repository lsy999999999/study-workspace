import hashlib
import tempfile
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from fastapi import HTTPException
from pptx import Presentation
from pypdf import PdfReader
from starlette.datastructures import UploadFile

from .config import MAX_UPLOAD_BYTES

FORMATS = {"pdf", "pptx", "docx", "txt", "md"}
MAX_CHUNKS = 200
CHUNK_SIZE = 1200


@dataclass(frozen=True)
class Chunk:
    page: int | None
    title: str
    text: str


@dataclass(frozen=True)
class Upload:
    path: Path
    filename: str
    extension: str
    size: int
    digest: str


@contextmanager
def stage(file: UploadFile, root: Path):
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    extension = Path(filename).suffix.lstrip(".").lower()
    if len(filename) > 255 or not filename.isprintable() or extension not in FORMATS:
        raise HTTPException(415, "Unsupported file name or format")

    staging = root / "staging"
    staging.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=staging, delete=False) as temp:
        path = Path(temp.name)
    try:
        digest = hashlib.sha256()
        size = 0
        with path.open("wb") as out:
            while block := file.file.read(1024 * 1024):
                size += len(block)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(413, "File exceeds 50 MiB")
                digest.update(block)
                out.write(block)
        if not size:
            raise HTTPException(422, "The file is empty")
        yield Upload(path, filename, extension, size, digest.hexdigest())
    finally:
        path.unlink(missing_ok=True)


def office_check(path: Path, part: str):
    with ZipFile(path) as archive:
        if part not in archive.namelist() or "[Content_Types].xml" not in archive.namelist():
            raise HTTPException(415, "File contents do not match its extension")
        if sum(item.file_size for item in archive.infolist()) > 150 * 1024 * 1024:
            raise HTTPException(413, "Uncompressed Office file is too large")


def slide_text(slide):
    for shape in slide.shapes:
        if shape.has_text_frame:
            yield shape.text
        if shape.has_table:
            for row in shape.table.rows:
                yield " | ".join(cell.text for cell in row.cells)


def extract(upload: Upload) -> tuple[list[Chunk], int | None]:
    title = Path(upload.filename).stem[:180]
    path = upload.path
    page_count = None
    chunks = []
    try:
        if upload.extension == "pdf":
            with path.open("rb") as stream:
                if b"%PDF-" not in stream.read(1024):
                    raise HTTPException(415, "File contents do not match its extension")
            pdf = PdfReader(path)
            if pdf.is_encrypted:
                raise HTTPException(422, "Encrypted PDFs are unsupported")
            page_count = len(pdf.pages)
            sections = (
                (i, f"{title[:155]} · 第 {i} 页", p.extract_text()) for i, p in enumerate(pdf.pages, 1)
            )
        elif upload.extension == "pptx":
            office_check(path, "ppt/presentation.xml")
            slides = Presentation(path).slides
            page_count = len(slides)
            sections = (
                (
                    i,
                    (s.shapes.title.text.strip() if s.shapes.title else "") or f"{title[:155]} · 第 {i} 页",
                    "\n".join(slide_text(s)),
                )
                for i, s in enumerate(slides, 1)
            )
        elif upload.extension == "docx":
            office_check(path, "word/document.xml")
            blocks = Document(path).iter_inner_content()
            lines = []
            for block in blocks:
                if isinstance(block, Table):
                    lines.extend(" | ".join(cell.text for cell in row.cells) for row in block.rows)
                else:
                    lines.append(block.text)
            sections = [(None, title, "\n".join(lines))]
        else:
            raw = path.read_bytes()
            encoding = "utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
            content = raw.decode(encoding)
            if "\x00" in content:
                raise HTTPException(415, "Text file contains binary data")
            sections = [(None, title, content)]

        for page, heading, content in sections:
            content = content.replace("\x00", "").replace("\r\n", "\n").strip()
            while content:
                end = min(len(content), CHUNK_SIZE)
                if end < len(content):
                    boundary = max(content.rfind("\n", 800, end), content.rfind(" ", 800, end))
                    if boundary != -1:
                        end = boundary
                chunks.append(Chunk(page, heading.replace("\x00", "")[:180], content[:end].strip()))
                if len(chunks) > MAX_CHUNKS:
                    raise HTTPException(422, "Split this document into smaller files (200 chunks maximum)")
                content = content[end:].lstrip()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Could not extract text from the file") from exc

    if not chunks:
        raise HTTPException(422, "No extractable text was found")
    return chunks, page_count
