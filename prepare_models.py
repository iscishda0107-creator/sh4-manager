"""Package RapidAI's PP-OCRv6 medium weights for the browser SDK."""
from hashlib import file_digest
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
import re
import shutil
import tarfile

ROOT = Path(__file__).resolve().parent / "site" / "models"
RAPID = "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0"
MODELS = {
    "det": (
        "61323801669c338b7891481ec7bac61ce31b576a",
        "92078b7355007ccfffcd4c8cd441a3afd4538904d06881b29a155e1e679907c2",
    ),
    "rec": (
        "50c7eacafc52fa7bcf4194e8cd08e46f8558504b",
        "eef444829dbbe18d7fea59a3f6eb75647518d2b3a9568d27c92e42940204894b",
    ),
}


def download(url, path):
    print("Downloading", url, flush=True)
    with urlopen(url, timeout=120) as src, path.open("wb") as dst:
        shutil.copyfileobj(src, dst)


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    versions = {}
    for kind, (config_revision, checksum) in MODELS.items():
        model = f"PP-OCRv6_medium_{kind}"
        with TemporaryDirectory(dir=ROOT) as directory:
            temp = Path(directory)
            config = temp / "inference.yml"
            weights = temp / "inference.onnx"
            download(
                f"https://huggingface.co/PaddlePaddle/{model}_onnx/resolve/"
                f"{config_revision}/inference.yml",
                config,
            )
            download(
                f"{RAPID}/onnx/PP-OCRv6/{kind}/PP-OCRv6_{kind}_medium.onnx",
                weights,
            )
            if not re.search(rf"model_name:\s*{model}\s*$", config.read_text(), re.M):
                raise ValueError(f"Unexpected model configuration for {model}")
            with weights.open("rb") as source:
                if file_digest(source, "sha256").hexdigest() != checksum:
                    raise ValueError(f"SHA-256 mismatch for {model}")
            archive = temp / f"{model}.tar"
            with tarfile.open(archive, "w", format=tarfile.USTAR_FORMAT) as bundle:
                for path in (config, weights):
                    bundle.add(path, arcname=path.name)
            archive.replace(ROOT / archive.name)
        versions[archive.name] = f"{config_revision}-{checksum}"
    (ROOT / "versions.json").write_text(json.dumps(versions), encoding="utf-8")


if __name__ == "__main__":
    main()
