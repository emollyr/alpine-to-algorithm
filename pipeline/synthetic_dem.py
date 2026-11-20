"""Make a fake mountain-ish DEM GeoTIFF so the pipeline and map can be tested
without downloading anything. NOT real terrain."""

import _env  # noqa: F401  (must precede rasterio)

# isort: split
import argparse

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from scipy.ndimage import gaussian_filter


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bbox", nargs=4, type=float, default=[12.8, 47.6, 13.3, 47.95])
    p.add_argument("--size", type=int, default=700)
    p.add_argument("--out", default="synthetic_dem.tif")
    a = p.parse_args()

    rng = np.random.default_rng(7)
    z = np.zeros((a.size, a.size), dtype="float32")
    for octave, amp in [(60, 900), (25, 500), (10, 220), (4, 80)]:
        z += gaussian_filter(rng.normal(size=z.shape), octave) * amp * octave / 4
    yy = np.mgrid[0 : a.size, 0 : a.size][0] / a.size
    z += 900 * (1 - yy)  # rises to the south, like the Alps
    z = (z - z.min()) / (z.max() - z.min()) * 2400 + 420

    with rasterio.open(
        a.out,
        "w",
        driver="GTiff",
        height=a.size,
        width=a.size,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=from_bounds(*a.bbox, a.size, a.size),
    ) as dst:
        dst.write(z, 1)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
