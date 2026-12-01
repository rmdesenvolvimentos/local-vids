import React, { useMemo, useRef, useEffect, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Radio, Move, Sparkles, Type, Volume2, Palette, CopyPlus, Trash2, PlusSquare, Clipboard, ImagePlus, Maximize2, Minimize2 } from 'lucide-react';
import { formatTime, findSceneAtTime } from '../utils/time';

function getKenBurnsTransform(motion, progress, index) {
  const p = Math.min(1, Math.max(0, progress));
  const resolved = motion === 'random'
    ? ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'][index % 4]
    : motion;

  switch (resolved) {
    case 'zoom_in': {
      const s = 1 + 0.18 * p;
      return `scale(${s.toFixed(4)})`;
    }
    case 'zoom_out': {
      const s = 1.18 - 0.18 * p;
      return `scale(${s.toFixed(4)})`;
    }
    case 'pan_left': {
      const x = 4 - 8 * p;
      return `scale(1.14) translateX(${x.toFixed(3)}%)`;
    }
    case 'pan_right': {
      const x = -4 + 8 * p;
      return `scale(1.14) translateX(${x.toFixed(3)}%)`;
    }
    case 'pan_up': {
      const y = 4 - 8 * p;
      return `scale(1.14) translateY(${y.toFixed(3)}%)`;
    }
    case 'static':
    default:
      return 'scale(1)';
  }
}

export default function PreviewPlayer({
  projectId,
  timedScenes,
  totalDuration,
  currentTime,
  isPlaying,
  syncMode,
  fitMode,
  onTogglePlay,
  onSeek,
  onMarkSync,
  onToggleSyncMode,
  onSelectScene,
  onOpenInspectorTab,
  onUpdateScene,
  onDuplicateScene,
  onDeleteScene,
  onAddTitleScene,
  onDropFiles,
  onDropVideos,
  onDropImageUrl,
  onPasteFromMenu
}) {
  const [ctxMenu, setCtxMenu] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageWrapperRef = useRef(null);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      stageWrapperRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  const activeScene = useMemo(
    () => findSceneAtTime(timedScenes, currentTime),
    [timedScenes, currentTime]
  );

  const nextScene = useMemo(() => {
    if (!activeScene) return null;
    return timedScenes[activeScene.index + 1] || null;
  }, [timedScenes, activeScene]);

  const prevScene = useMemo(() => {
    if (!activeScene || activeScene.index === 0) return null;
    return timedScenes[activeScene.index - 1] || null;
  }, [timedScenes, activeScene]);

  // Compute transition blend if near start of activeScene and prevScene had transition
  let prevOpacity = 0;
  if (activeScene && prevScene && prevScene.transition !== 'none' && prevScene.transitionDuration > 0) {
    const transDur = Math.min(prevScene.transitionDuration, prevScene.duration * 0.4, activeScene.duration * 0.4);
    const elapsedInScene = currentTime - activeScene.start;
    if (elapsedInScene >= 0 && elapsedInScene < transDur) {
      prevOpacity = 1 - elapsedInScene / transDur;
    }
  }

  const activeProgress = activeScene
    ? (currentTime - activeScene.start) / Math.max(0.1, activeScene.duration)
    : 0;

  const objectFitClass = fitMode === 'contain' ? 'object-contain' : 'object-cover';
  const videoRef = useRef(null);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const handleStageContextMenu = (e) => {
    e.preventDefault();
    if (activeScene) {
      onSelectScene?.(activeScene.id);
    }
    setCtxMenu({ x: e.clientX, y: e.clientY });
  };

  const handleStageDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const targetId = activeScene?.id || null;
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) {
      const videoFiles = files.filter((f) => f.type.startsWith('video/'));
      const imgFiles = files.filter((f) => !f.type.startsWith('video/'));
      if (imgFiles.length > 0) onDropFiles?.(imgFiles, targetId);
      if (videoFiles.length > 0) onDropVideos?.(videoFiles);
      return;
    }

    // Check dragged image from another browser tab / website
    const html = e.dataTransfer?.getData('text/html') || '';
    const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    const uriList = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '';
    const targetUrl = (imgMatch?.[1] || uriList).trim();
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://') || targetUrl.startsWith('data:image/'))) {
      onDropImageUrl?.(targetUrl, targetId);
    }
  };

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeScene || activeScene.type !== 'video') return;
    const localTime = (activeScene.trimStart || 0) + Math.max(0, currentTime - activeScene.start);
    vid.volume = Math.min(1, activeScene.volume ?? 1);
    const threshold = isPlaying ? 0.25 : 0.05;
    if (Math.abs(vid.currentTime - localTime) > threshold) {
      vid.currentTime = localTime;
    }
    if (isPlaying && vid.paused) vid.play().catch(() => {});
    if (!isPlaying && !vid.paused) vid.pause();
  }, [activeScene, currentTime, isPlaying]);

  return (
    <div
      ref={stageWrapperRef}
      className={`flex flex-col items-center justify-center flex-1 min-h-0 ${
        isFullscreen ? 'w-screen h-screen bg-black p-0 relative' : 'px-6 py-4 bg-[#0b0d13]'
      }`}
    >
      {/* 16:9 Stage */}
      <div
        onContextMenu={handleStageContextMenu}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragOver) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleStageDrop}
        className={`relative bg-black overflow-hidden shadow-2xl flex items-center justify-center transition ${
          isFullscreen
            ? 'w-full h-full max-w-none max-h-none rounded-none'
            : 'w-full max-w-4xl aspect-video rounded-xl'
        } ${
          isDragOver ? 'ring-2 ring-indigo-400 border-2 border-dashed border-indigo-400' : isFullscreen ? '' : 'ring-1 ring-white/10'
        }`}
      >
        {isDragOver && (
          <div className="absolute inset-0 z-40 bg-indigo-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none">
            <ImagePlus className="w-10 h-10 text-indigo-300 animate-bounce" />
            <p className="text-sm font-bold text-white">Solte a(s) imagem(ns) aqui para adicionar como cena!</p>
            <p className="text-xs text-indigo-200">Aceita qualquer formato (PNG, JPG, WEBP, AVIF, GIF, BMP...) ou arrastado de sites</p>
          </div>
        )}
        {!activeScene ? (
          <div className="text-center text-slate-500 px-6">
            <p className="text-base font-medium text-slate-300 mb-1">Nenhuma cena adicionada ainda</p>
            <p className="text-xs">Importe uma pasta ou arraste suas imagens no painel à esquerda para começar.</p>
          </div>
        ) : (
          <>
            {/* Previous scene fading out during transition */}
            {prevScene && prevOpacity > 0.01 && (
              prevScene.type === 'title' || !prevScene.filename ? (
                <div
                  className="absolute inset-0 w-full h-full pointer-events-none select-none"
                  style={{
                    backgroundColor: prevScene.bgColor || '#111827',
                    opacity: prevOpacity,
                    zIndex: 2
                  }}
                />
              ) : (
                <img
                  src={`/api/media/${projectId}/media/${prevScene.filename}`}
                  alt=""
                  className={`absolute inset-0 w-full h-full ${objectFitClass} pointer-events-none select-none`}
                  style={{
                    opacity: prevOpacity,
                    transform: getKenBurnsTransform(prevScene.motion, 1, prevScene.index),
                    zIndex: 2
                  }}
                />
              )
            )}

            {/* Current active scene */}
            {activeScene.type === 'video' ? (
              <video
                ref={videoRef}
                key={activeScene.id}
                src={`/api/media/${projectId}/media/${activeScene.filename}`}
                className={`absolute inset-0 w-full h-full ${objectFitClass} pointer-events-none select-none`}
                playsInline
                style={{ zIndex: 1 }}
              />
            ) : activeScene.type === 'title' || !activeScene.filename ? (
              <div
                key={activeScene.id}
                className="absolute inset-0 w-full h-full pointer-events-none select-none"
                style={{
                  backgroundColor: activeScene.bgColor || '#111827',
                  zIndex: 1
                }}
              />
            ) : (
              <img
                key={activeScene.id}
                src={`/api/media/${projectId}/media/${activeScene.filename}`}
                alt={activeScene.originalName}
                className={`absolute inset-0 w-full h-full ${objectFitClass} pointer-events-none select-none`}
                style={{
                  transform: getKenBurnsTransform(activeScene.motion, activeProgress, activeScene.index),
                  zIndex: 1
                }}
              />
            )}

            {/* Live Caption / Subtitle / Title Overlay */}
            {(() => {
              const cues = activeScene.captionCues || [];
              const activeCue = cues.length > 0
                ? cues.find((c) => currentTime >= c.start && currentTime <= c.end)
                : null;
              const displayText = cues.length > 0 ? (activeCue?.text || '') : (activeScene.caption || '');
              const displayWords = cues.length > 0 ? (activeCue?.words || []) : (activeScene.captionWords || []);
              if (!displayText || !displayText.trim()) return null;

              return (
                <div
                  className={`absolute inset-x-8 z-10 flex justify-center pointer-events-none ${
                    activeScene.captionPosition === 'center'
                      ? 'top-1/2 -translate-y-1/2'
                      : activeScene.captionPosition === 'top'
                        ? 'top-8'
                        : 'bottom-8'
                  }`}
                >
                  <div
                    style={{
                      fontFamily: activeScene.captionFont || 'Arial',
                      color: activeScene.captionColor || '#ffffff',
                      backgroundColor:
                        activeScene.captionBgEnabled === false
                          ? 'transparent'
                          : `${activeScene.captionBgColor || '#000000'}aa`,
                      textShadow:
                        activeScene.captionBgEnabled === false
                          ? '0 2px 6px rgba(0,0,0,0.95), 0 0 3px rgba(0,0,0,0.95)'
                          : undefined
                    }}
                    className={`font-bold text-center px-4 py-2 rounded-lg max-w-[85%] whitespace-pre-wrap ${
                      activeScene.captionBgEnabled === false ? '' : 'backdrop-blur-xs shadow-lg'
                    } ${
                      activeScene.captionSize === 'lg'
                        ? 'text-2xl'
                        : activeScene.captionSize === 'sm'
                          ? 'text-sm'
                          : 'text-lg'
                    }`}
                  >
                    {activeScene.wordHighlight && displayWords.length > 0 ? (
                      <span className="inline-flex flex-wrap justify-center gap-x-1.5">
                        {displayWords.map((w, wi) => {
                          const isActive = currentTime >= w.start && currentTime <= w.end;
                          return (
                            <span
                              key={`${w.start}-${wi}`}
                              style={{
                                color: isActive ? (activeScene.highlightColor || '#facc15') : undefined,
                                transform: isActive ? 'scale(1.06)' : undefined
                              }}
                              className="inline-block transition-transform duration-75"
                            >
                              {w.word}
                            </span>
                          );
                        })}
                      </span>
                    ) : (
                      displayText
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Preload next scene invisibly */}
            {nextScene && nextScene.filename && (
              <img
                src={`/api/media/${projectId}/media/${nextScene.filename}`}
                alt=""
                className="hidden"
              />
            )}

            {/* Top-left scene HUD */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-black/65 backdrop-blur-md px-3 py-1.5 rounded-full text-xs border border-white/10">
              <span className="font-semibold text-indigo-300">
                Cena {activeScene.index + 1} / {timedScenes.length}
              </span>
              <span className="text-slate-400 truncate max-w-[180px]">
                {activeScene.originalName}
              </span>
            </div>

            {/* Live Sync HUD */}
            {syncMode && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 bg-rose-600/90 backdrop-blur-md px-4 py-2 rounded-full text-xs font-semibold text-white shadow-lg animate-pulse">
                <Radio className="w-4 h-4" />
                <span>MODO SINCRONIZAR ATIVO — Aperte ESPAÇO para trocar para a próxima imagem</span>
                <button
                  onClick={onMarkSync}
                  className="bg-white text-rose-700 px-2.5 py-0.5 rounded-full font-bold hover:bg-rose-50 cursor-pointer"
                >
                  Marcar Troca
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            left: Math.min(ctxMenu.x, window.innerWidth - 240),
            top: Math.min(ctxMenu.y, window.innerHeight - 280)
          }}
          className="fixed z-50 w-56 bg-[#181c28] border border-white/15 rounded-xl shadow-2xl py-1.5 text-xs text-slate-200 backdrop-blur-md"
        >
          {!activeScene ? (
            <>
              <button
                onClick={() => {
                  onPasteFromMenu?.();
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Clipboard className="w-4 h-4 text-emerald-400" />
                <span>Colar Imagem (Ctrl+V)</span>
              </button>
              <button
                onClick={() => {
                  onAddTitleScene?.();
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <PlusSquare className="w-4 h-4 text-indigo-400" />
                <span>Criar Cena de Título / Texto</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  onPasteFromMenu?.();
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-emerald-600/25 flex items-center gap-2.5 text-left cursor-pointer border-b border-white/10 mb-1"
              >
                <Clipboard className="w-4 h-4 text-emerald-400" />
                <span>Colar Imagem (Ctrl+V)</span>
              </button>
              <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/10 mb-1">
                {activeScene.type === 'video'
                  ? `Vídeo • Cena #${activeScene.index + 1}`
                  : activeScene.type === 'title'
                    ? `Tela / Título • Cena #${activeScene.index + 1}`
                    : `Imagem • Cena #${activeScene.index + 1}`}
              </div>

              {activeScene.type === 'video' && (
                <button
                  onClick={() => {
                    onOpenInspectorTab?.('motion');
                    setCtxMenu(null);
                  }}
                  className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span>Configurações do Vídeo (Volume/Tempo)</span>
                </button>
              )}

              {(!activeScene.type || activeScene.type === 'image') && (
                <button
                  onClick={() => {
                    onOpenInspectorTab?.('motion');
                    setCtxMenu(null);
                  }}
                  className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <Move className="w-4 h-4 text-indigo-400" />
                  <span>Zoom & Movimento da Imagem</span>
                </button>
              )}

              {activeScene.type === 'title' && (
                <>
                  <button
                    onClick={() => {
                      onOpenInspectorTab?.('motion');
                      setCtxMenu(null);
                    }}
                    className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Palette className="w-4 h-4 text-pink-400" />
                    <span>Escolher Cor de Fundo</span>
                  </button>
                  <div className="px-3.5 py-1.5 flex items-center gap-1.5">
                    {['#000000', '#ffffff', '#111827', '#1e3a8a', '#064e3b', '#7f1d1d'].map((c) => (
                      <button
                        key={c}
                        onClick={() => {
                          onUpdateScene?.(activeScene.id, { bgColor: c });
                          setCtxMenu(null);
                        }}
                        style={{ backgroundColor: c }}
                        className="w-5 h-5 rounded-full border border-white/30 hover:scale-110 transition cursor-pointer"
                        title={`Cor ${c}`}
                      />
                    ))}
                  </div>
                </>
              )}

              <button
                onClick={() => {
                  onOpenInspectorTab?.('caption');
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Type className="w-4 h-4 text-emerald-400" />
                <span>{activeScene.type === 'title' ? 'Escrever Título / Texto' : 'Legendas & Texto'}</span>
              </button>

              <button
                onClick={() => {
                  onOpenInspectorTab?.('transition');
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Configurar Transição</span>
              </button>

              <div className="my-1 border-t border-white/10" />

              <button
                onClick={() => {
                  onDuplicateScene?.(activeScene.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-indigo-600/25 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <CopyPlus className="w-4 h-4 text-indigo-300" />
                <span>Duplicar Cena</span>
              </button>

              <button
                onClick={() => {
                  onDeleteScene?.(activeScene.id);
                  setCtxMenu(null);
                }}
                className="w-full px-3.5 py-2 hover:bg-rose-600/25 text-rose-300 flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Excluir Cena</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Transport Controls */}
      <div
        className={
          isFullscreen
            ? 'absolute bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center justify-between gap-4 px-4 py-2 rounded-full bg-black/70 backdrop-blur-md border border-white/15 opacity-80 hover:opacity-100 transition'
            : 'w-full max-w-4xl mt-3 flex items-center justify-between gap-4 px-2'
        }
      >
        <div className="flex items-center gap-2">
          <button
            onClick={() => onSeek(0)}
            title="Voltar ao início"
            className="p-2 rounded-lg bg-[#181c28] hover:bg-[#23293a] text-slate-300 transition cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            onClick={onTogglePlay}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition shadow-md cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Pausar' : 'Reproduzir'}</span>
          </button>

          <button
            onClick={() => nextScene && onSeek(nextScene.start)}
            title="Próxima cena"
            className="p-2 rounded-lg bg-[#181c28] hover:bg-[#23293a] text-slate-300 transition cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="ml-2 text-xs font-mono text-slate-300 bg-[#161923] px-3 py-1.5 rounded-md border border-white/5">
            {formatTime(currentTime)} <span className="text-slate-500">/</span> {formatTime(totalDuration)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleSyncMode}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer border ${
              syncMode
                ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                : 'bg-[#181c28] border-white/10 text-slate-300 hover:bg-[#222738]'
            }`}
            title="Dê Play na narração e aperte ESPAÇO cada vez que quiser trocar para a próxima imagem"
          >
            <Radio className="w-4 h-4" />
            <span>{syncMode ? 'Sair do Modo Sincronizar' : 'Sincronizar ao Vivo (Espaço)'}</span>
          </button>

          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Sair da Tela Cheia (Esc)' : 'Visualizar em Tela Cheia'}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181c28] hover:bg-[#23293a] border border-white/10 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 text-indigo-300" /> : <Maximize2 className="w-4 h-4 text-indigo-300" />}
            <span>{isFullscreen ? 'Sair' : 'Tela Cheia'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
