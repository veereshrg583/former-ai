"""Unified local launcher for AgriPulse AI with --demo --seed reproducibility support."""

from pathlib import Path
import argparse
import csv
import os
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent


def prepare_demo_artifacts(seed: int) -> None:
    backend_dir = ROOT / "backend"
    sys.path.insert(0, str(backend_dir))
    from data_generator import generate_synthetic_dataset
    from services.forecasting_service import evaluate_final_14_day_holdout

    print(f"[DEMO] Generating deterministic synthetic dataset (seed={seed})...")
    res = generate_synthetic_dataset(seed=seed, write_files=True)
    meta = res["metadata"]
    print(
        f"[DEMO] Generated {meta['total_rows']} rows ({meta['start_date']} to {meta['end_date']}), "
        f"missing={meta['missing_values']} ({meta['missing_pct']}%), outliers={meta['outliers_flagged']}."
    )

    print("[DEMO] Computing 14-day chronological holdout evaluation (MODEL_EVALUATION_FINAL.csv)...")
    eval_rows = evaluate_final_14_day_holdout("synthetic") + evaluate_final_14_day_holdout("bundled")
    fields = [
        "dataset_id", "evaluation_method", "commodity", "market", "model",
        "training_range", "testing_range", "forecast_origin", "horizon_days",
        "N", "MAE", "RMSE", "MAPE", "zeros_excluded_from_mape",
        "naive_MAE", "naive_MAPE", "improvement_pct", "is_best",
    ]
    with (ROOT / "MODEL_EVALUATION_FINAL.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(eval_rows)
    print(f"[DEMO] Wrote {len(eval_rows)} evaluation rows to MODEL_EVALUATION_FINAL.csv.")


def main() -> int:
    parser = argparse.ArgumentParser(description="AgriPulse AI Unified Launcher")
    parser.add_argument("--demo", action="store_true", help="Prepare reproducible synthetic dataset & evaluation artifacts before launch")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for synthetic dataset generation (default: 42)")
    parser.add_argument("--prepare-only", action="store_true", help="Prepare demo artifacts and exit without starting servers")
    args = parser.parse_args()

    if args.demo:
        prepare_demo_artifacts(args.seed)
        if args.prepare_only:
            return 0

    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    port = os.environ.get("PORT", "8000")

    backend_env = os.environ.copy()
    for env_file in (ROOT / "backend" / ".env", ROOT / ".env"):
        if env_file.exists():
            try:
                from dotenv import dotenv_values
                for k, v in dotenv_values(env_file).items():
                    if v and not backend_env.get(k):
                        backend_env[k] = v
            except Exception:
                pass

    procs = [
        subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", port],
            cwd=str(ROOT / "backend"),
            env=backend_env,
        ),
        subprocess.Popen(
            [npm_cmd, "run", "dev", "--", "--port", "5173"],
            cwd=str(ROOT / "frontend"),
        ),
    ]

    print("AgriPulse AI services starting:")
    print("  - Frontend:        http://localhost:5173")
    print(f"  - Unified Backend: http://127.0.0.1:{port}/docs")
    print("Press Ctrl+C to stop all services.")

    try:
        while all(p.poll() is None for p in procs):
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nStopping AgriPulse AI services...")
    finally:
        for p in procs:
            if p.poll() is None:
                try:
                    p.send_signal(signal.SIGTERM)
                except Exception:
                    p.kill()
        for p in procs:
            try:
                p.wait(timeout=5)
            except Exception:
                p.kill()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
