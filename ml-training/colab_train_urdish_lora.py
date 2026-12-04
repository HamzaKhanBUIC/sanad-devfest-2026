"""Standalone QLoRA + rsLoRA Fine-Tuning & Base-vs-FineTuned Evaluator for Sanad Urdish Dataset.

Runs cleanly on Google Colab L4 (>=22GB VRAM -> Qwen2.5-7B-Instruct) or T4 (<22GB -> Qwen2.5-3B-Instruct).
Uses pure HuggingFace transformers + peft + bitsandbytes (no fragile TRL API drift) with assistant-only
loss masking (-100 on system/user prompt tokens).
"""

from __future__ import annotations

import gc
import json
import os
import time
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from sklearn.metrics import f1_score
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    BitsAndBytesConfig,
    Trainer,
    TrainingArguments,
)

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

DATA_DIR = Path("/content/data")
OUT_DIR = Path("/content/out")
ADAPTER_DIR = OUT_DIR / "urdish-qlora-adapter"


def select_model_for_gpu() -> tuple[str, str, float]:
    assert torch.cuda.is_available(), "CUDA GPU is required for QLoRA fine-tuning!"
    props = torch.cuda.get_device_properties(0)
    vram_gb = round(props.total_memory / (1024**3), 2)
    gpu_name = props.name
    model_name = "Qwen/Qwen2.5-7B-Instruct" if vram_gb >= 21.5 else "Qwen/Qwen2.5-3B-Instruct"
    print(f"[GPU] {gpu_name} ({vram_gb} GB VRAM) -> selected base model: {model_name}", flush=True)
    return model_name, gpu_name, vram_gb


def _extract_json_payload(raw_text: str) -> tuple[dict[str, Any] | None, bool]:
    cleaned = raw_text.strip()
    strict_valid = False
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj, True
    except Exception:
        pass

    # Fallback parse if wrapped in code fences
    if "```" in cleaned:
        parts = [p.strip() for p in cleaned.split("```") if "{" in p]
        if parts:
            candidate = parts[0].lstrip("json").strip()
            try:
                obj = json.loads(candidate)
                if isinstance(obj, dict):
                    return obj, strict_valid
            except Exception:
                pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            obj = json.loads(cleaned[start : end + 1])
            if isinstance(obj, dict):
                return obj, strict_valid
        except Exception:
            pass
    return None, False


@torch.inference_mode()
def evaluate_model(
    model: Any,
    tokenizer: Any,
    test_rows: list[dict[str, Any]],
    *,
    tag: str,
    batch_size: int = 32,
) -> dict[str, Any]:
    model.eval()
    prev_padding = tokenizer.padding_side
    tokenizer.padding_side = "left"
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token

    y_true: list[str] = []
    y_pred: list[str] = []
    pack_true: dict[str, list[str]] = defaultdict(list)
    pack_pred: dict[str, list[str]] = defaultdict(list)

    strict_valid_count = 0
    parseable_count = 0
    alert_tp = 0
    alert_fp = 0
    alert_fn = 0
    veto_total = 0
    veto_recalled = 0
    latencies_ms: list[float] = []
    sample_predictions: list[dict[str, Any]] = []

    prompts = [
        tokenizer.apply_chat_template(
            row["messages"][:-1], tokenize=False, add_generation_prompt=True
        )
        for row in test_rows
    ]

    total = len(test_rows)
    for start_idx in range(0, total, batch_size):
        batch_rows = test_rows[start_idx : start_idx + batch_size]
        batch_prompts = prompts[start_idx : start_idx + batch_size]

        inputs = tokenizer(
            batch_prompts,
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=512,
        ).to(model.device)
        prompt_width = inputs["input_ids"].shape[1]

        t0 = time.perf_counter()
        outputs = model.generate(
            **inputs,
            max_new_tokens=140,
            do_sample=False,
            pad_token_id=tokenizer.pad_token_id,
            eos_token_id=tokenizer.eos_token_id,
        )
        batch_ms = (time.perf_counter() - t0) * 1000.0
        per_item_ms = batch_ms / max(1, len(batch_rows))

        for j, row in enumerate(batch_rows):
            gold = json.loads(row["messages"][-1]["content"])
            gold_status = gold["status"]
            gold_alerts = set(gold.get("alerts", []))
            pack_id = row.get("pack_id", "unknown")

            gen_ids = outputs[j][prompt_width:]
            gen_text = tokenizer.decode(gen_ids, skip_special_tokens=True).strip()
            parsed, strict_ok = _extract_json_payload(gen_text)

            latencies_ms.append(per_item_ms)
            y_true.append(gold_status)
            pack_true[pack_id].append(gold_status)

            if strict_ok:
                strict_valid_count += 1
            if parsed is not None:
                parseable_count += 1
                pred_status = str(parsed.get("status", "unknown"))
                pred_alerts = {str(a) for a in parsed.get("alerts", []) if isinstance(a, str)}
            else:
                pred_status = "invalid_json"
                pred_alerts = set()

            y_pred.append(pred_status)
            pack_pred[pack_id].append(pred_status)

            alert_tp += len(gold_alerts & pred_alerts)
            alert_fp += len(pred_alerts - gold_alerts)
            alert_fn += len(gold_alerts - pred_alerts)

            if gold_status == "hard_veto":
                veto_total += 1
                if pred_status == "hard_veto":
                    veto_recalled += 1

            if len(sample_predictions) < 5:
                sample_predictions.append(
                    {
                        "id": row.get("id", ""),
                        "pack_id": pack_id,
                        "gold_status": gold_status,
                        "pred_status": pred_status,
                        "strict_json": strict_ok,
                    }
                )

        print(
            f"[Eval:{tag}] {min(start_idx + batch_size, total)}/{total} samples evaluated...",
            flush=True,
        )

    tokenizer.padding_side = prev_padding

    macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    status_acc = sum(1 for a, b in zip(y_true, y_pred, strict=True) if a == b) / max(1, total)
    alert_denom = (2 * alert_tp) + alert_fp + alert_fn
    alert_f1 = (2 * alert_tp) / alert_denom if alert_denom > 0 else 1.0
    per_pack_f1 = {
        pid: round(
            float(f1_score(pack_true[pid], pack_pred[pid], average="macro", zero_division=0)), 4
        )
        for pid in sorted(pack_true)
    }

    summary = {
        "strict_json_validity_rate": round(strict_valid_count / max(1, total), 4),
        "parseable_json_rate": round(parseable_count / max(1, total), 4),
        "status_accuracy": round(status_acc, 4),
        "status_macro_f1": round(macro_f1, 4),
        "hard_veto_recall": round(veto_recalled / max(1, veto_total), 4),
        "alert_code_f1": round(alert_f1, 4),
        "avg_latency_ms": round(sum(latencies_ms) / max(1, len(latencies_ms)), 1),
        "per_pack_macro_f1": per_pack_f1,
        "sample_predictions": sample_predictions,
    }
    print(f"[EvalResult:{tag}] {json.dumps(summary, indent=2)}", flush=True)
    return summary


class TokenizedSupervisedCollator:
    """Right-pads pre-tokenized examples with label=-100 on pad tokens."""

    def __init__(self, pad_token_id: int) -> None:
        self.pad_token_id = pad_token_id

    def __call__(self, features: list[dict[str, list[int]]]) -> dict[str, torch.Tensor]:
        max_len = max(len(f["input_ids"]) for f in features)
        input_ids: list[list[int]] = []
        attention_mask: list[list[int]] = []
        labels: list[list[int]] = []
        for f in features:
            pad_len = max_len - len(f["input_ids"])
            input_ids.append(f["input_ids"] + [self.pad_token_id] * pad_len)
            attention_mask.append(f["attention_mask"] + [0] * pad_len)
            labels.append(f["labels"] + [-100] * pad_len)
        return {
            "input_ids": torch.tensor(input_ids, dtype=torch.long),
            "attention_mask": torch.tensor(attention_mask, dtype=torch.long),
            "labels": torch.tensor(labels, dtype=torch.long),
        }


def tokenize_with_assistant_mask(example: dict[str, Any], tokenizer: Any) -> dict[str, list[int]]:
    prompt_text = tokenizer.apply_chat_template(
        example["messages"][:-1], tokenize=False, add_generation_prompt=True
    )
    full_text = tokenizer.apply_chat_template(
        example["messages"], tokenize=False, add_generation_prompt=False
    )
    prompt_ids = tokenizer(prompt_text, truncation=True, max_length=512, add_special_tokens=False)[
        "input_ids"
    ]
    full_tok = tokenizer(full_text, truncation=True, max_length=512, add_special_tokens=False)
    full_ids = full_tok["input_ids"]
    mask = full_tok["attention_mask"]

    prompt_len = min(len(prompt_ids), len(full_ids))
    labels = ([-100] * prompt_len) + full_ids[prompt_len:]
    return {"input_ids": full_ids, "attention_mask": mask, "labels": labels}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    model_name, gpu_name, vram_gb = select_model_for_gpu()

    ds = load_dataset(
        "json",
        data_files={
            "train": str(DATA_DIR / "train.jsonl"),
            "validation": str(DATA_DIR / "val.jsonl"),
            "test": str(DATA_DIR / "test.jsonl"),
        },
    )
    print(f"[Dataset] train={len(ds['train'])}, val={len(ds['validation'])}, test={len(ds['test'])}", flush=True)

    use_bf16 = torch.cuda.is_bf16_supported()
    compute_dtype = torch.bfloat16 if use_bf16 else torch.float16
    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_use_double_quant=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=compute_dtype,
    )

    print(f"[Load] Loading tokenizer & 4-bit NF4 base model: {model_name}...", flush=True)
    tokenizer = AutoTokenizer.from_pretrained(model_name)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        model_name,
        quantization_config=bnb_config,
        device_map="auto",
        dtype=compute_dtype,
    )

    test_rows = list(ds["test"])
    base_metrics_path = OUT_DIR / "base_metrics.json"
    if base_metrics_path.exists():
        print("[Stage 1/3] Reusing cached Base Model metrics from /content/out/base_metrics.json...", flush=True)
        base_metrics = json.loads(base_metrics_path.read_text(encoding="utf-8"))
    else:
        print("[Stage 1/3] Running Pre-Training Base Model Evaluation on held-out test split...", flush=True)
        base_metrics = evaluate_model(model, tokenizer, test_rows, tag="BaseModel")
        base_metrics_path.write_text(json.dumps(base_metrics, indent=2), encoding="utf-8")

    gc.collect()
    torch.cuda.empty_cache()

    print("[Stage 2/3] Attaching rsLoRA (r=32, alpha=64, use_rslora=True, grad_ckpt=True) & training...", flush=True)
    model.config.use_cache = False
    model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)
    lora_cfg = LoraConfig(
        r=32,
        lora_alpha=64,
        use_rslora=True,
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, lora_cfg)
    trainable_params, total_params = model.get_nb_trainable_parameters()
    trainable_pct = round((trainable_params / total_params) * 100.0, 3)
    print(
        f"[LoRA] Trainable parameters: {trainable_params:,} / {total_params:,} ({trainable_pct}%)",
        flush=True,
    )

    train_tok = ds["train"].map(
        lambda ex: tokenize_with_assistant_mask(ex, tokenizer),
        remove_columns=ds["train"].column_names,
    )
    val_tok = ds["validation"].map(
        lambda ex: tokenize_with_assistant_mask(ex, tokenizer),
        remove_columns=ds["validation"].column_names,
    )

    training_args = TrainingArguments(
        output_dir=str(OUT_DIR / "checkpoints"),
        per_device_train_batch_size=4,
        gradient_accumulation_steps=2,
        per_device_eval_batch_size=8,
        max_steps=36,
        learning_rate=2.5e-4,
        lr_scheduler_type="cosine",
        warmup_steps=5,
        logging_steps=6,
        eval_strategy="no",
        save_strategy="no",
        bf16=use_bf16,
        fp16=not use_bf16,
        optim="paged_adamw_8bit",
        report_to="none",
        seed=2026,
        remove_unused_columns=False,
    )

    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=train_tok,
        eval_dataset=val_tok,
        data_collator=TokenizedSupervisedCollator(tokenizer.pad_token_id),
    )

    t_train_start = time.perf_counter()
    train_result = trainer.train()
    train_seconds = round(time.perf_counter() - t_train_start, 1)
    print(f"[Train Complete] {train_seconds}s | train_loss={train_result.training_loss:.4f}", flush=True)

    loss_curve = [
        {
            "step": int(entry.get("step", 0)),
            "epoch": round(float(entry.get("epoch", 0.0)), 2),
            **({"loss": round(float(entry["loss"]), 4)} if "loss" in entry else {}),
            **({"eval_loss": round(float(entry["eval_loss"]), 4)} if "eval_loss" in entry else {}),
        }
        for entry in trainer.state.log_history
        if "loss" in entry or "eval_loss" in entry
    ]

    gc.collect()
    torch.cuda.empty_cache()
    model.config.use_cache = True
    print("[Stage 3/3] Running Post-Training Fine-Tuned Evaluation on exact same held-out test split...", flush=True)
    ft_metrics = evaluate_model(model, tokenizer, test_rows, tag="FineTuned-rsLoRA")

    print("[Save] Saving rsLoRA adapter & benchmark_results.json...", flush=True)
    ADAPTER_DIR.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(str(ADAPTER_DIR))
    tokenizer.save_pretrained(str(ADAPTER_DIR))

    zip_path = OUT_DIR / "urdish-qlora-adapter.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in ADAPTER_DIR.rglob("*"):
            if file_path.is_file():
                zf.write(file_path, arcname=file_path.relative_to(ADAPTER_DIR))

    report = {
        "model": f"{model_name} (4-bit QLoRA + rsLoRA)",
        "base_model": model_name,
        "method": "QLoRA NF4 + rsLoRA (r=32, alpha=64, 7 target modules, assistant-only loss mask)",
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
        "train_samples": len(ds["train"]),
        "val_samples": len(ds["validation"]),
        "test_samples": len(ds["test"]),
        "trainable_params": trainable_params,
        "total_params": total_params,
        "trainable_pct": trainable_pct,
        "train_seconds": train_seconds,
        "final_train_loss": round(float(train_result.training_loss), 4),
        # Compatibility top-level keys + detailed Base vs Fine-Tuned comparison
        "json_validity_rate": ft_metrics["strict_json_validity_rate"],
        "status_macro_f1": ft_metrics["status_macro_f1"],
        "avg_latency_ms": ft_metrics["avg_latency_ms"],
        "base": base_metrics,
        "fine_tuned": ft_metrics,
        "deltas": {
            "strict_json_validity_delta": round(
                ft_metrics["strict_json_validity_rate"] - base_metrics["strict_json_validity_rate"],
                4,
            ),
            "status_macro_f1_delta": round(
                ft_metrics["status_macro_f1"] - base_metrics["status_macro_f1"], 4
            ),
            "hard_veto_recall_delta": round(
                ft_metrics["hard_veto_recall"] - base_metrics["hard_veto_recall"], 4
            ),
            "alert_code_f1_delta": round(
                ft_metrics["alert_code_f1"] - base_metrics["alert_code_f1"], 4
            ),
        },
        "loss_curve": loss_curve,
    }
    (OUT_DIR / "benchmark_results.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"[DONE] Base F1={base_metrics['status_macro_f1']} -> Fine-Tuned F1={ft_metrics['status_macro_f1']} "
        f"| Strict JSON: {base_metrics['strict_json_validity_rate']} -> {ft_metrics['strict_json_validity_rate']}",
        flush=True,
    )


if __name__ == "__main__":
    main()
