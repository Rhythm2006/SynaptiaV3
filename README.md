# Synaptia

[Open Synaptia](https://synaptia-v3.vercel.app/) in a recent desktop Chrome or Edge browser. The main site includes training and Vision & Memory. The older Next.js and FastAPI project under `SynaptiaV2-main` is a separate prototype.

## Use the deployed version

- **Exercises** works as a guest. Choose a discipline and level, generate a challenge, request clues and check your answer. The default uses local questions. After three completed exercises at one level, three wins raise the difficulty and two skips lower it. Optional online generation falls back to local questions. Open-ended companion chat needs a working Groq key on the server.
- **Vision & Memory** runs on this device. With permission, start the camera, frame one face, enter a distinct name and save. The browser downloads about 8 MB for face recognition. Return with the same browser profile and site address to see the saved card. A possible match can be wrong. Always check the name.
- **Record speech** downloads quantized Whisper Tiny English on first use (around 52 MB including WebAssembly). Wait for recording to start and speak for up to 25 seconds. Stop, review the draft, then save up to three highlights. Record again to append another segment before saving. Typed notes work without a microphone. Extractive summarization selects original sentences prioritizing dates and plans. No speaker verification is performed. Only record with permission, in a quiet setting.
- **Forget person** removes a face descriptor and notes. These records are stored unencrypted in browser local storage, separate from Firebase sign-in. Anyone with access to that browser profile can view them. Clearing site data erases them. Audio stays in memory. Avoid shared devices and sensitive information.

This is a personal memory aid. Recognition, transcription and highlights can be incorrect. Do not rely on it for medical decisions, identity verification or emergencies.

## Run locally

Use Python 3.11–3.12, Node 22+, npm, Bash, curl, tar and sha256sum. From the repository root run

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt pytest
bash scripts/build.sh
python app.py
```

Visit http://localhost:5002. The build retrieves pinned face-api.js and Transformers.js packages and the Xenova conversion of OpenAI Whisper Tiny English, checks file digests, and stages models under `public/assets`. Only the optional cloud features need `GROQ_API_KEY`. Do not expose keys in client files. Run `python -m pytest tests` and `node --test tests/browser-logic.test.mjs` for regression checks.

## Deployment

Vercel builds from the repository root using `vercel.json`. Use HTTPS for camera and microphone permissions. Check the root page, `/api/health`, `/static/memory.html`, `/assets/face-api.min.js` and `/assets/whisper/config.json`. A successful build alone does not verify model delivery.

## Model sources

- [face-api.js](https://github.com/justadudewhohacks/face-api.js) supplies the face detector, landmarks and recognition API. The model weights are reused from the original frontend.
- [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny English](https://huggingface.co/Xenova/whisper-tiny.en) supply local speech recognition.
- The [previous architecture notes](LEGACY_ARCHITECTURE.md) describe the separate experimental stack, including features such as speaker verification and smart glasses that the deployed browser app does not provide.
