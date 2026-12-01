import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Film,
  FolderKanban,
  Download,
  FileJson,
  Check,
  Loader2,
  Combine,
  Bot,
  Undo2,
  Redo2
} from 'lucide-react';
import { computeSceneTimings, findSceneAtTime } from './utils/time';
import PreviewPlayer from './components/PreviewPlayer';
import LeftSidebar from './components/LeftSidebar';
import TimelinePanel from './components/TimelinePanel';
import ProjectModal from './components/ProjectModal';
import ExportModal from './components/ExportModal';
import MergeMp4Modal from './components/MergeMp4Modal';
import SceneInspector from './components/SceneInspector';
import AssistantModal from './components/AssistantModal';

export default function App() {
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [selectedSceneId, setSelectedSceneId] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [syncMode, setSyncMode] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving'
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showAssistantModal, setShowAssistantModal] = useState(false);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(null);
  const [isGeneratingSubs, setIsGeneratingSubs] = useState(false);
  const [copiedStyle, setCopiedStyle] = useState(null);
  const [copiedAudioClip, setCopiedAudioClip] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('motion');
  const [toast, setToast] = useState(null);

  const narrationAudioRef = useRef(null);
  const musicAudioRef = useRef(null);
  const extraAudioRefs = useRef({});
  const rafRef = useRef(null);
  const lastFrameTimeRef = useRef(null);
  const saveTimerRef = useRef(null);
  const historyRef = useRef([]);
  const futureRef = useRef([]);
  const lastHistoryPushRef = useRef(0);
  const [, setHistoryTick] = useState(0);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const timedScenes = useMemo(
    () => computeSceneTimings(project?.scenes || []),
    [project?.scenes]
  );

  const totalDuration = useMemo(() => {
    const scenesEnd = timedScenes.length > 0 ? timedScenes[timedScenes.length - 1].end : 0;
    const narrEnd = project?.audio?.narration
      ? (project.audio.narration.startOffset || 0) + (project.audio.narration.duration || 0)
      : 0;
    const tracksEnd = (project?.audio?.tracks || []).reduce(
      (max, tr) => Math.max(max, (tr.startOffset || 0) + (tr.duration || 0)),
      0
    );
    return Math.max(scenesEnd, narrEnd, tracksEnd);
  }, [timedScenes, project?.audio]);

  // Load projects on mount
  const fetchProjects = useCallback(async () => {
    const res = await fetch('/api/projects');
    const list = await res.json();
    setProjects(list);
    return list;
  }, []);

  const loadProject = useCallback(async (id) => {
    setIsPlaying(false);
    setCurrentTime(0);
    historyRef.current = [];
    futureRef.current = [];
    setHistoryTick((t) => t + 1);
    const res = await fetch(`/api/projects/${id}`);
    const data = await res.json();
    setProject(data);
    setSelectedSceneId(data.scenes?.[0]?.id || null);
  }, []);

  useEffect(() => {
    (async () => {
      const list = await fetchProjects();
      if (list.length > 0) {
        await loadProject(list[0].id);
      } else {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Meu Primeiro Projeto' })
        });
        const created = await res.json();
        setProject(created);
        await fetchProjects();
      }
    })();
  }, [fetchProjects, loadProject]);

  // Debounced auto-save with Undo/Redo history
  const persistProject = useCallback((updatedProject, { skipHistory = false } = {}) => {
    setProject((prev) => {
      if (!skipHistory && prev) {
        const now = Date.now();
        if (now - lastHistoryPushRef.current > 600) {
          historyRef.current = [...historyRef.current.slice(-39), prev];
          futureRef.current = [];
          lastHistoryPushRef.current = now;
          setHistoryTick((t) => t + 1);
        }
      }
      return updatedProject;
    });
    setSaveStatus('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      await fetch(`/api/projects/${updatedProject.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedProject)
      });
      setSaveStatus('saved');
    }, 500);
  }, []);

  const handleUndo = useCallback(() => {
    if (historyRef.current.length === 0 || !project) return;
    const prevSnapshot = historyRef.current[historyRef.current.length - 1];
    historyRef.current = historyRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current.slice(-39), project];
    setHistoryTick((t) => t + 1);
    persistProject(prevSnapshot, { skipHistory: true });
    showToast('Ação desfeita (Ctrl+Z)');
  }, [project, persistProject, showToast]);

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0 || !project) return;
    const nextSnapshot = futureRef.current[futureRef.current.length - 1];
    futureRef.current = futureRef.current.slice(0, -1);
    historyRef.current = [...historyRef.current.slice(-39), project];
    setHistoryTick((t) => t + 1);
    persistProject(nextSnapshot, { skipHistory: true });
    showToast('Ação refeita (Ctrl+Y)');
  }, [project, persistProject, showToast]);

  // Sync audio elements on seek, startOffset, or volume changes
  const syncAudioToTime = useCallback((t, playing) => {
    const narr = narrationAudioRef.current;
    const mus = musicAudioRef.current;
    const narrObj = project?.audio?.narration;
    const musObj = project?.audio?.music;
    const narrOffset = narrObj?.startOffset || 0;
    const narrTrim = narrObj?.trimStart || 0;
    const narrDur = narrObj?.duration || 0;
    const isNarrActive = Boolean(narrObj && t >= narrOffset && t < narrOffset + narrDur);

    const calcFade = (elapsed, dur, fi, fo) => {
      let m = 1;
      if (fi > 0 && elapsed < fi) m = Math.min(m, Math.max(0, elapsed / fi));
      if (fo > 0 && dur > 0 && elapsed > dur - fo) m = Math.min(m, Math.max(0, (dur - elapsed) / fo));
      return m;
    };

    if (narr && narrObj) {
      const elapsed = t - narrOffset;
      const fadeM = calcFade(elapsed, narrDur, narrObj.fadeIn || 0, narrObj.fadeOut || 0);
      narr.volume = Math.min(1, Math.max(0, (narrObj.volume ?? 1) * fadeM));
      if (isNarrActive) {
        const localT = narrTrim + elapsed;
        if (Math.abs(narr.currentTime - localT) > 0.35) narr.currentTime = localT;
        if (playing && narr.paused) narr.play().catch(() => {});
        if (!playing && !narr.paused) narr.pause();
      } else {
        if (!narr.paused) narr.pause();
      }
    }

    if (mus && musObj) {
      const musOffset = musObj.startOffset || 0;
      const musTrim = musObj.trimStart || 0;
      const musDur = musObj.duration || 0;
      const musLoop = musObj.loop !== false && musTrim === 0;
      const baseVol = musObj.volume ?? 0.25;
      const ducking = (project.audio.autoDucking ?? true) && isNarrActive;
      const elapsed = t - musOffset;
      const effDur = musLoop ? Math.max(0, totalDuration - musOffset) : musDur;
      const fadeM = calcFade(elapsed, effDur, musObj.fadeIn || 0, musObj.fadeOut || 0);
      mus.volume = Math.min(1, Math.max(0, (ducking ? baseVol * 0.45 : baseVol) * fadeM));
      const isMusActive = t >= musOffset && (musLoop || t < musOffset + musDur);
      if (isMusActive && musDur > 0) {
        const localT = musLoop ? elapsed % musDur : musTrim + elapsed;
        if (Math.abs(mus.currentTime - localT) > 0.35) mus.currentTime = localT;
        if (playing && mus.paused) mus.play().catch(() => {});
        if (!playing && !mus.paused) mus.pause();
      } else {
        if (!mus.paused) mus.pause();
      }
    }

    for (const tr of project?.audio?.tracks || []) {
      const el = extraAudioRefs.current[tr.id];
      if (!el) continue;
      const trOffset = tr.startOffset || 0;
      const trTrim = tr.trimStart || 0;
      const trDur = tr.duration || 0;
      const trLoop = Boolean(tr.loop) && trTrim === 0;
      const baseVol = tr.volume ?? 0.8;
      const ducking = tr.kind === 'music' && (project.audio?.autoDucking ?? true) && isNarrActive;
      const elapsed = t - trOffset;
      const effDur = trLoop ? Math.max(0, totalDuration - trOffset) : trDur;
      const fadeM = calcFade(elapsed, effDur, tr.fadeIn || 0, tr.fadeOut || 0);
      el.volume = Math.min(1, Math.max(0, (ducking ? baseVol * 0.45 : baseVol) * fadeM));
      const active = t >= trOffset && (trLoop || t < trOffset + trDur);
      if (active && trDur > 0) {
        const localT = trLoop ? elapsed % trDur : trTrim + elapsed;
        if (Math.abs(el.currentTime - localT) > 0.35) el.currentTime = localT;
        if (playing && el.paused) el.play().catch(() => {});
        if (!playing && !el.paused) el.pause();
      } else {
        if (!el.paused) el.pause();
      }
    }
  }, [project?.audio]);

  useEffect(() => {
    syncAudioToTime(currentTime, isPlaying);
  }, [currentTime, isPlaying, project?.audio, syncAudioToTime]);

  // Playback RAF loop
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now) => {
      if (lastFrameTimeRef.current == null) {
        lastFrameTimeRef.current = now;
      }
      const dt = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalDuration && totalDuration > 0) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, totalDuration]);

  const handleSeek = useCallback((t) => {
    setCurrentTime(t);
    syncAudioToTime(t, isPlaying);
  }, [isPlaying, syncAudioToTime]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((p) => !p);
  }, []);

  // Live Sync: mark end of current scene at currentTime & advance
  const handleMarkSync = useCallback(() => {
    if (!project || timedScenes.length === 0) return;
    const active = findSceneAtTime(timedScenes, currentTime);
    if (!active) return;

    const newDur = Number(Math.max(0.4, currentTime - active.start).toFixed(2));
    const nextScenes = project.scenes.map((s) =>
      s.id === active.id ? { ...s, duration: newDur } : s
    );
    const updated = { ...project, scenes: nextScenes };
    persistProject(updated);

    const nextScene = timedScenes[active.index + 1];
    if (nextScene) {
      setSelectedSceneId(nextScene.id);
    } else {
      setSyncMode(false);
      setIsPlaying(false);
      showToast('Todas as cenas foram sincronizadas!');
    }
  }, [project, timedScenes, currentTime, persistProject, showToast]);

  const handleDuplicateScene = useCallback((sceneId) => {
    if (!project?.scenes) return;
    const idx = project.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return;
    const orig = project.scenes[idx];
    const clone = {
      ...orig,
      id: Math.random().toString(36).slice(2, 10)
    };
    const nextScenes = [
      ...project.scenes.slice(0, idx + 1),
      clone,
      ...project.scenes.slice(idx + 1)
    ];
    persistProject({ ...project, scenes: nextScenes });
    setSelectedSceneId(clone.id);
    showToast('Cena duplicada!');
  }, [project, persistProject, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (syncMode && isPlaying) {
          handleMarkSync();
        } else {
          handleTogglePlay();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedSceneId) {
          handleDuplicateScene(selectedSceneId);
        }
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        if (selectedAudioTrack) {
          e.preventDefault();
          handleSplitAudio(selectedAudioTrack);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (selectedAudioTrack) {
          e.preventDefault();
          handleCopyAudio(selectedAudioTrack);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selectedSceneId) {
          handleDeleteScene(selectedSceneId);
        } else if (selectedAudioTrack) {
          if (selectedAudioTrack.startsWith('track:')) {
            handleDeleteAudioTrack(selectedAudioTrack.slice(6));
          } else {
            handleDeleteAudio(selectedAudioTrack);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [syncMode, isPlaying, handleMarkSync, handleTogglePlay, selectedSceneId, selectedAudioTrack, handleDuplicateScene, handleUndo, handleRedo]);

  // Handlers for sidebar actions
  const handleImportFolder = async (folderPath) => {
    setIsUploading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/import-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao importar pasta');
      setProject(data.project);
      showToast(`${data.added} imagens importadas com sucesso!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadImages = async (fileList, targetSceneId = null) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      if (targetSceneId) formData.append('targetSceneId', targetSceneId);
      for (const f of fileList) formData.append('files', f);
      const res = await fetch(`/api/projects/${project.id}/images`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar imagens');
      setProject(data.project);
      showToast(`${data.added} imagens adicionadas!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadVideos = async (fileList) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      for (const f of fileList) formData.append('files', f);
      const res = await fetch(`/api/projects/${project.id}/videos`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar vídeos');
      setProject(data.project);
      showToast(`${data.added} vídeo(s) adicionado(s) como cenas!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleImportImageUrl = useCallback(async (url, targetSceneId = null) => {
    if (!project) return;
    setIsUploading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/import-image-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, targetSceneId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao importar imagem da web');
      setProject(data.project);
      if (data.scene?.id) setSelectedSceneId(data.scene.id);
      showToast('Imagem colada/importada como nova cena!');
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  }, [project, showToast]);

  const handlePasteFromClipboardButton = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          const file = new File([blob], `colada_${Date.now()}.${ext}`, { type: imgType });
          await handleUploadImages([file]);
          return;
        }
      }
      const txt = await navigator.clipboard.readText();
      if (txt && (txt.startsWith('http://') || txt.startsWith('https://') || txt.startsWith('data:image/'))) {
        await handleImportImageUrl(txt.trim());
        return;
      }
      showToast('Nenhuma imagem encontrada na área de transferência. Use Ctrl+V.');
    } catch {
      showToast('Aperte Ctrl+V no teclado para colar a imagem direto!');
    }
  };

  // Global Ctrl+V paste listener for images copied from websites/generators
  useEffect(() => {
    const onPaste = async (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        await handleUploadImages(imageFiles);
        return;
      }

      const text = e.clipboardData.getData('text/plain')?.trim();
      if (text && (text.startsWith('data:image/') || /^https?:\/\/.+\.(png|jpg|jpeg|webp|gif|avif|bmp)/i.test(text))) {
        e.preventDefault();
        await handleImportImageUrl(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [project, handleImportImageUrl]);

  const handleUploadAudio = async (type, file) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`/api/projects/${project.id}/audio/${type}`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar áudio');
      setProject(data.project);
      showToast(`${type === 'narration' ? 'Narração' : 'Música'} carregada!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleApplyBatch = ({ motion, transition, transitionDuration, duration }) => {
    const nextScenes = (project.scenes || []).map((s) => ({
      ...s,
      motion,
      transition,
      transitionDuration,
      duration
    }));
    persistProject({
      ...project,
      settings: {
        ...project.settings,
        defaultMotion: motion,
        defaultTransition: transition,
        defaultTransitionDuration: transitionDuration,
        defaultDuration: duration
      },
      scenes: nextScenes
    });
    showToast(`Configurações aplicadas em ${nextScenes.length} cenas!`);
  };

  const handleDistributeToNarration = () => {
    const narrDur = project.audio?.narration?.duration;
    const count = project.scenes?.length || 0;
    if (!narrDur || count === 0) return;
    const perScene = Number(Math.max(0.5, narrDur / count).toFixed(2));
    const nextScenes = project.scenes.map((s) => ({ ...s, duration: perScene }));
    persistProject({ ...project, scenes: nextScenes });
    showToast(`Distribuído: ${perScene}s por imagem para cobrir ${narrDur.toFixed(1)}s de narração.`);
  };

  const handleUpdateAudioSettings = (type, patch) => {
    if (type === 'autoDucking') {
      persistProject({
        ...project,
        audio: { ...project.audio, autoDucking: patch }
      });
    } else {
      persistProject({
        ...project,
        audio: {
          ...project.audio,
          [type]: { ...project.audio[type], ...patch }
        }
      });
    }
  };

  const handleUpdateProjectSettings = async (patch) => {
    const updated = {
      ...project,
      settings: { ...project.settings, ...patch }
    };
    persistProject(updated);
  };

  const handleUpdateScene = (sceneId, patch) => {
    const nextScenes = project.scenes.map((s) =>
      s.id === sceneId ? { ...s, ...patch } : s
    );
    persistProject({ ...project, scenes: nextScenes });
  };

  const handleDeleteScene = (sceneId) => {
    const nextScenes = project.scenes.filter((s) => s.id !== sceneId);
    persistProject({ ...project, scenes: nextScenes });
    if (selectedSceneId === sceneId) setSelectedSceneId(null);
    showToast('Cena removida!');
  };

  const handleReorderScene = (fromIdx, toIdx) => {
    if (!project?.scenes || fromIdx === toIdx) return;
    const copy = [...project.scenes];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    persistProject({ ...project, scenes: copy });
    showToast(`Cena movida da posição #${fromIdx + 1} para #${toIdx + 1}`);
  };

  const handleDeleteAudio = async (type) => {
    const res = await fetch(`/api/projects/${project.id}/audio/${type}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.project) {
      setProject(data.project);
      setSelectedAudioTrack(null);
      showToast(`${type === 'narration' ? 'Narração' : 'Música'} removida!`);
    }
  };

  const handleAddAudioTrack = async (kind, file, opts = {}) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('kind', kind);
      formData.append('sequential', String(Boolean(opts.sequential)));
      formData.append('loop', String(Boolean(opts.loop)));
      formData.append('file', file);
      const res = await fetch(`/api/projects/${project.id}/audio-tracks`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao adicionar trilha');
      setProject(data.project);
      showToast(`${kind === 'sfx' ? 'Efeito sonoro' : kind === 'narration' ? 'Narração em sequência' : 'Trilha sonora'} adicionado!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleUpdateAudioTrack = (trackId, patch) => {
    const tracks = (project.audio?.tracks || []).map((t) =>
      t.id === trackId ? { ...t, ...patch } : t
    );
    persistProject({
      ...project,
      audio: { ...project.audio, tracks }
    });
  };

  const handleDeleteAudioTrack = async (trackId) => {
    const res = await fetch(`/api/projects/${project.id}/audio-tracks/${trackId}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.project) {
      setProject(data.project);
      setSelectedAudioTrack(null);
      showToast('Trilha removida!');
    }
  };

  const getAudioClipByKey = (trackKey) => {
    if (!project?.audio || !trackKey) return null;
    if (trackKey === 'narration') return project.audio.narration;
    if (trackKey === 'music') return project.audio.music;
    if (trackKey.startsWith('track:')) {
      const id = trackKey.slice(6);
      return (project.audio.tracks || []).find((t) => t.id === id) || null;
    }
    return null;
  };

  const handleSplitAudio = (trackKey) => {
    const clip = getAudioClipByKey(trackKey);
    if (!clip) return;
    const start = clip.startOffset || 0;
    const dur = clip.duration || 0;
    if (currentTime <= start + 0.2 || currentTime >= start + dur - 0.2) {
      showToast('Coloque a linha vermelha no meio do áudio para cortar!');
      return;
    }

    const leftDur = Number((currentTime - start).toFixed(2));
    const rightDur = Number((dur - leftDur).toFixed(2));
    const rightTrim = Number(((clip.trimStart || 0) + leftDur).toFixed(2));
    const rightClip = {
      ...clip,
      id: Math.random().toString(36).slice(2, 10),
      kind: trackKey === 'narration' ? 'narration' : trackKey === 'music' ? 'music' : (clip.kind || 'music'),
      startOffset: Number(currentTime.toFixed(2)),
      trimStart: rightTrim,
      duration: rightDur,
      loop: false
    };

    const nextAudio = { ...project.audio };
    const tracks = [...(nextAudio.tracks || [])];

    if (trackKey === 'narration') {
      nextAudio.narration = { ...clip, duration: leftDur, loop: false };
      tracks.push(rightClip);
    } else if (trackKey === 'music') {
      nextAudio.music = { ...clip, duration: leftDur, loop: false };
      tracks.push(rightClip);
    } else {
      const id = trackKey.slice(6);
      const idx = tracks.findIndex((t) => t.id === id);
      if (idx !== -1) {
        tracks[idx] = { ...clip, duration: leftDur, loop: false };
        tracks.splice(idx + 1, 0, rightClip);
      }
    }

    nextAudio.tracks = tracks;
    persistProject({ ...project, audio: nextAudio });
    setSelectedAudioTrack(`track:${rightClip.id}`);
    showToast(`Áudio cortado em ${currentTime.toFixed(1)}s!`);
  };

  const handleCopyAudio = (trackKey) => {
    const clip = getAudioClipByKey(trackKey);
    if (!clip) return;
    setCopiedAudioClip({
      ...clip,
      kind: trackKey === 'narration' ? 'narration' : trackKey === 'music' ? 'music' : (clip.kind || 'music')
    });
    showToast('Trecho de áudio copiado! Mova a linha vermelha e clique em Colar na Linha.');
  };

  const handlePasteAudio = () => {
    if (!copiedAudioClip) return;
    const newClip = {
      ...copiedAudioClip,
      id: Math.random().toString(36).slice(2, 10),
      startOffset: Number(currentTime.toFixed(2)),
      loop: false
    };
    const tracks = [...(project.audio?.tracks || []), newClip];
    persistProject({
      ...project,
      audio: { ...project.audio, tracks }
    });
    setSelectedAudioTrack(`track:${newClip.id}`);
    showToast(`Trecho colado em ${currentTime.toFixed(1)}s!`);
  };

  const handleAutoSubtitles = async (model = 'base') => {
    setIsGeneratingSubs(true);
    showToast('Gerando legendas automáticas com IA local... aguarde alguns instantes.');
    try {
      const res = await fetch(`/api/projects/${project.id}/auto-subtitles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar legendas');
      setProject(data.project);
      setInspectorTab('caption');
      showToast(`${data.count} legendas geradas e aplicadas nas cenas!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setIsGeneratingSubs(false);
    }
  };

  const handleCopyStyle = (sceneId) => {
    const s = project.scenes.find((item) => item.id === sceneId);
    if (!s) return;
    setCopiedStyle({
      motion: s.motion,
      transition: s.transition,
      transitionDuration: s.transitionDuration,
      duration: s.duration
    });
    showToast('Estilo copiado! Selecione outra cena e clique em Colar Estilo.');
  };

  const handlePasteStyle = (sceneId) => {
    if (!copiedStyle) return;
    const nextScenes = project.scenes.map((s) =>
      s.id === sceneId ? { ...s, ...copiedStyle } : s
    );
    persistProject({ ...project, scenes: nextScenes });
    showToast('Estilo colado na cena!');
  };

  const handleApplyCaptionStyleAll = (captionStyle) => {
    const nextScenes = (project.scenes || []).map((s) => ({
      ...s,
      ...captionStyle
    }));
    persistProject({ ...project, scenes: nextScenes });
    showToast(`Estilo de legenda aplicado em todas as ${nextScenes.length} cenas!`);
  };

  const handleAddTitleScene = () => {
    const newScene = {
      id: Math.random().toString(36).slice(2, 10),
      type: 'title',
      bgColor: '#111827',
      caption: 'Novo Título ou Legenda',
      captionPosition: 'center',
      captionSize: 'lg',
      duration: project.settings?.defaultDuration || 3.5,
      motion: 'static',
      transition: project.settings?.defaultTransition || 'fade',
      transitionDuration: project.settings?.defaultTransitionDuration ?? 0.5
    };
    const scenes = project.scenes || [];
    const selIdx = selectedSceneId ? scenes.findIndex((s) => s.id === selectedSceneId) : -1;
    const nextScenes = selIdx !== -1
      ? [...scenes.slice(0, selIdx + 1), newScene, ...scenes.slice(selIdx + 1)]
      : [...scenes, newScene];
    persistProject({ ...project, scenes: nextScenes });
    setSelectedSceneId(newScene.id);
    setInspectorTab('caption');
    showToast(selIdx !== -1 ? `Nova cena criada após a Cena #${selIdx + 1}!` : 'Nova cena de título criada!');
  };

  const handleImportSrt = async (file) => {
    const text = await file.text();
    const blocks = text.trim().split(/\r?\n\r?\n+/);
    const parseSrtTime = (str) => {
      const m = str.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
      if (!m) return 0;
      return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
    };

    const cues = [];
    for (const block of blocks) {
      const lines = block.split(/\r?\n/);
      const timeLine = lines.find((l) => l.includes('-->'));
      if (!timeLine) continue;
      const [startStr, endStr] = timeLine.split('-->').map((s) => s.trim());
      const start = parseSrtTime(startStr);
      const end = parseSrtTime(endStr);
      const timeIdx = lines.indexOf(timeLine);
      const captionText = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (captionText) cues.push({ start, end, mid: (start + end) / 2, text: captionText });
    }

    if (cues.length === 0) {
      showToast('Nenhuma legenda encontrada no arquivo .SRT.');
      return;
    }

    const updatedScenes = project.scenes.map((s, idx) => {
      const ts = timedScenes[idx];
      if (!ts) return s;
      const matching = cues.filter((c) => c.mid >= ts.start && c.mid < ts.end);
      if (matching.length === 0) return s;
      return {
        ...s,
        caption: matching.length <= 2 ? matching.map((m) => m.text).join('\n') : '',
        captionCues: matching,
        captionPosition: s.captionPosition || 'bottom',
        captionSize: s.captionSize || 'md'
      };
    });

    persistProject({ ...project, scenes: updatedScenes });
    showToast(`${cues.length} legendas importadas e distribuídas nas cenas!`);
  };

  if (!project) {
    return (
      <div className="h-screen w-screen bg-[#0f1117] flex items-center justify-center text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin mr-2 text-indigo-400" />
        Carregando Local Vids...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f1117] overflow-hidden">
      {/* Hidden audio players synced to timeline */}
      {project.audio?.narration?.filename && (
        <audio
          ref={narrationAudioRef}
          src={`/api/media/${project.id}/media/${project.audio.narration.filename}`}
          preload="auto"
        />
      )}
      {project.audio?.music?.filename && (
        <audio
          ref={musicAudioRef}
          src={`/api/media/${project.id}/media/${project.audio.music.filename}`}
          preload="auto"
        />
      )}
      {(project.audio?.tracks || []).map((tr) => (
        <audio
          key={tr.id}
          ref={(el) => {
            if (el) extraAudioRefs.current[tr.id] = el;
            else delete extraAudioRefs.current[tr.id];
          }}
          src={`/api/media/${project.id}/media/${tr.filename}`}
          preload="auto"
        />
      ))}

      {/* Top Header */}
      <header className="h-14 shrink-0 bg-[#141720] border-b border-white/10 px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
            <Film className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm tracking-tight text-white">Local Vids</span>
          <span className="text-slate-600">/</span>
          <input
            type="text"
            value={project.name}
            onChange={(e) => persistProject({ ...project, name: e.target.value })}
            className="bg-transparent hover:bg-white/5 focus:bg-[#0b0d13] border border-transparent focus:border-indigo-500 rounded px-2 py-1 text-sm font-medium text-slate-200 focus:outline-none"
          />
          <span className="text-[11px] text-slate-500 flex items-center gap-1 ml-1">
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Check className="w-3 h-3 text-emerald-400" /> Salvo local
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 mr-1">
            <button
              onClick={handleUndo}
              disabled={historyRef.current.length === 0}
              title="Desfazer (Ctrl+Z)"
              className="p-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] disabled:opacity-30 border border-white/10 text-slate-200 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={futureRef.current.length === 0}
              title="Refazer (Ctrl+Y)"
              className="p-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] disabled:opacity-30 border border-white/10 text-slate-200 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={async () => {
              await fetchProjects();
              setShowProjectsModal(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <FolderKanban className="w-4 h-4 text-indigo-400" />
            <span>Projetos</span>
          </button>

          <a
            href={`/api/projects/${project.id}/export-json`}
            className="px-3 py-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5"
            title="Baixar arquivo do projeto (.localvids.json)"
          >
            <FileJson className="w-4 h-4 text-amber-400" />
            <span>Backup JSON</span>
          </a>

          <button
            onClick={() => setShowAssistantModal(true)}
            className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-xs font-semibold text-purple-200 flex items-center gap-1.5 cursor-pointer"
            title="Abrir Assistente Local Vids"
          >
            <Bot className="w-4 h-4 text-purple-300" />
            <span>Assistente</span>
          </button>

          <button
            onClick={() => setShowMergeModal(true)}
            className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
            title="Juntar partes MP4 exportadas do Google Vids"
          >
            <Combine className="w-4 h-4" />
            <span>Juntar MP4s</span>
          </button>

          <button
            onClick={() => {
              setIsPlaying(false);
              setShowExportModal(true);
            }}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar MP4</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0">
        <LeftSidebar
          project={project}
          isUploading={isUploading}
          onImportFolder={handleImportFolder}
          onUploadImages={handleUploadImages}
          onUploadVideos={handleUploadVideos}
          onUploadAudio={handleUploadAudio}
          onAddAudioTrack={handleAddAudioTrack}
          onUpdateAudioTrack={handleUpdateAudioTrack}
          onDeleteAudioTrack={handleDeleteAudioTrack}
          onApplyBatch={handleApplyBatch}
          onDistributeToNarration={handleDistributeToNarration}
          onUpdateAudioSettings={handleUpdateAudioSettings}
          onUpdateProjectSettings={handleUpdateProjectSettings}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <PreviewPlayer
            projectId={project.id}
            timedScenes={timedScenes}
            totalDuration={totalDuration}
            currentTime={currentTime}
            isPlaying={isPlaying}
            syncMode={syncMode}
            fitMode={project.settings?.fitMode || 'cover'}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onMarkSync={handleMarkSync}
            onToggleSyncMode={() => setSyncMode((s) => !s)}
            onSelectScene={setSelectedSceneId}
            onOpenInspectorTab={setInspectorTab}
            onUpdateScene={handleUpdateScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onAddTitleScene={handleAddTitleScene}
            onDropFiles={(files, targetId) => handleUploadImages(files, targetId ?? selectedSceneId)}
            onDropVideos={handleUploadVideos}
            onDropImageUrl={(url, targetId) => handleImportImageUrl(url, targetId ?? selectedSceneId)}
            onPasteFromMenu={handlePasteFromClipboardButton}
          />

          <TimelinePanel
            projectId={project.id}
            timedScenes={timedScenes}
            totalDuration={totalDuration}
            currentTime={currentTime}
            selectedSceneId={selectedSceneId}
            selectedAudioTrack={selectedAudioTrack}
            narration={project.audio?.narration}
            music={project.audio?.music}
            extraTracks={project.audio?.tracks || []}
            copiedStyle={copiedStyle}
            copiedAudioClip={copiedAudioClip}
            onSelectScene={setSelectedSceneId}
            onSelectAudioTrack={setSelectedAudioTrack}
            onSeek={handleSeek}
            onUpdateScene={handleUpdateScene}
            onDeleteScene={handleDeleteScene}
            onDeleteAudio={handleDeleteAudio}
            onUpdateAudioOffset={(type, startOffset) => handleUpdateAudioSettings(type, { startOffset })}
            onUpdateAudioSettings={handleUpdateAudioSettings}
            onUpdateAudioTrack={handleUpdateAudioTrack}
            onDeleteAudioTrack={handleDeleteAudioTrack}
            onSplitAudio={handleSplitAudio}
            onCopyAudio={handleCopyAudio}
            onPasteAudio={handlePasteAudio}
            onReorderScene={handleReorderScene}
            onDropFilesOnScene={(files, sceneId) => handleUploadImages(files, sceneId)}
            onDuplicateScene={handleDuplicateScene}
            onCopyStyle={handleCopyStyle}
            onPasteStyle={handlePasteStyle}
            onAddTitleScene={handleAddTitleScene}
            onOpenInspectorTab={setInspectorTab}
          />
        </div>

        <SceneInspector
          selectedScene={timedScenes.find((s) => s.id === selectedSceneId) || null}
          activeTab={inspectorTab}
          copiedStyle={copiedStyle}
          isGeneratingSubs={isGeneratingSubs}
          onChangeTab={setInspectorTab}
          onAddTitleScene={handleAddTitleScene}
          onUpdateScene={handleUpdateScene}
          onDeleteScene={handleDeleteScene}
          onDuplicateScene={handleDuplicateScene}
          onCopyStyle={handleCopyStyle}
          onPasteStyle={handlePasteStyle}
          onImportSrt={handleImportSrt}
          onAutoSubtitles={handleAutoSubtitles}
          onApplyCaptionStyleAll={handleApplyCaptionStyleAll}
        />
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-indigo-600 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold border border-white/15">
          {toast}
        </div>
      )}

      {/* Modals */}
      {showProjectsModal && (
        <ProjectModal
          projects={projects}
          currentProjectId={project.id}
          onClose={() => setShowProjectsModal(false)}
          onSelectProject={async (id) => {
            await loadProject(id);
            setShowProjectsModal(false);
          }}
          onCreateProject={async (name) => {
            const res = await fetch('/api/projects', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name })
            });
            const created = await res.json();
            await fetchProjects();
            await loadProject(created.id);
            setShowProjectsModal(false);
          }}
          onDeleteProject={async (id) => {
            await fetch(`/api/projects/${id}`, { method: 'DELETE' });
            const list = await fetchProjects();
            if (id === project.id && list.length > 0) {
              await loadProject(list[0].id);
            }
          }}
        />
      )}

      {showExportModal && (
        <ExportModal
          project={project}
          onUpdateSettings={handleUpdateProjectSettings}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {showMergeModal && (
        <MergeMp4Modal
          projectId={project.id}
          onAddAsScenes={handleUploadVideos}
          onClose={() => setShowMergeModal(false)}
        />
      )}

      {showAssistantModal && (
        <AssistantModal
          project={project}
          totalDuration={totalDuration}
          onClose={() => setShowAssistantModal(false)}
          onAutoSubtitles={handleAutoSubtitles}
          onDistributeToNarration={handleDistributeToNarration}
          onApplySmartPreset={() =>
            handleApplyBatch({
              motion: 'random',
              transition: 'fade',
              transitionDuration: 0.5,
              duration: project.settings?.defaultDuration || 3.5
            })
          }
        />
      )}
    </div>
  );
}
