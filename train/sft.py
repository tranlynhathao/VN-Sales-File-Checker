"""Teach a small Qwen3.5 to answer in the page's format: LoRA on the last reply of every sample.

    python sft.py BASE OUT --train train_*.jsonl --valid valid.jsonl [--revision SHA]

Writes OUT/state.pt every few steps and after every epoch (a cut run goes on from there), OUT/history.json
and, at the end, OUT/merged: the best epoch by validation loss as an ordinary model, ready for conversion to GGUF.
"""

import argparse
import hashlib
import json
import math
import random
import shutil
import time
from pathlib import Path

import torch
from peft import LoraConfig, get_peft_model, get_peft_model_state_dict, set_peft_model_state_dict
from transformers import AutoModelForCausalLM, AutoTokenizer

# Three of four attention layers are linear and have projections of their own (in_proj_*, out_proj).
LAYERS = ["q_proj", "k_proj", "v_proj", "o_proj", "in_proj_qkv", "in_proj_z", "in_proj_b", "in_proj_a", "out_proj", "gate_proj", "up_proj", "down_proj"]


def fast_layers():
    """Are the compiled kernels of the linear layers there? The same result comes without them, but slowly."""
    try:
        from fla.ops.gated_delta_rule import chunk_gated_delta_rule  # noqa: F401
    except Exception as e:
        return f"no ({type(e).__name__})"
    return "yes"


def encode(tokenizer, messages):
    """Token ids and labels. Only the last reply is learned; a mistake that it repairs is not."""
    think = {"enable_thinking": False}
    asked = tokenizer.apply_chat_template(messages[:-1], tokenize=False, add_generation_prompt=True, **think)
    reply = messages[-1]["content"] + "<|im_end|>\n"
    head = tokenizer(asked, add_special_tokens=False)["input_ids"]
    tail = tokenizer(reply, add_special_tokens=False)["input_ids"]
    return head + tail, [-100] * len(head) + tail


def batches(rows, tokens, rng=None):
    """Samples of similar length together, padded on the right. Samples are never joined end to end: the
    state of the linear layers would run from one into the next."""
    order = sorted(range(len(rows)), key=lambda i: len(rows[i][0]) + (rng.random() * 64 if rng else 0))
    out, now = [], []
    for i in order:
        if now and len(rows[i][0]) * (len(now) + 1) > tokens:
            out.append(now)
            now = []
        now.append(i)
    out.append(now)
    if rng:
        rng.shuffle(out)
    return out


def collate(rows, pad, device):
    longest = max(len(r[0]) for r in rows)
    fill = lambda k, v: torch.tensor([r[k] + [v] * (longest - len(r[k])) for r in rows], device=device)  # noqa: E731
    mask = torch.tensor([[1] * len(r[0]) + [0] * (longest - len(r[0])) for r in rows], device=device)
    return {"input_ids": fill(0, pad), "labels": fill(1, -100), "attention_mask": mask}


def loss_sum(model, batch):
    """Summed loss over learned tokens and their number. Only their positions go through the large output layer."""
    labels = batch.pop("labels")[:, 1:]
    learned = labels != -100
    hidden = model.get_base_model().model(**batch, use_cache=False).last_hidden_state[:, :-1][learned]
    logits = model.get_base_model().lm_head(hidden)
    return torch.nn.functional.cross_entropy(logits.float(), labels[learned], reduction="sum"), int(learned.sum())


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("base")
    p.add_argument("out", type=Path)
    p.add_argument("--train", nargs="+", required=True)
    p.add_argument("--valid", required=True)
    p.add_argument("--revision")
    p.add_argument("--epochs", type=int, default=2)
    p.add_argument("--lr", type=float, default=2e-4)
    p.add_argument("--rank", type=int, default=32)
    p.add_argument("--dropout", type=float, default=0.05)
    p.add_argument("--batch-tokens", type=int, default=12000)
    p.add_argument("--accumulate", type=int, default=2)
    p.add_argument("--warmup", type=float, default=0.05)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--dtype", choices=["bfloat16", "float16", "float32"], help="of the frozen weights; the adapter is always float32")
    p.add_argument("--limit", type=int, help="only the first samples, for a trial")
    p.add_argument("--limit-valid", type=int)
    p.add_argument("--save-every", type=int, default=20, help="steps between two states inside an epoch")
    p.add_argument("--stop-after", type=int, help="end after this many epochs, as if cut")
    p.add_argument("--stop-at-step", type=int, help="end when this step is done, as if cut just after a state was written")
    p.add_argument("--max-hours", type=float, help="stop if the whole run is on course to take longer (checked once, early)")
    p.add_argument("--max-gb", type=float, help="stop if the GPU memory goes above this")
    p.add_argument("--check-at", type=int, help="the step of that check; 200, or a quarter of a shorter run")
    a = p.parse_args(argv)
    a.out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(a.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if a.dtype is None:
        a.dtype = "float32" if device == "cpu" else "bfloat16" if torch.cuda.is_bf16_supported(including_emulation=False) else "float16"
    half = getattr(torch, a.dtype)

    tokenizer = AutoTokenizer.from_pretrained(a.base, revision=a.revision)
    read = lambda f: [json.loads(line) for line in Path(f).read_text(encoding="utf-8").splitlines()]  # noqa: E731
    texts = [s["messages"] for f in a.train for s in read(f)][: a.limit]
    rows = [encode(tokenizer, m) for m in texts]
    held = [encode(tokenizer, s["messages"]) for s in read(a.valid)][: a.limit_valid]
    settings = {k: v for k, v in vars(a).items() if k not in ("out", "stop_after", "stop_at_step", "save_every", "train", "valid", "max_hours", "max_gb", "check_at")}
    settings["data"] = hashlib.sha256(json.dumps([rows, held]).encode()).hexdigest()
    print(len(rows), "samples, longest", max(len(r[0]) for r in rows), "tokens; learned tokens", sum(x != -100 for r in rows for x in r[1]), "; compiled kernels:", fast_layers(), flush=True)

    model, loaded = AutoModelForCausalLM.from_pretrained(a.base, revision=a.revision, dtype=half, output_loading_info=True)
    if loaded["missing_keys"]:
        raise SystemExit(f"weights left at random: {sorted(loaded['missing_keys'])[:5]}")
    model = get_peft_model(model, LoraConfig(r=a.rank, lora_alpha=a.rank, lora_dropout=a.dropout, target_modules=LAYERS, task_type="CAUSAL_LM")).to(device)
    trained = [q for q in model.parameters() if q.requires_grad]
    for q in trained:
        q.data = q.data.float()
    if device == "cuda":
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()
    optimizer = torch.optim.AdamW(trained, lr=a.lr, weight_decay=0.0)
    scaler = torch.amp.GradScaler(device, enabled=half == torch.float16)
    # No autocast: the linear layers scan in float32 on purpose, and autocast would run their products in half precision.
    steps = math.ceil(len(batches(rows, a.batch_tokens)) / a.accumulate) * a.epochs
    rate = lambda s: min(1.0, (s + 1) / max(1, a.warmup * steps)) * 0.5 * (1 + math.cos(math.pi * min(1.0, s / steps)))  # noqa: E731

    def validate():
        model.eval()
        total = count = 0
        with torch.no_grad():
            for b in batches(held, a.batch_tokens):
                loss, n = loss_sum(model, collate([held[i] for i in b], tokenizer.pad_token_id, device))
                total, count = total + loss.item(), count + n
        return total / count

    state_file, history, first, step, best, inside = a.out / "state.pt", [], 0, 0, None, None
    check, opened = a.check_at or min(200, max(1, steps // 4)), None  # the clock starts at the first step of this session

    def save(epoch, inside=None):
        """Everything needed to go on. `inside` holds the place in an epoch that has not ended."""
        adapter = {k: v.detach().cpu().clone() for k, v in get_peft_model_state_dict(model).items()}
        part = a.out / "state.part"
        torch.save({"settings": settings, "adapter": adapter, "optimizer": optimizer.state_dict(), "scaler": scaler.state_dict(), "history": history, "epoch": epoch, "step": step, "best": best, "inside": inside}, part)
        part.replace(state_file)

    def report():
        (a.out / "history.json").write_text(json.dumps({"settings": settings, "best_epoch": best["epoch"], "history": history}, indent=1, default=str))

    if state_file.exists():
        state = torch.load(state_file, map_location="cpu", weights_only=False)
        if state["settings"] != settings:
            raise SystemExit("OUT holds a run with other settings or data")
        set_peft_model_state_dict(model, state["adapter"])
        optimizer.load_state_dict(state["optimizer"])
        scaler.load_state_dict(state["scaler"])
        history, first, step, best = state["history"], state["epoch"], state["step"], state["best"]
        inside = state["inside"]
        print("going on after epoch", first, "step", step, flush=True)
    else:
        history.append({"epoch": 0, "valid_loss": validate()})
        print(history[-1], flush=True)

    for epoch in range(first, a.epochs):
        if a.stop_after is not None and epoch >= a.stop_after:
            return history
        random_order, start, seen, total, count = random.Random(a.seed * 1000 + epoch), time.time(), 0, 0.0, 0
        before = begin = skipped = 0
        torch.manual_seed(a.seed * 1000 + epoch)
        plan = batches(rows, a.batch_tokens, random_order)
        if inside:
            begin, total, count, before, skipped = (inside[k] for k in ("at", "total", "count", "seconds", "skipped"))
            torch.set_rng_state(inside["rng"])
            if device == "cuda" and inside["cuda_rng"] is not None:
                torch.cuda.set_rng_state(inside["cuda_rng"])
            inside = None
        model.train()
        for at in range(begin, len(plan), a.accumulate):
            group = plan[at : at + a.accumulate]
            learned = sum(x != -100 for b in group for i in b for x in rows[i][1][1:])
            finite = True
            for b in group:
                loss, n = loss_sum(model, collate([rows[i] for i in b], tokenizer.pad_token_id, device))
                seen += sum(len(rows[i][0]) for i in b)
                if not torch.isfinite(loss):  # half precision ran over on this batch: leave the whole step out
                    finite = False
                    break
                scaler.scale(loss / learned).backward()
                total, count = total + loss.item(), count + n
            if finite:
                scaler.unscale_(optimizer)
                norm = torch.nn.utils.clip_grad_norm_(trained, 1.0)
                skipped += not torch.isfinite(norm).item()  # the scaler leaves this step out and halves its factor
                for g in optimizer.param_groups:
                    g["lr"] = a.lr * rate(step)
                scaler.step(optimizer)
                scaler.update()
            else:
                skipped += 1
                print(f"loss is not finite at step {step}, step left out", flush=True)
            optimizer.zero_grad(set_to_none=True)
            if skipped > max(10, len(plan) // a.accumulate // 10):
                raise SystemExit(f"{skipped} steps left out in epoch {epoch + 1}")
            step += 1
            opened = opened or (time.time(), step, seen)
            gb = torch.cuda.max_memory_allocated() / 2**30 if device == "cuda" else 0
            if a.max_gb and gb > a.max_gb:
                raise SystemExit(f"STOP memory {gb:.1f} GB is above {a.max_gb} GB")
            if a.max_hours and step == opened[1] + check:
                hours = (time.time() - opened[0]) / check * steps / 3600
                print(f"after {check} steps the whole run is on course for {hours:.2f} h", flush=True)
                if hours > a.max_hours:
                    raise SystemExit(f"STOP {hours:.2f} h is above {a.max_hours} h")
            if step % 25 == 0 or step in (2, 5, 10):
                peak = torch.cuda.max_memory_allocated() / 2**30 if device == "cuda" else 0
                print(f"step {step}/{steps} loss {total / max(1, count):.4f} {seen / (time.time() - start):.0f} tokens/s {peak:.1f} GB, left out {skipped}, scale {scaler.get_scale():.0f}", flush=True)
            if at + a.accumulate < len(plan) and (step % a.save_every == 0 or step == a.stop_at_step):
                save(epoch, {"at": at + a.accumulate, "total": total, "count": count, "seconds": before + time.time() - start, "skipped": skipped, "rng": torch.get_rng_state(), "cuda_rng": torch.cuda.get_rng_state() if device == "cuda" else None})
            if step == a.stop_at_step:
                return history
        if not count:
            raise SystemExit(f"every step left out in epoch {epoch + 1}")
        speed = round(seen / (time.time() - start))
        peak = round(torch.cuda.max_memory_allocated() / 2**30, 1) if device == "cuda" else 0
        adapter = {k: v.detach().cpu().clone() for k, v in get_peft_model_state_dict(model).items()}
        history.append({"epoch": epoch + 1, "train_loss": total / count, "valid_loss": validate(), "minutes": round((before + time.time() - start) / 60, 1), "tokens_per_s": speed, "peak_gb": peak, "left_out": skipped, "scale": scaler.get_scale()})
        print(history[-1], flush=True)
        if best is None or history[-1]["valid_loss"] < best["valid_loss"]:
            best = {"epoch": epoch + 1, "valid_loss": history[-1]["valid_loss"], "adapter": adapter}
        save(epoch + 1)
        report()

    report()  # also when the state already held every epoch and there was nothing left to learn
    set_peft_model_state_dict(model, best["adapter"])
    model.eval()
    merged = model.merge_and_unload()
    part = a.out / "merged.part"
    shutil.rmtree(part, ignore_errors=True)
    merged.save_pretrained(part)
    tokenizer.save_pretrained(part)
    shutil.rmtree(a.out / "merged", ignore_errors=True)
    part.replace(a.out / "merged")  # whoever finds the folder finds all of it
    print("best epoch", best["epoch"], "written to", a.out / "merged", flush=True)
    return history


if __name__ == "__main__":
    main()
