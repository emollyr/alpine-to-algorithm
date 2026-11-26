"""Charts for the project pages (seabirds, HME explainer), written as SVG into the app's assets.

    uv run --group dev project_charts.py

- Light-pollution page: ../data/raw/Tristan/3islandsdata.csv (one row per
  fishing night at the three uninhabited islands, 2013/14-2020/21) and
  4islandsdata.csv (the same plus Tristan, for the island chart). Charts show
  the observed share of nights with a strike (Wilson 95% intervals). The best
  model from ../data/raw/Tristan/FINAL.R is refitted as a check on the page
  text (Ryan, Ryan & Glass 2021, Ostrich,
  https://doi.org/10.2989/00306525.2021.1984998). Model predictions are not
  plotted: Apr-May has only 48 nights, mostly in the atypical 2020/21 season,
  so the year-adjusted estimate for it is an extrapolation.
- Skua-diet page: ../data/raw/SkuaData/SkuaDietSumm.csv (monthly diet
  proportions, Ryan 2023, Ostrich, Appendix 1). The PCA is on the covariance
  matrix (unscaled proportions), which reproduces the paper's 83.1% for PC1+PC2.

- HME page: hme_explainer() is a toy one-input example of two history-matching
  waves (Gaussian-process emulator, implausibility cut-off 3), not thesis data.

Colours: categorical slots 1-3 of the dataviz reference palette (validated
all-pairs for scatter), on the white figure background the site uses.
"""

import argparse
import csv
import logging
from pathlib import Path

import matplotlib
import matplotlib.patches

matplotlib.use("svg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "app" / "src" / "assets" / "projects"
TRISTAN_DIR = ROOT / "data" / "raw" / "Tristan"
SKUA_CSV = ROOT / "data" / "raw" / "SkuaData" / "SkuaDietSumm.csv"

INK = "#0b0b0b"
INK_2 = "#52514e"
INK_3 = "#8a8984"
GRID = "#e6e5e1"
BLUE, ORANGE, AQUA = "#2a78d6", "#eb6834", "#1baf7a"
NEUTRAL = "#b9b8b2"

# Inter is the site font but is rarely installed; the SVG names it and the browser renders it
logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)
PREVIEW: Path | None = None  # --preview DIR also writes PNGs, for checking by eye

plt.rcParams.update(
    {
        "svg.fonttype": "none",  # real text, rendered with the page's font
        "font.family": ["Inter", "Segoe UI", "Arial", "DejaVu Sans", "sans-serif"],
        "font.size": 11,
        "text.color": INK,
        "axes.labelcolor": INK_2,
        "axes.edgecolor": GRID,
        "axes.linewidth": 1,
        "xtick.color": INK_2,
        "ytick.color": INK_2,
        "xtick.major.size": 0,
        "ytick.major.size": 0,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "figure.facecolor": "white",
        "savefig.facecolor": "white",
        "svg.hashsalt": "project-charts",  # stable ids, so reruns give clean diffs
    }
)


def save(fig, folder: str, name: str) -> None:
    out = ASSETS / folder / name
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, bbox_inches="tight", pad_inches=0.2, metadata={"Date": None})
    if PREVIEW:
        PREVIEW.mkdir(parents=True, exist_ok=True)
        fig.savefig(PREVIEW / out.with_suffix(".png").name, dpi=110, bbox_inches="tight", pad_inches=0.2)
    plt.close(fig)
    print("wrote", out.relative_to(ROOT))


def hbars(ax, labels, values, colors):
    y = np.arange(len(labels))[::-1]
    ax.barh(y, values, height=0.62, color=colors, edgecolor="white", linewidth=2)
    ax.set_yticks(y, labels)
    ax.spines["left"].set_visible(False)
    ax.grid(axis="x", color=GRID, linewidth=1)
    ax.set_axisbelow(True)
    return y


# ---------------------------------------------------------------- light pollution

ISLANDS = {"Gough": "Gough", "Inacc": "Inaccessible", "Ngale": "Nightingale", "Tristan": "Tristan"}
MONTHS8 = ["Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr–May"]


def _logit_fit(X, y):
    """Binomial GLM with logit link by IRLS (what R's glm does). Returns beta, cov, deviance."""
    beta = np.zeros(X.shape[1])
    for _ in range(100):
        p = 1 / (1 + np.exp(-X @ beta))
        step = np.linalg.solve(X.T @ (X * (p * (1 - p))[:, None]), X.T @ (y - p))
        beta += step
        if np.abs(step).max() < 1e-10:
            break
    p = 1 / (1 + np.exp(-X @ beta))
    cov = np.linalg.inv(X.T @ (X * (p * (1 - p))[:, None]))
    dev = -2 * np.sum(y * np.log(p) + (1 - y) * np.log(1 - p))
    return beta, cov, dev


def load_strikes(name):
    with (TRISTAN_DIR / name).open(newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    y = np.array([float(r["birdstrikes"]) for r in rows])
    factors = {"year": [r["year"] for r in rows], "month": [r["n8 months"] for r in rows],
               "island": [r["island"] for r in rows]}
    return y, factors


def check_strike_model(y, factors) -> None:
    """Refit FINAL.R's best model (birdstrikes ~ year + n8.months + island) as a check on the page text."""
    levels = {k: sorted(set(v)) for k, v in factors.items()}  # R's default (alphabetical) order
    cols = [np.ones(len(y))]
    for k, lv in levels.items():
        cols += [np.array([v == level for v in factors[k]], float) for level in lv[1:]]
    X = np.column_stack(cols)
    _, _, dev = _logit_fit(X, y)
    aic = dev + 2 * X.shape[1]
    m = y.mean()
    null_dev = -2 * len(y) * (m * np.log(m) + (1 - m) * np.log(1 - m))
    # same numbers as R (Revised Tristan/summ_3isl_8mo.png)
    assert abs(aic - 630.88) < 0.01 and abs(null_dev - 664.89) < 0.01, (aic, null_dev)
    print(f"strike GLM: AIC {aic:.2f}, deviance explained {(null_dev - dev) / null_dev:.1%}")


def observed_rate(y, groups, level):
    """Share of nights with a strike, with a Wilson 95% interval."""
    k = sum(yi for yi, g in zip(y, groups, strict=True) if g == level)
    n = sum(g == level for g in groups)
    z, p = 1.96, k / n
    mid = (p + z**2 / (2 * n)) / (1 + z**2 / n)
    half = z * np.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / (1 + z**2 / n)
    return p, mid - half, mid + half


def _prob_chart(ax, labels, preds):
    x = np.arange(len(labels))
    est = np.array([p[0] for p in preds])
    lo, hi = np.array([p[1] for p in preds]), np.array([p[2] for p in preds])
    ax.vlines(x, np.clip(lo, 0, None), hi, color=BLUE, alpha=0.35, linewidth=7)
    ax.plot(x, est, "o", color=BLUE, markersize=7, clip_on=False, zorder=3)
    ax.set_xticks(x, labels)
    ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1, decimals=0))
    ax.set_ylabel("Nights with a strike")
    ax.set_ylim(0, None)
    ax.spines["left"].set_visible(False)
    ax.grid(axis="y", color=GRID, linewidth=1)
    ax.set_axisbelow(True)


def strike_charts() -> None:
    y, factors = load_strikes("3islandsdata.csv")  # the uninhabited islands, as modelled
    check_strike_model(y, factors)

    y4, factors4 = load_strikes("4islandsdata.csv")  # adds Tristan: 87 nights, no strikes
    islands = list(ISLANDS)
    fig, ax = plt.subplots(figsize=(6, 3.2))
    _prob_chart(ax, [ISLANDS[i] for i in islands], [observed_rate(y4, factors4["island"], i) for i in islands])
    ax.set_xlim(-0.6, len(islands) - 0.4)
    save(fig, "seabird-light-pollution", "strike-prob-by-island.svg")

    fig, ax = plt.subplots(figsize=(7.5, 3.2))
    months = [str(m) for m in range(1, 9)]
    _prob_chart(ax, MONTHS8, [observed_rate(y, factors["month"], m) for m in months])
    save(fig, "seabird-light-pollution", "strike-prob-by-month.svg")


# ---------------------------------------------------------------------- skua diet

MONTHS = ["Sept", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"]
SEASONS = [  # (label, months, colour)
    ("Spring (Sep–Oct)", {"Sept", "Oct"}, BLUE),
    ("Early summer (Nov–Dec)", {"Nov", "Dec"}, ORANGE),
    ("Late summer (Jan–Mar)", {"Jan", "Feb", "Mar"}, AQUA),
]
SHORT = {
    "Fregetta storm petrels": "Fregetta storm petrels",
    "White-faced Storm Petrel": "White-faced Storm Petrel",
    "Broad-billed Prions": "Broad-billed Prion",
    "Great Shearwater": "Great Shearwater",
    "Common Diving Petrel": "Common Diving Petrel",
}


def load_skua():
    with SKUA_CSV.open(newline="") as f:
        rows = list(csv.reader(f))
    prey = [h.strip() for h in rows[0][3:]]
    years = [int(r[1]) for r in rows[1:]]
    months = [r[2].strip() for r in rows[1:]]
    X = np.array([[float(v) for v in r[3:]] for r in rows[1:]])
    return prey, years, months, X


def skua_pca() -> None:
    prey, _years, months, X = load_skua()
    Xc = X - X.mean(axis=0)
    U, s, Vt = np.linalg.svd(Xc, full_matrices=False)
    explained = s**2 / (s**2).sum()
    scores = U[:, :2] * s[:2]
    print(f"skua PCA: PC1 {explained[0]:.1%}, PC2 {explained[1]:.1%}, both {explained[:2].sum():.1%}")

    fig, ax = plt.subplots(figsize=(7.5, 6))
    ax.axhline(0, color=GRID, linewidth=1, zorder=0)
    ax.axvline(0, color=GRID, linewidth=1, zorder=0)

    # Loading arrows for the prey that drive the spread (the rest sit near the centre)
    load = Vt[:2].T
    scale = 0.9 * np.abs(scores).max() / np.abs(load).max()
    for name, (lx, ly) in zip(prey, load, strict=True):
        if np.hypot(lx, ly) < 0.25:
            continue
        ax.annotate(
            "", xy=(lx * scale, ly * scale), xytext=(0, 0),
            arrowprops={"arrowstyle": "-|>", "color": INK_3, "linewidth": 1.5, "shrinkA": 0, "shrinkB": 0},
            zorder=1,
        )
        ha = "left" if lx >= 0 else "right"
        ax.text(lx * scale * 1.06, ly * scale * 1.06, SHORT.get(name, name),
                ha=ha, va="center", color=INK_2, fontsize=10)

    for label, members, color in SEASONS:
        idx = [i for i, m in enumerate(months) if m in members]
        ax.scatter(scores[idx, 0], scores[idx, 1], s=70, color=color, edgecolor="white",
                   linewidth=2, label=label, zorder=2)

    ax.set_xlabel(f"PC1 ({explained[0]:.0%} of variation)")
    ax.set_ylabel(f"PC2 ({explained[1]:.0%} of variation)")
    ax.set_xticks([])
    ax.set_yticks([])
    for side in ("left", "bottom"):
        ax.spines[side].set_visible(False)
    lim = np.abs(scores).max() * 1.35
    ax.set_xlim(-lim, lim)
    ax.set_ylim(-lim * 0.85, lim * 0.85)
    ax.set_aspect("equal")
    ax.legend(frameon=False, loc="upper right", labelcolor=INK_2, handletextpad=0.3)
    save(fig, "skua-diet", "diet-pca.svg")


def skua_by_month() -> None:
    prey, _years, months, X = load_skua()
    species = ["White-faced Storm Petrel", "Broad-billed Prions", "Fregetta storm petrels"]
    month_x = {m: i for i, m in enumerate(MONTHS)}
    color_of = {m: c for _, ms, c in SEASONS for m in ms}

    fig, axes = plt.subplots(1, 3, figsize=(10, 3.4), sharey=True)
    for ax, sp in zip(axes, species, strict=True):
        col = X[:, prey.index(sp)]
        for m in MONTHS:
            vals = col[[i for i, mm in enumerate(months) if mm == m]]
            if len(vals) == 0:
                continue
            x = month_x[m]
            jitter = np.linspace(-0.12, 0.12, len(vals)) if len(vals) > 1 else [0]
            ax.scatter(x + np.asarray(jitter), vals, s=40, color=color_of[m], edgecolor="white",
                       linewidth=1.5, zorder=2)
            ax.plot([x - 0.3, x + 0.3], [np.median(vals)] * 2, color=INK, linewidth=2, zorder=3)
        ax.set_title(SHORT[sp], fontsize=11, color=INK, loc="left")
        ax.set_xticks(range(len(MONTHS)), [m[:3] for m in MONTHS])
        ax.grid(axis="y", color=GRID, linewidth=1)
        ax.set_axisbelow(True)
        ax.spines["left"].set_visible(False)
    axes[0].yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1, decimals=0))
    axes[0].set_ylabel("Share of prey items")
    fig.tight_layout()
    save(fig, "skua-diet", "main-petrels-by-month.svg")


# --------------------------------------------------------------------- HME thesis

def _toy_simulator(x):
    return 1.5 + 4 * x + 0.8 * np.sin(9 * x)


def _emulate(xt, yt, xs, ell=0.18, sd=1.5):
    """Gaussian-process emulator (constant mean, squared-exponential kernel): mean and sd at xs."""
    def k(a, b):
        return sd**2 * np.exp(-((a[:, None] - b[None, :]) ** 2) / (2 * ell**2))

    m = yt.mean()
    K = k(xt, xt) + 1e-8 * np.eye(len(xt))
    Ks = k(xs, xt)
    mean = m + Ks @ np.linalg.solve(K, yt - m)
    var = sd**2 - np.einsum("ij,ji->i", Ks, np.linalg.solve(K, Ks.T))
    return mean, np.sqrt(np.clip(var, 0, None))


def hme_explainer() -> None:
    """Two waves of history matching on a one-input toy model."""
    z, obs_sd, cutoff = 3.6, 0.08, 3
    xs = np.linspace(0, 1, 600)
    runs = [np.linspace(0.05, 0.95, 5)]

    # Wave 2 runs go where wave 1 left the input non-implausible
    mean, sd = _emulate(runs[0], _toy_simulator(runs[0]), xs)
    ok = np.abs(z - mean) / np.sqrt(sd**2 + obs_sd**2) <= cutoff
    new = xs[ok][np.linspace(0, ok.sum() - 1, 4).round().astype(int)]
    runs.append(np.concatenate([runs[0], new]))

    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8), sharey=True)
    for wave, (ax, xt) in enumerate(zip(axes, runs, strict=True), start=1):
        yt = _toy_simulator(xt)
        mean, sd = _emulate(xt, yt, xs)
        imp = np.abs(z - mean) / np.sqrt(sd**2 + obs_sd**2)

        ax.plot(xs, _toy_simulator(xs), color=INK_3, linewidth=1, linestyle=(0, (2, 2)),
                label="Model (unknown between runs)")
        ax.fill_between(xs, mean - 3 * sd, mean + 3 * sd, color=BLUE, alpha=0.18, linewidth=0,
                        label="Emulator ± 3 sd")
        ax.plot(xs, mean, color=BLUE, linewidth=2, label="Emulator mean")
        ax.axhspan(z - 3 * obs_sd, z + 3 * obs_sd, color=INK, alpha=0.12, linewidth=0)
        ax.axhline(z, color=INK, linewidth=1)
        ax.text(0.01, z + 0.12, "Target", color=INK, fontsize=10)
        ax.scatter(xt, yt, s=60, color=ORANGE, edgecolor="white", linewidth=2, zorder=3,
                   label="Model runs")

        # Implausibility strip along the bottom: neutral = ruled out, aqua = still plausible
        strip_y = -0.55
        for mask, color in ((imp > cutoff, NEUTRAL), (imp <= cutoff, AQUA)):
            ax.fill_between(xs, strip_y - 0.18, strip_y + 0.18, where=mask, color=color,
                            linewidth=0, step="mid")
        share = (imp <= cutoff).mean()
        ax.set_title(f"Wave {wave}: {len(xt)} runs, {share:.0%} of inputs still plausible",
                     fontsize=11, color=INK, loc="left")
        ax.set_xlim(0, 1)
        ax.set_ylim(-0.9, 7)
        ax.set_xlabel("Input parameter")
        ax.set_xticks([0, 0.5, 1])
        ax.set_yticks([])
        ax.spines["left"].set_visible(False)
    axes[0].set_ylabel("Model output")
    handles, labels = axes[0].get_legend_handles_labels()
    handles += [matplotlib.patches.Patch(color=NEUTRAL), matplotlib.patches.Patch(color=AQUA)]
    labels += ["Implausible input", "Non-implausible input"]
    fig.legend(handles, labels, loc="lower center", ncol=3, frameon=False, labelcolor=INK_2,
               bbox_to_anchor=(0.5, -0.14))
    fig.tight_layout()
    save(fig, "hme", "hme-explainer.svg")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--preview", type=Path, help="also write PNG previews to this folder")
    PREVIEW = parser.parse_args().preview
    strike_charts()
    skua_pca()
    skua_by_month()
    hme_explainer()
