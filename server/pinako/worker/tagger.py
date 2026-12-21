"""The WD tagger (SmilingWolf's WD EVA02 large v3), run with ONNX Runtime.

The model and its tag list are downloaded from Hugging Face on first use
into the model folder (a volume), so the worker image stays small.
"""

import csv
import logging
import os
import threading
import time
import urllib.request
from io import BytesIO
from typing import Any, Dict, List, Optional

import numpy as np
from PIL import Image as PILImage

import pinako.func.images  # noqa: F401 (registers HEIF/AVIF)
from pinako import model
from pinako.func.autotag import Suggestion
from pinako.worker import net
from pinako.func import util

logger = logging.getLogger(__name__)

MODEL_FILE = "model.onnx"
TAGS_FILE = "selected_tags.csv"
HF_URL = "https://huggingface.co/%s/resolve/main/%s"
# selected_tags.csv categories
CATEGORY_RATING = 9
CATEGORY_CHARACTER = 4


def load_image(content: bytes, size: int) -> np.ndarray:
    """An image as the model wants it: square, white padded, BGR floats."""
    image = PILImage.open(BytesIO(content))
    image.seek(0)
    image = image.convert("RGBA")
    background = PILImage.new("RGBA", image.size, (255, 255, 255, 255))
    background.alpha_composite(image)
    image = background.convert("RGB")
    side = max(image.size)
    square = PILImage.new("RGB", (side, side), (255, 255, 255))
    square.paste(
        image, ((side - image.width) // 2, (side - image.height) // 2)
    )
    if side != size:
        square = square.resize((size, size), PILImage.BICUBIC)
    array = np.asarray(square, dtype=np.float32)[:, :, ::-1]
    return np.expand_dims(np.ascontiguousarray(array), 0)


def read_labels(path: str) -> List[Dict[str, Any]]:
    with open(path, newline="", encoding="utf-8") as handle:
        return [
            {"name": row["name"], "category": int(row["category"])}
            for row in csv.DictReader(handle)
        ]


class Tagger:
    def __init__(self, cfg: Dict[str, Any]) -> None:
        self.repo = (
            cfg.get("model_repo") or "SmilingWolf/wd-eva02-large-tagger-v3"
        )
        base = cfg.get("model_dir") or "/models"
        self.dir = os.path.join(base, self.repo.replace("/", "__"))
        self.threads = int(cfg.get("threads") or 0)
        self.session = None  # type: Any
        self.labels = []  # type: List[Dict[str, Any]]
        self.size = 448
        self.lock = threading.Lock()
        self.status = {
            "state": "starting",
            "model": self.repo,
        }  # type: Dict[str, Any]

    @property
    def ready(self) -> bool:
        return self.session is not None

    def start(self) -> None:
        """Download (if needed) and load the model in the background."""
        threading.Thread(target=self._prepare, daemon=True).start()

    def _prepare(self) -> None:
        delay = 30
        while True:
            try:
                self._download_missing()
                self._load()
                return
            except Exception as ex:  # noqa: BLE001
                logger.exception("Tagger could not start")
                self.status = {
                    "state": "error",
                    "model": self.repo,
                    "error": str(ex)[:500],
                    "since": self.status.get("since")
                    or util.utcnow().isoformat(),
                }
                time.sleep(delay)
                delay = min(delay * 2, 300)

    def _download_missing(self) -> None:
        os.makedirs(self.dir, exist_ok=True)
        for name in (TAGS_FILE, MODEL_FILE):
            path = os.path.join(self.dir, name)
            if os.path.exists(path):
                continue
            self._download(HF_URL % (self.repo, name), path)

    def _download(self, url: str, path: str) -> None:
        logger.info("Downloading %s", url)
        partial = path + ".part"
        request = urllib.request.Request(
            url, headers={"User-Agent": "pinako-worker"}
        )
        with net.urlopen(request, timeout=60) as response:
            total = int(response.headers.get("Content-Length") or 0)
            done = 0
            last = 0.0
            with open(partial, "wb") as handle:
                while chunk := response.read(1 << 20):
                    handle.write(chunk)
                    done += len(chunk)
                    if time.time() - last > 2:
                        last = time.time()
                        self.status = {
                            "state": "downloading",
                            "model": self.repo,
                            "file": os.path.basename(path),
                            "done": done,
                            "total": total,
                        }
        if total and done != total:
            raise IOError("Download of %s was cut short." % url)
        os.replace(partial, path)

    def _load(self) -> None:
        import onnxruntime as ort

        self.status = {"state": "loading", "model": self.repo}
        options = ort.SessionOptions()
        if self.threads > 0:
            options.intra_op_num_threads = self.threads
        session = ort.InferenceSession(
            os.path.join(self.dir, MODEL_FILE),
            sess_options=options,
            providers=["CPUExecutionProvider"],
        )
        shape = session.get_inputs()[0].shape
        if isinstance(shape[1], int):
            self.size = shape[1]
        self.labels = read_labels(os.path.join(self.dir, TAGS_FILE))
        self.session = session
        self.status = {"state": "ready", "model": self.repo}
        logger.info("Tagger ready (%s, %d tags)", self.repo, len(self.labels))

    def predict(self, content: bytes) -> List[Suggestion]:
        assert self.session is not None
        array = load_image(content, self.size)
        with self.lock:
            inputs = {self.session.get_inputs()[0].name: array}
            output_name = self.session.get_outputs()[0].name
            probs = self.session.run([output_name], inputs)[0][0]
        return suggestions_from_probs(self.labels, probs)


def suggestions_from_probs(
    labels: List[Dict[str, Any]], probs: Any, floor: float = 0.1
) -> List[Suggestion]:
    """Tags with their confidence; rating labels are dropped."""
    ret = []
    for label, prob in zip(labels, probs):
        prob = float(prob)
        if prob < floor or label["category"] == CATEGORY_RATING:
            continue
        tag_type = (
            model.Tag.TYPE_CHARACTER
            if label["category"] == CATEGORY_CHARACTER
            else model.Tag.TYPE_GENERAL
        )
        ret.append(Suggestion(label["name"], tag_type, prob))
    return ret


def get_status(tagger: Optional[Tagger]) -> Dict[str, Any]:
    return dict(tagger.status) if tagger else {"state": "off"}
