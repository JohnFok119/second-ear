"""Train the heat-map localizer from the baseline feature cache. See PLAN C2.4, ARCHITECTURE 5.5.

Reuses the baseline cache (`<feat_dir>/<split>/<clip>.npz`, `scaler.npz`) and its chunking and
scaler helpers. Dense targets are built on the fly from each chunk's `ref` events, not cached.
"""

from __future__ import annotations

import bisect
import hashlib
import itertools
import json
import os
import shutil
import time
from pathlib import Path

import numpy as np
import torch
import yaml
from torch.utils.data import DataLoader, Dataset

from secondear.core import Event, Grid, heatmap_to_events
from secondear.eval.agnostic import Counts, count_clip, summarize
from secondear.eval.official import seld_scores
from secondear.models.baseline import N_CLASSES, N_MEL, SEQ_FEAT_FRAMES, SEQ_LABEL_FRAMES
from secondear.models.binaural import EAR_CHANNELS, channel_columns, chunks_to_input
from secondear.models.heatmap import HeatmapNet, heatmap_loss
from secondear.targets.heatmap import dense_targets
from secondear.train.augment import ear_swap, filter_augment, spec_mask
from secondear.train.baseline import (
    TEST_SPLIT,
    TRAIN_SPLIT,
    as_f32,
    clip_chunks,
    events_from_rows,
    list_cached,
    load_scaler,
    seed_everything,
)

DEFAULT_CONFIG = {
    "coarse_step_deg": 10.0,
    "fine_step_deg": 5.0,
    "fwhm_deg": 15.0,
    "gamma": 2.0,
    "loss": "focal",  # focal | focal_pos | centernet | bce_pos (models/heatmap.py)
    "pos_weight": 0.0,  # focal_pos / bce_pos: per-cell weight 1 + pos_weight * target
    "lr": 1e-3,
    "epochs": 100,
    "patience": None,  # stop after this many epochs without a new best (None = off)
    "ram_f16": False,  # train set held in RAM as float16, per clip, no concat (low-RAM hosts)
    "disk_cache": None,  # directory for a memory-mapped float16 train cache (beats ram_f16)
    "batch_size": 32,
    "threshold": 0.5,
    "seed": 42,
    "amp": True,
    "tail": "pad",
    "data": "foa",  # foa (STARSS23 cache) | binaural (scene cache) | binaural_v2 | binaural_v3 (train/val/test)
    "ears": "both",  # binaural only: both | left | right
    "agnostic": False,  # true: one class-agnostic target map, 1-map model, agnostic metrics
    "augment": None,  # train-only: {swap: p, mask: bool, filter: bool} (train/augment.py)
    "encoder": "crnn",  # crnn | resconformer (models/heatmap.py)
    "conformer": None,  # resconformer only: overrides of CONFORMER_DEFAULTS (d_model, ...)
    "experiment": "heatmap_foa",
    "init_ckpt": None,  # model weights loaded before training (fresh optimizer); ignored when resuming
    "num_workers": 0,  # DataLoader workers; >0 also turns on pin_memory and persistent_workers
}
BIN_TRAIN_SPLIT, BIN_TEST_SPLIT = "train", "test"
BIN_VAL_SPLIT = "val"
BINAURAL_DATA = ("binaural", "binaural_v2", "binaural_v3")
EVAL_CHUNKS = 8  # chunks per forward pass at evaluation


def load_config(path: str | Path | None = None, **overrides) -> dict:
    """Defaults, then the YAML file, then non-None keyword overrides."""
    cfg = dict(DEFAULT_CONFIG)
    if path is not None:
        with open(path, encoding="utf-8") as fh:
            cfg.update(yaml.safe_load(fh) or {})
    cfg.update({k: v for k, v in overrides.items() if v is not None})
    unknown = set(cfg) - set(DEFAULT_CONFIG)
    if unknown:
        raise ValueError(f"unknown config keys: {sorted(unknown)}")
    return cfg


def chunk_events(events: list[Event], n_chunks: int) -> list[list[Event]]:
    """Split a clip's events into per-chunk lists with frames re-based to the chunk start."""
    out: list[list[Event]] = [[] for _ in range(n_chunks)]
    for e in events:
        k, f = divmod(e.frame, SEQ_LABEL_FRAMES)
        if 0 <= e.frame and k < n_chunks:
            out[k].append(Event(frame=f, cls=e.cls, az_deg=e.az_deg, el_deg=e.el_deg))
    return out


def splits_for(data: str) -> tuple[str, str]:
    """(train split, selection split) folder names for a data kind.

    foa and binaural select the best epoch on their test folder (as in C2/C3); binaural_v2 and
    binaural_v3 select on their val folder, so the test folder stays untouched until the final evaluation.
    """
    if data == "foa":
        return TRAIN_SPLIT, TEST_SPLIT
    if data == "binaural":
        return BIN_TRAIN_SPLIT, BIN_TEST_SPLIT
    if data in ("binaural_v2", "binaural_v3"):
        return BIN_TRAIN_SPLIT, BIN_VAL_SPLIT
    raise ValueError(f"data must be 'foa', 'binaural', 'binaural_v2' or 'binaural_v3', got {data!r}")


def n_input_channels(data: str, ears: str) -> int:
    """Network input channels: 7 for FOA, 5 / 1 / 1 for binaural both / left / right."""
    return 7 if data == "foa" else len(EAR_CHANNELS[ears])


def _binaural_chunks(feat, n_label, mean, scale, tail, ears):
    """Cached binaural features [T, 320] -> x [N, n_ch, 250, 64] for the ear mode's channels."""
    cols = channel_columns(ears)
    n_ch = len(EAR_CHANNELS[ears])
    if tail == "drop":
        n_seq = n_label // SEQ_LABEL_FRAMES
        feat = feat[: n_seq * SEQ_FEAT_FRAMES]
        if n_seq == 0:
            return torch.empty(0, n_ch, SEQ_FEAT_FRAMES, N_MEL)
    elif tail != "pad":
        raise ValueError(f"tail must be 'pad' or 'drop', got {tail!r}")
    m = None if mean is None else mean[cols]
    sc = None if scale is None else scale[cols]
    return chunks_to_input(feat[:, cols], m, sc, n_ch)


def load_clip(f: Path, mean, scale, tail: str, data: str = "foa", ears: str = "both"):
    """Cached clip -> (x [N, C, 250, 64], per-chunk event lists, ref events, n_label_frames).

    C is 7 for FOA; for binaural it is the ear mode's channel count (5 / 1 / 1).
    """
    if data in BINAURAL_DATA:
        with np.load(f) as z:
            feat, rows, n_label = as_f32(z["feat"]), z["ref"], int(z["n_label"])
        x = _binaural_chunks(feat, n_label, mean, scale, tail, ears)
        ref = events_from_rows(rows)
        return x, chunk_events(ref, x.shape[0]), ref, n_label
    with np.load(f) as z:
        feat, rows = as_f32(z["feat"]), z["ref"]
        n_label = z["target"].shape[0]
    x, _ = clip_chunks(feat, np.zeros((n_label,), dtype=np.float32), mean, scale, tail)
    ref = events_from_rows(rows)
    return x, chunk_events(ref, x.shape[0]), ref, n_label


def _cache_tag(mean, scale, data: str) -> str:
    """Short hash of everything besides ears/tail that changes the stored array."""
    h = hashlib.sha1(data.encode())
    for a in (mean, scale):
        h.update(np.ascontiguousarray(a, dtype=np.float64).tobytes())
    return h.hexdigest()[:8]


def _cache_clip(path: Path, x: torch.Tensor) -> np.ndarray:
    """Write x as float16 .npy once (temp name, then rename); return a read-only memmap."""
    arr = x.half().numpy()
    if path.exists():
        try:
            old = np.load(path, mmap_mode="r")
            ok = old.shape == arr.shape and old.dtype == arr.dtype
            del old
        except (ValueError, OSError):
            ok = False
        if ok:
            return np.load(path, mmap_mode="r")
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "wb") as fh:
        np.save(fh, arr)
    os.replace(tmp, path)
    return np.load(path, mmap_mode="r")


class HeatmapChunkDataset(Dataset):
    """Normalised 250-frame chunks plus their events; dense targets are built per item."""

    def __init__(
        self,
        files,
        mean,
        scale,
        grid: Grid,
        fwhm_deg: float,
        tail: str = "pad",
        data: str = "foa",
        ears: str = "both",
        agnostic: bool = False,
        ram_f16: bool = False,
        augment: dict | None = None,
        seed: int = 0,
        disk_cache: str | Path | None = None,
    ):
        xs, evs = [], []
        tag = _cache_tag(mean, scale, data) if disk_cache else ""
        if disk_cache:
            Path(disk_cache).mkdir(parents=True, exist_ok=True)
        for f in files:
            x, ev, _, _ = load_clip(f, mean, scale, tail, data, ears)
            if disk_cache:
                path = Path(disk_cache) / f"{Path(f).stem}_{ears}_{tail}_{tag}.npy"
                xs.append(_cache_clip(path, x))
            else:
                xs.append(x.half() if ram_f16 else x)
            evs.extend(ev)
        if not xs:
            raise FileNotFoundError("no clips given to HeatmapChunkDataset")
        self.disk = bool(disk_cache)
        self.ram_f16 = ram_f16 or self.disk
        if self.ram_f16:
            self.xs = xs
            self.offsets = list(itertools.accumulate(len(x) for x in xs))
        else:
            self.x = torch.cat(xs)
        self.events = evs
        self.grid = grid
        self.fwhm_deg = fwhm_deg
        self.agnostic = agnostic
        self.augment = augment or None
        self.seed = seed
        self._calls = 0
        self.mean = self.scale = None
        if self.augment:
            n_ch = len(EAR_CHANNELS[ears])
            cols = channel_columns(ears)
            self.mean = np.asarray(mean)[cols].reshape(n_ch, 1, N_MEL)
            self.scale = np.asarray(scale)[cols].reshape(n_ch, 1, N_MEL)

    def __len__(self) -> int:
        return self.offsets[-1] if self.ram_f16 else self.x.shape[0]

    def __getitem__(self, i: int):
        if self.ram_f16:
            k = bisect.bisect_right(self.offsets, i)
            x = self.xs[k][i - (self.offsets[k - 1] if k else 0)]
            if self.disk:
                x = torch.from_numpy(np.array(x, dtype=np.float32))
        else:
            x = self.x[i]
        events = self.events[i]
        if self.augment:
            x, events = self._augment(x, events)
        y = dense_targets(
            events,
            self.grid,
            SEQ_LABEL_FRAMES,
            N_CLASSES,
            fwhm_deg=self.fwhm_deg,
            agnostic=self.agnostic,
        )
        return x, torch.from_numpy(y)

    def _augment(self, x: torch.Tensor, events: list[Event]):
        """Swap (with prob), mask, filter, in that order; a fresh generator per call."""
        rng = np.random.default_rng([self.seed, self._calls])
        self._calls += 1
        x = x.float()
        cfg = self.augment
        if x.shape[0] == 5 and rng.random() < float(cfg.get("swap", 0.0)):
            x, events = ear_swap(x, events, self.mean, self.scale)
        if cfg.get("mask"):
            x = spec_mask(x, rng)
        if cfg.get("filter"):
            x = filter_augment(x, self.mean, self.scale, rng)
        return x, events


def train_epoch(model, loader, optimizer, gscaler, cfg, device) -> tuple[float, float, float]:
    """One pass over the training chunks (AMP on cuda when enabled).

    Returns (mean focal-BCE per batch, data_s, step_s): data_s is the time spent waiting for the
    next batch from the loader, step_s the forward + backward + optimizer time.
    """
    model.train()
    use_amp = bool(cfg["amp"]) and device.type == "cuda"
    cuda = device.type == "cuda"
    total, n = 0.0, 0
    data_s, step_s = 0.0, 0.0
    it = iter(loader)
    while True:
        t0 = time.perf_counter()
        try:
            x, y = next(it)
        except StopIteration:
            break
        t1 = time.perf_counter()
        data_s += t1 - t0
        x, y = x.to(device).float(), y.to(device).float()
        optimizer.zero_grad()
        with torch.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
            logits = model(x)
        loss = heatmap_loss(logits.float(), y, cfg["loss"], cfg["gamma"], cfg["pos_weight"])
        gscaler.scale(loss).backward()
        gscaler.step(optimizer)
        gscaler.update()
        total += loss.item()
        n += 1
        if cuda:
            torch.cuda.synchronize()
        step_s += time.perf_counter() - t1
    return total / max(n, 1), data_s, step_s


@torch.no_grad()
def agnostic_scores(counts: Counts) -> dict:
    """Class-agnostic headline from pooled counts, in the keys `run_training` logs.

    ER20 is n/a (None). SELD is the selection score (lower is better):
    mean(1 - F20, LE / 180, 1 - LR), with LE = 180 when nothing matched.
    """
    s = summarize(counts)
    le = s["LE_deg"] if s["LE_deg"] is not None else 180.0
    return {
        "ER20": None,
        "F20": s["F20"],
        "LE": le,
        "LR": s["LR"],
        "SELD": ((1.0 - s["F20"]) + le / 180.0 + (1.0 - s["LR"])) / 3.0,
        "LE_deg": s["LE_deg"],
        "precision20": s["precision20"],
        "recall20": s["recall20"],
        "front_back_rate": s["front_back_rate"],
        "n_pred": s["n_pred"],
        "n_truth": s["n_truth"],
    }


@torch.no_grad()
def evaluate(model, files, mean, scale, cfg, device, average: str = "macro") -> dict:
    """Per-clip inference: mean focal loss + official SELD scores on decoded events.

    With cfg["agnostic"] the official macro scores are skipped; the class-agnostic block
    (`agnostic_scores`) is returned instead, under the same F20 / LE / LR / SELD keys.
    """
    agnostic = bool(cfg.get("agnostic", False))
    counts = Counts()
    model.eval()
    grid = model.fine
    pred, ref, losses = {}, {}, []
    for f in files:
        x, ev_chunks, ref_events, n_label = load_clip(
            f, mean, scale, cfg["tail"], cfg.get("data", "foa"), cfg.get("ears", "both")
        )
        probs, loss_sum = [], 0.0
        for i in range(0, x.shape[0], EVAL_CHUNKS):
            xb = x[i : i + EVAL_CHUNKS].to(device).float()
            logits = model(xb)
            tgt = np.stack(
                [
                    dense_targets(
                        ev,
                        grid,
                        SEQ_LABEL_FRAMES,
                        N_CLASSES,
                        fwhm_deg=cfg["fwhm_deg"],
                        agnostic=agnostic,
                    )
                    for ev in ev_chunks[i : i + EVAL_CHUNKS]
                ]
            )
            tgt_t = torch.from_numpy(tgt).to(device)
            loss_sum += heatmap_loss(
                logits, tgt_t, cfg["loss"], cfg["gamma"], cfg["pos_weight"]
            ).item() * len(xb)
            probs.append(torch.sigmoid(logits).cpu().numpy())
        losses.append(loss_sum / x.shape[0])
        hm = np.concatenate(probs)
        hm = hm.reshape(-1, *hm.shape[2:])[:n_label]
        pred[f.stem] = heatmap_to_events(
            hm, grid, cfg["threshold"], single_cls=0 if agnostic else None
        )
        ref[f.stem] = ref_events
        if agnostic:
            n_frames = max(n_label, max((e.frame for e in ref_events), default=-1) + 1)
            counts.add(count_clip(pred[f.stem], ref_events, n_frames))
    if agnostic:
        return {"loss": float(np.mean(losses)), **agnostic_scores(counts)}
    scores = seld_scores(pred, ref, n_classes=N_CLASSES, doa_threshold=20, average=average)
    return {"loss": float(np.mean(losses)), **scores}


def should_stop(epoch: int, best_epoch: int, patience: int | None) -> bool:
    """True once `patience` consecutive epochs passed without a new best (None = never stop)."""
    return patience is not None and epoch - best_epoch >= patience


def find_clip(feat_dir: Path, name: str, data: str = "foa") -> Path:
    """Cached clip `name` in the train split, else the validation split."""
    for split in splits_for(data):
        p = feat_dir / split / f"{name}.npz"
        if p.exists():
            return p
    raise FileNotFoundError(f"clip {name!r} not found in {feat_dir}")


def run_training(
    feat_dir: str | Path,
    ckpt_dir: str | Path,
    runs_dir: str | Path,
    cfg: dict | None = None,
    device: str = "cpu",
    limit_clips: int | None = None,
    resume: bool = False,
    overfit_clip: str | None = None,
    model_params: dict | None = None,
) -> dict:
    """Train + per-epoch dev-test evaluation. Returns {'best_epoch', 'best_seld', 'history'}.

    overfit_clip: train and evaluate on that single clip (micro-averaged scores, since one clip
    never contains all 13 classes). model_params overrides encoder sizes (tests only).
    """
    from torch.utils.tensorboard import SummaryWriter

    cfg = {**DEFAULT_CONFIG, **(cfg or {})}
    train_split, test_split = splits_for(cfg["data"])
    n_ch = n_input_channels(cfg["data"], cfg["ears"])
    agnostic = bool(cfg["agnostic"])
    feat_dir, ckpt_dir = Path(feat_dir), Path(ckpt_dir)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    seed_everything(cfg["seed"])
    dev = torch.device(device)
    mean, scale = load_scaler(feat_dir / "scaler.npz")
    shutil.copy(feat_dir / "scaler.npz", ckpt_dir / "scaler.npz")

    model = HeatmapNet(
        model_params,
        cfg["coarse_step_deg"],
        cfg["fine_step_deg"],
        n_classes=1 if agnostic else N_CLASSES,
        n_channels=n_ch,
        encoder=cfg["encoder"],
        conformer=cfg["conformer"],
    ).to(dev)
    if overfit_clip:
        one = find_clip(feat_dir, overfit_clip, cfg["data"])
        train_files, test_files, average = [one], [one], "micro"
    else:
        train_files = list_cached(feat_dir, train_split, limit_clips)
        test_files = list_cached(feat_dir, test_split, limit_clips)
        average = "macro"
        if not test_files:
            raise FileNotFoundError(f"no cached clips in the {test_split!r} split of {feat_dir}")
    train_ds = HeatmapChunkDataset(
        train_files,
        mean,
        scale,
        model.fine,
        cfg["fwhm_deg"],
        cfg["tail"],
        cfg["data"],
        cfg["ears"],
        agnostic,
        ram_f16=bool(cfg.get("ram_f16", False)),
        augment=cfg.get("augment"),
        seed=int(cfg["seed"]),
        disk_cache=cfg.get("disk_cache"),
    )
    gen = torch.Generator().manual_seed(cfg["seed"])
    nw = int(cfg.get("num_workers") or 0)
    loader = DataLoader(
        train_ds,
        batch_size=cfg["batch_size"],
        shuffle=True,
        generator=gen,
        **({"num_workers": nw, "pin_memory": dev.type == "cuda", "persistent_workers": True} if nw > 0 else {}),
    )

    optimizer = torch.optim.Adam(model.parameters(), lr=cfg["lr"])
    gscaler = torch.amp.GradScaler("cuda", enabled=bool(cfg["amp"]) and dev.type == "cuda")

    start, best_seld, best_epoch = 0, 9999.0, -1
    last = ckpt_dir / "last.pt"
    if resume and not last.exists() and not cfg.get("init_ckpt"):
        raise FileNotFoundError(f"--resume but {last} does not exist")
    if resume and last.exists():
        st = torch.load(last, map_location=dev, weights_only=False)
        model.load_state_dict(st["model"])
        optimizer.load_state_dict(st["optimizer"])
        if st.get("grad_scaler"):
            gscaler.load_state_dict(st["grad_scaler"])
        start, best_seld, best_epoch = st["epoch"], st["best_seld"], st["best_epoch"]
        gen.manual_seed(cfg["seed"] + start)
        print(f"resumed from {last} at epoch {start}", flush=True)
    elif cfg.get("init_ckpt"):
        st = torch.load(cfg["init_ckpt"], map_location=dev, weights_only=True)
        model.load_state_dict(st["model"] if isinstance(st, dict) and "model" in st else st)  # best.pt or last.pt
        print(f"initialised model weights from {cfg['init_ckpt']} (fresh optimizer)", flush=True)

    writer = SummaryWriter(str(runs_dir))
    history = []
    stopped_early, stop_epoch = False, None
    for epoch in range(start, cfg["epochs"]):
        t0 = time.time()
        train_loss, data_s, step_s = train_epoch(model, loader, optimizer, gscaler, cfg, dev)
        t1 = time.time()
        ev = evaluate(model, test_files, mean, scale, cfg, dev, average)
        if ev["SELD"] <= best_seld:
            best_seld, best_epoch = ev["SELD"], epoch
            torch.save(model.state_dict(), ckpt_dir / "best.pt")
        torch.save(
            {
                "model": model.state_dict(),
                "optimizer": optimizer.state_dict(),
                "grad_scaler": gscaler.state_dict(),
                "epoch": epoch + 1,
                "best_seld": best_seld,
                "best_epoch": best_epoch,
                "config": cfg,
            },
            last,
        )
        rec = {
            "epoch": epoch,
            "train_loss": train_loss,
            "val_loss": ev["loss"],
            "ER20": ev["ER20"],
            "F20": ev["F20"],
            "LE": ev["LE"],
            "LR": ev["LR"],
            "SELD": ev["SELD"],
            "best_epoch": best_epoch,
            "best_seld": best_seld,
            "train_s": t1 - t0,
            "data_s": data_s,
            "step_s": step_s,
            "val_s": time.time() - t1,
        }
        if should_stop(epoch, best_epoch, cfg["patience"]):
            stopped_early, stop_epoch = True, epoch
            rec["stopped_early"], rec["stop_epoch"] = True, epoch
        history.append(rec)
        with open(ckpt_dir / "history.jsonl", "a", encoding="utf-8") as fh:
            fh.write(json.dumps(rec) + "\n")
        writer.add_scalar("loss/train", train_loss, epoch)
        writer.add_scalar("loss/val", ev["loss"], epoch)
        for k in ("ER20", "F20", "LE", "LR", "SELD"):
            if ev[k] is None:
                continue
            writer.add_scalar(f"val/{k}", ev[k], epoch)
        writer.flush()
        print(
            f"epoch {epoch} train_loss {train_loss:.5f} val_loss {ev['loss']:.5f} "
            f"F20/LE/LR/SELD {ev['F20']:.3f}/{ev['LE']:.1f}/{ev['LR']:.3f}/{ev['SELD']:.3f} "
            f"best_epoch {best_epoch} train_s {t1 - t0:.1f} data_s {data_s:.1f} step_s {step_s:.1f}",
            flush=True,
        )
        if stopped_early:
            print(
                f"early stop at epoch {epoch}: no new best for {cfg['patience']} epochs "
                f"(best_epoch {best_epoch})",
                flush=True,
            )
            break
    writer.close()
    return {
        "best_epoch": best_epoch,
        "best_seld": best_seld,
        "history": history,
        "stopped_early": stopped_early,
        "stop_epoch": stop_epoch,
    }
