import os
import torch

os.makedirs("/content/data", exist_ok=True)
os.makedirs("/content/out", exist_ok=True)
print(
    "GPU:",
    torch.cuda.get_device_name(0),
    "VRAM_GB:",
    round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 2),
    flush=True,
)
