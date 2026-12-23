"""Export a shortlisted encoder (+ a 3-class risk head) to ONNX, and an int8 copy (REQ-INT-01 Tier 2).

  python -I -X utf8 analysis/encoder/export_onnx.py [--model intfloat/multilingual-e5-small]

Downloads from Hugging Face (official source) at a PINNED revision into build/encoder/ (not in
Git). The head is UNTRAINED until human-written data exists: this export proves the pipeline
(export, quantise, run on the phone, Python/ONNX agreement), not accuracy.
Outputs: build/encoder/<name>/model.onnx, model.int8.onnx, manifest.json (hashes, sizes, licence).
"""
import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'build' / 'encoder'
SHORTLIST = json.loads((Path(__file__).parent / 'shortlist.json').read_text(encoding='utf-8'))


class RiskModel(torch.nn.Module):
    """Encoder -> mean pooling over real tokens -> linear head to 3 risk classes -> softmax."""

    def __init__(self, encoder, hidden, classes=3):
        super().__init__()
        self.encoder = encoder
        torch.manual_seed(0)
        self.head = torch.nn.Linear(hidden, classes)

    def forward(self, input_ids, attention_mask):
        h = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        m = attention_mask.unsqueeze(-1).to(h.dtype)
        pooled = (h * m).sum(1) / m.sum(1).clamp(min=1.0)
        return torch.softmax(self.head(pooled), dim=-1)


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', default=SHORTLIST['candidates'][0]['id'])
    args = ap.parse_args()
    cand = next(c for c in SHORTLIST['candidates'] if c['id'] == args.model)
    from transformers import AutoModel, AutoTokenizer
    tok = AutoTokenizer.from_pretrained(cand['id'], revision=cand['revision'])
    enc = AutoModel.from_pretrained(cand['id'], revision=cand['revision']).eval()
    model = RiskModel(enc, enc.config.hidden_size).eval()
    out = OUT / cand['id'].split('/')[-1]
    out.mkdir(parents=True, exist_ok=True)
    tok.save_pretrained(out / 'tokenizer')

    sample = tok(['query: Bank Seroja: akaun anda disekat, sahkan sekarang di [LINK]'], padding='max_length',
                 max_length=128, truncation=True, return_tensors='pt')
    onnx_path = out / 'model.onnx'
    torch.onnx.export(model, (sample['input_ids'], sample['attention_mask']), str(onnx_path),
                      input_names=['input_ids', 'attention_mask'], output_names=['probs'],
                      dynamic_axes={'input_ids': {0: 'b', 1: 't'}, 'attention_mask': {0: 'b', 1: 't'}, 'probs': {0: 'b'}},
                      opset_version=17, dynamo=False)
    from onnxruntime.quantization import QuantType, quantize_dynamic
    int8_path = out / 'model.int8.onnx'
    quantize_dynamic(str(onnx_path), str(int8_path), weight_type=QuantType.QInt8)

    import onnxruntime as ort
    with torch.no_grad():
        ref = model(sample['input_ids'], sample['attention_mask']).numpy()
    feeds = {'input_ids': sample['input_ids'].numpy(), 'attention_mask': sample['attention_mask'].numpy()}
    res = {}
    for name, p in (('fp32', onnx_path), ('int8', int8_path)):
        s = ort.InferenceSession(str(p), providers=['CPUExecutionProvider'])
        s.run(None, feeds)
        t0 = time.perf_counter()
        for _ in range(10):
            got = s.run(None, feeds)[0]
        res[name] = {'bytes': p.stat().st_size, 'sha256': sha(p), 'max_abs_diff_vs_torch': float(np.abs(got - ref).max()),
                     'pc_ms_per_message_128_tokens': round((time.perf_counter() - t0) * 100, 1)}
    manifest = {'model': cand['id'], 'revision': cand['revision'], 'licence': cand['licence'], 'head': 'UNTRAINED (seed 0)',
                'max_length': 128, 'inputs': ['input_ids', 'attention_mask'], 'output': 'probs [INSUFFICIENT, ELEVATED, HIGH]',
                'files': res}
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(manifest, indent=2))


if __name__ == '__main__':
    sys.exit(main())
