# Figures for the JULES project page (app/src/content/projects/jules-clustering.mdx),
# rebuilt from the exported CSVs. The method is the original 2024 one
# (data/raw/jules-slides/Rwork/{eda,time_series_whole,time_series_clustering}.R); only
# these errors are fixed:
#
# 1. Dates. JULES stamps each period at its END: the annual value dated 1980-01-01 is
#    the mean of Jan-Dec 1979 (checked against the monthly file). The run covers
#    1979-2014 (36 years), and every year in the old figures was one year late.
# 2. Trough-to-peak maps. The third panel was 2006 - 2012 (reversed). Each panel had its
#    own colour scale but only the first panel's legend was shown, and the palette was
#    sequential. Now: peak minus trough throughout, one shared scale centred on zero, and a
#    diverging palette (brown = drier, blue-green = wetter). Troughs and peaks are still
#    those of the 12-year harmonic fit, as in 2024 (now with correct years).
# 3. Standardised series. They were (mean - value) / sd, i.e. upside down, and labelled in
#    mm. Now z-scores, (value - mean) / sd, unitless. Negating every series does not change
#    Euclidean k-means, so the clusters are unaffected.
# 4. Clustering is reproducible: fixed seed and 25 random starts (2024 used one start
#    and no seed). Cluster numbers are matched to the original 2024 maps
#    (plots/time_clustering/*_cluster_map.png), so the colours stay comparable.
#    Checked: soil moisture gives the same partition as 2024 (ARI ~1). Subsurface runoff
#    has two near-equal k-means solutions (within-cluster SS differ by <1%) that agree
#    only partly (ARI ~0.4); 2024 found the slightly worse one, this script the better.
# 5. Harmonic figures keep the 2024 models (soil moisture: 12-year cycle; runoff:
#    36-year cycle, the final models in time_series_whole.R). The old page captions
#    wrongly said 12+36 and 12+18+36 years.
#
# Run from the repository root:
#   Rscript pipeline/jules_figures.R [--preview]
# Input:  data/raw/jules-slides/Rwork/groundwater_csv_tif/*_Annual.csv
# Output: app/src/assets/projects/jules/*.png   (--preview: only prints summaries)

suppressPackageStartupMessages({
  library(data.table)
  library(ggplot2)
  library(png)
})

args <- commandArgs(trailingOnly = TRUE)
write_out <- !("--preview" %in% args)

src <- "data/raw/jules-slides/Rwork/groundwater_csv_tif"
old_maps <- "data/raw/jules-slides/Rwork/plots/time_clustering"
out <- "app/src/assets/projects/jules"

# ---- data -------------------------------------------------------------------------

read_annual <- function(file, value) {
  d <- fread(file.path(src, file))
  if ("soil" %in% names(d)) d <- d[soil == 4]
  # End-of-period stamp: 1980-01-01 holds the 1979 mean
  d[, year := year(as.IDate(time)) - 1L]
  setnames(d, value, "value")
  d[, .(x, y, year, value)]
}

soil <- read_annual("groundwater_smcl_Annual.csv", "smcl")
roff <- read_annual("groundwater_sub_surf_roff_Annual.csv", "sub_surf_roff")
roff[, value := value * 86400 * 365.25] # mm/s -> mm/year: readable numbers, same shape

stopifnot(range(soil$year) == c(1979, 2014), uniqueN(soil$year) == 36)

# ---- shared style -----------------------------------------------------------------

theme_page <- function(base = 13) {
  theme_minimal(base_size = base) +
    theme(
      plot.background = element_rect(fill = "white", colour = NA),
      panel.grid.minor = element_blank(),
      plot.title = element_text(face = "bold"),
      legend.position = "bottom"
    )
}
theme_map <- function(base = 13) {
  theme_page(base) +
    theme(axis.text = element_blank(), axis.title = element_blank(),
          panel.grid = element_blank())
}
# viridis(4), as in the 2024 figures
cluster_cols <- c("1" = "#440154", "2" = "#31688e", "3" = "#35b779", "4" = "#fde725")
save <- function(plot, name, w, h) {
  if (write_out) {
    ggsave(file.path(out, name), plot, width = w, height = h, dpi = 200,
           bg = plot$theme$plot.background$fill %||% "white")
    cat("wrote", name, "\n")
  }
}

# ---- regional means and harmonic regression ---------------------------------------

regional <- function(d) d[, .(value = mean(value)), by = year][order(year)][, t := seq_len(.N)]

top_freqs <- function(m, n) {
  sp <- spectrum(m$value, plot = FALSE)
  f <- sp$freq[order(sp$spec, decreasing = TRUE)[seq_len(n)]]
  cat("periodogram periods (years):", round(1 / f, 1), "\n")
  f
}

harmonic <- function(m, freq) {
  X <- do.call(cbind, lapply(freq, \(f) cbind(sin(2 * pi * f * m$t), cos(2 * pi * f * m$t))))
  fitted(lm(m$value ~ X))
}

harmonic_plot <- function(m, fit, periods, ylab, title) {
  lab <- sprintf("Harmonic regression (%s-year cycle%s)",
                 paste(sort(periods), collapse = ", "), if (length(periods) > 1) "s" else "")
  d <- rbind(m[, .(year, value, what = "Model output (regional mean)")],
             m[, .(year, value = fit, what = lab)])
  d[, what := factor(what, unique(what))]
  ggplot(d, aes(year, value, colour = what, linewidth = what)) +
    geom_line() +
    scale_colour_manual(values = c("grey15", "#c0392b"), name = NULL) +
    scale_linewidth_manual(values = c(0.7, 1.1), name = NULL) +
    scale_x_continuous(breaks = seq(1980, 2015, 5)) +
    labs(x = NULL, y = ylab, title = title) +
    theme_page()
}

turning_points <- function(years, fit) {
  s <- diff(sign(diff(fit)))
  list(peaks = years[which(s < 0) + 1], troughs = years[which(s > 0) + 1])
}

cat("\nSoil moisture, regional mean\n")
m_soil <- regional(soil)
f_soil <- top_freqs(m_soil, 2)
fit12 <- harmonic(m_soil, f_soil[1]) # the 12-year cycle, as in the 2024 figure
tp <- turning_points(m_soil$year, fit12)
cat("12-year fit: peaks", tp$peaks, " troughs", tp$troughs, "\n")
save(harmonic_plot(m_soil, fit12, round(1 / f_soil[1]), "Soil moisture, layer 4 (mm)",
                   "Annual soil moisture, 1979–2014"),
     "soil-moisture-harmonic.png", 8, 5)

cat("\nSubsurface runoff, regional mean\n")
m_roff <- regional(roff)
f_roff <- top_freqs(m_roff, 3)
fit_roff <- harmonic(m_roff, f_roff[1]) # 36-year cycle only: the 2024 figure and final model
cat("fitted max:", m_roff$year[which.max(fit_roff)], "\n")
save(harmonic_plot(m_roff, fit_roff, round(1 / f_roff[1]), "Subsurface runoff (mm per year)",
                   "Annual subsurface runoff, 1979–2014"),
     "runoff-harmonic.png", 8, 5)

# ---- trough-to-peak change --------------------------------------------------------

pairs <- data.table(trough = tp$troughs)[, peak := sapply(trough, \(t) min(c(Inf, tp$peaks[tp$peaks > t])))][is.finite(peak)]
cat("trough -> peak pairs:", pairs[, paste(trough, "to", peak)], "\n")

change <- rbindlist(lapply(seq_len(nrow(pairs)), function(i) {
  a <- soil[year == pairs$trough[i], .(x, y, lo = value)]
  b <- soil[year == pairs$peak[i], .(x, y, hi = value)]
  merge(a, b, by = c("x", "y"))[, .(x, y, diff = hi - lo,
                                    panel = paste(pairs$trough[i], "to", pairs$peak[i]))]
}))
lim <- ceiling(quantile(abs(change$diff), 0.99) / 10) * 10
cat("change range:", round(range(change$diff)), " colour limit ±", lim,
    " cells beyond:", round(100 * mean(abs(change$diff) > lim), 1), "%\n")

p_change <- ggplot(change, aes(x, y, fill = diff)) +
  geom_tile(width = 1, height = 1) +
  facet_wrap(~panel, nrow = 1) +
  scale_fill_distiller(palette = "BrBG", direction = 1, limits = c(-lim, lim),
                       oob = scales::squish, name = "Change in soil moisture (mm)") +
  coord_fixed() +
  guides(fill = guide_colourbar(barwidth = unit(9, "cm"), title.position = "top",
                                title.hjust = 0.5)) +
  theme_map() +
  # Dark, on the page colour (--deep-sea, --text in app/src/styles/tokens.css): near-zero
  # change is near-white, so on a white background the land edges disappeared.
  theme(plot.background = element_rect(fill = "#172029", colour = NA),
        text = element_text(colour = "#f2efe6"),
        strip.text = element_text(face = "bold", size = 13, colour = "#f2efe6"),
        legend.text = element_text(colour = "#c9c5b8"))
save(p_change, "soil-moisture-trough-to-peak.png", 12, 4.6)

# ---- clustering -------------------------------------------------------------------

# Cluster of each cell in a 2024 map PNG (viridis, 4 classes, legend on the right)
clusters_from_png <- function(file, cells) {
  img <- readPNG(file)[, , 1:3] * 255
  pal <- rbind(c(68, 1, 84), c(49, 104, 142), c(53, 183, 121), c(253, 231, 37))
  cls <- matrix(NA_integer_, dim(img)[1], dim(img)[2])
  for (k in 1:4) {
    dist <- sqrt((img[, , 1] - pal[k, 1])^2 + (img[, , 2] - pal[k, 2])^2 + (img[, , 3] - pal[k, 3])^2)
    cls[dist < 25] <- k
  }
  cls[, seq_len(ncol(cls)) > 0.78 * ncol(cls)] <- NA # drop the legend
  rr <- range(which(rowSums(!is.na(cls)) > 0)); cc <- range(which(colSums(!is.na(cls)) > 0))
  xr <- range(cells$x); yr <- range(cells$y)
  px <- round(cc[1] - 0.5 + (cells$x - xr[1] + 0.5) / (diff(xr) + 1) * (diff(cc) + 1))
  py <- round(rr[1] - 0.5 + (yr[2] - cells$y + 0.5) / (diff(yr) + 1) * (diff(rr) + 1))
  cls[cbind(py, px)]
}

ari <- function(a, b) {
  tab <- table(a, b); c2 <- function(n) n * (n - 1) / 2
  s <- sum(c2(tab)); sa <- sum(c2(rowSums(tab))); sb <- sum(c2(colSums(tab))); e <- sa * sb / c2(sum(tab))
  (s - e) / ((sa + sb) / 2 - e)
}

# Relabel `new` (1..4) to the permutation that best overlaps `old`
match_labels <- function(new, old) {
  perms <- as.matrix(expand.grid(1:4, 1:4, 1:4, 1:4))
  perms <- perms[apply(perms, 1, \(p) length(unique(p)) == 4), ]
  ok <- !is.na(old)
  agree <- apply(perms, 1, \(p) sum(p[new[ok]] == old[ok]))
  p <- perms[which.max(agree), ]
  cat("  agreement with 2024 map after matching:", round(max(agree) / sum(ok), 3),
      " ARI:", round(ari(new[ok], old[ok]), 3), "\n")
  p[new]
}

cluster_cells <- function(d, old_png, k = 4, seed = 2024) {
  d <- copy(d)
  d[, cell := .GRP, by = .(x, y)]
  d[, z := (value - mean(value)) / sd(value), by = cell]
  d[!is.finite(z), z := 0] # cells that never change
  zs <- d[, .(m = mean(z), s = sd(z)), by = cell]
  stopifnot(max(abs(zs$m)) < 1e-6, all(abs(zs$s - 1) < 1e-6 | zs$s == 0))

  W <- dcast(d, cell ~ year, value.var = "z")
  cells <- unique(d[, .(cell, x, y)])[order(cell)]
  stopifnot(identical(W$cell, cells$cell))
  set.seed(seed)
  km <- kmeans(as.matrix(W[, -1]), k, nstart = 25, iter.max = 50)
  cat("  within-cluster SS:", round(km$tot.withinss), "\n")

  cells[, cluster := factor(match_labels(km$cluster, clusters_from_png(old_png, cells)))]
  merge(d, cells[, .(cell, cluster)], by = "cell")
}

cluster_figures <- function(d, label, unit) {
  cat("  cells per cluster:", d[year == 1979, .N, by = cluster][order(cluster), N], "\n")

  map <- ggplot(d[year == 1979], aes(x, y, fill = cluster)) +
    geom_tile(width = 1, height = 1) +
    scale_fill_manual(values = cluster_cols, name = "Cluster") +
    coord_fixed() +
    labs(title = paste(label, "clusters")) +
    theme_map() + theme(legend.position = "right")

  means <- d[, .(value = mean(value)), by = .(cluster, year)]
  print(dcast(means[year %in% c(1979, 1987, 1990, 1998, 2000, 2005, 2014)],
              cluster ~ year, value.var = "value"), digits = 3)
  p_means <- ggplot(means, aes(year, value, colour = cluster)) +
    geom_line(linewidth = 1.3) +
    scale_colour_manual(values = cluster_cols, name = "Cluster") +
    scale_x_continuous(breaks = seq(1980, 2015, 5)) +
    labs(x = NULL, y = paste0("Mean ", tolower(label), " (", unit, ")"),
         title = paste("Mean annual", tolower(label), "per cluster")) +
    theme_page() + theme(legend.position = "right")

  zmean <- d[, .(z = mean(z)), by = .(cluster, year)]
  p_series <- ggplot(d, aes(year, z)) +
    geom_hline(yintercept = 0, colour = "grey60") +
    geom_line(aes(group = cell, colour = cluster), alpha = 0.05, linewidth = 0.3) +
    geom_line(data = zmean, colour = "black", linewidth = 0.9) +
    facet_wrap(~cluster, labeller = labeller(cluster = \(x) paste("Cluster", x))) +
    scale_colour_manual(values = cluster_cols, guide = "none") +
    scale_x_continuous(breaks = seq(1980, 2010, 10)) +
    labs(x = NULL, y = "Standardised value (z-score)",
         title = paste("Standardised annual", tolower(label), "by cluster")) +
    theme_page()

  list(map = map, means = p_means, series = p_series)
}

cat("\nSoil moisture clusters\n")
soil_cl <- cluster_figures(cluster_cells(soil, file.path(old_maps, "soil_annual_cluster_map.png")),
                           "Soil moisture", "mm")
save(soil_cl$map, "clusters-map.png", 8.8, 5.3)
save(soil_cl$series, "clusters-series.png", 8, 5.3)
save(soil_cl$means, "clusters-means.png", 8, 5.3)

cat("\nSubsurface runoff clusters\n")
roff_cl <- cluster_figures(cluster_cells(roff, file.path(old_maps, "roff_annual_cluster_map.png")),
                           "Subsurface runoff", "mm per year")
save(roff_cl$map, "runoff-clusters-map.png", 8.8, 5.3)
save(roff_cl$means, "runoff-clusters-means.png", 8, 5.3)
