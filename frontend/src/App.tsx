import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getNotes, deleteNote, updateNote } from './api/notes';
import { uploadAudio } from './api/upload';
import { startTranscription, getTranscription } from './api/transcribe';
import { startSummarization, getSummary, getAsrStatus, getLMStudioStatus, getLMConfig } from './api/summarize';
import { getWorkflowRun, getWorkflowSteps } from './api/workflow';
import { apiFetch } from './api/client';
import { getDomains } from './api/domains';
import { exportNote, copyText } from './api/export';
import type { NoteBlock, Summary, Transcription, WorkflowStep } from './api/types';
import Agents, { ActivityLog, buildNodes } from './components/Agents';
import SettingsModal from './components/SettingsModal';

type Tab = 'summary' | 'actions' | 'decisions' | 'transcript';
const TABS: [Tab, string][] = [['summary', 'Summary'], ['actions', 'Action items'], ['decisions', 'Decisions'], ['transcript', 'Transcript']];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function App() {
  const [notes, setNotes] = useState<NoteBlock[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [steps, setSteps] = useState<WorkflowStep[]>([]);
  const [plan, setPlan] = useState<string[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tr, setTr] = useState<Transcription | null>(null);
  const [tab, setTab] = useState<Tab>('summary');
  const [settings, setSettings] = useState(false);
  const [err, setErr] = useState('');
  const [why, setWhy] = useState('');
  const [drag, setDrag] = useState(false);
  const [health, setHealth] = useState({ asr: false, llm: false, model: '' });
  const auto = useRef(new Set<number>());
  const generalId = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const note = notes.find((n) => n.id === sel) ?? null;

  const refresh = useCallback(async () => {
    const list = await getNotes();
    setNotes(list);
    return list;
  }, []);

  const loadHealth = useCallback(async () => {
    const [a, l, c] = await Promise.all([getAsrStatus().catch(() => null), getLMStudioStatus().catch(() => null), getLMConfig().catch(() => null)]);
    setHealth({ asr: !!a?.connected, llm: !!l?.connected, model: c?.model ?? '' });
  }, []);

  useEffect(() => {
    refresh().then((l) => l[0] && setSel((s) => s ?? l[0].id));
    getDomains().then((d) => { generalId.current = d.find((x) => x.name === 'General')?.id ?? null; });
    loadHealth();
  }, [refresh, loadHealth]);

  const busy = note?.status === 'transcribing' || note?.status === 'summarizing';

  // Poll while an agent is working; chain transcribe -> summarize automatically.
  useEffect(() => {
    if (!note) return;
    const id = note.id;
    const load = async () => {
      const [s, r] = await Promise.all([getWorkflowSteps(id).catch(() => ({ steps: [] as WorkflowStep[] })), getWorkflowRun(id).catch(() => ({ run: null }))]);
      setSteps(s.steps); setPlan(r.run?.workflow_plan?.steps.map((x) => x.agent) ?? null);
    };
    load();
    setWhy('');
    if (note.status === 'error') {
      Promise.all([apiFetch<{ error: string | null }>(`/notes/${id}/error`).catch(() => ({ error: null })), getWorkflowRun(id).catch(() => ({ run: null }))])
        .then(([a, b]) => setWhy(a.error || b.run?.error_message || ''));
    }
    if (note.status === 'done') { getSummary(id).then(setSummary).catch(() => setSummary(null)); }
    else setSummary(null);
    if (note.status !== 'pending' && note.status !== 'transcribing') getTranscription(id).then(setTr).catch(() => setTr(null)); else setTr(null);
    if (note.status === 'transcribed' && auto.current.has(id)) {
      auto.current.delete(id);
      startSummarization(id).then(refresh).catch((e) => setErr(String(e.message ?? e)));
    }
    if (!busy) return;
    const t = setInterval(async () => { await load(); await refresh(); }, 1500);
    return () => clearInterval(t);
  }, [note?.id, note?.status, busy, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (n: NoteBlock) => {
    setErr('');
    try {
      if (generalId.current && !n.domain_id) await updateNote(n.id, { domain_id: generalId.current });
      auto.current.add(n.id);
      await startTranscription(n.id, false);
      await refresh();
    } catch (e) { setErr(String((e as Error).message)); }
  };

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    try {
      const n = await uploadAudio(f);
      await refresh(); setSel(n.id); setTab('summary');
      await run(n);
    } catch (e) { setErr(String((e as Error).message)); }
  };

  const nodes = buildNodes(note, steps, plan);
  const mdOf = (t: string | null | undefined) => <div className="prose prose-invert max-w-none prose-headings:text-zinc-100 prose-li:my-0.5"><ReactMarkdown remarkPlugins={[remarkGfm]}>{t || '_Nothing here yet._'}</ReactMarkdown></div>;

  return (
    <div className="bg-grid flex h-screen text-zinc-200">
      {/* sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-white/10 bg-black/30 p-4">
        <div className="mb-1 flex items-center gap-2 text-base font-semibold"><span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-400 text-sm">✦</span>Meeting Agents</div>
        <div className="mb-1 text-[11px] text-zinc-500">A team of local AI agents for your meetings</div>
        <div className="mb-4 text-[11px] text-violet-300/80">Built by Muaaz Mulla &amp; Nomaan Ekram Sharif</div>
        <button onClick={() => file.current?.click()} className="mb-3 rounded-xl bg-violet-500 py-2.5 text-sm font-medium text-white hover:bg-violet-400">+ Upload audio</button>
        <input ref={file} type="file" accept=".mp3,.wav,.m4a,.ogg,.webm" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="flex-1 space-y-1 overflow-y-auto">
          {notes.map((n) => (
            <div key={n.id} onClick={() => { setSel(n.id); setTab('summary'); }}
              className={`group flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm ${sel === n.id ? 'bg-white/10' : 'hover:bg-white/5'}`}>
              <div className="min-w-0"><div className="truncate">{n.display_name}</div>
                <div className="mono text-[10px] text-zinc-500">{n.status === 'done' ? '● ready' : n.status === 'pending' ? '○ new' : n.status === 'error' ? '✗ error' : '◐ working'}</div></div>
              <button onClick={(e) => { e.stopPropagation(); deleteNote(n.id).then(async () => { const l = await refresh(); if (sel === n.id) setSel(l[0]?.id ?? null); }); }} className="hidden text-zinc-500 hover:text-red-400 group-hover:block">✕</button>
            </div>))}
        </div>
        <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3 text-[11px]">
          <div className="flex items-center gap-2"><i className={`h-2 w-2 rounded-full ${health.asr ? 'bg-emerald-400' : 'bg-red-500'}`} />Transcription {health.asr ? 'online' : 'offline'}</div>
          <div className="flex items-center gap-2"><i className={`h-2 w-2 rounded-full ${health.llm ? 'bg-emerald-400' : 'bg-red-500'}`} />AI engine {health.llm ? 'online' : 'offline'}</div>
          <button onClick={() => setSettings(true)} className="mono mt-1 w-full truncate rounded-lg border border-white/10 py-1.5 text-zinc-300 hover:bg-white/5">⚙ {health.model || 'AI engine'}</button>
        </div>
      </aside>

      {/* main */}
      <main className="flex-1 overflow-y-auto p-8" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}>
        {!note ? (
          <div className={`grid h-full place-items-center rounded-3xl border-2 border-dashed ${drag ? 'border-violet-400 bg-violet-500/10' : 'border-white/10'}`}>
            <div className="text-center"><div className="text-5xl">🎙️</div><div className="mt-3 text-xl font-semibold">Drop a meeting recording</div><div className="mt-1 text-sm text-zinc-500">MP3, WAV or M4A — the agents do the rest</div>
              <div className="mt-4 text-xs text-violet-300/80">Built by Muaaz Mulla &amp; Nomaan Ekram Sharif</div>
              <button onClick={() => file.current?.click()} className="mt-5 rounded-xl bg-violet-500 px-5 py-2.5 text-sm font-medium text-white">Choose file</button></div>
          </div>
        ) : (
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex items-end justify-between">
              <div><h1 className="text-2xl font-semibold">{note.display_name}</h1>
                <div className="mono mt-1 text-xs text-zinc-500">{note.audio_duration_ms ? fmt(note.audio_duration_ms / 1000) : ''} · {note.audio_file_name}</div></div>
              <div className="flex gap-2">
                {note.status === 'pending' || note.status === 'error' || note.status === 'transcribed' || note.status === 'done' ? (
                  <button onClick={() => run(note)} className="rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-4 py-2 text-sm font-medium text-white">{note.status === 'done' ? '↻ Run agents again' : '▶ Run agents'}</button>
                ) : <span className="mono animate-pulse rounded-xl border border-violet-400/40 px-4 py-2 text-xs text-violet-300">agents working…</span>}
              </div>
            </div>
            {note.audio_url && <audio controls src={note.audio_url} className="h-9 w-full opacity-80" />}
            {err && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{err}</div>}
            {note.status === 'error' && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">Something failed. Check the AI engine (⚙) and try again.{why && <div className="mono mt-2 break-all text-xs text-red-200/80">{why}</div>}</div>}

            <section><div className="mb-2 text-xs font-medium uppercase tracking-widest text-zinc-500">Agent pipeline</div><Agents nodes={nodes} /></section>
            <ActivityLog steps={steps} note={note} />

            {(note.status === 'done' || tr) && (
              <section className="rounded-2xl border border-white/10 bg-[#0f1117]/80 p-5">
                <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex gap-1">{TABS.map(([k, l]) => (
                    <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-zinc-300'}`}>{l}</button>))}</div>
                  {note.status === 'done' && <div className="flex gap-2 text-xs">
                    <button onClick={() => exportNote(note.id, 'markdown')} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">⬇ Markdown</button>
                    <button onClick={() => exportNote(note.id, 'text')} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">⬇ Text</button>
                    <button onClick={() => copyText(summary?.summary_text ?? '')} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">Copy</button></div>}
                </div>
                <AnimatePresence mode="wait"><motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                  {tab === 'summary' && mdOf(summary?.summary_text)}
                  {tab === 'decisions' && mdOf(summary?.suggestions_text)}
                  {tab === 'actions' && (summary?.action_items?.length ? <div className="space-y-2">{summary.action_items.map((a, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/30 p-3"><span className="text-emerald-400">☐</span>
                      <div className="flex-1 text-sm">{a.task}</div><span className="mono rounded bg-violet-500/20 px-2 py-0.5 text-[11px] text-violet-300">{a.owner || '—'}</span><span className="mono rounded bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400">{a.deadline && a.deadline !== 'null' ? a.deadline : 'no date'}</span></div>))}</div> : <div className="text-sm text-zinc-500">No action items found.</div>)}
                  {tab === 'transcript' && (tr?.segments?.length ? <div className="space-y-1.5">{tr.segments.map((s, i) => (
                    <div key={i} className="flex gap-3 text-sm"><span className="mono w-10 shrink-0 pt-0.5 text-[11px] text-violet-400">{fmt(s.start)}</span><span>{s.text}</span></div>))}</div> : mdOf(tr?.full_text))}
                </motion.div></AnimatePresence>
              </section>)}
          </div>)}
      </main>
      {settings && <SettingsModal onClose={() => { setSettings(false); loadHealth(); }} />}
    </div>
  );
}
