# Synaptia

[Open Synaptia](https://synaptia-v3.vercel.app/) in a recent desktop Chrome or Edge browser. The main site includes training and Vision & Memory. The older Next.js and FastAPI project under `SynaptiaV2-main` is a separate prototype.

## Use the deployed version

- **Exercises** works as a guest. Choose a discipline and level, generate a challenge, request clues and check your answer. The default uses local questions. After three completed exercises at one level, three wins raise the difficulty and two skips lower it. Optional online generation falls back to local questions. Open-ended companion chat needs a working Groq key on the server.
- **Camera** opens on arrival. Allow the camera, frame one person and choose **Add person** for an unrecognized face. Enter a name and optionally a relationship. Only save someone with their permission.
- **Set up voice** once per person, including people saved in previous versions. In a quiet room let that person speak alone for six seconds when prompted. Voice setup enables automatic listening for that person. Allow microphone access when prompted. A browser that blocks autoplay may need one tap to enable listening. Start at **Speak now**. The app can capture the voice sample while the models download. A short break in face detection pauses capture and preserves progress for up to eight seconds during setup. Keep one person in view. Multiple people, a confirmed change of identity or a long absence cancels setup.
- **Automatic notes** appear after a stable face match and a speaker check. The browser downloads about 10 MB for the camera and roughly 82 MB more for speech on first use. The page reuses the loaded models between matches and caches the speaker model for future visits when browser storage permits. English speech is divided at pauses or after ten seconds. The app skips brief, low-volume and uncertain segments. Whisper Tiny transcribes accepted speech locally. Rules select short reminders such as plans and personal details. Two cues fit on the card. Chatter, repeats and many other statements are deliberately ignored.
- **Controls** toggle automatic notes, pause the camera and switch between front and rear cameras. Leaving the camera view stops recording. **People** pauses capture while you edit reminders or relationships, remove a voice, or forget someone. Correct mistakes here. The camera resumes when you close People if it was running before.
- **Privacy**. Face and voice embeddings, names, relationships and reminders are kept unencrypted in this browser profile, separate from Firebase. No recordings or full transcripts are persisted by the app. Clearing site data erases profiles. Anyone using this browser profile can access them. Avoid shared devices and sensitive information.

Overlapping speech, similar voices, noisy rooms, impersonation or a false face match can still cause mistakes. This personal memory aid is not suitable for medical decisions, identity verification or emergencies.

## Run locally

Use Python 3.11–3.12, Node 22+, npm, Bash, curl, tar and sha256sum. From the repository root run

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt pytest
bash scripts/build.sh
python app.py
```

Visit http://localhost:5002. The build retrieves pinned face-api.js and Transformers.js packages and the Xenova conversion of OpenAI Whisper Tiny English, checks file digests, and stages models under `public/assets`. Only the optional cloud features need `GROQ_API_KEY`. Do not expose keys in client files. Run `python -m pytest tests` and `node --test tests/*.test.mjs` for regression checks.

## Deployment

Vercel builds from the repository root using `vercel.json`. Use HTTPS for camera and microphone permissions. Check the root page, `/api/health`, `/static/memory.html`, `/assets/face-api.js`, `/assets/speaker.onnx` and `/assets/whisper/config.json`. A successful build alone does not verify model delivery.

## Model sources

- [Face-API](https://github.com/vladmandic/face-api) supplies the face detector, landmarks and recognition API. The model weights are reused from the original frontend.
- [WeSpeaker CAM++](https://huggingface.co/Wespeaker/wespeaker-voxceleb-campplus-LM) supplies speaker embeddings using ONNX Runtime Web. The thresholds are conservative heuristics, not a clinical validation.
- [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny English](https://huggingface.co/Xenova/whisper-tiny.en) supply local speech recognition.
- The [previous architecture notes](LEGACY_ARCHITECTURE.md) describe the separate experimental stack, including features such as smart glasses that the deployed browser app does not provide.
