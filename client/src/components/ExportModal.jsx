import React, { useState, useEffect } from 'react';
import { X, Download, FolderOpen, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export default function ExportModal({ project, onUpdateSettings, onClose }) {
  const [resolution, setResolution] = useState(project.settings?.resolution || '1920x1080');
  const [fps, setFps] = useState(project.settings?.fps || 30);
  const [jobId, setJobId] = useState(null);
  const [jobState, setJobState] = useState(null);

  useEffect(() => {
    if (!jobId) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/render/${jobId}`);
        const data = await res.json();
        setJobState(data);
        if (data.status === 'done' || data.status === 'error') {
          clearInterval(timer);
        }
      } catch {
        // ignore transient poll errors
      }
    }, 800);
    return () => clearInterval(timer);
  }, [jobId]);

  const startExport = async () => {
    await onUpdateSettings({ resolution, fps });
    const res = await fetch(`/api/projects/${project.id}/render`, { method: 'POST' });
    const data = await res.json();
    setJobId(data.jobId);
    setJobState({ status: 'running', percent: 0, message: 'Iniciando renderização...' });
  };

  const openFolder = async () => {
    await fetch('/api/open-export-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: project.id, filename: jobState?.filename })
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161923] border border-white/10 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Exportar Vídeo (MP4 Local)</h2>
          <button
            disabled={jobState?.status === 'running'}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!jobId ? (
            <>
              <div>
                <label className="text-xs text-slate-400 block mb-1.5">Resolução</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full bg-[#0f1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                >
                  <option value="1920x1080">Full HD (1920x1080)</option>
                  <option value="1280x720">HD (1280x720 - Mais rápido)</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1.5">FPS (Quadros por segundo)</label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full bg-[#0f1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                >
                  <option value={30}>30 FPS (Recomendado)</option>
                  <option value={60}>60 FPS</option>
                </select>
              </div>

              <div className="bg-[#1b1f2b] p-3 rounded-lg text-xs text-slate-300 border border-white/5">
                Serão renderizadas <strong>{project.scenes?.length || 0} cenas</strong> com movimento Ken Burns, transições, narração e música direto no seu PC via FFmpeg.
              </div>

              <button
                onClick={startExport}
                disabled={!project.scenes?.length}
                className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-semibold text-white cursor-pointer"
              >
                Iniciar Exportação MP4
              </button>
            </>
          ) : (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3">
                {jobState?.status === 'running' && <Loader2 className="w-6 h-6 text-indigo-400 animate-spin shrink-0" />}
                {jobState?.status === 'done' && <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />}
                {jobState?.status === 'error' && <AlertCircle className="w-6 h-6 text-rose-400 shrink-0" />}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {jobState?.status === 'done'
                      ? 'Vídeo pronto!'
                      : jobState?.status === 'error'
                        ? 'Falha na exportação'
                        : 'Renderizando vídeo...'}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{jobState?.message}</p>
                </div>
              </div>

              <div className="w-full h-2.5 bg-[#0b0d13] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    jobState?.status === 'error'
                      ? 'bg-rose-500'
                      : jobState?.status === 'done'
                        ? 'bg-emerald-500'
                        : 'bg-indigo-500'
                  }`}
                  style={{ width: `${jobState?.percent || 0}%` }}
                />
              </div>

              {jobState?.status === 'done' && (
                <div className="flex gap-2 pt-2">
                  <a
                    href={`/api/media/${project.id}/exports/${jobState.filename}`}
                    download={jobState.filename}
                    className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    Baixar MP4
                  </a>
                  <button
                    onClick={openFolder}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Abrir Pasta
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
