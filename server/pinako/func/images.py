import json
import logging
import shlex
import subprocess
from io import BytesIO
from typing import List

from pillow_heif import register_heif_opener
from PIL import Image as PILImage
from PIL import features

from pinako import errors
from pinako.func import mime, util

logger = logging.getLogger(__name__)
register_heif_opener()
if not features.check("avif"):
    # AVIF support is built into Pillow for some distros
    # e.g. nixpkgs
    import pillow_avif  # noqa: F401


def convert_heif_to_png(content: bytes) -> bytes:
    img = PILImage.open(BytesIO(content))
    img_byte_arr = BytesIO()
    img.save(img_byte_arr, format="PNG")
    return img_byte_arr.getvalue()


# seconds ffmpeg or ffprobe may take on one file
FFMPEG_TIMEOUT = 120

class Image:
    def __init__(self, content: bytes) -> None:
        self.content = content
        self._reload_info()

    @property
    def width(self) -> int:
        return self.info["streams"][0]["width"]

    @property
    def height(self) -> int:
        return self.info["streams"][0]["height"]

    @property
    def frames(self) -> int:
        return self.info["streams"][0]["nb_read_frames"]

    def resize_fill(self, width: int, height: int) -> None:
        """Scale so the shorter side matches, keeping the aspect ratio.

        Images that are already smaller are left as they are (no
        upscaling).
        """
        width_greater = self.width > self.height
        if width_greater and self.height <= height:
            return
        if not width_greater and self.width <= width:
            return
        width, height = (-1, height) if width_greater else (width, -1)

        cli = [
            "-i",
            "{path}",
            "-f",
            "image2",
            "-filter:v",
            "scale='{width}:{height}'".format(width=width, height=height),
            "-map",
            "0:v:0",
            "-vframes",
            "1",
            "-vcodec",
            "png",
            "-",
        ]
        content = self._execute(cli, ignore_error_if_data=True)
        if not content:
            raise errors.ProcessingError("Error while resizing image.")
        self.content = content
        self._reload_info()

    def to_png(self) -> bytes:
        return self._execute(
            [
                "-i",
                "{path}",
                "-f",
                "image2",
                "-map",
                "0:v:0",
                "-vframes",
                "1",
                "-vcodec",
                "png",
                "-",
            ]
        )

    def to_webp(self) -> bytes:
        """The first frame as a still WebP, keeping transparency."""
        try:
            img = PILImage.open(BytesIO(self.content))
            img.seek(0)
            has_alpha = img.mode in ("RGBA", "LA", "PA") or (
                img.mode == "P" and "transparency" in img.info
            )
            img = img.convert("RGBA" if has_alpha else "RGB")
            out = BytesIO()
            img.save(out, format="WEBP", quality=85, method=4)
            return out.getvalue()
        except Exception as ex:  # noqa: BLE001
            raise errors.ProcessingError(
                "Error while making the thumbnail."
            ) from ex

    def _execute(
        self,
        cli: List[str],
        program: str = "ffmpeg",
        ignore_error_if_data: bool = False,
        get_logs: bool = False,
    ) -> bytes:
        mime_type = mime.get_mime_type(self.content)
        if mime.is_heif(mime_type):
            # FFmpeg does not support HEIF.
            # https://trac.ffmpeg.org/ticket/6521
            self.content = convert_heif_to_png(self.content)
        extension = mime.get_extension(mime_type)
        assert extension
        with util.create_temp_file(suffix="." + extension) as handle:
            handle.write(self.content)
            handle.flush()
            cli = [program, "-loglevel", "32" if get_logs else "24"] + cli
            cli = [part.format(path=handle.name) for part in cli]
            proc = subprocess.Popen(
                cli,
                stdout=subprocess.PIPE,
                stdin=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            try:
                out, err = proc.communicate(timeout=FFMPEG_TIMEOUT)
            except subprocess.TimeoutExpired as ex:
                proc.kill()
                proc.communicate()
                raise errors.ProcessingError(
                    "The image took too long to process."
                ) from ex
            if proc.returncode != 0:
                logger.warning(
                    "Failed to execute ffmpeg command (cli=%r, err=%r)",
                    " ".join(shlex.quote(arg) for arg in cli),
                    err,
                )
                if (len(out) > 0 and not ignore_error_if_data) or len(
                    out
                ) == 0:
                    raise errors.ProcessingError(
                        "Error while processing image.\n" + err.decode("utf-8")
                    )
            return err if get_logs else out

    def _reload_info(self) -> None:
        self.info = json.loads(
            self._execute(
                [
                    "-i",
                    "{path}",
                    "-of",
                    "json",
                    "-select_streams",
                    "v",
                    "-show_format",
                    "-show_streams",
                ],
                program="ffprobe",
            ).decode("utf-8")
        )
        assert "format" in self.info
        assert "streams" in self.info
        if len(self.info["streams"]) < 1:
            logger.warning("The file contains no image streams.")
            raise errors.ProcessingError(
                "The file contains no image streams."
            )
