"""Hosted transcription via the Gemini API (used when ASR_PROVIDER=gemini).

The local MLX-Whisper service needs Apple Metal, which a Linux web host does not
have. Gemini accepts audio inline, so one API key covers transcription and
summarization. Limit: ~20 MB per request (ponytail: use the Files API for more).
"""
import base64
import json
import os
import time

import httpx

MAX_BYTES = 14 * 1024 * 1024  # base64 inflates ~4/3; Gemini's inline cap is ~20 MB
MIME = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".webm": "audio/webm"}
PROMPT = (
    "Transcribe this audio verbatim. Return JSON with the spoken language and a list of "
    "segments; each segment has start and end times in seconds and its text. "
    "Segments should be one sentence or short phrase each."
)
SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "language": {"type": "STRING"},
        "segments": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "start": {"type": "NUMBER"}, "end": {"type": "NUMBER"}, "text": {"type": "STRING"}},
            "required": ["start", "end", "text"]}},
    },
    "required": ["segments"],
}


def transcribe_via_gemini(audio_bytes: bytes, filename: str, api_key: str, model: str = "gemini-flash-lite-latest") -> dict:
    if not api_key:
        raise ValueError("No Gemini API key set")
    if len(audio_bytes) > MAX_BYTES:
        raise ValueError("Audio too large for hosted transcription (max ~14 MB); use a shorter or compressed file")
    mime = MIME.get(os.path.splitext(filename)[1].lower(), "audio/mpeg")
    body = {
        "contents": [{"parts": [{"inline_data": {"mime_type": mime, "data": base64.b64encode(audio_bytes).decode()}}, {"text": PROMPT}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": SCHEMA, "temperature": 0},
    }
    for attempt, wait in enumerate((5, 15, 30, None)):  # Gemini answers 503/429 under load; retry
        r = httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                       headers={"x-goog-api-key": api_key}, json=body, timeout=600)
        if r.status_code not in (429, 500, 503) or wait is None:
            break
        time.sleep(wait)
    r.raise_for_status()
    data = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    segs = [{"start": float(s["start"]), "end": float(s["end"]), "text": s["text"].strip(), "speaker": None}
            for s in data.get("segments", []) if s.get("text", "").strip()]
    return {"segments": segs, "full_text": " ".join(s["text"] for s in segs), "language": data.get("language"),
            "duration_ms": int(segs[-1]["end"] * 1000) if segs else None, "model_used": model, "diarized": False}
