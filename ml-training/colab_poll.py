import os
import subprocess

pid_file = "/content/out/train.pid"
pid = open(pid_file).read().strip() if os.path.exists(pid_file) else ""
alive = bool(pid) and subprocess.run(["kill", "-0", pid], capture_output=True).returncode == 0
ready = os.path.exists("/content/out/benchmark_results.json")

print(f"PID={pid} ALIVE={alive} READY={ready}", flush=True)
if os.path.exists("/content/out/train.log"):
    lines = open("/content/out/train.log").read().splitlines()
    print("--- LOG TAIL ---", flush=True)
    print("\n".join(lines[-30:]), flush=True)
if ready:
    print("READY: benchmark_results.json", flush=True)
