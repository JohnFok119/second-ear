"""Batch pipeline for the behind-the-ear (BTE) training set.

Per folder (train / val / test) the seeds are cut into batches of <= --batch scenes. Each batch:
generate (generate_binaural.py --heads bte) -> extract features -> delete that batch's wav+csv
(train and val only). Test wavs are kept until the end, then tarred into scenes_bte_test.tar
(same layout as scenes_v2.tar) and deleted. Finished batches are logged in progress.log and
skipped on a rerun. `--pack` writes float16 shards and copies them to Drive (features_bte).
"""

from __future__ import annotations

import argparse
import importlib.util
import shutil
import subprocess
import sys
import tarfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# folder -> (generate_binaural split, first seed, number of scenes)
PLAN = {
    "train": ("train", 200000, 2000),
    "val": ("train", 300000, 300),
    "test": ("test", 400000, 300),
}
DELETE_AFTER_EXTRACT = ("train", "val")
MIN_FREE_GB = 60.0
MAX_NEW_GB = 30.0
DRIVE_DIR = Path(r"G:\My Drive\second-ear\features_bte")
IN_EAR_SCALER = Path("data/features/binaural_v2/scaler.npz")
PREFIX = "feat_bte_f16"
TEST_TAR = "scenes_bte_test.tar"


def batches(
    folder: str, batch: int = 200, only_first: int | None = None
) -> list[tuple[str, int, int]]:
    """The (split, start_seed, n_scenes) batches of one folder."""
    split, start, total = PLAN[folder]
    if only_first is not None:
        total = min(total, only_first)
    out = []
    done = 0
    while done < total:
        n = min(batch, total - done)
        out.append((split, start + done, n))
        done += n
    return out


def _dir_gb(path: Path) -> float:
    if not path.exists():
        return 0.0
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) / 1e9


def _done_set(log: Path) -> set[str]:
    if not log.exists():
        return set()
    return {ln.split("\t")[1] for ln in log.read_text().splitlines() if ln.startswith("DONE\t")}


def _log(log: Path, key: str, msg: str) -> None:
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open("a") as f:
        f.write(f"DONE\t{key}\t{msg}\n")


def _load_extract():
    spec = importlib.util.spec_from_file_location(
        "extract_binaural_features", ROOT / "scripts/extract_binaural_features.py"
    )
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _stems_of(split: str, start: int, n: int) -> list[str]:
    return [f"bin_{split}_{s:05d}" for s in range(start, start + n)]


def _check_space(root: Path, feat: Path) -> None:
    free = shutil.disk_usage(root if root.exists() else root.parent).free / 1e9
    if free < MIN_FREE_GB:
        raise SystemExit(f"STOP: only {free:.1f} GB free on the drive (< {MIN_FREE_GB:.0f} GB)")
    new = _dir_gb(root) + _dir_gb(feat)
    print(f"  new data so far: {new:.2f} GB (root+feat), free {free:.0f} GB", flush=True)
    if new > MAX_NEW_GB:
        raise SystemExit(f"STOP: new data {new:.1f} GB > {MAX_NEW_GB:.0f} GB cap")


def build_test_tar(root: Path, stems_by_folder: dict[str, list[str]], tar_path: Path) -> None:
    """Tar the test wav+csv as `test/<name>.csv|wav` (scenes_v2.tar layout: dir entry first)."""
    folder = "test"
    d = root / folder
    with tarfile.open(tar_path, "w") as tar:
        tar.add(d, arcname=folder, recursive=False)
        for stem in stems_by_folder[folder]:
            for ext in (".csv", ".wav"):
                tar.add(d / f"{stem}{ext}", arcname=f"{folder}/{stem}{ext}")


def run(a: argparse.Namespace) -> int:
    root, feat = Path(a.root), Path(a.feat)
    log = root / "progress.log"
    root.mkdir(parents=True, exist_ok=True)
    done = _done_set(log)
    extract = _load_extract()
    gen_s = ext_s = 0.0
    n_gen = n_ext = 0
    for folder in ("train", "val", "test"):
        for split, start, n in batches(folder, a.batch, a.only_first):
            key = f"{folder}:{start}:{n}"
            if key in done:
                print(f"skip finished batch {key}", flush=True)
                continue
            _check_space(root, feat)
            out_dir = root / folder
            cmd = [
                "uv", "run", "python", "scripts/generate_binaural.py",
                "--split", split, "--n-scenes", str(n), "--start-seed", str(start),
                "--workers", str(a.workers), "--heads", "bte", "--out", str(out_dir),
            ]  # fmt: skip
            t0 = time.perf_counter()
            subprocess.run(cmd, check=True, cwd=ROOT)
            t_gen = time.perf_counter() - t0
            stems = _stems_of(split, start, n)
            t0 = time.perf_counter()
            (feat / folder).mkdir(parents=True, exist_ok=True)
            import numpy as np

            for stem in stems:
                dest = feat / folder / f"{stem}.npz"
                if dest.exists():
                    continue
                payload = extract.extract_scene(out_dir / f"{stem}.wav", out_dir / f"{stem}.csv")
                tmp = dest.with_name(dest.stem + ".tmp.npz")
                np.savez(tmp, **payload)
                tmp.replace(dest)
            t_ext = time.perf_counter() - t0
            if folder in DELETE_AFTER_EXTRACT:
                for stem in stems:
                    for ext in (".wav", ".csv"):
                        (out_dir / f"{stem}{ext}").unlink(missing_ok=True)
            gen_s += t_gen
            ext_s += t_ext
            n_gen += n
            n_ext += n
            msg = f"gen {t_gen / n:.2f} s/scene, extract {t_ext / n:.2f} s/scene"
            _log(log, key, msg)
            new = _dir_gb(root) + _dir_gb(feat)
            print(f"[batch {key}] {msg}; new data {new:.2f} GB", flush=True)
    # test tar at the end
    if "tar:test" not in _done_set(log):
        stems = [
            s
            for _, st, n in batches("test", a.batch, a.only_first)
            for s in _stems_of("test", st, n)
        ]
        tar_path = root / TEST_TAR
        build_test_tar(root, {"test": stems}, tar_path)
        for stem in stems:
            for ext in (".wav", ".csv"):
                (root / "test" / f"{stem}{ext}").unlink(missing_ok=True)
        _log(log, "tar:test", f"{tar_path.stat().st_size} bytes")
        print(f"test tar -> {tar_path}", flush=True)
    if n_gen:
        print(
            f"measured: generate {gen_s / n_gen:.2f} s/scene, extract {ext_s / n_ext:.2f} s/scene"
        )
    return 0


def pack_and_upload(a: argparse.Namespace) -> int:
    root, feat = Path(a.root), Path(a.feat)
    spec = importlib.util.spec_from_file_location("pack_f16", ROOT / "scripts/pack_features_f16.py")
    pk = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pk)
    shards_dir = Path(a.shards) if a.shards else root / "shards"
    shards = pk.pack(
        feat, shards_dir, ["train", "val", "test"], prefix=PREFIX, scaler=ROOT / IN_EAR_SCALER
    )
    if a.no_upload:
        print("no-upload: shards left in", shards_dir)
        return 0
    dest = Path(a.drive)
    dest.mkdir(parents=True, exist_ok=True)
    files = [*shards, root / TEST_TAR]
    for f in files:
        target = dest / f.name
        want = f.stat().st_size
        if target.exists() and target.stat().st_size == want:
            print(f"already on Drive {target.name} ({want} bytes)", flush=True)
            continue
        shutil.copyfile(f, target)
        # Drive for desktop can report a stale size for a moment after the copy.
        for _ in range(30):
            if target.stat().st_size == want:
                break
            time.sleep(2)
        else:
            raise SystemExit(f"size mismatch after copy: {target}")
        print(f"copied + verified {target.name} ({f.stat().st_size} bytes)", flush=True)
    if a.delete_local_shards:
        for f in shards:
            f.unlink()
        print("deleted local shards")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--batch", type=int, default=200)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--root", default="data/binaural_bte")
    ap.add_argument("--feat", default="data/features/binaural_bte")
    ap.add_argument("--only-first", type=int, default=None, help="smoke: scenes per folder")
    ap.add_argument("--pack", action="store_true", help="pack shards (and upload) instead")
    ap.add_argument("--shards", default=None, help="shard output dir (default <root>/shards)")
    ap.add_argument("--drive", default=str(DRIVE_DIR))
    ap.add_argument("--no-upload", action="store_true")
    ap.add_argument("--delete-local-shards", action="store_true")
    a = ap.parse_args()
    return pack_and_upload(a) if a.pack else run(a)


if __name__ == "__main__":
    sys.exit(main())
