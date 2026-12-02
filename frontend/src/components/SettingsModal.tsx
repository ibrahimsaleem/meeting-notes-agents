import { useEffect, useState } from 'react';
import { getLMConfig, updateLMConfig, getLMStudioStatus } from '../api/summarize';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai';
const OLLAMA = 'http://localhost:11434/v1';

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const [provider, setProvider] = useState<'ollama' | 'gemini'>('ollama');
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [model, setModel] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    getLMConfig().then((c) => { setProvider(c.base_url.includes('googleapis') ? 'gemini' : 'ollama'); setModel(c.model); setHasKey(!!c.has_api_key); });
    getLMStudioStatus().then((s) => setModels(s.models));
  }, []);

  const save = async () => {
    setMsg('Testing…');
    if (provider === 'gemini') {
      await updateLMConfig({ base_url: GEMINI, model: model.includes('gemini') ? model : 'gemini-flash-lite-latest', output_mode: 'native', ...(key ? { api_key: key } : {}) });
      setHasKey(true); setKey('');
    } else {
      await updateLMConfig({ base_url: OLLAMA, api_key: '', output_mode: 'native' });
    }
    const s = await getLMStudioStatus();
    if (provider === 'ollama' && s.connected) {
      const m = s.models.includes(model) ? model : s.models[0] ?? '';
      await updateLMConfig({ model: m }); setModel(m);
    }
    setModels(s.models);
    setMsg(s.connected ? `✓ Connected (${s.models.length} models)` : '✗ Could not connect — check key / Ollama');
  };
  const card = (id: 'ollama' | 'gemini', title: string, sub: string) => (
    <button onClick={() => { setProvider(id); if (id === 'gemini') setModel('gemini-flash-lite-latest'); else setModel(''); }}
      className={`flex-1 rounded-xl border p-4 text-left ${provider === id ? 'border-violet-400 bg-violet-500/10' : 'border-white/10 hover:border-white/20'}`}>
      <div className="font-semibold">{title}</div><div className="text-xs text-zinc-400">{sub}</div>
    </button>);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f1117] p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-semibold">AI engine</h2>
        <p className="mb-4 text-xs text-zinc-400">Choose which model powers the agents. Switch any time.</p>
        <div className="flex gap-3">{card('ollama', 'Local · Ollama', 'Private, runs on this machine')}{card('gemini', 'Cloud · Gemini', 'Fast, needs an API key')}</div>
        {provider === 'gemini' ? (
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={hasKey ? 'Key saved on server — paste a new one to replace' : 'Gemini API key'}
            className="mt-4 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none focus:border-violet-400" />
        ) : models.length > 0 && (
          <select value={model} onChange={(e) => setModel(e.target.value)} className="mt-4 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm">
            <option value="">Auto (first available)</option>{models.map((m) => <option key={m}>{m}</option>)}
          </select>)}
        <div className="mt-5 flex items-center justify-between">
          <span className="text-xs text-zinc-300">{msg}</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-zinc-400 hover:text-white">Close</button>
            <button onClick={save} className="rounded-lg bg-violet-500 px-4 py-2 text-sm font-medium text-white hover:bg-violet-400">Save & test</button>
          </div>
        </div>
      </div>
    </div>
  );
}
