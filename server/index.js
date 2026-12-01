import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import {
  generateThumbnail,
  generateVideoThumbnail,
  getMediaDuration,
  extractWaveformPeaks,
  renderProject,
  mergeMp4Parts,
  runProcess
} from './ffmpegUtils.js';
import ffmpegPath from 'ffmpeg-static';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PROJECTS_DIR = path.join(ROOT_DIR, 'projects');
fs.mkdirSync(PROJECTS_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.avif', '.jfif', '.tiff', '.tif', '.heic', '.heif', '.svg', '.ico']);
const WEB_SAFE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']);

function naturalSort(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function getProjectDir(id) {
  return path.join(PROJECTS_DIR, id);
}

function readProjectJson(id) {
  const pFile = path.join(getProjectDir(id), 'project.json');
  if (!fs.existsSync(pFile)) return null;
  return JSON.parse(fs.readFileSync(pFile, 'utf8'));
}

function writeProjectJson(id, data) {
  const pDir = getProjectDir(id);
  fs.mkdirSync(pDir, { recursive: true });
  fs.mkdirSync(path.join(pDir, 'media'), { recursive: true });
  fs.mkdirSync(path.join(pDir, 'thumbs'), { recursive: true });
  fs.mkdirSync(path.join(pDir, 'exports'), { recursive: true });
  data.updatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(pDir, 'project.json'), JSON.stringify(data, null, 2), 'utf8');
}

const upload = multer({
  dest: path.join(ROOT_DIR, 'tmp_uploads'),
  limits: { fileSize: 500 * 1024 * 1024 }
});

// List all projects
app.get('/api/projects', (req, res) => {
  const entries = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const p = readProjectJson(e.name);
    if (p) {
      list.push({
        id: p.id,
        name: p.name,
        updatedAt: p.updatedAt,
        sceneCount: (p.scenes || []).length,
        hasNarration: Boolean(p.audio?.narration?.filename),
        hasMusic: Boolean(p.audio?.music?.filename),
        coverThumb: p.scenes?.[0]?.thumb || null
      });
    }
  }
  list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json(list);
});

// Create project
app.post('/api/projects', (req, res) => {
  const id = uuidv4().slice(0, 8);
  const project = {
    id,
    name: req.body?.name || 'Novo Projeto Vids',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    settings: {
      resolution: '1920x1080',
      fps: 30,
      fitMode: 'cover',
      defaultDuration: 3.5,
      defaultMotion: 'random',
      defaultTransition: 'fade',
      defaultTransitionDuration: 0.5
    },
    audio: {
      narration: null,
      music: null,
      autoDucking: true
    },
    scenes: []
  };
  writeProjectJson(id, project);
  res.json(project);
});

// Get project
app.get('/api/projects/:id', (req, res) => {
  const p = readProjectJson(req.params.id);
  if (!p) return res.status(404).json({ error: 'Projeto não encontrado' });
  res.json(p);
});

// Save project
app.put('/api/projects/:id', (req, res) => {
  const existing = readProjectJson(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Projeto não encontrado' });
  const updated = { ...existing, ...req.body, id: req.params.id };
  writeProjectJson(req.params.id, updated);
  res.json(updated);
});

// Delete project
app.delete('/api/projects/:id', (req, res) => {
  const dir = getProjectDir(req.params.id);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  res.json({ ok: true });
});

// Export project JSON
app.get('/api/projects/:id/export-json', (req, res) => {
  const p = readProjectJson(req.params.id);
  if (!p) return res.status(404).json({ error: 'Projeto não encontrado' });
  res.setHeader('Content-Disposition', `attachment; filename="${p.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.localvids.json"`);
  res.json(p);
});

// Import images via upload (supports hundreds of files)
app.post('/api/projects/:id/images', upload.array('files', 2000), async (req, res) => {
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    const pDir = getProjectDir(req.params.id);
    const files = (req.files || []).sort((a, b) => naturalSort(a.originalname, b.originalname));
    const newScenes = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase() || (file.mimetype?.includes('png') ? '.png' : '.jpg');
      const isImage = IMAGE_EXTS.has(ext) || (file.mimetype && file.mimetype.startsWith('image/'));
      if (!isImage) {
        fs.unlinkSync(file.path);
        continue;
      }

      const baseSafe = (file.originalname || 'pasted_image.png').replace(/[^a-zA-Z0-9._-]/g, '_');
      let uniqueName = `${uuidv4().slice(0, 8)}_${baseSafe}`;
      let destPath = path.join(pDir, 'media', uniqueName);

      if (WEB_SAFE_IMAGE_EXTS.has(ext)) {
        fs.renameSync(file.path, destPath);
      } else {
        // Normalize exotic formats (avif, jfif, tiff, bmp, heic, etc.) to PNG via ffmpeg
        uniqueName = `${uuidv4().slice(0, 8)}_${path.parse(baseSafe).name}.png`;
        destPath = path.join(pDir, 'media', uniqueName);
        try {
          await runProcess(ffmpegPath, ['-y', '-i', file.path, destPath]);
          fs.unlinkSync(file.path);
        } catch {
          fs.renameSync(file.path, destPath);
        }
      }

      const thumbName = `${uniqueName}.jpg`;
      const thumbPath = path.join(pDir, 'thumbs', thumbName);
      try {
        await generateThumbnail(destPath, thumbPath);
      } catch {
        fs.copyFileSync(destPath, thumbPath);
      }

      newScenes.push({
        id: uuidv4().slice(0, 8),
        filename: uniqueName,
        thumb: thumbName,
        originalName: file.originalname || uniqueName,
        duration: project.settings?.defaultDuration || 3.5,
        motion: project.settings?.defaultMotion || 'random',
        transition: project.settings?.defaultTransition || 'fade',
        transitionDuration: project.settings?.defaultTransitionDuration ?? 0.5
      });
    }

    const targetSceneId = req.body?.targetSceneId || null;
    const existingScenes = [...(project.scenes || [])];
    const targetIdx = targetSceneId ? existingScenes.findIndex((s) => s.id === targetSceneId) : -1;

    if (targetIdx !== -1 && newScenes.length > 0) {
      const target = existingScenes[targetIdx];
      if (target.type === 'title' && !target.filename) {
        // Fill the blank title scene with the first image, insert rest after
        const [first, ...rest] = newScenes;
        const filled = {
          ...target,
          ...first,
          id: target.id,
          type: 'image',
          duration: target.duration,
          transition: target.transition,
          transitionDuration: target.transitionDuration
        };
        existingScenes.splice(targetIdx, 1, filled, ...rest);
      } else {
        existingScenes.splice(targetIdx + 1, 0, ...newScenes);
      }
      project.scenes = existingScenes;
    } else {
      project.scenes = [...existingScenes, ...newScenes];
    }

    writeProjectJson(req.params.id, project);
    res.json({ added: newScenes.length, project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Import image from URL or data:image base64 (for dragging/pasting from websites)
app.post('/api/projects/:id/import-image-url', async (req, res) => {
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    const { url, targetSceneId } = req.body || {};
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'URL de imagem inválida.' });
    }

    const pDir = getProjectDir(req.params.id);
    const tmpFile = path.join(ROOT_DIR, 'tmp_uploads', `url_${uuidv4().slice(0, 8)}`);
    fs.mkdirSync(path.dirname(tmpFile), { recursive: true });

    let ext = '.png';
    if (url.startsWith('data:image/')) {
      const m = url.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (!m) return res.status(400).json({ error: 'Data URL inválida.' });
      ext = m[1].includes('jpeg') || m[1].includes('jpg') ? '.jpg' : m[1].includes('webp') ? '.webp' : '.png';
      fs.writeFileSync(tmpFile, Buffer.from(m[2], 'base64'));
    } else if (url.startsWith('http://') || url.startsWith('https://')) {
      const resp = await fetch(url);
      if (!resp.ok) return res.status(400).json({ error: `Erro ao baixar imagem (${resp.status})` });
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg';
      else if (ct.includes('webp')) ext = '.webp';
      else if (ct.includes('png')) ext = '.png';
      const buf = Buffer.from(await resp.arrayBuffer());
      fs.writeFileSync(tmpFile, buf);
    } else {
      return res.status(400).json({ error: 'Formato de link não suportado.' });
    }

    const uniqueName = `web_${uuidv4().slice(0, 8)}.png`;
    const destPath = path.join(pDir, 'media', uniqueName);
    try {
      await runProcess(ffmpegPath, ['-y', '-i', tmpFile, destPath]);
      fs.unlinkSync(tmpFile);
    } catch {
      const fallbackName = `web_${uuidv4().slice(0, 8)}${ext}`;
      fs.renameSync(tmpFile, path.join(pDir, 'media', fallbackName));
    }

    const finalPath = fs.existsSync(destPath) ? destPath : path.join(pDir, 'media', uniqueName);
    const thumbName = `${uniqueName}.jpg`;
    const thumbPath = path.join(pDir, 'thumbs', thumbName);
    try {
      await generateThumbnail(finalPath, thumbPath);
    } catch {
      fs.copyFileSync(finalPath, thumbPath);
    }

    const newScene = {
      id: uuidv4().slice(0, 8),
      filename: uniqueName,
      thumb: thumbName,
      originalName: 'Imagem da Web',
      duration: project.settings?.defaultDuration || 3.5,
      motion: project.settings?.defaultMotion || 'random',
      transition: project.settings?.defaultTransition || 'fade',
      transitionDuration: project.settings?.defaultTransitionDuration ?? 0.5
    };

    const existingScenes = [...(project.scenes || [])];
    const targetIdx = targetSceneId ? existingScenes.findIndex((s) => s.id === targetSceneId) : -1;
    let finalScene = newScene;

    if (targetIdx !== -1) {
      const target = existingScenes[targetIdx];
      if (target.type === 'title' && !target.filename) {
        finalScene = {
          ...target,
          ...newScene,
          id: target.id,
          type: 'image',
          duration: target.duration,
          transition: target.transition,
          transitionDuration: target.transitionDuration
        };
        existingScenes.splice(targetIdx, 1, finalScene);
      } else {
        existingScenes.splice(targetIdx + 1, 0, newScene);
      }
      project.scenes = existingScenes;
    } else {
      project.scenes = [...existingScenes, newScene];
    }

    writeProjectJson(req.params.id, project);
    res.json({ added: 1, scene: finalScene, project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Import videos as editable scenes
app.post('/api/projects/:id/videos', upload.array('files', 100), async (req, res) => {
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    const pDir = getProjectDir(req.params.id);
    const files = (req.files || []).sort((a, b) => naturalSort(a.originalname, b.originalname));
    const newScenes = [];

    for (const file of files) {
      const uniqueName = `vid_${uuidv4().slice(0, 8)}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const destPath = path.join(pDir, 'media', uniqueName);
      fs.renameSync(file.path, destPath);

      const duration = await getMediaDuration(destPath) || 5;
      const thumbName = `${uniqueName}.jpg`;
      const thumbPath = path.join(pDir, 'thumbs', thumbName);
      try {
        await generateVideoThumbnail(destPath, thumbPath);
      } catch {
        // ignore thumb error
      }

      newScenes.push({
        id: uuidv4().slice(0, 8),
        type: 'video',
        filename: uniqueName,
        thumb: thumbName,
        originalName: file.originalname,
        duration: Number(duration.toFixed(2)),
        volume: 1.0,
        motion: 'static',
        transition: project.settings?.defaultTransition || 'fade',
        transitionDuration: project.settings?.defaultTransitionDuration ?? 0.5
      });
    }

    const targetSceneId = req.body?.targetSceneId || null;
    const existingScenes = [...(project.scenes || [])];
    const targetIdx = targetSceneId ? existingScenes.findIndex((s) => s.id === targetSceneId) : -1;

    if (targetIdx !== -1 && newScenes.length > 0) {
      const target = existingScenes[targetIdx];
      if (target.type === 'title' && !target.filename) {
        // Fill the blank title scene with the first image, insert rest after
        const [first, ...rest] = newScenes;
        const filled = {
          ...target,
          ...first,
          id: target.id,
          type: 'image',
          duration: target.duration,
          transition: target.transition,
          transitionDuration: target.transitionDuration
        };
        existingScenes.splice(targetIdx, 1, filled, ...rest);
      } else {
        existingScenes.splice(targetIdx + 1, 0, ...newScenes);
      }
      project.scenes = existingScenes;
    } else {
      project.scenes = [...existingScenes, ...newScenes];
    }

    writeProjectJson(req.params.id, project);
    res.json({ added: newScenes.length, project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Import images directly from a local Windows folder path (ultra-fast for 432+ images)
app.post('/api/projects/:id/import-folder', async (req, res) => {
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    const folderPath = (req.body?.folderPath || '').trim().replace(/^["']|["']$/g, '');
    if (!folderPath || !fs.existsSync(folderPath)) {
      return res.status(400).json({ error: 'Pasta não encontrada no computador.' });
    }

    const pDir = getProjectDir(req.params.id);
    const entries = fs.readdirSync(folderPath, { withFileTypes: true })
      .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => e.name)
      .sort(naturalSort);

    if (entries.length === 0) {
      return res.status(400).json({ error: 'Nenhuma imagem encontrada nessa pasta.' });
    }

    const newScenes = [];
    // Generate thumbnails with concurrency of 4 for speed
    const CONC = 4;
    let cursor = 0;
    const results = new Array(entries.length);

    async function processIdx(i) {
      const name = entries[i];
      const srcPath = path.join(folderPath, name);
      const uniqueName = `${String(i + 1).padStart(4, '0')}_${uuidv4().slice(0, 6)}_${name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const destPath = path.join(pDir, 'media', uniqueName);
      fs.copyFileSync(srcPath, destPath);

      const thumbName = `${uniqueName}.jpg`;
      const thumbPath = path.join(pDir, 'thumbs', thumbName);
      try {
        await generateThumbnail(destPath, thumbPath);
      } catch {
        fs.copyFileSync(destPath, thumbPath);
      }

      results[i] = {
        id: uuidv4().slice(0, 8),
        filename: uniqueName,
        thumb: thumbName,
        originalName: name,
        duration: project.settings?.defaultDuration || 3.5,
        motion: project.settings?.defaultMotion || 'random',
        transition: project.settings?.defaultTransition || 'fade',
        transitionDuration: project.settings?.defaultTransitionDuration ?? 0.5
      };
    }

    await Promise.all(
      Array.from({ length: Math.min(CONC, entries.length) }, async () => {
        while (cursor < entries.length) {
          const idx = cursor++;
          await processIdx(idx);
        }
      })
    );

    newScenes.push(...results.filter(Boolean));
    const targetSceneId = req.body?.targetSceneId || null;
    const existingScenes = [...(project.scenes || [])];
    const targetIdx = targetSceneId ? existingScenes.findIndex((s) => s.id === targetSceneId) : -1;

    if (targetIdx !== -1 && newScenes.length > 0) {
      const target = existingScenes[targetIdx];
      if (target.type === 'title' && !target.filename) {
        // Fill the blank title scene with the first image, insert rest after
        const [first, ...rest] = newScenes;
        const filled = {
          ...target,
          ...first,
          id: target.id,
          type: 'image',
          duration: target.duration,
          transition: target.transition,
          transitionDuration: target.transitionDuration
        };
        existingScenes.splice(targetIdx, 1, filled, ...rest);
      } else {
        existingScenes.splice(targetIdx + 1, 0, ...newScenes);
      }
      project.scenes = existingScenes;
    } else {
      project.scenes = [...existingScenes, ...newScenes];
    }

    writeProjectJson(req.params.id, project);
    res.json({ added: newScenes.length, project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload audio (narration or music)
app.post('/api/projects/:id/audio/:type', upload.single('file'), async (req, res) => {
  try {
    const { id, type } = req.params;
    if (type !== 'narration' && type !== 'music') {
      return res.status(400).json({ error: 'Tipo de áudio inválido' });
    }
    const project = readProjectJson(id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });

    const pDir = getProjectDir(id);
    const ext = path.extname(req.file.originalname).toLowerCase() || '.mp3';
    if (!AUDIO_EXTS.has(ext)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Formato de áudio não suportado' });
    }

    const uniqueName = `${type}_${uuidv4().slice(0, 8)}${ext}`;
    const destPath = path.join(pDir, 'media', uniqueName);
    fs.renameSync(req.file.path, destPath);

    const duration = await getMediaDuration(destPath);
    const peaks = await extractWaveformPeaks(destPath, 900);

    project.audio = project.audio || { narration: null, music: null, tracks: [], autoDucking: true };
    project.audio[type] = {
      filename: uniqueName,
      originalName: req.file.originalname,
      duration,
      volume: type === 'narration' ? 1.0 : 0.25,
      startOffset: 0,
      peaks
    };

    writeProjectJson(id, project);
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add extra audio track (multiple music tracks, sequential narration, or SFX)
app.post('/api/projects/:id/audio-tracks', upload.single('file'), async (req, res) => {
  try {
    const { id } = req.params;
    const kind = req.body?.kind === 'sfx' ? 'sfx' : req.body?.kind === 'narration' ? 'narration' : 'music';
    const sequential = req.body?.sequential === 'true' || req.body?.sequential === true;
    const project = readProjectJson(id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });

    const pDir = getProjectDir(id);
    const ext = path.extname(req.file.originalname).toLowerCase() || '.mp3';
    if (!AUDIO_EXTS.has(ext)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Formato de áudio não suportado' });
    }

    const uniqueName = `${kind}_${uuidv4().slice(0, 8)}${ext}`;
    const destPath = path.join(pDir, 'media', uniqueName);
    fs.renameSync(req.file.path, destPath);

    const duration = await getMediaDuration(destPath);
    const peaks = await extractWaveformPeaks(destPath, 900);

    project.audio = project.audio || { narration: null, music: null, tracks: [], autoDucking: true };
    project.audio.tracks = project.audio.tracks || [];

    let startOffset = 0;
    if (sequential) {
      let maxEnd = 0;
      if (kind === 'narration' && project.audio.narration) {
        maxEnd = Math.max(maxEnd, (project.audio.narration.startOffset || 0) + (project.audio.narration.duration || 0));
      }
      if (kind === 'music' && project.audio.music) {
        maxEnd = Math.max(maxEnd, (project.audio.music.startOffset || 0) + (project.audio.music.duration || 0));
      }
      for (const t of project.audio.tracks) {
        if (t.kind === kind) {
          maxEnd = Math.max(maxEnd, (t.startOffset || 0) + (t.duration || 0));
        }
      }
      startOffset = Number(maxEnd.toFixed(2));
    }

    project.audio.tracks.push({
      id: uuidv4().slice(0, 8),
      kind,
      filename: uniqueName,
      originalName: req.file.originalname,
      duration,
      volume: kind === 'music' ? 0.25 : kind === 'narration' ? 1.0 : 0.9,
      startOffset,
      loop: req.body?.loop === 'true' ? true : false,
      peaks
    });

    writeProjectJson(id, project);
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete extra audio track
app.delete('/api/projects/:id/audio-tracks/:trackId', (req, res) => {
  const { id, trackId } = req.params;
  const project = readProjectJson(id);
  if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });
  if (project.audio?.tracks) {
    project.audio.tracks = project.audio.tracks.filter((t) => t.id !== trackId);
  }
  writeProjectJson(id, project);
  res.json({ project });
});

// Delete audio track (narration or music)
app.delete('/api/projects/:id/audio/:type', (req, res) => {
  const { id, type } = req.params;
  if (type !== 'narration' && type !== 'music') {
    return res.status(400).json({ error: 'Tipo de áudio inválido' });
  }
  const project = readProjectJson(id);
  if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });
  if (project.audio) {
    project.audio[type] = null;
  }
  writeProjectJson(id, project);
  res.json({ project });
});

// Automatic Subtitles via local faster-whisper
app.post('/api/projects/:id/auto-subtitles', async (req, res) => {
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

    const pDir = getProjectDir(req.params.id);
    const modelSize = req.body?.model === 'small' ? 'small' : 'base';
    const pythonBin = 'C:\\Users\\SRVRMS\\.venus\\Scripts\\python.exe';
    if (!fs.existsSync(pythonBin)) {
      return res.status(400).json({ error: 'Python local com faster-whisper não encontrado.' });
    }

    // Pick narration audio or first video scene
    let sourceMedia = null;
    if (project.audio?.narration?.filename) {
      sourceMedia = path.join(pDir, 'media', project.audio.narration.filename);
    } else {
      const firstVid = (project.scenes || []).find((s) => s.type === 'video' && s.filename);
      if (firstVid) sourceMedia = path.join(pDir, 'media', firstVid.filename);
    }

    if (!sourceMedia || !fs.existsSync(sourceMedia)) {
      return res.status(400).json({ error: 'Envie uma narração ou uma cena de vídeo primeiro.' });
    }

    const tempWav = path.join(pDir, `tmp_whisper_${Date.now()}.wav`);
    const srtFilename = `${(project.name || 'legendas').replace(/[^a-zA-Z0-9_-]/g, '_')}.srt`;
    const srtOut = path.join(pDir, 'exports', srtFilename);
    fs.mkdirSync(path.join(pDir, 'exports'), { recursive: true });

    await runProcess(ffmpegPath, [
      '-y', '-v', 'error', '-i', sourceMedia, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', tempWav
    ]);

    const whisperScript = path.join(__dirname, 'whisper_srt.py');
    const { stdout } = await runProcess(pythonBin, [whisperScript, tempWav, srtOut, modelSize]);
    try { fs.unlinkSync(tempWav); } catch {}

    const parsed = JSON.parse(stdout.trim().split('\n').pop());
    const cues = parsed.cues || [];

    // Map cues onto scenes by cumulative timestamps
    let cursor = 0;
    const updatedScenes = (project.scenes || []).map((s) => {
      const dur = Math.max(0.4, Number(s.duration) || 3.5);
      const start = cursor;
      const end = start + dur;
      cursor = end;
      const matching = cues.filter((c) => c.mid >= start && c.mid < end);
      if (matching.length === 0) return s;
      return {
        ...s,
        caption: matching.length <= 2 ? matching.map((m) => m.text).join('\n') : '',
        captionCues: matching,
        captionWords: matching.flatMap((m) => m.words || []),
        captionPosition: s.captionPosition || 'bottom',
        captionSize: s.captionSize || 'md'
      };
    });

    project.scenes = updatedScenes;
    writeProjectJson(req.params.id, project);

    res.json({
      ok: true,
      count: cues.length,
      srtFilename,
      srtDownloadUrl: `/api/media/${req.params.id}/exports/${srtFilename}`,
      project
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve media, thumbs, exports
app.get('/api/media/:projectId/:folder/:file', (req, res) => {
  const { projectId, folder, file } = req.params;
  if (!['media', 'thumbs', 'exports'].includes(folder)) {
    return res.status(403).end();
  }
  const filePath = path.join(getProjectDir(projectId), folder, path.basename(file));
  if (!fs.existsSync(filePath)) return res.status(404).end();
  res.sendFile(filePath);
});

// Render jobs
const renderJobs = new Map();

app.post('/api/projects/:id/render', (req, res) => {
  const project = readProjectJson(req.params.id);
  if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });

  const jobId = uuidv4().slice(0, 8);
  const job = {
    id: jobId,
    projectId: req.params.id,
    status: 'running',
    phase: 'starting',
    percent: 0,
    message: 'Iniciando renderização...',
    outputPath: null,
    filename: null,
    error: null
  };
  renderJobs.set(jobId, job);

  renderProject(project, getProjectDir(req.params.id), (prog) => {
    const j = renderJobs.get(jobId);
    if (j) Object.assign(j, prog);
  })
    .then((outputPath) => {
      const j = renderJobs.get(jobId);
      if (j) {
        j.status = 'done';
        j.percent = 100;
        j.outputPath = outputPath;
        j.filename = path.basename(outputPath);
      }
    })
    .catch((err) => {
      const j = renderJobs.get(jobId);
      if (j) {
        j.status = 'error';
        j.error = err.message;
        j.message = `Erro: ${err.message}`;
      }
    });

  res.json({ jobId });
});

app.get('/api/render/:jobId', (req, res) => {
  const job = renderJobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job não encontrado' });
  res.json(job);
});

// Merge multiple MP4 parts (e.g. split exports from Google Vids)
app.post('/api/projects/:id/merge-videos', upload.array('videos', 50), async (req, res) => {
  const uploaded = req.files || [];
  try {
    const project = readProjectJson(req.params.id);
    if (!project) return res.status(404).json({ error: 'Projeto não encontrado' });
    if (uploaded.length < 2) {
      return res.status(400).json({ error: 'Envie pelo menos 2 vídeos MP4 para juntar.' });
    }

    const pDir = getProjectDir(req.params.id);
    const outDir = path.join(pDir, 'exports');
    fs.mkdirSync(outDir, { recursive: true });
    const safeName = (project.name || 'video').replace(/[^a-zA-Z0-9_-]/g, '_');
    const outFilename = `${safeName}_UNIDO_${Date.now()}.mp4`;
    const outPath = path.join(outDir, outFilename);

    const paths = uploaded.map((f) => path.resolve(f.path));
    await mergeMp4Parts(paths, outPath);

    res.json({
      ok: true,
      filename: outFilename,
      downloadUrl: `/api/media/${req.params.id}/exports/${outFilename}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    for (const f of uploaded) {
      try { fs.unlinkSync(f.path); } catch {}
    }
  }
});

// Open exported folder in Windows Explorer
app.post('/api/open-export-folder', (req, res) => {
  const { projectId, filename } = req.body || {};
  const pDir = getProjectDir(projectId);
  const target = filename ? path.join(pDir, 'exports', path.basename(filename)) : path.join(pDir, 'exports');
  if (fs.existsSync(target)) {
    if (filename) {
      spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' });
    } else {
      spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' });
    }
  }
  res.json({ ok: true });
});

// Serve built client in production
const clientDist = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const PORT = 3456;
app.listen(PORT, () => {
  console.log(`Local Vids server running at http://localhost:${PORT}`);
});
