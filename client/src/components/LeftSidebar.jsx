import React, { useState, useRef } from 'react';
import {
  FolderOpen,
  ImagePlus,
  Mic,
  Music,
  Wand2,
  Sparkles,
  Clock,
  Volume2,
  Layers,
  Film,
  Zap,
  Trash2
} from 'lucide-react';

const MOTION_OPTIONS = [
  { value: 'random', label: 'Aleatório (Zoom + Pan)' },
  { value: 'zoom_in', label: 'Zoom In (Aproximar)' },
  { value: 'zoom_out', label: 'Zoom Out (Afastar)' },
  { value: 'pan_left', label: 'Mover Esquerda' },
  { value: 'pan_right', label: 'Mover Direita' },
  { value: 'pan_up', label: 'Mover para Cima' },
  { value: 'static', label: 'Estático (Sem movimento)' }
];

const TRANSITION_OPTIONS = [
  { value: 'fade', label: 'Fade / Dissolve' },
  { value: 'slide_left', label: 'Deslizar Esquerda' },
  { value: 'slide_right', label: 'Deslizar Direita' },
  { value: 'wipe_left', label: 'Wipe' },
  { value: 'none', label: 'Corte Seco (Sem transição)' }
];

export default function LeftSidebar({
  project,
  isUploading,
  onImportFolder,
  onUploadImages,
  onUploadVideos,
  onUploadAudio,
  onAddAudioTrack,
  onUpdateAudioTrack,
  onDeleteAudioTrack,
  onApplyBatch,
  onDistributeToNarration,
  onUpdateAudioSettings,
  onUpdateProjectSettings
}) {
  const [folderPath, setFolderPath] = useState('');
  const [batchMotion, setBatchMotion] = useState(project.settings?.defaultMotion || 'random');
  const [batchTransition, setBatchTransition] = useState(project.settings?.defaultTransition || 'fade');
  const [batchTransDur, setBatchTransDur] = useState(project.settings?.defaultTransitionDuration ?? 0.5);
  const [batchDuration, setBatchDuration] = useState(project.settings?.defaultDuration || 3.5);

  const imgInputRef = useRef(null);
  const vidInputRef = useRef(null);
  const narrInputRef = useRef(null);
  const seqNarrInputRef = useRef(null);
  const musicInputRef = useRef(null);
  const seqMusicInputRef = useRef(null);
  const extraMusicInputRef = useRef(null);
  const sfxInputRef = useRef(null);

  const narration = project.audio?.narration;
  const music = project.audio?.music;
  const extraTracks = project.audio?.tracks || [];
  const autoDucking = project.audio?.autoDucking ?? true;

  return (
    <aside className="w-80 shrink-0 bg-[#141720] border-r border-white/10 flex flex-col overflow-y-auto">
      {/* Section 1: Import Media */}
      <div className="p-4 border-b border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            1. Mídia & Imagens ({project.scenes?.length || 0})
          </h2>
        </div>

        {/* Fast local folder import */}
        <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2">
          <label className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
            Importar Pasta do PC (Ideal p/ 432+ fotos)
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="Ex: C:\MinhasFotos"
              className="flex-1 min-w-0 bg-[#0f1117] border border-white/10 rounded px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
            />
            <button
              disabled={isUploading || !folderPath.trim()}
              onClick={() => onImportFolder(folderPath)}
              className="px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white transition cursor-pointer"
            >
              {isUploading ? '...' : 'Importar'}
            </button>
          </div>
          <p className="text-[10px] text-slate-500">
            Importa em ordem numérica/alfabética (1, 2, ..., 432).
          </p>
        </div>

        {/* File picker upload */}
        <input
          ref={imgInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onUploadImages(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          disabled={isUploading}
          onClick={() => imgInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-medium text-slate-200 transition cursor-pointer"
        >
          <ImagePlus className="w-4 h-4 text-indigo-400" />
          <span>{isUploading ? 'Importando...' : 'Selecionar Imagens do PC'}</span>
        </button>

        <input
          ref={vidInputRef}
          type="file"
          multiple
          accept="video/mp4,video/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onUploadVideos(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          disabled={isUploading}
          onClick={() => vidInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 transition cursor-pointer"
        >
          <Film className="w-4 h-4" />
          <span>{isUploading ? 'Importando vídeos...' : 'Adicionar Vídeos (MP4) como Cenas'}</span>
        </button>
      </div>

      {/* Section 2: Audio (Narration + Music) */}
      <div className="p-4 border-b border-white/10 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          2. Narração & Música
        </h2>

        {/* Narration */}
        <input
          ref={narrInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onUploadAudio('narration', e.target.files[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={seqNarrInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onAddAudioTrack?.('narration', e.target.files[0], { sequential: true, loop: false });
            e.target.value = '';
          }}
        />
        <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5" />
              Narração
            </span>
            <button
              onClick={() => narrInputRef.current?.click()}
              className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
            >
              {narration ? 'Trocar' : '+ Enviar Áudio'}
            </button>
          </div>
          {narration ? (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-300 truncate">{narration.originalName}</p>
              <div className="flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={narration.volume ?? 1}
                  onChange={(e) => onUpdateAudioSettings('narration', { volume: parseFloat(e.target.value) })}
                  className="flex-1 accent-emerald-500"
                />
                <span className="text-[10px] font-mono text-slate-400 w-8 text-right">
                  {Math.round((narration.volume ?? 1) * 100)}%
                </span>
              </div>
              <button
                onClick={() => seqNarrInputRef.current?.click()}
                className="w-full py-1 px-2 rounded bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
              >
                + Adicionar Narração ao Lado
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">Nenhuma narração carregada</p>
          )}
        </div>

        {/* Music */}
        <input
          ref={musicInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onUploadAudio('music', e.target.files[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={seqMusicInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onAddAudioTrack?.('music', e.target.files[0], { sequential: true, loop: false });
            e.target.value = '';
          }}
        />
        <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5" />
              Música de Fundo
            </span>
            <button
              onClick={() => musicInputRef.current?.click()}
              className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
            >
              {music ? 'Trocar' : '+ Enviar Música'}
            </button>
          </div>
          {music ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-300 truncate">{music.originalName}</p>
              <div className="flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={music.volume ?? 0.25}
                  onChange={(e) => onUpdateAudioSettings('music', { volume: parseFloat(e.target.value) })}
                  className="flex-1 accent-sky-500"
                />
                <span className="text-[10px] font-mono text-slate-400 w-8 text-right">
                  {Math.round((music.volume ?? 0.25) * 100)}%
                </span>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={music.loop !== false}
                  onChange={(e) => onUpdateAudioSettings('music', { loop: e.target.checked })}
                  className="rounded accent-sky-500"
                />
                <span>Continuar tocando (Repetir / Loop)</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0f1117] px-2 py-1 rounded border border-white/5">
                  <span>Fade In (s)</span>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    step="0.5"
                    value={Number((music.fadeIn || 0).toFixed(1))}
                    onChange={(e) => onUpdateAudioSettings('music', { fadeIn: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="w-10 bg-transparent text-right text-white focus:outline-none"
                  />
                </label>
                <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0f1117] px-2 py-1 rounded border border-white/5">
                  <span>Fade Out (s)</span>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    step="0.5"
                    value={Number((music.fadeOut || 0).toFixed(1))}
                    onChange={(e) => onUpdateAudioSettings('music', { fadeOut: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="w-10 bg-transparent text-right text-white focus:outline-none"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDucking}
                  onChange={(e) => onUpdateAudioSettings('autoDucking', e.target.checked)}
                  className="rounded accent-indigo-500"
                />
                <span>Auto-Ducking (abaixar música na fala)</span>
              </label>
              <button
                onClick={() => seqMusicInputRef.current?.click()}
                className="w-full py-1 px-2 rounded bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/30 text-[11px] font-semibold text-sky-300 cursor-pointer"
              >
                + Adicionar Música ao Lado
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">Nenhuma música carregada</p>
          )}
        </div>

        {/* Extra Soundtracks & SFX */}
        <input
          ref={extraMusicInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onAddAudioTrack?.('music', e.target.files[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={sfxInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onAddAudioTrack?.('sfx', e.target.files[0]);
            e.target.value = '';
          }}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => extraMusicInputRef.current?.click()}
            className="py-1.5 px-2 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/30 text-[11px] font-semibold text-sky-300 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Music className="w-3.5 h-3.5" />
            <span>+ Trilha Sonora</span>
          </button>
          <button
            onClick={() => sfxInputRef.current?.click()}
            className="py-1.5 px-2 rounded-lg bg-amber-600/15 hover:bg-amber-600/25 border border-amber-500/30 text-[11px] font-semibold text-amber-300 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>+ Efeito (SFX)</span>
          </button>
        </div>

        {extraTracks.map((tr) => (
          <div key={tr.id} className="bg-[#1b1f2b] p-2.5 rounded-lg border border-white/5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                tr.kind === 'sfx' ? 'bg-amber-500/20 text-amber-300' : tr.kind === 'narration' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-sky-500/20 text-sky-300'
              }`}>
                {tr.kind === 'sfx' ? 'Efeito' : tr.kind === 'narration' ? 'Narração' : 'Trilha'}
              </span>
              <span className="text-[11px] text-slate-300 truncate flex-1">{tr.originalName}</span>
              <button
                onClick={() => onDeleteAudioTrack?.(tr.id)}
                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                title="Remover trilha"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Volume2 className="w-3 h-3 text-slate-400" />
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={tr.volume ?? 0.8}
                onChange={(e) => onUpdateAudioTrack?.(tr.id, { volume: parseFloat(e.target.value) })}
                className="flex-1 accent-amber-400"
              />
              <span className="text-[10px] font-mono text-slate-400 w-8 text-right">
                {Math.round((tr.volume ?? 0.8) * 100)}%
              </span>
            </div>
            <label className="flex items-center gap-2 text-[10px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(tr.loop)}
                onChange={(e) => onUpdateAudioTrack?.(tr.id, { loop: e.target.checked })}
                className="rounded accent-sky-500"
              />
              <span>{tr.loop ? 'Repetir (Loop)' : 'Parar no final dela'}</span>
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0f1117] px-2 py-1 rounded border border-white/5">
                <span>Fade In (s)</span>
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={Number((tr.fadeIn || 0).toFixed(1))}
                  onChange={(e) => onUpdateAudioTrack?.(tr.id, { fadeIn: Math.max(0, parseFloat(e.target.value) || 0) })}
                  className="w-10 bg-transparent text-right text-white focus:outline-none"
                />
              </label>
              <label className="text-[10px] text-slate-400 flex items-center justify-between bg-[#0f1117] px-2 py-1 rounded border border-white/5">
                <span>Fade Out (s)</span>
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={Number((tr.fadeOut || 0).toFixed(1))}
                  onChange={(e) => onUpdateAudioTrack?.(tr.id, { fadeOut: Math.max(0, parseFloat(e.target.value) || 0) })}
                  className="w-10 bg-transparent text-right text-white focus:outline-none"
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Section 3: Batch Tools */}
      <div className="p-4 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Wand2 className="w-3.5 h-3.5 text-amber-400" />
          3. Aplicar em Lote (Todas)
        </h2>

        <div className="space-y-2.5 bg-[#1b1f2b] p-3 rounded-lg border border-white/5">
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Movimento (Ken Burns)</label>
            <select
              value={batchMotion}
              onChange={(e) => setBatchMotion(e.target.value)}
              className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-slate-200"
            >
              {MOTION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Transição entre cenas</label>
            <select
              value={batchTransition}
              onChange={(e) => setBatchTransition(e.target.value)}
              className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-slate-200"
            >
              {TRANSITION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Transição (s)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="3"
                value={batchTransDur}
                onChange={(e) => setBatchTransDur(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-slate-200"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Duração/Cena (s)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="60"
                value={batchDuration}
                onChange={(e) => setBatchDuration(parseFloat(e.target.value) || 1)}
                className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-slate-200"
              />
            </div>
          </div>

          <button
            onClick={() => onApplyBatch({
              motion: batchMotion,
              transition: batchTransition,
              transitionDuration: batchTransDur,
              duration: batchDuration
            })}
            className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Aplicar em Todas ({project.scenes?.length || 0})</span>
          </button>

          {narration && project.scenes?.length > 0 && (
            <button
              onClick={onDistributeToNarration}
              className="w-full py-2 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-semibold text-emerald-300 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Distribuir pela Narração</span>
            </button>
          )}
        </div>

        {/* Fit mode */}
        <div className="bg-[#1b1f2b] p-3 rounded-lg border border-white/5">
          <label className="text-[11px] text-slate-400 flex items-center gap-1.5 mb-1.5">
            <Layers className="w-3.5 h-3.5" />
            Enquadramento das Imagens (16:9)
          </label>
          <select
            value={project.settings?.fitMode || 'cover'}
            onChange={(e) => onUpdateProjectSettings({ fitMode: e.target.value })}
            className="w-full bg-[#0f1117] border border-white/10 rounded px-2 py-1.5 text-xs text-slate-200"
          >
            <option value="cover">Preencher Tela (Cover / Sem bordas)</option>
            <option value="contain">Mostrar Inteira (Contain / Bordas pretas)</option>
          </select>
        </div>
      </div>
    </aside>
  );
}
