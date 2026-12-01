import React, { useState, useRef } from 'react';
import {
  Move,
  Sparkles,
  Type,
  PlusSquare,
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Shuffle,
  Square,
  CopyPlus,
  ClipboardCopy,
  ClipboardPaste,
  Trash2,
  FileText,
  Wand2,
  Loader2
} from 'lucide-react';

const MOTIONS = [
  { id: 'zoom_in', label: 'Zoom In', icon: ZoomIn },
  { id: 'zoom_out', label: 'Zoom Out', icon: ZoomOut },
  { id: 'pan_left', label: 'Mover Esq.', icon: ArrowLeft },
  { id: 'pan_right', label: 'Mover Dir.', icon: ArrowRight },
  { id: 'pan_up', label: 'Mover Cima', icon: ArrowUp },
  { id: 'random', label: 'Aleatório', icon: Shuffle },
  { id: 'static', label: 'Estático', icon: Square }
];

const TRANSITIONS = [
  { id: 'fade', label: 'Fade / Dissolve' },
  { id: 'slide_left', label: 'Deslizar Esq.' },
  { id: 'slide_right', label: 'Deslizar Dir.' },
  { id: 'wipe_left', label: 'Wipe' },
  { id: 'none', label: 'Corte Seco' }
];

export default function SceneInspector({
  selectedScene,
  activeTab,
  copiedStyle,
  isGeneratingSubs,
  onChangeTab,
  onAddTitleScene,
  onUpdateScene,
  onDeleteScene,
  onDuplicateScene,
  onCopyStyle,
  onPasteStyle,
  onImportSrt,
  onAutoSubtitles,
  onApplyCaptionStyleAll
}) {
  const srtInputRef = useRef(null);
  const [whisperModel, setWhisperModel] = useState('base');

  return (
    <aside className="w-80 shrink-0 bg-[#141720] border-l border-white/10 flex flex-col overflow-hidden">
      {/* Quick Create Scene Header */}
      <div className="p-3 border-b border-white/10 bg-[#181c28] flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Editor da Cena
        </span>
        <button
          onClick={onAddTitleScene}
          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
          title="Criar uma nova cena de título/texto"
        >
          <PlusSquare className="w-3.5 h-3.5" />
          <span>+ Nova Cena</span>
        </button>
      </div>

      {/* Tabs (Google Vids style) */}
      <div className="grid grid-cols-3 border-b border-white/10 bg-[#12151e] text-[11px] font-semibold">
        <button
          onClick={() => onChangeTab('motion')}
          className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition cursor-pointer ${
            activeTab === 'motion'
              ? 'border-indigo-500 text-indigo-300 bg-indigo-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Move className="w-3.5 h-3.5" />
          <span>Zoom/Mov.</span>
        </button>
        <button
          onClick={() => onChangeTab('transition')}
          className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition cursor-pointer ${
            activeTab === 'transition'
              ? 'border-amber-500 text-amber-300 bg-amber-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Transição</span>
        </button>
        <button
          onClick={() => onChangeTab('caption')}
          className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition cursor-pointer ${
            activeTab === 'caption'
              ? 'border-emerald-500 text-emerald-300 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          <span>Legendas</span>
        </button>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!selectedScene ? (
          <div className="text-center py-10 px-4 text-xs text-slate-500 space-y-2">
            <p className="text-slate-300 font-medium">Nenhuma cena selecionada</p>
            <p>Clique em uma cena na timeline abaixo ou clique em <strong>+ Nova Cena</strong> acima.</p>
          </div>
        ) : (
          <>
            {/* Selected scene quick actions */}
            <div className="bg-[#1b1f2b] p-2.5 rounded-lg border border-white/5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-indigo-300">Cena #{selectedScene.index + 1}</span>
                <span className="text-slate-400 truncate max-w-[140px]">
                  {selectedScene.type === 'title' ? 'Cena de Título' : selectedScene.originalName}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  onClick={() => onDuplicateScene(selectedScene.id)}
                  title="Duplicar cena (Ctrl+D)"
                  className="py-1.5 rounded bg-[#12151e] hover:bg-indigo-600/30 text-[10px] font-medium text-indigo-300 flex flex-col items-center gap-0.5 cursor-pointer"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Duplicar</span>
                </button>
                <button
                  onClick={() => onCopyStyle(selectedScene.id)}
                  title="Copiar estilo"
                  className="py-1.5 rounded bg-[#12151e] hover:bg-amber-600/30 text-[10px] font-medium text-amber-300 flex flex-col items-center gap-0.5 cursor-pointer"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  <span>Copiar</span>
                </button>
                <button
                  onClick={() => onPasteStyle(selectedScene.id)}
                  disabled={!copiedStyle}
                  title="Colar estilo"
                  className="py-1.5 rounded bg-[#12151e] hover:bg-emerald-600/30 disabled:opacity-30 text-[10px] font-medium text-emerald-300 flex flex-col items-center gap-0.5 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Colar</span>
                </button>
                <button
                  onClick={() => onDeleteScene(selectedScene.id)}
                  title="Excluir cena"
                  className="py-1.5 rounded bg-[#12151e] hover:bg-rose-600/30 text-[10px] font-medium text-rose-400 flex flex-col items-center gap-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir</span>
                </button>
              </div>
            </div>

            {/* Tab 1: Motion & Zoom */}
            {activeTab === 'motion' && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">
                    Duração desta cena (segundos)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.4"
                    max="120"
                    value={Number(selectedScene.duration.toFixed(1))}
                    onChange={(e) =>
                      onUpdateScene(selectedScene.id, {
                        duration: Math.max(0.4, parseFloat(e.target.value) || 1)
                      })
                    }
                    className="w-full bg-[#0f1117] border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                {selectedScene.type === 'video' && (
                  <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-emerald-300 flex justify-between mb-1">
                        <span>Volume do Vídeo</span>
                        <span className="font-mono">{Math.round((selectedScene.volume ?? 1) * 100)}%</span>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="1.5"
                        step="0.05"
                        value={selectedScene.volume ?? 1}
                        onChange={(e) =>
                          onUpdateScene(selectedScene.id, { volume: parseFloat(e.target.value) })
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Início do Corte (segundos)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={Number((selectedScene.trimStart || 0).toFixed(2))}
                        onChange={(e) =>
                          onUpdateScene(selectedScene.id, { trimStart: Math.max(0, parseFloat(e.target.value) || 0) })
                        }
                        className="w-full bg-[#0f1117] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                )}

                {(!selectedScene.type || selectedScene.type === 'image') && (
                  <div>
                    <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">
                      Movimento & Zoom (Ken Burns)
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {MOTIONS.map((m) => {
                        const Icon = m.icon;
                        const active = selectedScene.motion === m.id;
                        return (
                          <button
                            key={m.id}
                            onClick={() => onUpdateScene(selectedScene.id, { motion: m.id })}
                            className={`p-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                              active
                                ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                                : 'bg-[#1b1f2b] border-white/5 text-slate-300 hover:border-white/20'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedScene.type === 'title' && (
                  <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2.5">
                    <label className="text-[11px] font-semibold text-slate-300 block">
                      Cor de Fundo da Tela
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {['#000000', '#ffffff', '#111827', '#1e3a8a', '#064e3b', '#7f1d1d', '#4c1d95'].map((c) => (
                        <button
                          key={c}
                          onClick={() => onUpdateScene(selectedScene.id, { bgColor: c })}
                          style={{ backgroundColor: c }}
                          className={`w-6 h-6 rounded-full border cursor-pointer transition hover:scale-110 ${
                            (selectedScene.bgColor || '#111827') === c ? 'border-indigo-400 ring-2 ring-indigo-400/50' : 'border-white/25'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="color"
                        value={selectedScene.bgColor || '#111827'}
                        onChange={(e) => onUpdateScene(selectedScene.id, { bgColor: e.target.value })}
                        className="w-9 h-8 rounded bg-transparent border border-white/10 cursor-pointer"
                      />
                      <span className="text-xs font-mono text-slate-400">
                        {selectedScene.bgColor || '#111827'}
                      </span>
                    </div>
                    <button
                      onClick={() => onChangeTab('caption')}
                      className="w-full py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-semibold text-emerald-300 cursor-pointer"
                    >
                      Escrever Título / Texto nesta Tela
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Transitions */}
            {activeTab === 'transition' && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">
                    Transição para a próxima cena
                  </label>
                  <div className="space-y-1.5">
                    {TRANSITIONS.map((t) => {
                      const active = (selectedScene.transition || 'fade') === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => onUpdateScene(selectedScene.id, { transition: t.id })}
                          className={`w-full px-3 py-2 rounded-lg border text-xs font-medium text-left flex items-center justify-between transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                              : 'bg-[#1b1f2b] border-white/5 text-slate-300 hover:border-white/20'
                          }`}
                        >
                          <span>{t.label}</span>
                          {active && <Sparkles className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-400 flex justify-between mb-1">
                    <span>Duração da Transição</span>
                    <span className="font-mono text-amber-300">
                      {(selectedScene.transitionDuration ?? 0.5).toFixed(1)}s
                    </span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    value={selectedScene.transitionDuration ?? 0.5}
                    onChange={(e) =>
                      onUpdateScene(selectedScene.id, {
                        transitionDuration: parseFloat(e.target.value)
                      })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>
            )}

            {/* Tab 3: Captions / Subtitles */}
            {activeTab === 'caption' && (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-semibold text-slate-400">
                      Texto / Legenda nesta cena
                    </label>
                    {selectedScene.captionCues?.length > 0 && (
                      <button
                        onClick={() => onUpdateScene(selectedScene.id, { caption: '', captionCues: [], captionWords: [] })}
                        className="text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        Limpar ({selectedScene.captionCues.length} falas)
                      </button>
                    )}
                  </div>
                  {selectedScene.captionCues?.length > 2 ? (
                    <div className="w-full bg-[#0f1117] border border-emerald-500/30 rounded-lg px-3 py-2 text-[11px] text-emerald-300">
                      ✓ {selectedScene.captionCues.length} legendas sincronizadas por tempo nesta cena (aparecem 1 a 2 linhas por vez no vídeo).
                    </div>
                  ) : (
                    <textarea
                      rows={3}
                      value={selectedScene.caption || ''}
                      onChange={(e) => onUpdateScene(selectedScene.id, { caption: e.target.value, captionCues: [] })}
                      placeholder="Digite a legenda ou título que aparece nesta cena..."
                      className="w-full bg-[#0f1117] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                    />
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Posição</label>
                    <select
                      value={selectedScene.captionPosition || 'bottom'}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, { captionPosition: e.target.value })
                      }
                      className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                    >
                      <option value="bottom">Embaixo (Legenda)</option>
                      <option value="center">Centro (Título)</option>
                      <option value="top">Topo</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Tamanho</label>
                    <select
                      value={selectedScene.captionSize || 'md'}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, { captionSize: e.target.value })
                      }
                      className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                    >
                      <option value="sm">Pequeno</option>
                      <option value="md">Médio</option>
                      <option value="lg">Grande</option>
                    </select>
                  </div>
                </div>

                {/* Quick Style Presets (Google Vids / CapCut style) */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-400 block">
                    Estilos Prontos
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      {
                        label: 'Clássica',
                        patch: { captionFont: 'Arial', captionColor: '#ffffff', captionBgEnabled: true, captionBgColor: '#000000', wordHighlight: false }
                      },
                      {
                        label: 'Karaokê (Palavra)',
                        patch: { captionFont: 'Arial', captionColor: '#ffffff', captionBgEnabled: true, captionBgColor: '#000000', wordHighlight: true, highlightColor: '#facc15' }
                      },
                      {
                        label: 'Impacto (Sem fundo)',
                        patch: { captionFont: 'Impact', captionColor: '#ffffff', captionBgEnabled: false, wordHighlight: true, highlightColor: '#34d399' }
                      },
                      {
                        label: 'Minimal',
                        patch: { captionFont: 'Segoe UI', captionColor: '#f8fafc', captionBgEnabled: true, captionBgColor: '#0f172a', wordHighlight: false }
                      }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        onClick={() => onUpdateScene(selectedScene.id, preset.patch)}
                        className="px-2 py-1.5 rounded-lg bg-[#1b1f2b] hover:bg-indigo-600/20 border border-white/10 text-[11px] font-medium text-slate-200 cursor-pointer transition"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font & Colors */}
                <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Tipo de Letra (Fonte)</label>
                    <select
                      value={selectedScene.captionFont || 'Arial'}
                      onChange={(e) => onUpdateScene(selectedScene.id, { captionFont: e.target.value })}
                      className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                    >
                      <option value="Arial">Arial (Limpa)</option>
                      <option value="Impact">Impact (Forte / YouTube)</option>
                      <option value="Segoe UI">Segoe UI (Moderna)</option>
                      <option value="Verdana">Verdana (Larga)</option>
                      <option value="Georgia">Georgia (Clássica / Documentário)</option>
                      <option value="Courier New">Courier New (Máquina)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Cor da Letra</label>
                      <div className="flex items-center gap-2 bg-[#0f1117] border border-white/10 rounded px-2 py-1">
                        <input
                          type="color"
                          value={selectedScene.captionColor || '#ffffff'}
                          onChange={(e) => onUpdateScene(selectedScene.id, { captionColor: e.target.value })}
                          className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-slate-300">
                          {selectedScene.captionColor || '#ffffff'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-slate-400 flex items-center justify-between mb-1">
                        <span>Fundo</span>
                        <input
                          type="checkbox"
                          checked={selectedScene.captionBgEnabled !== false}
                          onChange={(e) => onUpdateScene(selectedScene.id, { captionBgEnabled: e.target.checked })}
                          className="accent-indigo-500 cursor-pointer"
                          title="Mostrar/ocultar fundo atrás da letra"
                        />
                      </label>
                      <div className="flex items-center gap-2 bg-[#0f1117] border border-white/10 rounded px-2 py-1">
                        <input
                          type="color"
                          disabled={selectedScene.captionBgEnabled === false}
                          value={selectedScene.captionBgColor || '#000000'}
                          onChange={(e) => onUpdateScene(selectedScene.id, { captionBgColor: e.target.value })}
                          className="w-6 h-5 bg-transparent border-0 cursor-pointer disabled:opacity-30"
                        />
                        <span className="text-[10px] font-mono text-slate-300">
                          {selectedScene.captionBgEnabled === false ? 'Sem' : (selectedScene.captionBgColor || '#000000')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Word-by-word highlight */}
                  <div className="pt-1.5 border-t border-white/10 space-y-2">
                    <label className="flex items-center justify-between text-[11px] text-slate-200 cursor-pointer">
                      <span>Destacar palavra falada (Karaokê)</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedScene.wordHighlight)}
                        onChange={(e) => onUpdateScene(selectedScene.id, { wordHighlight: e.target.checked })}
                        className="accent-amber-400 cursor-pointer"
                      />
                    </label>
                    {selectedScene.wordHighlight && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">Cor da palavra ativa:</span>
                        <div className="flex items-center gap-2 bg-[#0f1117] border border-white/10 rounded px-2 py-1">
                          <input
                            type="color"
                            value={selectedScene.highlightColor || '#facc15'}
                            onChange={(e) => onUpdateScene(selectedScene.id, { highlightColor: e.target.value })}
                            className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                          />
                          <span className="text-[10px] font-mono text-amber-300">
                            {selectedScene.highlightColor || '#facc15'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() =>
                      onApplyCaptionStyleAll?.({
                        captionPosition: selectedScene.captionPosition || 'bottom',
                        captionSize: selectedScene.captionSize || 'md',
                        captionFont: selectedScene.captionFont || 'Arial',
                        captionColor: selectedScene.captionColor || '#ffffff',
                        captionBgEnabled: selectedScene.captionBgEnabled !== false,
                        captionBgColor: selectedScene.captionBgColor || '#000000',
                        wordHighlight: Boolean(selectedScene.wordHighlight),
                        highlightColor: selectedScene.highlightColor || '#facc15'
                      })
                    }
                    className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-500/30 text-[11px] font-semibold text-indigo-200 cursor-pointer"
                  >
                    Aplicar Estilo de Legenda em Todas
                  </button>
                </div>

                <div className="pt-2 border-t border-white/10 space-y-2.5">
                  <div className="bg-[#1b1f2b] p-3 rounded-lg border border-emerald-500/20 space-y-2">
                    <label className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5" />
                      Gerar Legendas Automáticas (IA)
                    </label>
                    <select
                      value={whisperModel}
                      onChange={(e) => setWhisperModel(e.target.value)}
                      className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                    >
                      <option value="base">Rápido (Modelo Base)</option>
                      <option value="small">Mais Preciso (Modelo Small)</option>
                    </select>
                    <button
                      disabled={isGeneratingSubs}
                      onClick={() => onAutoSubtitles(whisperModel)}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isGeneratingSubs ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Transcrevendo áudio...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>Gerar Legendas do Áudio</span>
                        </>
                      )}
                    </button>
                  </div>

                  <input
                    ref={srtInputRef}
                    type="file"
                    accept=".srt"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) onImportSrt(e.target.files[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    onClick={() => srtInputRef.current?.click()}
                    className="w-full py-2 px-3 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Importar arquivo .SRT pronto</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
