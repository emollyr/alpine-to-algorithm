"""Import before rasterio. Makes rasterio use its own bundled PROJ/GDAL data.

Another install (e.g. PostgreSQL/PostGIS on Windows) can set PROJ_LIB system
wide to an older proj.db, which breaks every EPSG lookup in rasterio.
"""

import os

for _var in ("PROJ_LIB", "PROJ_DATA", "GDAL_DATA"):
    os.environ.pop(_var, None)
