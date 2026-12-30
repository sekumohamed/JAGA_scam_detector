"""Builds JAGA's on-device voice-note model (REQ-INT-12/16) from OpenAI's own Whisper release.

Sources, all from OpenAI (MIT licence, github.com/openai/whisper):
  * tiny.pt, the multilingual Whisper tiny weights, from the release link listed in the openai/whisper
    code (whisper/__init__.py, _MODELS["tiny"]). The link names the file's SHA-256, which is checked.
  * whisper/assets/multilingual.tiktoken, whisper/tokenizer.py and LICENSE from the openai/whisper
    GitHub repository at a pinned commit. tokenizer.py is read as text (its language list), never run.
Nothing comes from any other model host. Steps, all on this computer:
  1. load the weights as plain tensors (torch.load(weights_only=True): no code in the file is run)
  2. rename them to the Transformers Whisper layout and build its config, tokenizer, generation and
     audio-feature settings from OpenAI's own definitions
  3. export to ONNX (optimum): encoder + one merged decoder with past keys
  4. quantise the weights to 8 bits (onnxruntime), which the browser runs with WebAssembly
  5. write web/voice-model/ and MANIFEST.json (sources, hashes, licence, tools)

Usage (separate tools environment .venv-whisper: torch CPU, transformers, optimum-onnx, onnxruntime, tiktoken):
  .venv-whisper/Scripts/python.exe -I tools/make_whisper.py <folder with the downloaded OpenAI files>
"""
import ast
import base64
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'build' / 'whisper'
OUT = ROOT / 'web' / 'voice-model'
TINY_URL = ('https://openaipublic.azureedge.net/main/whisper/models/'
            '65147644a518d12f04e32d6f3b26facc3f8dd46e5390956a9424a650c0ce22b9/tiny.pt')
REPO_COMMIT = '86098128c0b4f24f0e2aa2994de830614b474227'   # github.com/openai/whisper
REPO_FILES = ['whisper/assets/multilingual.tiktoken', 'whisper/tokenizer.py', 'whisper/__init__.py', 'LICENSE']
PAT = r"""'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+"""


def sha(p: Path) -> str:
    h = hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def languages(tokenizer_py: str) -> list[str]:
    """The LANGUAGES dict of openai/whisper's tokenizer.py, read as data."""
    m = re.search(r'^LANGUAGES = (\{.*?^\})', tokenizer_py, re.S | re.M)
    return list(ast.literal_eval(m.group(1)).keys())


def hf_name(k: str) -> str:
    """OpenAI's weight names → Transformers' WhisperForConditionalGeneration names."""
    for a, b in [('blocks', 'layers'), ('mlp.0', 'fc1'), ('mlp.2', 'fc2'), ('mlp_ln', 'final_layer_norm'),
                 ('.cross_attn_ln', '.encoder_attn_layer_norm'), ('.cross_attn.query', '.encoder_attn.q_proj'),
                 ('.cross_attn.key', '.encoder_attn.k_proj'), ('.cross_attn.value', '.encoder_attn.v_proj'),
                 ('.cross_attn.out', '.encoder_attn.out_proj'), ('.attn_ln', '.self_attn_layer_norm'),
                 ('.attn.query', '.self_attn.q_proj'), ('.attn.key', '.self_attn.k_proj'),
                 ('.attn.value', '.self_attn.v_proj'), ('.attn.out', '.self_attn.out_proj'),
                 ('encoder.ln_post', 'encoder.layer_norm'), ('decoder.ln', 'decoder.layer_norm'),
                 ('encoder.positional_embedding', 'encoder.embed_positions.weight'),
                 ('decoder.positional_embedding', 'decoder.embed_positions.weight'),
                 ('decoder.token_embedding', 'decoder.embed_tokens')]:
        k = k.replace(a, b)
    return 'model.' + k


def alignment_heads(src: Path, d: dict) -> list[list[int]]:
    """_ALIGNMENT_HEADS["tiny"] of openai/whisper's __init__.py, read as data (word timings only)."""
    import gzip
    import numpy as np
    m = re.search(r'^\s*"tiny": (b".*?"),$', (src / '__init__.py').read_text(encoding='utf-8'), re.M)
    mask = np.frombuffer(gzip.decompress(base64.b85decode(ast.literal_eval(m.group(1)))), dtype=bool)
    return [[int(i // d['n_text_head']), int(i % d['n_text_head'])] for i in np.flatnonzero(mask)]


def build_hf(src: Path, hf: Path) -> None:
    import tiktoken
    import torch
    from transformers import (WhisperConfig, WhisperFeatureExtractor, WhisperForConditionalGeneration,
                              WhisperProcessor, WhisperTokenizerFast)
    from transformers.convert_slow_tokenizer import TikTokenConverter
    from transformers.models.whisper.generation_whisper import GenerationConfig

    ckpt = torch.load(src / 'tiny.pt', map_location='cpu', weights_only=True)
    d = ckpt['dims']
    langs = languages((src / 'tokenizer.py').read_text(encoding='utf-8'))[:99]
    specials = ['<|endoftext|>', '<|startoftranscript|>', *[f'<|{l}|>' for l in langs], '<|translate|>',
                '<|transcribe|>', '<|startoflm|>', '<|startofprev|>', '<|nospeech|>', '<|notimestamps|>',
                *[f'<|{i * 0.02:.2f}|>' for i in range(1501)]]
    ranks = {base64.b64decode(t): int(r) for t, r in (l.split() for l in (src / 'multilingual.tiktoken').read_text().splitlines() if l)}
    ids = {t: len(ranks) + i for i, t in enumerate(specials)}
    eot, sot = ids['<|endoftext|>'], ids['<|startoftranscript|>']

    cfg = WhisperConfig(
        vocab_size=d['n_vocab'], num_mel_bins=d['n_mels'], d_model=d['n_audio_state'],
        encoder_layers=d['n_audio_layer'], encoder_attention_heads=d['n_audio_head'], encoder_ffn_dim=4 * d['n_audio_state'],
        decoder_layers=d['n_text_layer'], decoder_attention_heads=d['n_text_head'], decoder_ffn_dim=4 * d['n_text_state'],
        max_source_positions=d['n_audio_ctx'], max_target_positions=d['n_text_ctx'],
        bos_token_id=eot, eos_token_id=eot, pad_token_id=eot, decoder_start_token_id=sot,
        begin_suppress_tokens=[220, eot], suppress_tokens=[], tie_word_embeddings=True)
    model = WhisperForConditionalGeneration(cfg)
    state = {hf_name(k): v for k, v in ckpt['model_state_dict'].items()}
    missing, unexpected = model.load_state_dict(state, strict=False)
    assert not unexpected and set(missing) <= {'proj_out.weight'}, (missing, unexpected)
    model.tie_weights()
    model.eval()

    enc = tiktoken.Encoding(name='multilingual', explicit_n_vocab=len(ranks) + len(specials), pat_str=PAT,
                            mergeable_ranks=ranks, special_tokens=ids)
    # OpenAI's non_speech_tokens (tokenizer.py), reproduced here: suppressed so captions like ♪ or [MUSIC] are not invented
    symbols = list('"#()*+/:;<=>@[\\]^_`{|}~「」『』') + '<< >> <<< >>> -- --- -( -[ (\' (" (( )) ((( ))) [[ ]] {{ }} ♪♪ ♪♪♪'.split()
    misc = set('♩♪♫♬♭♮♯')
    suppress = {enc.encode(' -')[0], enc.encode(" '")[0]}
    for s in symbols + list(misc):
        for toks in [enc.encode(s), enc.encode(' ' + s)]:
            if len(toks) == 1 or s in misc:
                suppress.add(toks[0])

    # and, as OpenAI's decoding.py does, the task and control tokens
    suppress |= {ids[t] for t in ['<|transcribe|>', '<|translate|>', '<|startoftranscript|>', '<|startofprev|>', '<|startoflm|>', '<|nospeech|>']}

    tok_obj = TikTokenConverter(vocab_file=str(src / 'multilingual.tiktoken'), pattern=PAT,
                                additional_special_tokens=specials).converted()
    tok = WhisperTokenizerFast(tokenizer_object=tok_obj, unk_token='<|endoftext|>', bos_token='<|endoftext|>',
                               eos_token='<|endoftext|>', pad_token='<|endoftext|>', additional_special_tokens=specials,
                               model_max_length=1024)
    for text in ['Hello, your parcel is held.', 'Akaun anda telah disekat. Sila bayar RM50.']:
        assert tok.encode(text, add_special_tokens=False) == enc.encode(text), text
    fe = WhisperFeatureExtractor(feature_size=d['n_mels'], sampling_rate=16000, hop_length=160, chunk_length=30, n_fft=400)
    WhisperProcessor(feature_extractor=fe, tokenizer=tok).save_pretrained(hf)

    gen = GenerationConfig(
        decoder_start_token_id=sot, bos_token_id=eot, eos_token_id=eot, pad_token_id=eot, max_length=d['n_text_ctx'],
        begin_suppress_tokens=[220, eot], suppress_tokens=sorted(suppress), is_multilingual=True,
        lang_to_id={f'<|{l}|>': ids[f'<|{l}|>'] for l in langs},
        task_to_id={'translate': ids['<|translate|>'], 'transcribe': ids['<|transcribe|>']},
        no_timestamps_token_id=ids['<|notimestamps|>'], prev_sot_token_id=ids['<|startofprev|>'],
        forced_decoder_ids=[[1, None], [2, ids['<|transcribe|>']]], return_timestamps=False,
        max_initial_timestamp_index=50, alignment_heads=alignment_heads(src, d))
    model.generation_config = gen
    model.save_pretrained(hf)
    gen.save_pretrained(hf)
    # saving moves suppress_tokens into the model config and empties it here; Transformers.js reads it here
    g = json.loads((hf / 'generation_config.json').read_text(encoding='utf-8'))
    g['suppress_tokens'] = sorted(suppress)
    (hf / 'generation_config.json').write_text(json.dumps(g, indent=2) + '\n', encoding='utf-8')


def main(src_dir: str) -> None:
    src = Path(src_dir)
    got = sha(src / 'tiny.pt')
    assert got == TINY_URL.split('/')[-2], f'tiny.pt SHA-256 {got} does not match the release link'
    hf = WORK / 'hf'
    if hf.exists():
        shutil.rmtree(hf)
    build_hf(src, hf)

    from optimum.exporters.onnx import main_export
    onnx_dir = WORK / 'onnx'
    if onnx_dir.exists():
        shutil.rmtree(onnx_dir)
    main_export(str(hf), output=onnx_dir, task='automatic-speech-recognition-with-past', opset=17)

    from onnxruntime.quantization import QuantType, quantize_dynamic
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / 'onnx').mkdir(parents=True)
    for name in ['encoder_model', 'decoder_model_merged']:
        quantize_dynamic(str(onnx_dir / f'{name}.onnx'), str(OUT / 'onnx' / f'{name}_quantized.onnx'), weight_type=QuantType.QUInt8,
                         extra_options={'EnableSubgraph': True})  # the merged decoder keeps its weights in If branches
    for f in ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']:
        data = json.loads((onnx_dir / f if (onnx_dir / f).exists() else hf / f).read_text(encoding='utf-8'))
        (OUT / f).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')  # compact: it ships in the app

    files = {str(p.relative_to(OUT)).replace('\\', '/'): {'sha256': sha(p), 'bytes': p.stat().st_size}
             for p in sorted(OUT.rglob('*')) if p.is_file()}
    manifest = {
        'model': 'Whisper tiny (multilingual), 8-bit quantised ONNX, made on this computer from OpenAI\'s release',
        'publisher': 'OpenAI', 'licence': 'MIT (github.com/openai/whisper/blob/main/LICENSE)',
        'weights': {'url': TINY_URL, 'sha256': got, 'bytes': (src / 'tiny.pt').stat().st_size},
        'repository': {'url': 'https://github.com/openai/whisper', 'commit': REPO_COMMIT,
                       'files': {f: {'sha256': sha(src / Path(f).name)} for f in REPO_FILES}},
        'files': files,
        'tools': {m: __import__(m).__version__ for m in ['torch', 'transformers', 'onnxruntime', 'onnx', 'tiktoken']},
    }
    (OUT / 'MANIFEST.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({k: v for k, v in manifest.items() if k != 'files'}, indent=2))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
