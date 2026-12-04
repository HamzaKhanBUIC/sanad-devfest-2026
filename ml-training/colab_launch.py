import os
import subprocess
import time

os.makedirs("/content/out", exist_ok=True)
log_f = open("/content/out/train.log", "w", buffering=1)
proc = subprocess.Popen(
    ["python3", "-u", "/content/colab_train_urdish_lora.py"],
    stdout=log_f,
    stderr=subprocess.STDOUT,
    start_new_session=True,
)
with open("/content/out/train.pid", "w") as pid_f:
    pid_f.write(str(proc.pid))

time.sleep(3)
print("LAUNCHED_PID:", proc.pid, "POLL:", proc.poll(), flush=True)
if os.path.exists("/content/out/train.log"):
    with open("/content/out/train.log") as rf:
        print(rf.read()[-1200:], flush=True)
