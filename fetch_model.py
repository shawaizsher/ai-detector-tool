"""Download the pinned detector and humanizer weights and verify them before first use."""
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen

MODEL_DIR = Path(__file__).parent / ".tropa"
REVISION = "10fecd0856ed65ddfe92b88416b0a1e1350d8fb8"
BASE = f"https://huggingface.co/wasitaigeneratedcom/tropa-mini-ai-text-detector/resolve/{REVISION}"
HUMANIZER_URL = (
    "https://huggingface.co/akhaliq/open-humanizer-4b/resolve/"
    "44655626d95e71a7442b35b2eadaf7dbf9f52e22/gguf/open-humanizer-4b-q4_k_m.gguf"
)
FILES = {
    "humanizer.gguf": "137fed7adcb01cbadfd987d00332d2a836be60606148e8e7ab01bdd980f1f969",
    "config.json": "deac399da91c0cc96f5570fa5eae7cb716e32f6feb00860ce3e42c84f86c01a3",
    "tokenizer.json": "2c070ff353c36f85e20919da787a30e1e8e52b626d0e026e044f373378f6d0bf",
    "model.safetensors": "4a1561fadf44ec72934edd6158ff8c76e9388ade1384dbeeea6eb15f93251087",
}


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


if __name__ == "__main__":
    MODEL_DIR.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=MODEL_DIR) as tmp:
        for name, expected in FILES.items():
            target = MODEL_DIR / name
            if target.exists() and digest(target) == expected:
                continue
            print(f"Downloading {name}…", flush=True)
            part = Path(tmp) / name
            url = HUMANIZER_URL if name == "humanizer.gguf" else f"{BASE}/{name}"
            with urlopen(url, timeout=120) as response, part.open("wb") as file:
                shutil.copyfileobj(response, file)
            if digest(part) != expected:
                raise ValueError(f"Checksum mismatch for {name}")
            part.replace(target)
