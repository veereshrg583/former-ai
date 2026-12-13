from pathlib import Path
import pandas as pd
ROOT=Path(__file__).resolve().parent
def clean():
    return pd.read_csv(ROOT/'datasets/processed/clean.csv',parse_dates=['Date'])
