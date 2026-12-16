"""BTE data pipeline: seed/batch plan and pack --prefix/--scaler."""

import importlib.util
import tarfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def _load(name: str, rel: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_batches_cover_seeds_exactly():
    m = _load("make_bte_data", "scripts/make_bte_data.py")
    tr = m.batches("train")
    assert len(tr) == 10 and tr[0] == ("train", 200000, 200) and tr[-1] == ("train", 201800, 200)
    assert sum(n for _, _, n in tr) == 2000
    assert m.batches("val") == [("train", 300000, 200), ("train", 300200, 100)]
    assert m.batches("test") == [("test", 400000, 200), ("test", 400200, 100)]
    assert m.batches("test", only_first=4) == [("test", 400000, 4)]
    assert m.batches("train", batch=3, only_first=7) == [
        ("train", 200000, 3),
        ("train", 200003, 3),
        ("train", 200006, 1),
    ]


def test_pack_prefix_and_scaler(tmp_path):
    pk = _load("pack_f16", "scripts/pack_features_f16.py")
    src = tmp_path / "src"
    for split in ("train", "val"):
        (src / split).mkdir(parents=True)
        np.savez(src / split / "a.npz", feat=np.ones((2, 3), np.float32), n=np.array(1))
    np.savez(src / "scaler.npz", mean=np.zeros(3))  # would be used by default
    other = tmp_path / "other_scaler.npz"
    np.savez(other, mean=np.ones(3))
    shards = pk.pack(src, tmp_path / "out", ["train", "val"], prefix="feat_bte_f16", scaler=other)
    assert shards[0].name == "feat_bte_f16_000.tar"
    with tarfile.open(shards[0]) as t:
        assert sorted(t.getnames()) == ["scaler.npz", "train/a.npz", "val/a.npz"]
        z = np.load(t.extractfile("scaler.npz"))
        assert z["mean"].tolist() == [1.0, 1.0, 1.0]
    default = pk.pack(src, tmp_path / "out2", ["train"])
    assert default[0].name == "feat_f16_000.tar"
