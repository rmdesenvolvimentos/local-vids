import React, { useRef, useEffect, useState } from 'react';
import { Trash2, ZoomIn, ZoomOut, Move, Sparkles, CopyPlus, ClipboardCopy, ClipboardPaste, PlusSquare, Type, Scissors, Repeat } from 'lucide-react';
import { formatTime, findSceneAtTime } from '../utils/time';

function WaveformCanvas({ peaks, duration, pxPerSec, color, height = 40 }) {
  const canvasRef = useRef(null);
  const width = Math.max(100, Math.round((duration || 10) * pxPerSec));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks || peaks.length === 0) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = color;

    const barWidth = 2;
    const gap = 1;
    const step = barWidth + gap;
    const mid = height / 2;

    for (let x = 0; x < width; x += step) {
      const peakIdx = Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length));
      const amp = peaks[peakIdx] || 0.05;
      const barH = Math.max(2, amp * (height - 6));
      ctx.fillRect(x, mid - barH / 2, barWidth, barH);
    }
  }, [peaks, width, height, color]);

  return <canvas ref={canvasRef} style={{ width: `${width}px`, height: `${height}px` }} className="block" />;
}

export default function TimelinePanel({
  projectId,
  timedScenes,
  totalDuration,
  currentTime,
  selectedSceneId,
  selectedAudioTrack,
  narration,
  music,
  extraTracks = [],
  copiedStyle,
  copiedAudioClip,
  onSelectScene,
  onSelectAudioTrack,
  onSeek,
  onUpdateScene,
  onDeleteScene,
  onDeleteAudio,
  onUpdateAudioOffset,
  onUpdateAudioSettings,
  onUpdateAudioTrack,
  onDeleteAudioTrack,
  onSplitAudio,
  onCopyAudio,
  onPasteAudio,
  onReorderScene,
  onDropFilesOnScene,
  onDuplicateScene,
  onCopyStyle,
  onPasteStyle,
  onAddTitleScene,
  onOpenInspectorTab
}) {
  const [pxPerSec, setPxPerSec] = useState(32);
  const [dragFromIdx, setDragFromIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [isResizing, setIsResizing] = useState(false);
  const scrollRef = useRef(null);
  const trackContainerRef = useRef(null);

  const getTimeFromClientX = (clientX) => {
    const el = trackContainerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    return Math.max(0, Math.min(maxDur, Number((x / pxPerSec).toFixed(2))));
  };

  const startScrubbing = (e) => {
    e.stopPropagation();
    e.preventDefault();
    onSeek(getTimeFromClientX(e.clientX));
    const onMove = (ev) => {
      onSeek(getTimeFromClientX(ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeRight = (e, scene) => {
    e.stopPropagation();
    e.preventDefault();
    setIsResizing(true);
    const startX = e.clientX;
    const startDur = scene.duration;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const newDur = Math.max(0.4, Number((startDur + dx / pxPerSec).toFixed(1)));
      onUpdateScene(scene.id, { duration: newDur });
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeLeft = (e, scene) => {
    e.stopPropagation();
    e.preventDefault();
    setIsResizing(true);
    const startX = e.clientX;
    const startDur = scene.duration;
    const startTrim = scene.trimStart || 0;

    const onMove = (ev) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      // Dragging right (dt > 0) shrinks duration and advances trimStart
      const maxShrink = startDur - 0.4;
      const clampedDt = scene.type === 'video'
        ? Math.max(-startTrim, Math.min(maxShrink, dt))
        : Math.min(maxShrink, dt);

      const newDur = Math.max(0.4, Number((startDur - clampedDt).toFixed(1)));
      const patch = { duration: newDur };
      if (scene.type === 'video') {
        patch.trimStart = Math.max(0, Number((startTrim + clampedDt).toFixed(2)));
      }
      onUpdateScene(scene.id, patch);
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startAudioDrag = (e, initialOffset, onChangeOffset) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const base = initialOffset || 0;

    const onMove = (ev) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      const nextOffset = Math.max(0, Number((base + dt).toFixed(2)));
      onChangeOffset(nextOffset);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startAudioResizeLeft = (e, clip, onPatch) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const baseOffset = clip.startOffset || 0;
    const baseTrim = clip.trimStart || 0;
    const baseDur = clip.duration || 1;

    const onMove = (ev) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      const clampedDt = Math.max(-baseTrim, Math.min(baseDur - 0.3, dt));
      onPatch({
        startOffset: Math.max(0, Number((baseOffset + clampedDt).toFixed(2))),
        trimStart: Math.max(0, Number((baseTrim + clampedDt).toFixed(2))),
        duration: Math.max(0.3, Number((baseDur - clampedDt).toFixed(2))),
        loop: false
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startAudioResizeRight = (e, clip, onPatch) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const baseDur = clip.duration || 1;

    const onMove = (ev) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      onPatch({
        duration: Math.max(0.3, Number((baseDur + dt).toFixed(2))),
        loop: false
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const selectedScene = timedScenes.find((s) => s.id === selectedSceneId) || null;
  const playheadScene = findSceneAtTime(timedScenes, currentTime);
  const sceneElapsed = playheadScene ? Math.max(0, currentTime - playheadScene.start) : 0;
  const narrElapsed = narration ? currentTime - (narration.startOffset || 0) : null;
  const musElapsed = music ? currentTime - (music.startOffset || 0) : null;
  const maxDur = Math.max(totalDuration, narration?.duration || 0, 10);
  const trackWidth = Math.max(800, Math.ceil(maxDur * pxPerSec) + 120);

  // Auto-scroll playhead into view when playing
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const playheadX = currentTime * pxPerSec;
    if (playheadX > el.scrollLeft + el.clientWidth - 80 || playheadX < el.scrollLeft) {
      el.scrollLeft = Math.max(0, playheadX - 160);
    }
  }, [currentTime, pxPerSec]);

  // Horizontal scroll on mouse wheel anywhere over the timeline
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (e.ctrlKey) return; // keep browser zoom if Ctrl is held
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        el.scrollLeft += delta;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleRulerClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const t = Math.max(0, Math.min(maxDur, x / pxPerSec));
    onSeek(t);
  };

  return (
    <div className="h-72 shrink-0 bg-[#141720] border-t border-white/10 flex flex-col select-none">
      {/* Timeline Toolbar & Selected Scene Inspector */}
      <div className="h-10 px-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#181c28]">
        <div className="flex items-center gap-3 min-w-0">
          {selectedScene ? (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-indigo-300">
                Cena #{selectedScene.index + 1}
              </span>
              <span className="text-slate-500 truncate max-w-[140px]">
                {selectedScene.originalName}
              </span>
              <div className="flex items-center gap-1">
                <span className="text-slate-400">Duração:</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.4"
                  max="120"
                  value={Number(selectedScene.duration.toFixed(1))}
                  onChange={(e) => onUpdateScene(selectedScene.id, { duration: Math.max(0.4, parseFloat(e.target.value) || 1) })}
                  className="w-16 bg-[#0f1117] border border-white/10 rounded px-1.5 py-0.5 text-xs text-slate-200"
                />
                <span className="text-slate-500">s</span>
              </div>

              <select
                value={selectedScene.motion}
                onChange={(e) => onUpdateScene(selectedScene.id, { motion: e.target.value })}
                className="bg-[#0f1117] border border-white/10 rounded px-2 py-0.5 text-xs text-slate-200"
              >
                <option value="random">Aleatório</option>
                <option value="zoom_in">Zoom In</option>
                <option value="zoom_out">Zoom Out</option>
                <option value="pan_left">Pan Esq.</option>
                <option value="pan_right">Pan Dir.</option>
                <option value="pan_up">Pan Cima</option>
                <option value="static">Estático</option>
              </select>

              <select
                value={selectedScene.transition}
                onChange={(e) => onUpdateScene(selectedScene.id, { transition: e.target.value })}
                className="bg-[#0f1117] border border-white/10 rounded px-2 py-0.5 text-xs text-slate-200"
              >
                <option value="fade">Fade</option>
                <option value="slide_left">Slide Esq.</option>
                <option value="slide_right">Slide Dir.</option>
                <option value="wipe_left">Wipe</option>
                <option value="none">Corte Seco</option>
              </select>

              <button
                onClick={() => onDuplicateScene(selectedScene.id)}
                title="Duplicar cena (Ctrl+D)"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#10131b] hover:bg-indigo-600/30 border border-white/10 text-indigo-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                <span>Duplicar</span>
              </button>

              <button
                onClick={() => onCopyStyle(selectedScene.id)}
                title="Copiar movimento, transição e duração desta cena"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#10131b] hover:bg-amber-600/30 border border-white/10 text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Copiar Estilo</span>
              </button>

              <button
                onClick={() => onPasteStyle(selectedScene.id)}
                disabled={!copiedStyle}
                title="Colar estilo copiado nesta cena"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#10131b] hover:bg-emerald-600/30 disabled:opacity-30 border border-white/10 text-emerald-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Colar Estilo</span>
              </button>

              <button
                onClick={() => onDeleteScene(selectedScene.id)}
                title="Remover cena"
                className="p-1 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : selectedAudioTrack ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-amber-300">
                Áudio Selecionado ({selectedAudioTrack.startsWith('track:') ? 'Trilha/SFX' : selectedAudioTrack === 'narration' ? 'Narração' : 'Música'})
              </span>
              <button
                onClick={() => onSplitAudio?.(selectedAudioTrack)}
                title="Cortar/Dividir o áudio exatamente onde está a linha vermelha (Atalho: S)"
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 font-semibold cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Cortar na Linha Vermelha (S)</span>
              </button>
              <button
                onClick={() => onCopyAudio?.(selectedAudioTrack)}
                title="Copiar este trecho de áudio (Ctrl+C)"
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#10131b] hover:bg-amber-600/30 border border-white/10 text-amber-300 cursor-pointer"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </button>
              <button
                onClick={() => onPasteAudio?.()}
                disabled={!copiedAudioClip}
                title="Colar trecho copiado na linha vermelha"
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#10131b] hover:bg-emerald-600/30 disabled:opacity-30 border border-white/10 text-emerald-300 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Colar na Linha</span>
              </button>
              <button
                onClick={() => {
                  if (selectedAudioTrack === 'narration' && narration) {
                    onUpdateAudioSettings?.('narration', { loop: !narration.loop });
                  } else if (selectedAudioTrack === 'music' && music) {
                    onUpdateAudioSettings?.('music', { loop: music.loop === false });
                  } else if (selectedAudioTrack.startsWith('track:')) {
                    const id = selectedAudioTrack.slice(6);
                    const tr = extraTracks.find((t) => t.id === id);
                    if (tr) onUpdateAudioTrack?.(id, { loop: !tr.loop });
                  }
                }}
                title="Alternar entre continuar tocando (Loop) ou parar no final"
                className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer whitespace-nowrap shrink-0 ${
                  (selectedAudioTrack === 'music' ? music?.loop !== false : selectedAudioTrack === 'narration' ? Boolean(narration?.loop) : Boolean(extraTracks.find((t) => `track:${t.id}` === selectedAudioTrack)?.loop))
                    ? 'bg-sky-600/25 border-sky-500/40 text-sky-200'
                    : 'bg-[#10131b] border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>
                  {(selectedAudioTrack === 'music' ? music?.loop !== false : selectedAudioTrack === 'narration' ? Boolean(narration?.loop) : Boolean(extraTracks.find((t) => `track:${t.id}` === selectedAudioTrack)?.loop))
                    ? 'Repetir (Loop)'
                    : 'Parar no Final'}
                </span>
              </button>

              {(() => {
                const curClip = selectedAudioTrack === 'narration'
                  ? narration
                  : selectedAudioTrack === 'music'
                    ? music
                    : extraTracks.find((t) => `track:${t.id}` === selectedAudioTrack);
                if (!curClip) return null;
                const updateCur = (patch) => {
                  if (selectedAudioTrack === 'narration') onUpdateAudioSettings?.('narration', patch);
                  else if (selectedAudioTrack === 'music') onUpdateAudioSettings?.('music', patch);
                  else onUpdateAudioTrack?.(selectedAudioTrack.slice(6), patch);
                };
                return (
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="flex items-center gap-1 text-[11px] text-slate-300" title="Dissolvenza in entrata (Fade In em segundos)">
                      <span>Fade In:</span>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        step="0.5"
                        value={Number((curClip.fadeIn || 0).toFixed(1))}
                        onChange={(e) => updateCur({ fadeIn: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="w-12 bg-[#0f1117] border border-white/10 rounded px-1 py-0.5 text-xs text-white"
                      />
                      <span className="text-slate-500">s</span>
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-slate-300" title="Dissolvenza in uscita (Fade Out em segundos)">
                      <span>Fade Out:</span>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        step="0.5"
                        value={Number((curClip.fadeOut || 0).toFixed(1))}
                        onChange={(e) => updateCur({ fadeOut: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="w-12 bg-[#0f1117] border border-white/10 rounded px-1 py-0.5 text-xs text-white"
                      />
                      <span className="text-slate-500">s</span>
                    </label>
                  </div>
                );
              })()}
              <button
                onClick={() => {
                  if (selectedAudioTrack.startsWith('track:')) {
                    onDeleteAudioTrack?.(selectedAudioTrack.slice(6));
                  } else {
                    onDeleteAudio?.(selectedAudioTrack);
                  }
                }}
                title="Cancelar/Excluir este trecho (Delete / Canc)"
                className="flex items-center gap-1 px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/30 text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            </div>
          ) : (
            <span className="text-xs text-slate-400">
              Clique em qualquer cena ou áudio abaixo para editar, arrastar, cortar ou excluir (Canc/Delete)
            </span>
          )}
        </div>

        {/* Timeline Zoom Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setPxPerSec((z) => Math.max(8, z - 8))}
            className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
            title="Diminuir zoom da timeline"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <input
            type="range"
            min="8"
            max="80"
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-24 accent-indigo-500"
          />
          <button
            onClick={() => setPxPerSec((z) => Math.min(80, z + 8))}
            className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
            title="Aumentar zoom da timeline"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim Dedicated Live Seconds Bar */}
      <div className="h-6 px-4 border-b border-white/10 bg-[#12151e] flex items-center gap-3 text-[11px] font-mono shrink-0 overflow-x-auto whitespace-nowrap">
        <span className="text-rose-400 font-bold">
          Tempo de Vídeo: {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
        </span>
        {playheadScene && (
          <span className="text-indigo-300">
            | Cena #{playheadScene.index + 1}: {sceneElapsed.toFixed(1)}s / {playheadScene.duration.toFixed(1)}s
          </span>
        )}
        {narration && (
          <span className="text-emerald-300">
            | Nar: {narrElapsed >= 0 && narrElapsed <= narration.duration ? `${narrElapsed.toFixed(1)}s / ${narration.duration.toFixed(1)}s` : narrElapsed < 0 ? `inicia em ${(-narrElapsed).toFixed(1)}s` : 'fim'}
          </span>
        )}
        {music && (
          <span className="text-sky-300">
            | Mús: {musElapsed >= 0 ? (music.loop !== false && !(music.trimStart > 0) ? `${(musElapsed % (music.duration || 1)).toFixed(1)}s / ${music.duration.toFixed(1)}s` : musElapsed <= music.duration ? `${musElapsed.toFixed(1)}s / ${music.duration.toFixed(1)}s` : 'fim') : `inicia em ${(-musElapsed).toFixed(1)}s`}
          </span>
        )}
      </div>

      {/* Scrollable Multi-track Area */}
      <div ref={scrollRef} className="flex-1 overflow-x-auto overflow-y-auto relative">
        <div ref={trackContainerRef} style={{ width: `${trackWidth}px` }} className="relative h-full flex flex-col">
          {/* Time Ruler */}
          <div
            onClick={handleRulerClick}
            className="h-6 bg-[#10131b] border-b border-white/10 relative cursor-pointer shrink-0"
          >
            {Array.from({ length: Math.ceil(maxDur / 5) + 1 }, (_, i) => {
              const sec = i * 5;
              return (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/15 pl-1 text-[10px] font-mono text-slate-500 leading-6"
                >
                  {formatTime(sec).slice(0, 5)}
                </div>
              );
            })}
          </div>

          {/* Track 1: Scenes (Images) */}
          <div className="h-24 border-b border-white/5 relative flex items-center bg-[#12151e] shrink-0">
            <div className="relative h-20 w-full">
              {timedScenes.map((s) => {
                const left = s.start * pxPerSec;
                const width = Math.max(24, s.duration * pxPerSec);
                const isSelected = s.id === selectedSceneId;
                const isDragOver = dragOverIdx === s.index;
                return (
                  <div
                    key={s.id}
                    draggable={!isResizing}
                    onDragStart={(e) => {
                      if (isResizing) {
                        e.preventDefault();
                        return;
                      }
                      setDragFromIdx(s.index);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIdx !== s.index) setDragOverIdx(s.index);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedFiles = Array.from(e.dataTransfer?.files || []).filter((f) => !f.type.startsWith('video/'));
                      if (droppedFiles.length > 0) {
                        onDropFilesOnScene?.(droppedFiles, s.id);
                      } else if (dragFromIdx !== null && dragFromIdx !== s.index) {
                        onReorderScene(dragFromIdx, s.index);
                      }
                      setDragFromIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragFromIdx(null);
                      setDragOverIdx(null);
                    }}
                    onClick={(e) => {
                      onSelectAudioTrack?.(null);
                      onSelectScene(s.id);
                      onSeek(getTimeFromClientX(e.clientX));
                    }}
                    style={{
                      left: `${left}px`,
                      width: `${width - 2}px`,
                      contentVisibility: 'auto',
                      backgroundColor: s.type === 'title' ? (s.bgColor || '#111827') : undefined
                    }}
                    className={`group absolute top-1 bottom-1 rounded-md overflow-hidden cursor-grab active:cursor-grabbing border transition ${
                      isDragOver
                        ? 'border-emerald-400 ring-2 ring-emerald-500/50 z-20'
                        : isSelected
                          ? 'border-indigo-400 ring-2 ring-indigo-500/40 z-10'
                          : 'border-white/15 hover:border-white/40'
                    } bg-[#1c2130]`}
                  >
                    {s.type === 'title' || !s.thumb ? (
                      <div className="w-full h-full flex items-center justify-center p-1.5 text-[10px] text-white/80 font-medium text-center truncate">
                        {s.caption || 'Título'}
                      </div>
                    ) : (
                      <img
                        src={`/api/media/${projectId}/thumbs/${s.thumb}`}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover opacity-80"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-1.5 py-0.5 flex items-center justify-between text-[10px]">
                      <span className="font-bold text-white">#{s.index + 1}</span>
                      <span className="text-slate-300 font-mono">{s.duration.toFixed(1)}s</span>
                    </div>
                    {width > 55 && (
                      <div className="absolute top-1 right-1 flex items-center gap-0.5 bg-black/65 rounded px-1 py-0.5 text-[9px] text-indigo-200">
                        <Move className="w-2.5 h-2.5" />
                        {s.transition !== 'none' && (
                          <Sparkles
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectScene(s.id);
                              onOpenInspectorTab?.('transition');
                            }}
                            className="w-2.5 h-2.5 text-amber-300 hover:scale-125 transition"
                          />
                        )}
                        {s.caption && s.caption.trim() && (
                          <Type
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectScene(s.id);
                              onOpenInspectorTab?.('caption');
                            }}
                            className="w-2.5 h-2.5 text-emerald-300"
                          />
                        )}
                      </div>
                    )}
                    {/* Left-edge resize/trim handle */}
                    <div
                      onMouseDown={(e) => startResizeLeft(e, s)}
                      onClick={(e) => e.stopPropagation()}
                      title="Arraste da esquerda para a direita para encurtar/cortar o início"
                      className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize bg-transparent group-hover:bg-indigo-400/50 transition z-20"
                    />
                    {/* Right-edge resize handle */}
                    <div
                      onMouseDown={(e) => startResizeRight(e, s)}
                      onClick={(e) => e.stopPropagation()}
                      title="Arraste da direita para a esquerda para ajustar a duração"
                      className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize bg-transparent group-hover:bg-indigo-400/50 transition z-20"
                    />
                  </div>
                );
              })}
              {/* + Nova Cena button at end of filmstrip */}
              <button
                onClick={onAddTitleScene}
                style={{ left: `${totalDuration * pxPerSec + 6}px` }}
                className="absolute top-1 bottom-1 w-24 rounded-md border-2 border-dashed border-white/15 hover:border-indigo-500/60 bg-[#181c28]/70 hover:bg-indigo-600/15 text-[11px] font-semibold text-slate-300 flex flex-col items-center justify-center gap-1 cursor-pointer transition"
                title="Criar nova cena"
              >
                <PlusSquare className="w-4 h-4 text-indigo-400" />
                <span>+ Nova Cena</span>
              </button>
            </div>
          </div>

          {/* Track 2: Narration Waveform (Draggable) */}
          <div
            onClick={(e) => {
              onSelectScene(null);
              onSelectAudioTrack?.('narration');
              handleRulerClick(e);
            }}
            className={`h-14 border-b border-white/5 relative flex items-center bg-[#0f131a] cursor-pointer shrink-0 ${
              selectedAudioTrack === 'narration' ? 'ring-1 ring-inset ring-emerald-400' : ''
            }`}
          >
            {narration ? (
              <div
                onMouseDown={(e) => {
                  onSelectScene(null);
                  onSelectAudioTrack?.('narration');
                  startAudioDrag(e, narration.startOffset, (val) => onUpdateAudioOffset?.('narration', val));
                }}
                style={{ left: `${(narration.startOffset || 0) * pxPerSec}px` }}
                title="Arraste para a esquerda ou direita para encaixar a narração"
                className="absolute top-1.5 bottom-1.5 bg-emerald-950/50 border border-emerald-500/40 rounded overflow-hidden flex items-center group cursor-grab active:cursor-grabbing"
              >
                <WaveformCanvas
                  peaks={narration.peaks}
                  duration={narration.duration}
                  pxPerSec={pxPerSec}
                  color="#34d399"
                  height={42}
                />
                <span className="absolute left-1.5 top-0.5 text-[9px] font-mono bg-black/70 text-emerald-300 px-1 rounded pointer-events-none">
                  Narração ({(narration.startOffset || 0).toFixed(1)}s)
                </span>
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAudio?.('narration');
                  }}
                  title="Remover narração (Delete / Canc)"
                  className="absolute right-2.5 top-1 p-1 rounded bg-black/70 text-rose-400 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer z-10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div
                  onMouseDown={(e) => startAudioResizeLeft(e, narration, (p) => onUpdateAudioSettings?.('narration', p))}
                  className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize hover:bg-emerald-400/60 z-20"
                  title="Arraste para cortar o início"
                />
                <div
                  onMouseDown={(e) => startAudioResizeRight(e, narration, (p) => onUpdateAudioSettings?.('narration', p))}
                  className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-emerald-400/60 z-20"
                  title="Arraste para cortar o final"
                />
              </div>
            ) : extraTracks.filter((t) => t.kind === 'narration').length === 0 ? (
              <span className="px-3 text-[11px] text-slate-600">Trilha de Narração (vazia)</span>
            ) : null}
            {extraTracks.filter((t) => t.kind === 'narration').map((tr) => (
              <div
                key={tr.id}
                onMouseDown={(e) => {
                  onSelectScene(null);
                  onSelectAudioTrack?.(`track:${tr.id}`);
                  startAudioDrag(e, tr.startOffset, (val) => onUpdateAudioTrack?.(tr.id, { startOffset: val }));
                }}
                style={{ left: `${(tr.startOffset || 0) * pxPerSec}px` }}
                title="Arraste para a esquerda ou direita para encaixar a narração"
                className={`absolute top-1.5 bottom-1.5 bg-emerald-950/50 border rounded overflow-hidden flex items-center group cursor-grab active:cursor-grabbing ${
                  selectedAudioTrack === `track:${tr.id}` ? 'border-emerald-300 ring-1 ring-emerald-400' : 'border-emerald-500/40'
                }`}
              >
                <WaveformCanvas peaks={tr.peaks} duration={tr.duration} pxPerSec={pxPerSec} color="#34d399" height={42} />
                <span className="absolute left-1.5 top-0.5 text-[9px] font-mono bg-black/70 text-emerald-300 px-1 rounded pointer-events-none">
                  Nar: {tr.originalName} ({(tr.startOffset || 0).toFixed(1)}s)
                </span>
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); onDeleteAudioTrack?.(tr.id); }}
                  title="Remover narração (Delete / Canc)"
                  className="absolute right-2.5 top-1 p-1 rounded bg-black/70 text-rose-400 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer z-10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div onMouseDown={(e) => startAudioResizeLeft(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))} className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize hover:bg-emerald-400/60 z-20" />
                <div onMouseDown={(e) => startAudioResizeRight(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))} className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-emerald-400/60 z-20" />
              </div>
            ))}
          </div>

          {/* Track 3: Music Waveform (Draggable) */}
          <div
            onClick={(e) => {
              onSelectScene(null);
              onSelectAudioTrack?.('music');
              handleRulerClick(e);
            }}
            className={`h-14 border-b border-white/5 relative flex items-center bg-[#0f1219] cursor-pointer shrink-0 ${
              selectedAudioTrack === 'music' ? 'ring-1 ring-inset ring-sky-400' : ''
            }`}
          >
            {music ? (
              <div
                onMouseDown={(e) => {
                  onSelectScene(null);
                  onSelectAudioTrack?.('music');
                  startAudioDrag(e, music.startOffset, (val) => onUpdateAudioOffset?.('music', val));
                }}
                style={{ left: `${(music.startOffset || 0) * pxPerSec}px` }}
                title="Arraste para a esquerda ou direita para posicionar a música"
                className="absolute top-1.5 bottom-1.5 bg-sky-950/50 border border-sky-500/40 rounded overflow-hidden flex items-center group cursor-grab active:cursor-grabbing"
              >
                <WaveformCanvas
                  peaks={music.peaks}
                  duration={music.duration}
                  pxPerSec={pxPerSec}
                  color="#38bdf8"
                  height={42}
                />
                <span className="absolute left-1.5 top-0.5 text-[9px] font-mono bg-black/70 text-sky-300 px-1 rounded pointer-events-none">
                  Música ({(music.startOffset || 0).toFixed(1)}s)
                </span>
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAudio?.('music');
                  }}
                  title="Remover música (Delete / Canc)"
                  className="absolute right-2.5 top-1 p-1 rounded bg-black/70 text-rose-400 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer z-10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div
                  onMouseDown={(e) => startAudioResizeLeft(e, music, (p) => onUpdateAudioSettings?.('music', p))}
                  className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize hover:bg-sky-400/60 z-20"
                  title="Arraste para cortar o início"
                />
                <div
                  onMouseDown={(e) => startAudioResizeRight(e, music, (p) => onUpdateAudioSettings?.('music', p))}
                  className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-sky-400/60 z-20"
                  title="Arraste para cortar o final"
                />
              </div>
            ) : extraTracks.filter((t) => t.kind === 'music').length === 0 ? (
              <span className="px-3 text-[11px] text-slate-600">Trilha de Música (vazia)</span>
            ) : null}
            {extraTracks.filter((t) => t.kind === 'music').map((tr) => (
              <div
                key={tr.id}
                onMouseDown={(e) => {
                  onSelectScene(null);
                  onSelectAudioTrack?.(`track:${tr.id}`);
                  startAudioDrag(e, tr.startOffset, (val) => onUpdateAudioTrack?.(tr.id, { startOffset: val }));
                }}
                style={{ left: `${(tr.startOffset || 0) * pxPerSec}px` }}
                title="Arraste para a esquerda ou direita para posicionar a música"
                className={`absolute top-1.5 bottom-1.5 bg-sky-950/50 border rounded overflow-hidden flex items-center group cursor-grab active:cursor-grabbing ${
                  selectedAudioTrack === `track:${tr.id}` ? 'border-sky-300 ring-1 ring-sky-400' : 'border-sky-500/40'
                }`}
              >
                <WaveformCanvas peaks={tr.peaks} duration={tr.duration} pxPerSec={pxPerSec} color="#38bdf8" height={42} />
                <span className="absolute left-1.5 top-0.5 text-[9px] font-mono bg-black/70 text-sky-300 px-1 rounded pointer-events-none">
                  Mús: {tr.originalName} ({(tr.startOffset || 0).toFixed(1)}s){tr.loop ? ' ↻' : ''}
                </span>
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); onDeleteAudioTrack?.(tr.id); }}
                  title="Remover música (Delete / Canc)"
                  className="absolute right-2.5 top-1 p-1 rounded bg-black/70 text-rose-400 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer z-10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <div onMouseDown={(e) => startAudioResizeLeft(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))} className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize hover:bg-sky-400/60 z-20" />
                <div onMouseDown={(e) => startAudioResizeRight(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))} className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-sky-400/60 z-20" />
              </div>
            ))}
          </div>

          {/* Extra SFX Tracks (Draggable) */}
          {extraTracks.filter((tr) => tr.kind === 'sfx').map((tr) => {
            const isSel = selectedAudioTrack === `track:${tr.id}`;
            const isSfx = tr.kind === 'sfx';
            return (
              <div
                key={tr.id}
                onClick={(e) => {
                  onSelectScene(null);
                  onSelectAudioTrack?.(`track:${tr.id}`);
                  handleRulerClick(e);
                }}
                className={`h-14 border-b border-white/5 relative flex items-center bg-[#0f1219] cursor-pointer shrink-0 ${
                  isSel ? 'ring-1 ring-inset ring-amber-400' : ''
                }`}
              >
                <div
                  onMouseDown={(e) => {
                    onSelectScene(null);
                    onSelectAudioTrack?.(`track:${tr.id}`);
                    startAudioDrag(e, tr.startOffset, (val) => onUpdateAudioTrack?.(tr.id, { startOffset: val }));
                  }}
                  style={{ left: `${(tr.startOffset || 0) * pxPerSec}px` }}
                  title="Arraste para posicionar no tempo exato"
                  className={`absolute top-1.5 bottom-1.5 rounded overflow-hidden flex items-center group cursor-grab active:cursor-grabbing border ${
                    isSfx
                      ? 'bg-amber-950/50 border-amber-500/40'
                      : 'bg-sky-950/50 border-sky-500/40'
                  }`}
                >
                  <WaveformCanvas
                    peaks={tr.peaks}
                    duration={tr.duration}
                    pxPerSec={pxPerSec}
                    color={isSfx ? '#fbbf24' : '#38bdf8'}
                    height={42}
                  />
                  <span className={`absolute left-1.5 top-0.5 text-[9px] font-mono bg-black/70 px-1 rounded pointer-events-none ${
                    isSfx ? 'text-amber-300' : 'text-sky-300'
                  }`}>
                    {isSfx ? 'SFX' : 'Trilha'}: {tr.originalName} ({(tr.startOffset || 0).toFixed(1)}s)
                  </span>
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAudioTrack?.(tr.id);
                    }}
                    title="Remover trilha (Delete / Canc)"
                    className="absolute right-2.5 top-1 p-1 rounded bg-black/70 text-rose-400 hover:text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer z-10"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <div
                    onMouseDown={(e) => startAudioResizeLeft(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))}
                    className="absolute top-0 left-0 bottom-0 w-2 cursor-ew-resize hover:bg-amber-400/60 z-20"
                    title="Arraste para cortar o início"
                  />
                  <div
                    onMouseDown={(e) => startAudioResizeRight(e, tr, (p) => onUpdateAudioTrack?.(tr.id, p))}
                    className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-amber-400/60 z-20"
                    title="Arraste para cortar o final"
                  />
                </div>
              </div>
            );
          })}

          {/* Playhead Line (Draggable) */}
          <div
            onMouseDown={startScrubbing}
            style={{ left: `${currentTime * pxPerSec}px` }}
            title="Arraste a linha vermelha para navegar pelo vídeo"
            className="absolute top-0 bottom-0 w-4 -ml-2 cursor-ew-resize z-30 flex justify-center group"
          >
            <div className="w-0.5 h-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)] relative">
              <div className="w-3.5 h-3.5 -ml-[6px] bg-rose-500 group-hover:bg-rose-400 rotate-45 -mt-1 rounded-xs shadow-md" />
              {/* Floating live time badge attached to bottom of red line (hover only) */}
              <div className="absolute bottom-2 left-2 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity bg-black/90 border border-rose-500/50 rounded-md px-2 py-1 text-[10px] font-mono whitespace-nowrap shadow-xl space-y-0.5 leading-tight">
                <div className="text-rose-300 font-bold">Tempo de Vídeo: {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s</div>
                {playheadScene && (
                  <div className="text-indigo-300">
                    Cena #{playheadScene.index + 1}: {sceneElapsed.toFixed(1)}s / {playheadScene.duration.toFixed(1)}s
                  </div>
                )}
                {narration && (
                  <div className="text-emerald-300">
                    Nar: {narrElapsed >= 0 && narrElapsed <= narration.duration ? `${narrElapsed.toFixed(1)}s / ${narration.duration.toFixed(1)}s` : narrElapsed < 0 ? `inicia em ${(-narrElapsed).toFixed(1)}s` : 'fim'}
                  </div>
                )}
                {music && (
                  <div className="text-sky-300">
                    Mús: {musElapsed >= 0 ? (music.loop !== false && !(music.trimStart > 0) ? `${(musElapsed % (music.duration || 1)).toFixed(1)}s / ${music.duration.toFixed(1)}s` : musElapsed <= music.duration ? `${musElapsed.toFixed(1)}s / ${music.duration.toFixed(1)}s` : 'fim') : `inicia em ${(-musElapsed).toFixed(1)}s`}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
