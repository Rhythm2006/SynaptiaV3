#!/usr/bin/env bash
# Build a single same-origin app. Never copy user profiles or runtime data.
set -euo pipefail
mkdir -p public/static public/assets/whisper/onnx
cp templates/{index,login}.html public/
cp static/*.{js,css,html,mjs} static/glen.jpg public/static/
cp -R SynaptiaV2-main/frontend/public/models/face-api public/assets/
cd public/assets
package() {
  local name=$1 digest=$2
  shift 2
  local file
  file=$(npm pack --ignore-scripts --silent "$name")
  echo "$digest  $file" | sha256sum -c -
  tar xzf "$file" --strip-components=2 "$@"
  tar xOf "$file" package/LICENSE > "${name##*/}.LICENSE"
  mv "$file" "$(mktemp)"
}
package face-api.js@0.22.2 db4d2c5d08957cf761b092de2df733ab4c8ad7d4d4e8906b7c6924a6ed0604dd package/dist/face-api.min.js
package @xenova/transformers@2.17.2 3961b6bfe33867548e63955e610101c437179d6eac2aaea4ed81b5e6dc4443e5 package/dist/{transformers.min.js,ort-wasm-simd.wasm,ort-wasm.wasm}
cd whisper
manifest=../../../scripts/whisper.sha256
while read -r hash file; do
  if ! echo "$hash  $file" | sha256sum --check --status 2>/dev/null; then
    curl -fsSL --retry 3 --max-time 180 "https://huggingface.co/Xenova/whisper-tiny.en/resolve/79fb389fc764e7c395bd330e9531d9d32ada7049/$file" -o "$file" &
  fi
done < "$manifest"
wait
sha256sum -c "$manifest"
