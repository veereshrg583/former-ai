# Synthetic Agricultural Data Dictionary

- **Generator:** `backend/data_generator.py` (Seed `42`)
- **Date Range:** `2024-01-01` to `2025-12-31` (731 calendar days × 6 pairs = 4386 rows)
- **Columns:** `date` (ISO `YYYY-MM-DD`), `commodity`, `market`, `modal_price` (`INR/quintal`), `min_price`, `max_price`, `arrival_quantity` (`quintals`), `price_unit`, `arrival_unit`, `synthetic_origin` (`SYNTHETIC_SEEDED`), `harvest_season` (`0/1`), `weekly_effect`, `seasonal_effect`, `random_shock` (`0/1`), `is_outlier` (`0/1`).
- **Statistical Assumptions:** Sinusoidal annual seasonality + crop-specific harvest glut (`Oct-Dec` Tomato, `Mar-May` Onion), 7-day weekly cycle, AR(1) noise (`phi=0.65`, `sigma=55`), 2.5% shock probability, ~3% missingness, ~0.8% outliers.
