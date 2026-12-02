# Meeting Notes Agents

Upload a meeting recording and a team of AI agents turns it into a transcript, a summary, action items and decisions, while you watch each agent work.

**Built by Muaaz Mulla and Nomaan Ekram Sharif.** Advisor: Dr. Azamat Zhamanov.

Based on the open-source [meeting-notes-agent-app](https://github.com/jiangchenwo/meeting-notes-agent-app) by jiangchenwo (Apache-2.0). This version has a redesigned single-screen dark UI with live agent status, a Gemini option for the AI engine, hosted transcription, and one-service deployment.

## What it does

`Upload audio  →  Transcribe  →  Agents summarize  →  Review  →  Export`

- Drag and drop MP3, WAV or M4A.
- Tabs for Summary, Action items (owner and deadline), Decisions and Transcript.
- Export as Markdown or plain text, or copy.
- Choose the AI engine in the settings button: local **Ollama** or cloud **Gemini**.

## The agents

| Agent | Job | Output |
|---|---|---|
| Transcriber | Speech to timestamped text | Segments + full text |
| Summarizer | Topic-by-topic summary keeping names, numbers, decisions | Markdown |
| ActionItemExtractor | Tasks with owner, deadline, priority | Structured list |
| DecisionLogger | Decisions and their rationale | Structured list |
| Critic | Scores a draft 0-10 and requests a retry; grades, never rewrites | Score + issues |
| Assembler | Combines outputs into the final notes | Notes |

InterviewAgent and LectureAgent also exist for interview and lecture domains (not used in the default flow).

The Critic scores coverage (0-4), accuracy (0-3), specificity (0-2) and structure (0-1). The total is recomputed in code, and a step below the threshold re-runs with the critique as feedback; the best attempt is kept.

## Architecture

| Layer | Choice |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind, Framer Motion |
| Backend | FastAPI, SQLite, Pydantic AI |
| Transcription | Local: MLX-Whisper service (Apple Silicon). Hosted: Gemini audio |
| LLM | Ollama (any OpenAI-compatible local server) or Google Gemini |

In production one Docker image serves the API and the built frontend from the same URL.

## Deploy on Render (one URL for everything)

1. Push this repo to GitHub (already done if you are reading this there).
2. In Render: **New > Blueprint**, select this repo. `render.yaml` creates one Docker web service.
3. When prompted, set `GEMINI_API_KEY` (get one at https://aistudio.google.com/apikey), or leave it empty and paste a key in the app's settings after deploy.
4. Open the service URL. Upload an audio file and watch the agents run.

Environment variables:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Optional. Makes Gemini the default engine so no key has to be typed. A key saved from the UI takes precedence. |
| `ASR_PROVIDER` | `gemini` (set by the image and `render.yaml`) uses Gemini for transcription. `local` uses the Whisper service. |
| `PORT` | Set by Render. |

Notes for hosted use:

- Render free instances sleep when idle and have no disk, so notes and settings are lost on restart. Add a Render disk mounted at `/data` (paid plan) to keep them.
- The engine settings are global to the service. Whoever saves a key sets it for everyone using that URL, and the server never sends the saved key back to the browser. Do not share the URL publicly if the key is yours and you do not want others spending its quota.
- Hosted transcription accepts files up to about 14 MB. Gemini's free tier allows about 15 requests per minute.
- Gemini receives the audio and transcript text.

## Run locally

Requirements: Node 20+, Python 3.12+, [uv](https://docs.astral.sh/uv/), and either Ollama or a Gemini key.

```bash
# 1. Backend (http://localhost:8000)
cd backend && uv sync
uv run uvicorn main:app --reload

# 2. Frontend (http://localhost:5173, proxies /api to :8000)
cd frontend && npm install && npm run dev
```

Transcription, pick one:

- **Local Whisper (Apple Silicon):** `cd asr-service && uv sync && ./start.sh` (serves :9000; set `HF_HUB_OFFLINE=0` on the first run to download the model).
- **Gemini:** start the backend with `ASR_PROVIDER=gemini GEMINI_API_KEY=your-key`.

Then open http://localhost:5173, click the settings button at the bottom left, choose **Local · Ollama** or **Cloud · Gemini**, and press **Save & test**.

Run the whole thing in Docker the same way Render does:

```bash
docker build -t meeting-notes-agents .
docker run -p 8000:8000 -e GEMINI_API_KEY=your-key meeting-notes-agents   # http://localhost:8000
```

## Tests

```bash
cd backend
DATABASE_URL=sqlite:////tmp/mna-test.db uv run pytest -q
```

Point `DATABASE_URL` at a throwaway file, otherwise the tests write into your real app database.

## Known limitations

- No speaker labels unless the local ASR service has a HuggingFace token and pyannote license.
- Local Whisper needs Apple Silicon; use `ASR_PROVIDER=gemini` elsewhere.
- Real-time microphone transcription, semantic search and calendar or Notion integrations are not built.
- Tested with synthetic recordings and the backend unit tests, not yet with real meetings.

## License

Apache-2.0. See [LICENSE](LICENSE).
