"""One GPU session: train, convert to GGUF, quantise to 4 bits and ask the result a few questions.

    python session.py OUT MODEL@REVISION --train FILE... --valid FILE [--cut] [-- options for sft.py]

--cut ends the training after its first epoch and starts it again, to see that a lost session can go on.
Every step that has left its result in OUT is skipped, so the session itself can be started again too.
"""

import argparse
import hashlib
import io
import json
import os
import socket
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

# Without flash-linear-attention: its compiled kernels gave the same loss on a T4 but were not seen to be faster.
PINNED = ["transformers==5.27.1", "peft==0.22.0"]
LLAMA = "https://github.com/ggml-org/llama.cpp"
TOOLS = {
    "source.tgz": (f"{LLAMA}/archive/refs/tags/b13645.tar.gz", "b95f99ff3e64a8fabc8644c6557da3601f6b302f3904e3af3d424688fa11a255"),
    "binary.tgz": (f"{LLAMA}/releases/download/b13645/llama-b13645-bin-ubuntu-x64.tar.gz", "54183e0131407dc1a17eb362394d95df5940ae5a18be906ec1716ec256a4d739"),
}
began, here = time.time(), Path(__file__).resolve().parent


def say(*words):
    print(f"[{time.time() - began:.0f} s]", *words, flush=True)


def tools(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, (url, sha) in TOOLS.items():
        file = folder / name
        if not file.exists():
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            if hashlib.sha256(data).hexdigest() != sha:
                raise SystemExit(f"{name} is not the pinned file")
            tarfile.open(fileobj=io.BytesIO(data)).extractall(folder / name[:-4], filter="data")
            file.write_bytes(data)
    find = lambda part, name: next((folder / part).rglob(name))  # noqa: E731
    return find("source", "convert_hf_to_gguf.py"), find("binary", "llama-quantize"), find("binary", "llama-server")


def ask(server, model, samples, schema, log):
    """The replies of the quantised model on the CPU, as it will be graded."""
    env = {**os.environ, "LD_LIBRARY_PATH": str(server.parent)}
    with socket.socket() as free:  # 8080 is taken on some machines
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    process = subprocess.Popen([server, "-m", model, "--port", str(port), "-c", "8192", "-np", "1", "--jinja"], env=env, stdout=log, stderr=log)
    try:
        for _ in range(60):
            if process.poll() is not None:
                raise SystemExit("the server does not load the model")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=3)
                break
            except OSError:
                time.sleep(1)
        for s in samples:
            body = {"messages": s["messages"][:-1], "temperature": 0, "seed": 0, "max_tokens": 600, "chat_template_kwargs": {"enable_thinking": False}, "response_format": {"type": "json_schema", "json_schema": {"name": "reply", "strict": True, "schema": schema}}}
            request = urllib.request.Request(f"http://127.0.0.1:{port}/v1/chat/completions", json.dumps(body).encode(), {"content-type": "application/json"})
            reply = json.load(urllib.request.urlopen(request, timeout=280))["choices"][0]["message"]["content"]
            yield {"id": s.get("id"), "reply": reply, "wanted": s["messages"][-1]["content"]}
    finally:
        process.terminate()


def main():
    own, _, rest = " ".join(sys.argv[1:]).partition(" -- ")
    p = argparse.ArgumentParser()
    p.add_argument("out", type=Path)
    p.add_argument("model")
    p.add_argument("--train", nargs="+", required=True)
    p.add_argument("--valid", required=True)
    p.add_argument("--cut", action="store_true")
    a = p.parse_args(own.split())
    repo, revision = a.model.split("@")
    a.out.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", *PINNED], check=True)
    convert, quantize, server = tools(a.out.parent / "tools")  # before the training: a missing file must not show after it
    say("packages and tools ready")

    train = [sys.executable, here / "sft.py", repo, a.out, "--revision", revision, "--train", *a.train, "--valid", a.valid, *rest.split()]
    if not (a.out / "merged/config.json").exists():
        for more in ([["--stop-after", "1"], []] if a.cut else [[]]):
            subprocess.run([*train, *more], check=True)
            say("training returned")
    small = a.out / "model-q4_k_m.gguf"
    if not small.exists():
        whole = a.out / "model-f16.gguf"
        with open(a.out / "convert.log", "w") as log:
            for command in ([sys.executable, convert, a.out / "merged", "--outfile", whole, "--outtype", "f16"], [quantize, whole, a.out / "part.gguf", "Q4_K_M"]):
                if subprocess.run(command, env={**os.environ, "LD_LIBRARY_PATH": str(quantize.parent)}, stdout=log, stderr=log).returncode:
                    raise SystemExit((a.out / "convert.log").read_text()[-3000:])
        (a.out / "part.gguf").replace(small)
        whole.unlink()
    say("gguf", small.stat().st_size, hashlib.sha256(small.read_bytes()).hexdigest())
    samples = [json.loads(line) for line in Path(a.valid).read_text(encoding="utf-8").splitlines()[:3]]
    try:
        with open(a.out / "server.log", "w") as log:
            for row in ask(server, small, samples, json.loads((here / "reply.schema.json").read_text(encoding="utf-8")), log):
                say(json.dumps(row, ensure_ascii=False))
    except (Exception, SystemExit) as error:  # the model is made and is graded elsewhere: a failed trial must not lose it
        say("the trial of the model failed:", repr(error), (a.out / "server.log").read_text(errors="replace")[-1500:])


if __name__ == "__main__":
    main()
