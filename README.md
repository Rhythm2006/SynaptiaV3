# Synaptia

[Open Synaptia](https://synaptia-v3.vercel.app/) in a recent desktop Chrome or Edge browser. The main site includes training and Vision & Memory. The older Next.js and FastAPI project under `SynaptiaV2-main` is a separate prototype.

## Use the deployed version

- **Exercises** works as a guest. Choose a discipline and level, generate a challenge, request clues and check your answer. The default uses local questions. After three completed exercises at one level, three wins raise the difficulty and two skips lower it. Optional online generation falls back to local questions. Open-ended companion chat needs a working Groq key on the server.
- **Camera** opens on arrival. Allow the camera, frame one person and choose **Add person** for an unrecognized face. Enter a name and optionally a relationship. Only save someone with their permission. The browser can save up to five additional face angles during registration and voice setup. Existing profiles still work. During normal use, additional angles are temporary and clear with the card. The scanner aligns a single camera frame and retries tilted faces. A fully turned or obscured face can still interrupt recognition.
- **Set up voice** once per person, including people saved in previous versions. In a quiet room let that person speak alone for six seconds when prompted. Voice setup enables automatic listening for that person. Allow microphone access when prompted. A browser that blocks autoplay may need one tap to enable listening. Start at **Speak now**. The app can capture the voice sample while the models download. A short break in face detection pauses capture and preserves progress for up to eight seconds during setup. Keep one person in view. Multiple people, a confirmed change of identity or a long absence cancels setup.
- **Automatic notes** start when the face and voice match. Ask the enrolled person to speak in English for a few seconds, then pause. Open **Live transcript** to check recent speech. Whisper Tiny English runs locally after speaker verification. The bars show microphone activity. During a brief missed detection, up to 1.8 seconds of audio can wait in memory for the same person to return. A conflicting face, a timeout or stopping the camera discards this pending audio. Voice setup pauses instead of using buffered audio. The app skips very short, quiet or unmatched segments. The card can show two short excerpts, including ordinary stories as well as plans. MiniLM ranks related sentences and reduces repetition. A simpler selection is saved immediately so a model download or failure need not delay saving.
- **Last time** shows the last saved conversation alongside the person's face. Choose **This visit** to see new highlights. A face returning within a minute in the same camera session continues the visit. Stopping and restarting the camera starts a new visit. Speech already captured can finish processing after a person walks away. Wait for **Highlights saved** before closing the tab. Relative dates such as “tomorrow” refer to the date on the card. Older notes without a reliable meeting date are labeled as saved notes.
- **People** pauses capture. Select someone to review, correct or delete up to 30 saved conversations, add a reminder, change a relationship, remove a voice or forget the person. The camera resumes on closing People if it was running before. The microphone button pauses automatic notes. The camera controls stop capture and switch between front and rear cameras.
- **Downloads** are about 10 MB for the camera and roughly 82 MB more for speech on first use. The browser loads the additional 23 MB ranking model only when it has two or more candidate highlights. It reuses the loaded models between matches and caches the speaker model when browser storage permits.
- **Privacy**. Face and voice embeddings, names, relationships, timestamps and highlights are kept unencrypted in this browser profile, separate from Firebase. The transcript panel holds up to six recent matched speech segments and clears when the card closes. The app does not store recordings or a full transcript. Clearing site data erases profiles. Anyone using this browser profile can access them. Avoid shared devices and sensitive information.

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

Visit http://localhost:5002. The build retrieves pinned face-api.js and Transformers.js packages and the WeSpeaker, Whisper Tiny English and MiniLM models, checks file digests, and stages models under `public/assets`. Only the optional cloud features need `GROQ_API_KEY`. Do not expose keys in client files. Run `python -m pytest tests` and `node --test tests/*.test.mjs` for regression checks.

## Deployment

Vercel builds from the repository root using `vercel.json`. Use HTTPS for camera and microphone permissions. Check the root page, `/api/health`, `/static/memory.html`, `/assets/face-api.js`, `/assets/speaker.onnx` `/assets/whisper/config.json` and `/assets/minilm/config.json`. A successful build alone does not verify model delivery.

## Model sources

- [Face-API](https://github.com/vladmandic/face-api) supplies the face detector, landmarks and recognition API. The model weights are reused from the original frontend.
- [WeSpeaker CAM++](https://huggingface.co/Wespeaker/wespeaker-voxceleb-campplus-LM) supplies speaker embeddings using ONNX Runtime Web. The thresholds are conservative heuristics, not a clinical validation.
- [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny English](https://huggingface.co/Xenova/whisper-tiny.en) supply local speech recognition.
- [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) supplies local sentence embeddings for extractive highlights.
- The [previous architecture notes](LEGACY_ARCHITECTURE.md) describe the separate experimental stack, including features such as smart glasses that the deployed browser app does not provide.
