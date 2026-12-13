import numpy as np
def score(group):
    e=group.predicted-group.actual
    return dict(N=len(e),MAE=float(e.abs().mean()),RMSE=float(np.sqrt((e**2).mean())))
