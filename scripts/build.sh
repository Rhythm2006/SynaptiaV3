#!/usr/bin/env bash
set -euo pipefail
mkdir -p public/assets/minilm/onnx public/static public/assets/whisper/onnx
cp static/memory.html public/index.html
cp templates/index.html public/training.html
cp templates/login.html public/
cp static/*.{js,css,html,mjs} static/glen.jpg public/static/
cp -R SynaptiaV2-main/frontend/public/models/face-api public/assets/
cp scripts/*.LICENSE public/assets/
cd public/assets
package() {
  local name=$1 digest=$2 file temp
  shift 2
  temp=$(mktemp -d)
  file=$(npm pack --pack-destination "$temp" --ignore-scripts --silent "$name")
  echo "$digest  $temp/$file" | sha256sum -c -
  tar xzf "$temp/$file" --strip-components=2 "$@"
  if tar tzf "$temp/$file" | grep -x 'package/LICENSE' >/dev/null; then
    tar xOf "$temp/$file" package/LICENSE > "${name##*/}.LICENSE"
  fi
}
package @vladmandic/face-api@1.7.15 0d77fffeef362ef9c0939cf6c567f3a2e8e177f114fa257a3270cbd2e509b031 package/dist/face-api.js
package @tensorflow/tfjs-backend-wasm@4.22.0 5cd6f5e18657c12fb94f4ec3dcef485c8c1a9ca39f3ef1d261c1cb13c1a231c3 package/dist/tfjs-backend-wasm{,-simd,-threaded-simd}.wasm
package onnxruntime-web@1.14.0 2ec8e5ccc6c0e515362320d105ab85bea5398a5de1eb5ca331260df0420215b2 package/dist/ort.wasm.min.js
package @xenova/transformers@2.17.2 3961b6bfe33867548e63955e610101c437179d6eac2aaea4ed81b5e6dc4443e5 package/dist/{transformers.min.js,ort-wasm-simd.wasm,ort-wasm.wasm}
speaker=1068e4ac3a76bb9c769e6816ef30bf89363f6e966f1d938210cb8ed4038f8e93
if ! echo "$speaker  speaker.onnx" | sha256sum --check --status 2>/dev/null; then
  curl -fsSL --retry 3 --max-time 180 'https://huggingface.co/Wespeaker/wespeaker-voxceleb-campplus-LM/resolve/c5e01c6fcffcce160861e7e79782828320192b5c/voxceleb_CAM%2B%2B_LM.onnx' -o speaker.onnx &
fi
cd minilm
while read -r hash file; do
  if ! echo "$hash  $file" | sha256sum --check --status 2>/dev/null; then
    curl -fsSL --retry 3 --max-time 180 "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9/$file" -o "$file" &
  fi
done < ../../../scripts/minilm.sha256
cd ../whisper
manifest=../../../scripts/whisper.sha256
while read -r hash file; do
  if ! echo "$hash  $file" | sha256sum --check --status 2>/dev/null; then
    curl -fsSL --retry 3 --max-time 180 "https://huggingface.co/Xenova/whisper-tiny.en/resolve/79fb389fc764e7c395bd330e9531d9d32ada7049/$file" -o "$file" &
  fi
done < "$manifest"
wait
sha256sum -c "$manifest"
echo "$speaker  ../speaker.onnx" | sha256sum -c -
(cd ../minilm && sha256sum -c ../../../scripts/minilm.sha256)
