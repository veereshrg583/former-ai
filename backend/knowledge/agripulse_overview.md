# AgriPulse AI Platform & Methodology Reference
Data Type: Illustrative Demo
Source: AgriPulse AI Documentation
Dataset Name: AgriPulse Core Reference

AgriPulse AI ("Predict the Market. Reduce the Loss. Maximize Farmer Revenue.") is an agricultural market intelligence dashboard. All market prices, arrivals, forecasts, and record counts (2,450) in the demo are illustrative demonstration data and not live government AGMARKNET prices.

## Supply-Demand Formulas
- Available Supply = Expected Arrivals + Opening Stock (100 q)
- Net Market Requirement = Estimated Demand (1,000 q) + Target Closing Stock (100 q)
- Mismatch = Available Supply - Net Market Requirement
- Mismatch Percentage = 100 * Mismatch / Net Market Requirement
- Positive mismatch indicates Surplus, negative indicates Shortage, and zero indicates Balanced.

## Market Recommendation & Transport Cost Formulas
- Tonnes = Quantity in quintals / 10
- Gross Revenue = Destination Modal Price * Quantity in quintals
- Transport Cost = Distance (km) * Transport Rate (Rs/tonne-km) * Tonnes
- Net Revenue = Gross Revenue - Transport Cost
- Other costs such as mandi commissions, loading/unloading, packaging, and transit spoilage are excluded.
