import React, { useState } from 'react';
import { X, Bot, Sparkles, Subtitles, Clock, Copy, Check, Wand2 } from 'lucide-react';
import { formatTime } from '../utils/time';

export default function AssistantModal({
  project,
  totalDuration,
  onClose,
  onAutoSubtitles,
  onDistributeToNarration,
  onApplySmartPreset
}) {
  const [copied, setCopied] = useState(false);

  const scenes = project.scenes || [];
  const captionedCount = scenes.filter((s) => s.caption && s.caption.trim()).length;
  const videoCount = scenes.filter((s) => s.type === 'video').length;
  const imageCount = scenes.filter((s) => !s.type || s.type === 'image').length;

  const summaryText = `Projeto Local Vids: "${project.name}" (ID: ${project.id})
- Cenas: ${scenes.length} (${imageCount} imagens, ${videoCount} vídeos)
- Duração total: ${formatTime(totalDuration)}
- Narração: ${project.audio?.narration ? project.audio.narration.originalName : 'Nenhuma'}
- Música: ${project.audio?.music ? project.audio.music.originalName : 'Nenhuma'}
- Legendas preenchidas: ${captionedCount} de ${scenes.length} cenas
Pasta do projeto: C:\\Users\\SRVRMS\\.gemini\\antigravity\\scratch\\local-vids\\projects\\${project.id}`;

  const copyContext = () => {
    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161923] border border-white/10 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#1a1e2b]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600/25 border border-indigo-500/40 flex items-center justify-center">
              <Bot className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Assistente Local Vids</h2>
              <p className="text-[11px] text-slate-400">Diagnóstico e ações automáticas para o seu projeto</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Diagnostics */}
          <div className="bg-[#11141d] border border-white/10 rounded-xl p-3.5 text-xs space-y-1.5 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Cenas na timeline:</span>
              <span className="font-semibold text-white">{scenes.length} ({imageCount} img, {videoCount} vídeo)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Duração total:</span>
              <span className="font-mono text-indigo-300">{formatTime(totalDuration)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Narração / Música:</span>
              <span className="text-white">
                {project.audio?.narration ? 'Com narração' : 'Sem narração'} • {project.audio?.music ? 'Com música' : 'Sem música'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Cenas com legenda:</span>
              <span className="font-semibold text-emerald-300">{captionedCount} / {scenes.length}</span>
            </div>
          </div>

          {/* 1-Click Smart Actions */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Ações Rápidas com 1 Clique</p>

            <button
              onClick={() => {
                onClose();
                onAutoSubtitles('base');
              }}
              className="w-full p-3 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-left flex items-center gap-3 transition cursor-pointer"
            >
              <Subtitles className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-emerald-200">Gerar Legendas Automáticas (IA Local)</p>
                <p className="text-[11px] text-slate-400">Transcreve a narração ou vídeo e preenche as legendas nas cenas</p>
              </div>
            </button>

            <button
              onClick={() => {
                onApplySmartPreset();
                onClose();
              }}
              className="w-full p-3 rounded-xl bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-left flex items-center gap-3 transition cursor-pointer"
            >
              <Wand2 className="w-5 h-5 text-indigo-400 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-indigo-200">Aplicar Zoom/Movimento Variado + Fade em Tudo</p>
                <p className="text-[11px] text-slate-400">Configura todas as cenas com estilo dinâmico estilo Google Vids</p>
              </div>
            </button>

            {project.audio?.narration && (
              <button
                onClick={() => {
                  onDistributeToNarration();
                  onClose();
                }}
                className="w-full p-3 rounded-xl bg-amber-600/15 hover:bg-amber-600/25 border border-amber-500/30 text-left flex items-center gap-3 transition cursor-pointer"
              >
                <Clock className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-amber-200">Distribuir Cenas pela Duração da Narração</p>
                  <p className="text-[11px] text-slate-400">Ajusta automaticamente o tempo das imagens para acompanhar o áudio</p>
                </div>
              </button>
            )}
          </div>

          {/* Connect with Antigravity Chat */}
          <div className="pt-2 border-t border-white/10 space-y-2">
            <p className="text-[11px] text-slate-400">
              Quer minha ajuda direta aqui no chat (Antigravity)? Copie o resumo do projeto e cole na nossa conversa:
            </p>
            <button
              onClick={copyContext}
              className="w-full py-2 px-3 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-indigo-400" />}
              <span>{copied ? 'Resumo copiado! Cole no chat.' : 'Copiar Resumo do Projeto para o Chat'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
