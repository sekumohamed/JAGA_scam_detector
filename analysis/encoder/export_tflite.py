"""Convert the exported ONNX encoder to TFLite for the phone speed test (fixed 64 and 128 tokens).

  .venv-litert\\Scripts\\python.exe -I -X utf8 analysis/encoder/export_tflite.py

Runs in its own venv (.venv-litert: TensorFlow + onnx2tf from PyPI) because the official
PyTorch->LiteRT converter (litert-converter) has no Windows build. Writes
build/encoder/<name>/tf_t{64,128}/*.tflite (float32, float16, dynamic-range int8).
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'build' / 'encoder' / 'multilingual-e5-small'


def main():
    for n in (64, 128):
        work = SRC / f'tf_t{n}'
        if work.exists():
            shutil.rmtree(work)
        (SRC / f'model_t{n}.onnx').unlink(missing_ok=True)
        fixed = SRC / f'model_t{n}.onnx'   # onnx2tf mis-handles the dynamic axes, so fix them first
        for name in ('input_ids', 'attention_mask'):
            src = fixed if fixed.exists() and name == 'attention_mask' else SRC / 'model.onnx'
            subprocess.run([sys.executable, '-m', 'onnxruntime.tools.make_dynamic_shape_fixed', '--input_name', name,
                            '--input_shape', f'1,{n}', str(src), str(fixed)], check=True)
        cmd = [sys.executable, '-m', 'onnx2tf', '-i', str(fixed), '-o', str(work), '-odrqt']
        print(' '.join(cmd))
        env = {**os.environ, 'PATH': str(Path(sys.executable).parent) + os.pathsep + os.environ.get('PATH', '')}
        subprocess.run(cmd, check=True, env=env)   # onnx2tf calls the onnxsim program
        for f in work.glob('*.tflite'):
            print(f.name, f.stat().st_size)
    return 0


if __name__ == '__main__':
    sys.exit(main())
