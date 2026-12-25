"""A Qwen3.5 of toy size must learn, resume to the same place, and merge without changing its answers."""

import json
import os
import shutil

import pytest
import sft
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, Qwen3_5ForCausalLM, Qwen3_5TextConfig

TOKENS = os.environ.get("QWEN_TOKENIZER", "")
pytestmark = pytest.mark.skipif(not TOKENS, reason="set QWEN_TOKENIZER to a folder with the Qwen3.5 tokenizer")


@pytest.fixture(scope="module")
def setting(tmp_path_factory):
    d = tmp_path_factory.mktemp("sft")
    torch.manual_seed(0)
    tokenizer = AutoTokenizer.from_pretrained(TOKENS)
    config = Qwen3_5TextConfig(vocab_size=248320, hidden_size=32, intermediate_size=64, num_hidden_layers=4, num_attention_heads=4, num_key_value_heads=2, head_dim=8,
                               linear_num_key_heads=4, linear_num_value_heads=4, linear_key_head_dim=8, linear_value_head_dim=8, tie_word_embeddings=True)
    toy = Qwen3_5ForCausalLM(config)
    with torch.no_grad():  # the output layer is not trained, so a random one must be large enough to tell tokens apart
        toy.model.embed_tokens.weight.mul_(20)
    toy.save_pretrained(d / "base")
    tokenizer.save_pretrained(d / "base")
    rows = [{"messages": [{"role": "system", "content": "Bảng don"}, {"role": "user", "content": f"Hỏi {i % 4}?"}, {"role": "assistant", "content": f'{{"sql":"SELECT {i % 4}"}}'}]} for i in range(24)]
    rows[0]["messages"][2:2] = [{"role": "assistant", "content": "SAI"}, {"role": "user", "content": "Viết lại."}]
    (d / "a.jsonl").write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows))
    return d, tokenizer, rows


def run(d, out, *more):
    return sft.main([str(d / "base"), str(d / out), "--train", str(d / "a.jsonl"), "--valid", str(d / "a.jsonl"), "--batch-tokens", "300", "--lr", "0.02", "--epochs", "4", "--rank", "8", *more])


def test_only_the_last_reply_is_learned(setting):
    _, tokenizer, rows = setting
    ids, labels = sft.encode(tokenizer, rows[0]["messages"])
    assert tokenizer.decode([x for x in labels if x != -100]) == rows[0]["messages"][-1]["content"] + "<|im_end|>\n"
    assert "SAI" in tokenizer.decode(ids)
    assert "<think>\n\n</think>\n\n" + rows[0]["messages"][-1]["content"] in tokenizer.decode(ids)


def test_padding_does_not_change_the_loss(setting):
    d, tokenizer, rows = setting
    from peft import LoraConfig, get_peft_model
    model = get_peft_model(AutoModelForCausalLM.from_pretrained(d / "base"), LoraConfig(target_modules=sft.LAYERS)).eval()
    few = [sft.encode(tokenizer, r["messages"]) for r in rows[:3]]
    with torch.no_grad():
        together = sft.loss_sum(model, sft.collate(few, tokenizer.pad_token_id, "cpu"))
        apart = [sft.loss_sum(model, sft.collate([x], tokenizer.pad_token_id, "cpu")) for x in few]
    assert together[1] == sum(n for _, n in apart)
    assert together[0].item() == pytest.approx(sum(x.item() for x, _ in apart), rel=1e-4)


def test_learns_resumes_and_merges(setting):
    d, tokenizer, rows = setting
    whole = run(d, "whole")
    assert whole[-1]["valid_loss"] < 0.8 * whole[0]["valid_loss"]
    run(d, "cut", "--stop-after", "2")
    cut = run(d, "cut")
    assert [h["valid_loss"] for h in cut] == pytest.approx([h["valid_loss"] for h in whole], rel=1e-4)
    merged = AutoModelForCausalLM.from_pretrained(d / "whole" / "merged").eval()
    ids, labels = sft.encode(tokenizer, rows[1]["messages"])
    with torch.no_grad():
        logits = merged(torch.tensor([ids])).logits[0, :-1]
        loss = torch.nn.functional.cross_entropy(logits.float(), torch.tensor(labels[1:]), ignore_index=-100).item()
    best = min(h["valid_loss"] for h in whole)
    assert loss == pytest.approx(best, abs=0.35 * best)
    assert json.loads((d / "whole" / "merged" / "config.json").read_text())["architectures"] == ["Qwen3_5ForCausalLM"]


def test_a_run_cut_inside_an_epoch_ends_in_the_same_place(setting):
    d = setting[0]
    whole = run(d, "steady", "--accumulate", "1")
    steps = len(sft.batches([sft.encode(setting[1], r["messages"]) for r in setting[2]], 300))
    assert steps > 2
    run(d, "inside", "--accumulate", "1", "--stop-at-step", str(steps + 1))
    state = torch.load(d / "inside" / "state.pt", weights_only=False)
    assert (state["epoch"], state["step"], state["inside"]["at"]) == (1, steps + 1, 1)
    again = run(d, "inside", "--accumulate", "1")
    assert [(h["valid_loss"], h.get("train_loss", 0)) for h in again] == [pytest.approx((h["valid_loss"], h.get("train_loss", 0)), rel=1e-4) for h in whole]
    assert not (d / "inside" / "merged.part").exists()


def test_steps_without_a_finite_loss_are_left_out_then_stop_the_run(setting, monkeypatch):
    d, real, calls = setting[0], sft.loss_sum, []

    def broken(at):
        def loss_sum(model, batch):
            loss, n = real(model, batch)
            if model.training:
                calls.append(1)
                if len(calls) in at:
                    return loss * float("nan"), n
            return loss, n
        return loss_sum

    monkeypatch.setattr(sft, "loss_sum", broken({2}))
    history = run(d, "one", "--accumulate", "1")
    assert [h["left_out"] for h in history[1:]] == [1, 0, 0, 0]
    assert history[-1]["valid_loss"] < 0.8 * history[0]["valid_loss"]
    calls.clear()
    monkeypatch.setattr(sft, "loss_sum", broken(set(range(1000))))
    with pytest.raises(SystemExit, match="left out"):
        run(d, "all", "--accumulate", "1", "--epochs", "40")


def test_half_precision_learns_with_a_float32_adapter(setting):
    d = setting[0]
    half = run(d, "half", "--dtype", "bfloat16")
    assert half[-1]["valid_loss"] < 0.8 * half[0]["valid_loss"]
    state = torch.load(d / "half" / "state.pt", weights_only=False)
    assert {v.dtype for v in state["adapter"].values()} == {torch.float32}


def test_a_finished_state_alone_gives_the_results_again(setting):
    d = setting[0]
    whole = run(d, "done")
    (d / "done" / "history.json").unlink()
    shutil.rmtree(d / "done" / "merged")
    run(d, "done")
    assert [h["valid_loss"] for h in json.loads((d / "done" / "history.json").read_text())["history"]] == [h["valid_loss"] for h in whole]
    assert (d / "done" / "merged" / "config.json").exists()


def test_other_settings_are_refused(setting):
    with pytest.raises(SystemExit):
        run(setting[0], "cut", "--seed", "1")


def test_a_run_on_course_to_take_too_long_stops(setting):
    d, *_ = setting
    with pytest.raises(SystemExit, match="STOP"):
        run(d, "slow", "--max-hours", "0.000000001", "--check-at", "1")
    run(d, "quick", "--max-hours", "1000", "--check-at", "1")
