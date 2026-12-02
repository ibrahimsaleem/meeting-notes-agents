import { motion } from 'framer-motion';
import type { NoteBlock, WorkflowStep } from '../api/types';

type State = 'idle' | 'queued' | 'running' | 'done' | 'error';
interface Node { key: string; name: string; role: string; icon: string; state: State; meta?: string }

const ROLE: Record<string, [string, string]> = {
  Transcriber: ['Whisper turns speech into timestamped text', '🎙️'],
  Summarizer: ['Writes the topic-by-topic summary', '🧠'],
  ActionItemExtractor: ['Finds tasks, owners and deadlines', '✅'],
  DecisionLogger: ['Logs decisions and their rationale', '⚖️'],
  InterviewAgent: ['Candidate highlights and flags', '🧑‍💼'],
  LectureAgent: ['Concepts, assignments, quiz questions', '🎓'],
  Critic: ['Scores each draft 0–10, requests retries', '🔍'],
  Assembler: ['Combines everything into your notes', '📦'],
};
const DEFAULT_PLAN = ['Summarizer', 'ActionItemExtractor', 'DecisionLogger'];

export function buildNodes(note: NoteBlock | null, steps: WorkflowStep[], plan: string[] | null): Node[] {
  const st = note?.status ?? 'pending';
  const sec = (ms: number | null) => (ms ? `${(ms / 1000).toFixed(1)}s` : undefined);
  const nodes: Node[] = [];
  const add = (name: string, state: State, meta?: string) =>
    nodes.push({ key: name, name, role: ROLE[name]?.[0] ?? '', icon: ROLE[name]?.[1] ?? '🤖', state, meta });

  add('Transcriber', st === 'transcribing' ? 'running' : st === 'pending' ? 'idle' : st === 'error' && !steps.length ? 'error' : 'done');
  let queuedTaken = false;
  for (const name of plan ?? DEFAULT_PLAN) {
    const s = [...steps].reverse().find((x) => x.step_name === name);
    let state: State = 'idle';
    if (s) state = s.status === 'running' ? 'running' : s.status === 'error' ? 'error' : 'done';
    else if (st === 'summarizing' && !queuedTaken) { state = 'queued'; queuedTaken = true; }
    const retry = s && s.attempt > 1 ? ` · retry ${s.attempt - 1}` : '';
    add(name, state, s ? `${sec(s.duration_ms) ?? ''}${retry}` : undefined);
  }
  const scores = steps.map((s) => s.critique_score).filter((x): x is number => x != null);
  add('Critic', st === 'done' ? 'done' : st === 'summarizing' && nodes.slice(1).every((x) => x.state === 'done') ? 'running' : 'idle',
    scores.length ? `score ${Math.max(...scores)}/10` : st === 'done' ? 'approved' : undefined);
  add('Assembler', st === 'done' ? 'done' : 'idle');
  return nodes;
}

const RING: Record<State, string> = {
  idle: 'border-white/10 text-zinc-500', queued: 'border-amber-400/40 text-amber-300',
  running: 'border-violet-400 text-violet-200 shadow-[0_0_28px_#8b5cf655]', done: 'border-emerald-400/50 text-emerald-300', error: 'border-red-400/60 text-red-300',
};
const LABEL: Record<State, string> = { idle: 'idle', queued: 'queued', running: 'working…', done: 'done', error: 'failed' };

export default function Agents({ nodes }: { nodes: Node[] }) {
  return (
    <div className="flex items-stretch">
      {nodes.map((n, i) => (
        <div key={n.key} className="flex min-w-0 flex-1 items-center">
          <motion.div layout animate={n.state === 'running' ? { scale: [1, 1.03, 1] } : { scale: 1 }} transition={{ repeat: n.state === 'running' ? Infinity : 0, duration: 1.4 }}
            className={`min-w-0 flex-1 rounded-2xl border bg-[#0f1117]/90 p-3 backdrop-blur ${RING[n.state]}`}>
            <div className="flex items-center justify-between">
              <span className="text-xl">{n.icon}</span>
              <span className="mono flex items-center gap-1.5 text-[10px] uppercase tracking-wider">
                {n.state === 'running' && <span className="h-1.5 w-1.5 animate-ping rounded-full bg-violet-400" />}
                {n.state === 'done' && '✓'} {LABEL[n.state]}
              </span>
            </div>
            <div className="mt-2 text-sm font-semibold text-zinc-100">{n.name}</div>
            <div className="mt-0.5 h-10 text-[11px] leading-4 text-zinc-500">{n.role}</div>
            <div className="mono mt-1 h-4 text-[10px] text-zinc-400">{n.meta ?? ''}</div>
          </motion.div>
          {i < nodes.length - 1 && (
            <svg width="16" height="10" className="shrink-0">
              <line x1="0" y1="5" x2="16" y2="5" stroke={nodes[i].state === 'done' ? '#34d399' : nodes[i].state === 'running' ? '#a78bfa' : '#ffffff22'} strokeWidth="2"
                className={nodes[i].state === 'running' || nodes[i + 1].state === 'running' ? 'flow' : ''} />
            </svg>
          )}
        </div>
      ))}
    </div>
  );
}

export function ActivityLog({ steps, note }: { steps: WorkflowStep[]; note: NoteBlock | null }) {
  const lines: string[] = [];
  if (note && note.status !== 'pending') lines.push('Transcriber › speech converted to text');
  for (const s of steps) {
    lines.push(`${s.step_name.replace(":", " reviewing ")} › ${s.status === 'running' ? 'working…' : s.status === 'done' ? `finished in ${((s.duration_ms ?? 0) / 1000).toFixed(1)}s${s.critique_score != null ? ` · critic ${s.critique_score}/10` : ''}` : 'failed'}`);
  }
  if (note?.status === 'done') lines.push('Assembler › notes ready');
  return (
    <div className="mono rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] leading-5 text-zinc-400">
      {lines.length ? lines.map((l, i) => <div key={i}><span className="text-violet-400">$</span> {l}</div>) : <div>Waiting for a recording…</div>}
    </div>
  );
}
