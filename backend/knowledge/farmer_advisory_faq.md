# Farmer Advisory & What-If Simulation Guide
Data Type: General Agricultural Guidance & Demo Rules
Source: AgriPulse Advisory Guide

## What-If Simulation Rules
- Preset A increases arrivals by +30% while keeping demand unchanged.
- Preset B increases demand by +20% while keeping arrivals unchanged.
- Preset C applies both (+30% arrivals and +20% demand) to original baseline values.
- Opening stock (100 q) and target closing stock (100 q) stay fixed.
- Important: The What-If simulation evaluates supply-demand balance only and does NOT predict market prices.

## CSV Data Management Rules
- Uploaded CSV files are validated locally in browser memory up to 5 MB.
- Uploaded CSV data is never sent to external AI services unless the user explicitly consents.
- Validation checks include extension (.csv), malformed quotes, blank or duplicate headers, inconsistent row widths, missing cell counts, and repeated rows.
