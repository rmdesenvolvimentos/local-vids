import React, { useState } from 'react';
import { X, Plus, FolderKanban, Trash2, Film } from 'lucide-react';

export default function ProjectModal({
  projects,
  currentProjectId,
  onClose,
  onSelectProject,
  onCreateProject,
  onDeleteProject
}) {
  const [newName, setNewName] = useState('');

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateProject(newName.trim());
    setNewName('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161923] border border-white/10 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">Meus Projetos (Local Vids)</h2>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-4 border-b border-white/10 flex gap-2 bg-[#12151e]">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome do novo projeto (ex: Documentário 432 fotos)..."
            className="flex-1 bg-[#0b0d13] border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Criar
          </button>
        </form>

        <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
          {projects.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">Nenhum projeto salvo ainda.</p>
          ) : (
            projects.map((p) => (
              <div
                key={p.id}
                className={`p-3.5 flex items-center justify-between hover:bg-white/5 transition ${
                  p.id === currentProjectId ? 'bg-indigo-600/10' : ''
                }`}
              >
                <div
                  onClick={() => onSelectProject(p.id)}
                  className="flex items-center gap-3 flex-1 cursor-pointer min-w-0"
                >
                  <div className="w-14 h-9 rounded bg-[#0b0d13] border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                    {p.coverThumb ? (
                      <img
                        src={`/api/media/${p.id}/thumbs/${p.coverThumb}`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-4 h-4 text-slate-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{p.name}</p>
                    <p className="text-xs text-slate-400">
                      {p.sceneCount} imagens • {p.hasNarration ? 'Com narração' : 'Sem narração'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onDeleteProject(p.id)}
                  className="p-2 text-slate-500 hover:text-rose-400 cursor-pointer"
                  title="Excluir projeto"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
