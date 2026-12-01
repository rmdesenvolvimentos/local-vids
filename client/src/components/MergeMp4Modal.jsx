import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  ArrowUp,
  ArrowDown,
  Trash2,
  Combine,
  Download,
  FolderOpen,
  CheckCircle2,
  Loader2,
  AlertCircle
} from 'lucide-react';

export default function MergeMp4Modal({ projectId, onAddAsScenes, onClose }) {
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('idle'); // 'idle' | 'merging' | 'done' | 'error'
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);

  const handleAddFiles = (fileList) => {
    const incoming = Array.from(fileList).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    setFiles((prev) => [...prev, ...incoming]);
    setStatus('idle');
    setResult(null);
  };

  const moveFile = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= files.length) return;
    const copy = [...files];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setFiles(copy);
  };

  const removeFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMerge = async () => {
    if (files.length < 2) return;
    setStatus('merging');
    setErrorMsg('');
    try {
      const formData = new FormData();
      for (const f of files) {
        formData.append('videos', f);
      }
      const res = await fetch(`/api/projects/${projectId}/merge-videos`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao juntar vídeos');
      setResult(data);
      setStatus('done');
    } catch (err) {
      setErrorMsg(err.message);
      setStatus('error');
    }
  };

  const openFolder = async () => {
    await fetch('/api/open-export-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, filename: result?.filename })
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161923] border border-white/10 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Combine className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Juntar Partes MP4 (Sem Perda)</h2>
          </div>
          <button
            disabled={status === 'merging'}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-400">
            Exporte seu projeto do Google Vids em 2 ou 3 partes MP4 e selecione os arquivos abaixo na ordem correta para unir tudo em um único vídeo.
          </p>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept="video/mp4,video/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            disabled={status === 'merging'}
            onClick={() => inputRef.current?.click()}
            className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-white/15 hover:border-emerald-500/50 bg-[#12151e] text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Upload className="w-4 h-4 text-emerald-400" />
            <span>Selecionar arquivos MP4 (Parte 1, Parte 2...)</span>
          </button>

          {files.length > 0 && (
            <div className="max-h-52 overflow-y-auto divide-y divide-white/5 bg-[#10131b] rounded-lg border border-white/10">
              {files.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-emerald-400 w-5">#{idx + 1}</span>
                    <span className="text-slate-200 truncate">{f.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => moveFile(idx, -1)}
                      disabled={idx === 0 || status === 'merging'}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => moveFile(idx, 1)}
                      disabled={idx === files.length - 1 || status === 'merging'}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => removeFile(idx)}
                      disabled={status === 'merging'}
                      className="p-1 text-slate-400 hover:text-rose-400 disabled:opacity-25 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {status === 'error' && (
            <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg p-3">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {status === 'done' && result && (
            <div className="space-y-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>Vídeos unidos com sucesso!</span>
              </div>
              <div className="flex gap-2">
                <a
                  href={result.downloadUrl}
                  download={result.filename}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Baixar MP4 Unido
                </a>
                <button
                  onClick={openFolder}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  Abrir Pasta
                </button>
              </div>
            </div>
          )}

          {status !== 'done' && (
            <div className="space-y-2">
              {onAddAsScenes && files.length > 0 && (
                <button
                  onClick={async () => {
                    setStatus('merging');
                    await onAddAsScenes(files);
                    onClose();
                  }}
                  disabled={status === 'merging'}
                  className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  {status === 'merging' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Importando cenas...</span>
                    </>
                  ) : (
                    <span>Adicionar {files.length} Vídeo(s) como Cenas na Timeline</span>
                  )}
                </button>
              )}

              <button
                onClick={handleMerge}
                disabled={files.length < 2 || status === 'merging'}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                {status === 'merging' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processando...</span>
                  </>
                ) : (
                  <>
                    <Combine className="w-4 h-4" />
                    <span>Ou Juntar {files.length} Vídeos em 1 MP4 Direto</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
