import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

const ffprobePath = ffprobeStatic.path;

export function runProcess(bin, args, onStderr) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      if (onStderr) onStderr(s);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`Process exited with code ${code}: ${stderr.slice(-800)}`));
    });
  });
}

export async function getMediaDuration(filePath) {
  const { stdout } = await runProcess(ffprobePath, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ]);
  const dur = parseFloat(stdout.trim());
  return Number.isFinite(dur) ? dur : 0;
}

export async function generateThumbnail(inputPath, outputPath) {
  await runProcess(ffmpegPath, [
    '-y',
    '-i', inputPath,
    '-vf', 'scale=320:-1:force_original_aspect_ratio=decrease',
    '-q:v', '5',
    outputPath
  ]);
}

export async function generateVideoThumbnail(videoPath, outputPath) {
  await runProcess(ffmpegPath, [
    '-y',
    '-ss', '0.5',
    '-i', videoPath,
    '-vframes', '1',
    '-vf', 'scale=320:-1:force_original_aspect_ratio=decrease',
    '-q:v', '5',
    outputPath
  ]);
}

export async function hasAudioStream(filePath) {
  try {
    const { stdout } = await runProcess(ffprobePath, [
      '-v', 'error',
      '-select_streams', 'a',
      '-show_entries', 'stream=codec_type',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function extractWaveformPeaks(audioPath, numPeaks = 1000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, [
      '-v', 'error',
      '-i', audioPath,
      '-ac', '1',
      '-ar', '8000',
      '-f', 's16le',
      'pipe:1'
    ], { windowsHide: true });

    const chunks = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', () => {});
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0 && chunks.length === 0) {
        return reject(new Error(`FFmpeg waveform failed with code ${code}`));
      }
      const buffer = Buffer.concat(chunks);
      const totalSamples = Math.floor(buffer.length / 2);
      if (totalSamples === 0) return resolve([]);

      const step = Math.max(1, Math.floor(totalSamples / numPeaks));
      const peaks = [];
      let maxPeak = 0.001;

      for (let i = 0; i < totalSamples; i += step) {
        let localMax = 0;
        const end = Math.min(totalSamples, i + step);
        for (let j = i; j < end; j++) {
          const val = Math.abs(buffer.readInt16LE(j * 2)) / 32768;
          if (val > localMax) localMax = val;
        }
        peaks.push(localMax);
        if (localMax > maxPeak) maxPeak = localMax;
      }

      // Normalize slightly for clear visual display
      const normalized = peaks.map((p) => Number((p / maxPeak).toFixed(3)));
      resolve(normalized);
    });
  });
}

function getMotionFilter(motion, frames, width, height, fps, fitMode = 'cover') {
  const w2 = width * 2;
  const h2 = height * 2;
  const baseScale = fitMode === 'contain'
    ? `scale=${w2}:${h2}:force_original_aspect_ratio=decrease,pad=${w2}:${h2}:(ow-iw)/2:(oh-ih)/2:color=black`
    : `scale=${w2}:${h2}:force_original_aspect_ratio=increase,crop=${w2}:${h2}`;

  const f = Math.max(2, frames);
  let zp = '';
  switch (motion) {
    case 'zoom_in':
      zp = `zoompan=z='min(1.0+0.22*(on/${f}),1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
      break;
    case 'zoom_out':
      zp = `zoompan=z='max(1.22-0.22*(on/${f}),1.0)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
      break;
    case 'pan_left':
      zp = `zoompan=z='1.15':x='(iw-iw/zoom)*(1-(on/${f}))':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
      break;
    case 'pan_right':
      zp = `zoompan=z='1.15':x='(iw-iw/zoom)*(on/${f})':y='ih/2-(ih/zoom/2)':d=${f}:s=${width}x${height}:fps=${fps}`;
      break;
    case 'pan_up':
      zp = `zoompan=z='1.15':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-(on/${f}))':d=${f}:s=${width}x${height}:fps=${fps}`;
      break;
    case 'static':
    default:
      return `${baseScale},scale=${width}:${height},loop=loop=${f - 1}:size=1:start=0,setpts=N/${fps}/TB,fps=${fps},format=yuv420p`;
  }
  return `${baseScale},${zp},format=yuv420p`;
}

function mapTransition(type) {
  switch (type) {
    case 'slide_left': return 'slideleft';
    case 'slide_right': return 'slideright';
    case 'wipe_left': return 'wipeleft';
    case 'zoom_in': return 'smoothleft';
    case 'fade':
    case 'dissolve':
    default:
      return 'fade';
  }
}

async function xfadeBatch(clips, transitions, outputPath, scriptPath, fps) {
  if (clips.length === 1) {
    fs.copyFileSync(clips[0].path, outputPath);
    return { path: outputPath, duration: clips[0].duration };
  }

  const args = ['-y'];
  for (const c of clips) {
    args.push('-i', c.path);
  }

  const filterLines = [];
  let currentLabel = '[0:v]';
  let cumulativeDuration = clips[0].pureDuration;

  for (let i = 1; i < clips.length; i++) {
    const trans = transitions[i - 1];
    const transDur = trans.duration;
    const nextLabel = `[${i}:v]`;
    const outLabel = i === clips.length - 1 ? '[vout]' : `[v${i}]`;

    if (transDur > 0 && trans.type !== 'none') {
      const offset = Math.max(0, cumulativeDuration - transDur);
      const xfadeType = mapTransition(trans.type);
      filterLines.push(`${currentLabel}${nextLabel}xfade=transition=${xfadeType}:duration=${transDur.toFixed(3)}:offset=${offset.toFixed(3)}${outLabel}`);
      cumulativeDuration += clips[i].pureDuration - transDur;
    } else {
      filterLines.push(`${currentLabel}${nextLabel}concat=n=2:v=1:a=0${outLabel}`);
      cumulativeDuration += clips[i].pureDuration;
    }
    currentLabel = outLabel;
  }

  fs.writeFileSync(scriptPath, filterLines.join(';\n'), 'utf8');
  args.push(
    '-filter_complex_script', scriptPath,
    '-map', '[vout]',
    '-r', String(fps),
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    outputPath
  );

  await runProcess(ffmpegPath, args);
  const actualDuration = await getMediaDuration(outputPath);
  return { path: outputPath, duration: actualDuration, pureDuration: actualDuration };
}

export async function mergeMp4Parts(filePaths, outputPath) {
  if (!filePaths || filePaths.length === 0) {
    throw new Error('Nenhum arquivo MP4 enviado.');
  }
  if (filePaths.length === 1) {
    fs.copyFileSync(filePaths[0], outputPath);
    return outputPath;
  }

  const listFile = outputPath + '_concat.txt';
  const listContent = filePaths
    .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(listFile, listContent, 'utf8');

  try {
    // Try instant lossless stream copy first (works for identical Google Vids MP4 exports)
    await runProcess(ffmpegPath, [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listFile,
      '-c', 'copy',
      outputPath
    ]);
  } catch {
    // Fallback to re-encoding if parts have different specs
    await runProcess(ffmpegPath, [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listFile,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      outputPath
    ]);
  } finally {
    try { fs.unlinkSync(listFile); } catch {}
  }

  return outputPath;
}

export async function renderProject(project, projectDir, onProgress) {
  const scenes = project.scenes || [];
  if (scenes.length === 0) throw new Error('Nenhuma cena no projeto.');

  const settings = project.settings || {};
  const resolution = settings.resolution || '1920x1080';
  const [width, height] = resolution.split('x').map(Number);
  const fps = settings.fps || 30;
  const fitMode = settings.fitMode || 'cover';

  const tempDir = path.join(projectDir, 'temp_render_' + Date.now());
  fs.mkdirSync(tempDir, { recursive: true });

  const outDir = path.join(projectDir, 'exports');
  fs.mkdirSync(outDir, { recursive: true });
  const safeName = (project.name || 'video').replace(/[^a-zA-Z0-9_-]/g, '_');
  const finalOutput = path.join(outDir, `${safeName}_${Date.now()}.mp4`);

  try {
    // 1. Render individual scene clips with Ken Burns
    const sceneClips = new Array(scenes.length);
    const transitions = [];

    for (let i = 0; i < scenes.length - 1; i++) {
      const s = scenes[i];
      const nextS = scenes[i + 1];
      const maxTrans = Math.min(s.duration * 0.4, nextS.duration * 0.4);
      const tDur = (s.transition === 'none' || !s.transitionDuration) ? 0 : Math.min(s.transitionDuration, maxTrans);
      transitions.push({ type: s.transition || 'fade', duration: Number(tDur.toFixed(3)) });
    }

    const CONCURRENCY = 2;
    let completed = 0;

function hexToAssColor(hex, alphaHex = '00') {
  const clean = (hex || '#ffffff').replace('#', '');
  if (clean.length !== 6) return `&H${alphaHex}FFFFFF`;
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${alphaHex}${b}${g}${r}`.toUpperCase();
}

function fmtAssTime(sec) {
  const s = Math.max(0, sec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s % 1) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function buildSceneSubtitleFilter(scene, sceneStartTime, clipDuration, width, height, tempDir, idx) {
  const cues = scene.captionCues || [];
  const text = (scene.caption || '').trim();
  if (cues.length === 0 && !text) return '';

  const fontName = scene.captionFont || 'Arial';
  const sizeMap = { sm: 40, md: 56, lg: 76 };
  const fontSize = sizeMap[scene.captionSize] || 56;
  const primaryColor = hexToAssColor(scene.captionColor || '#ffffff', '00');
  const bgEnabled = scene.captionBgEnabled !== false;
  const bgColor = hexToAssColor(scene.captionBgColor || '#000000', bgEnabled ? '66' : '00');
  const borderStyle = bgEnabled ? 4 : 1;
  const outlineWidth = bgEnabled ? 1 : 3;
  const pos = scene.captionPosition || 'bottom';
  const alignment = pos === 'center' ? 5 : pos === 'top' ? 8 : 2;
  const marginV = pos === 'center' ? 0 : 60;

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${fontSize},${primaryColor},${primaryColor},&H00000000,${bgColor},-1,0,0,0,100,100,0,0,${borderStyle},${outlineWidth},0,${alignment},80,80,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const lines = [];
  const useHighlight = Boolean(scene.wordHighlight);
  const hlAss = hexToAssColor(scene.highlightColor || '#facc15', '00');

  if (cues.length > 0) {
    for (const cue of cues) {
      const cStart = Math.max(0, cue.start - sceneStartTime);
      const cEnd = Math.min(clipDuration, cue.end - sceneStartTime);
      if (cEnd <= cStart) continue;

      const cWords = (cue.words || [])
        .map((w) => ({
          word: w.word,
          start: Math.max(cStart, w.start - sceneStartTime),
          end: Math.min(cEnd, w.end - sceneStartTime)
        }))
        .filter((w) => w.end > w.start);

      if (useHighlight && cWords.length > 0) {
        for (let i = 0; i < cWords.length; i++) {
          const cur = cWords[i];
          const sStart = i === 0 ? cStart : cur.start;
          const sEnd = i === cWords.length - 1 ? cEnd : Math.max(cur.end, cWords[i + 1].start);
          const formatted = cWords
            .map((w, j) => (j === i ? `{\\c${hlAss}}${w.word}{\\c${primaryColor}}` : w.word))
            .join(' ');
          lines.push(`Dialogue: 0,${fmtAssTime(sStart)},${fmtAssTime(sEnd)},Default,,0,0,0,,${formatted}`);
        }
      } else {
        lines.push(`Dialogue: 0,${fmtAssTime(cStart)},${fmtAssTime(cEnd)},Default,,0,0,0,,${(cue.text || '').replace(/\r?\n/g, '\\N')}`);
      }
    }
  } else {
    const words = scene.captionWords || [];
    if (useHighlight && words.length > 0) {
      const relWords = words
        .map((w) => ({
          word: w.word,
          start: Math.max(0, w.start - sceneStartTime),
          end: Math.min(clipDuration, w.end - sceneStartTime)
        }))
        .filter((w) => w.end > w.start);

      if (relWords.length > 0) {
        for (let i = 0; i < relWords.length; i++) {
          const cur = relWords[i];
          const sliceStart = i === 0 ? 0 : cur.start;
          const sliceEnd = i === relWords.length - 1 ? clipDuration : Math.max(cur.end, relWords[i + 1].start);
          const formatted = relWords
            .map((w, j) => (j === i ? `{\\c${hlAss}}${w.word}{\\c${primaryColor}}` : w.word))
            .join(' ');
          lines.push(`Dialogue: 0,${fmtAssTime(sliceStart)},${fmtAssTime(sliceEnd)},Default,,0,0,0,,${formatted}`);
        }
      } else {
        lines.push(`Dialogue: 0,0:00:00.00,${fmtAssTime(clipDuration)},Default,,0,0,0,,${text.replace(/\r?\n/g, '\\N')}`);
      }
    } else {
      lines.push(`Dialogue: 0,0:00:00.00,${fmtAssTime(clipDuration)},Default,,0,0,0,,${text.replace(/\r?\n/g, '\\N')}`);
    }
  }

  if (lines.length === 0) return '';
  const assPath = path.join(tempDir, `caption_${idx}.ass`);
  fs.writeFileSync(assPath, header + lines.join('\n') + '\n', 'utf8');
  const escapedPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  return `,ass='${escapedPath}'`;
}

    const sceneStartTimes = [];
    let tCursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      sceneStartTimes.push(tCursor);
      tCursor += Math.max(0.4, Number(scenes[i].duration) || 3.5);
    }

    const hasAnyVideoScene = scenes.some((s) => s.type === 'video');

    async function renderSceneAt(idx) {
      const s = scenes[idx];
      const extraTrans = idx < scenes.length - 1 ? transitions[idx].duration : 0;
      const clipDuration = s.duration + extraTrans;
      const frames = Math.max(2, Math.round(clipDuration * fps));
      const clipOut = path.join(tempDir, `scene_${String(idx).padStart(4, '0')}.mp4`);

      const drawtext = buildSceneSubtitleFilter(s, sceneStartTimes[idx], clipDuration, width, height, tempDir, idx);

      if (s.type === 'video') {
        const vidPath = path.join(projectDir, 'media', s.filename);
        if (!fs.existsSync(vidPath)) {
          throw new Error(`Vídeo não encontrado: ${s.filename}`);
        }
        const scaleFilter = fitMode === 'contain'
          ? `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`
          : `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;

        const vf = `${scaleFilter},setsar=1,fps=${fps},format=yuv420p${drawtext}`;
        const trimStart = Number(s.trimStart || 0);
        await runProcess(ffmpegPath, [
          '-y',
          ...(trimStart > 0 ? ['-ss', trimStart.toFixed(3)] : []),
          '-i', vidPath,
          '-t', clipDuration.toFixed(3),
          '-vf', vf,
          '-an',
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '18',
          '-pix_fmt', 'yuv420p',
          clipOut
        ]);

        if (hasAnyVideoScene) {
          const audioOut = path.join(tempDir, `scene_aud_${String(idx).padStart(4, '0')}.wav`);
          const hasAud = await hasAudioStream(vidPath);
          const vol = s.volume ?? 1.0;
          if (hasAud && vol > 0) {
            await runProcess(ffmpegPath, [
              '-y',
              ...(trimStart > 0 ? ['-ss', trimStart.toFixed(3)] : []),
              '-i', vidPath,
              '-t', s.duration.toFixed(3),
              '-af', `volume=${vol},aresample=48000,apad=whole_dur=${s.duration.toFixed(3)}`,
              '-ac', '2',
              '-ar', '48000',
              audioOut
            ]);
          } else {
            await runProcess(ffmpegPath, [
              '-y',
              '-f', 'lavfi',
              '-i', 'anullsrc=r=48000:cl=stereo',
              '-t', s.duration.toFixed(3),
              audioOut
            ]);
          }
        }
      } else if (s.type === 'title' || !s.filename) {
        const bg = (s.bgColor || '#111827').replace('#', '0x');
        await runProcess(ffmpegPath, [
          '-y',
          '-f', 'lavfi',
          '-i', `color=c=${bg}:s=${width}x${height}:d=${clipDuration.toFixed(3)}:r=${fps}`,
          '-vf', `format=yuv420p${drawtext}`,
          '-t', clipDuration.toFixed(3),
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '18',
          '-pix_fmt', 'yuv420p',
          clipOut
        ]);
        if (hasAnyVideoScene) {
          const audioOut = path.join(tempDir, `scene_aud_${String(idx).padStart(4, '0')}.wav`);
          await runProcess(ffmpegPath, [
            '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', s.duration.toFixed(3), audioOut
          ]);
        }
      } else {
        const imgPath = path.join(projectDir, 'media', s.filename);
        if (!fs.existsSync(imgPath)) {
          throw new Error(`Imagem não encontrada: ${s.filename}`);
        }

        const motion = s.motion === 'random'
          ? ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'][idx % 4]
          : (s.motion || 'zoom_in');

        const vf = getMotionFilter(motion, frames, width, height, fps, fitMode) + drawtext;

        await runProcess(ffmpegPath, [
          '-y',
          '-loop', '1',
          '-i', imgPath,
          '-vf', vf,
          '-t', clipDuration.toFixed(3),
          '-r', String(fps),
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '18',
          '-pix_fmt', 'yuv420p',
          clipOut
        ]);
        if (hasAnyVideoScene) {
          const audioOut = path.join(tempDir, `scene_aud_${String(idx).padStart(4, '0')}.wav`);
          await runProcess(ffmpegPath, [
            '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', s.duration.toFixed(3), audioOut
          ]);
        }
      }

      sceneClips[idx] = {
        path: clipOut,
        duration: clipDuration,
        pureDuration: clipDuration
      };
      completed++;
      onProgress({
        phase: 'scenes',
        percent: Math.round((completed / scenes.length) * 65),
        message: `Renderizando cena ${completed} de ${scenes.length}...`
      });
    }

    // Worker pool
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, scenes.length) }, async () => {
      while (cursor < scenes.length) {
        const idx = cursor++;
        await renderSceneAt(idx);
      }
    });
    await Promise.all(workers);

    // 2. Merge clips in batches of 18 with xfade
    onProgress({ phase: 'merging', percent: 70, message: 'Aplicando transições e unindo cenas...' });
    const BATCH_SIZE = 18;
    const batchResults = [];
    const batchBoundaryTransitions = [];

    for (let start = 0; start < sceneClips.length; start += BATCH_SIZE) {
      const end = Math.min(sceneClips.length, start + BATCH_SIZE);
      const batchClips = sceneClips.slice(start, end);
      const batchTrans = transitions.slice(start, end - 1);
      const batchIdx = Math.floor(start / BATCH_SIZE);
      const batchOut = path.join(tempDir, `batch_${batchIdx}.mp4`);
      const scriptPath = path.join(tempDir, `filter_batch_${batchIdx}.txt`);

      const res = await xfadeBatch(batchClips, batchTrans, batchOut, scriptPath, fps);
      batchResults.push(res);

      if (end < sceneClips.length) {
        batchBoundaryTransitions.push(transitions[end - 1]);
      }

      const mergePct = 70 + Math.round(((end) / sceneClips.length) * 15);
      onProgress({ phase: 'merging', percent: mergePct, message: `Unindo bloco ${batchIdx + 1}...` });
    }

    let videoOnlyPath;
    if (batchResults.length === 1) {
      videoOnlyPath = batchResults[0].path;
    } else {
      onProgress({ phase: 'merging', percent: 87, message: 'Finalizando junção de todos os blocos...' });
      videoOnlyPath = path.join(tempDir, 'video_merged.mp4');
      const finalScript = path.join(tempDir, 'filter_final_batches.txt');
      await xfadeBatch(batchResults, batchBoundaryTransitions, videoOnlyPath, finalScript, fps);
    }

    // 3. Audio Mixing (Video Scenes Audio + Narration + Music + Auto-Ducking)
    onProgress({ phase: 'audio', percent: 92, message: 'Mixando áudio, narração, música e gerando MP4 final...' });

    let videoScenesAudioFile = null;
    if (hasAnyVideoScene) {
      const audListPath = path.join(tempDir, 'aud_concat.txt');
      const audLines = scenes.map((_, i) => {
        const p = path.join(tempDir, `scene_aud_${String(i).padStart(4, '0')}.wav`);
        return `file '${p.replace(/'/g, "'\\''")}'`;
      });
      fs.writeFileSync(audListPath, audLines.join('\n'), 'utf8');
      videoScenesAudioFile = path.join(tempDir, 'scenes_audio_merged.wav');
      await runProcess(ffmpegPath, [
        '-y', '-f', 'concat', '-safe', '0', '-i', audListPath, '-c', 'copy', videoScenesAudioFile
      ]);
    }

    const narrationFile = project.audio?.narration?.filename
      ? path.join(projectDir, 'media', project.audio.narration.filename)
      : null;
    const musicFile = project.audio?.music?.filename
      ? path.join(projectDir, 'media', project.audio.music.filename)
      : null;

    const extraTracks = (project.audio?.tracks || [])
      .map((t) => ({
        ...t,
        fullPath: t.filename ? path.join(projectDir, 'media', t.filename) : null
      }))
      .filter((t) => t.fullPath && fs.existsSync(t.fullPath));

    const hasNarration = narrationFile && fs.existsSync(narrationFile);
    const hasMusic = musicFile && fs.existsSync(musicFile);
    const hasVidAud = videoScenesAudioFile && fs.existsSync(videoScenesAudioFile);

    if (!hasNarration && !hasMusic && !hasVidAud && extraTracks.length === 0) {
      fs.copyFileSync(videoOnlyPath, finalOutput);
    } else {
      const narrVol = project.audio?.narration?.volume ?? 1.0;
      const narrDelay = Math.max(0, Math.round((project.audio?.narration?.startOffset || 0) * 1000));
      const musicVol = project.audio?.music?.volume ?? 0.25;
      const musicDelay = Math.max(0, Math.round((project.audio?.music?.startOffset || 0) * 1000));
      const autoDucking = project.audio?.autoDucking ?? true;

      const videoDur = await getMediaDuration(videoOnlyPath);
      const audioArgs = ['-y', '-i', videoOnlyPath];
      const filterParts = [];
      const mixLabels = [];
      let inputIdx = 1;
      let narrInputIdx = null;

      if (hasVidAud) {
        audioArgs.push('-i', videoScenesAudioFile);
        filterParts.push(`[${inputIdx}:a]aresample=48000[vaud]`);
        mixLabels.push('[vaud]');
        inputIdx++;
      }
      if (hasNarration) {
        narrInputIdx = inputIdx;
        audioArgs.push('-i', narrationFile);
        const narrTrim = Number(project.audio?.narration?.trimStart || 0);
        const narrDur = Number(project.audio?.narration?.duration || videoDur);
        const narrFi = Number(project.audio?.narration?.fadeIn || 0);
        const narrFo = Number(project.audio?.narration?.fadeOut || 0);
        const fiPart = narrFi > 0 ? `,afade=t=in:st=0:d=${narrFi.toFixed(3)}` : '';
        const foPart = narrFo > 0 ? `,afade=t=out:st=${Math.max(0, narrDur - narrFo).toFixed(3)}:d=${narrFo.toFixed(3)}` : '';
        const delayPart = narrDelay > 0 ? `,adelay=${narrDelay}|${narrDelay}` : '';
        filterParts.push(`[${inputIdx}:a]atrim=start=${narrTrim.toFixed(3)}:duration=${narrDur.toFixed(3)},asetpts=PTS-STARTPTS${fiPart}${foPart},volume=${narrVol},aresample=48000${delayPart}[narr]`);
        mixLabels.push('[narr]');
        inputIdx++;
      }
      if (hasMusic) {
        const musTrim = Number(project.audio?.music?.trimStart || 0);
        const musDur = Number(project.audio?.music?.duration || videoDur);
        const musLoop = project.audio?.music?.loop !== false;
        const musFi = Number(project.audio?.music?.fadeIn || 0);
        const musFo = Number(project.audio?.music?.fadeOut || 0);
        if (musLoop && musTrim === 0) {
          audioArgs.push('-stream_loop', '-1', '-i', musicFile);
        } else {
          audioArgs.push('-i', musicFile);
        }
        const delayPart = musicDelay > 0 ? `,adelay=${musicDelay}|${musicDelay}` : '';
        const trimFilter = musLoop && musTrim === 0
          ? `atrim=0:${videoDur.toFixed(3)},asetpts=PTS-STARTPTS`
          : `atrim=start=${musTrim.toFixed(3)}:duration=${musDur.toFixed(3)},asetpts=PTS-STARTPTS`;
        const effectiveDur = musLoop && musTrim === 0 ? Math.max(0, videoDur - (musicDelay / 1000)) : musDur;
        const fiPart = musFi > 0 ? `,afade=t=in:st=0:d=${musFi.toFixed(3)}` : '';
        const foPart = musFo > 0 ? `,afade=t=out:st=${Math.max(0, effectiveDur - musFo).toFixed(3)}:d=${musFo.toFixed(3)}` : '';
        filterParts.push(`[${inputIdx}:a]${trimFilter}${fiPart}${foPart},volume=${musicVol},aresample=48000${delayPart}[mus]`);
        if (autoDucking && narrInputIdx !== null) {
          const narrTrim = Number(project.audio?.narration?.trimStart || 0);
          const narrDur = Number(project.audio?.narration?.duration || videoDur);
          filterParts.push(`[${narrInputIdx}:a]atrim=start=${narrTrim.toFixed(3)}:duration=${narrDur.toFixed(3)},asetpts=PTS-STARTPTS,volume=${narrVol},aresample=48000${narrDelay > 0 ? `,adelay=${narrDelay}|${narrDelay}` : ''}[narr_sc]`);
          filterParts.push(`[mus][narr_sc]sidechaincompress=threshold=0.02:ratio=5:attack=120:release=500[mus_ducked]`);
          mixLabels.push('[mus_ducked]');
        } else {
          mixLabels.push('[mus]');
        }
        inputIdx++;
      }

      for (let ti = 0; ti < extraTracks.length; ti++) {
        const tr = extraTracks[ti];
        const trDelay = Math.max(0, Math.round((tr.startOffset || 0) * 1000));
        const delayPart = trDelay > 0 ? `,adelay=${trDelay}|${trDelay}` : '';
        const trVol = tr.volume ?? 0.8;
        const trTrim = Number(tr.trimStart || 0);
        const trDur = Number(tr.duration || videoDur);
        const trFi = Number(tr.fadeIn || 0);
        const trFo = Number(tr.fadeOut || 0);
        const effectiveDur = (tr.loop && trTrim === 0) ? Math.max(0, videoDur - (trDelay / 1000)) : trDur;
        const fiPart = trFi > 0 ? `,afade=t=in:st=0:d=${trFi.toFixed(3)}` : '';
        const foPart = trFo > 0 ? `,afade=t=out:st=${Math.max(0, effectiveDur - trFo).toFixed(3)}:d=${trFo.toFixed(3)}` : '';
        if (tr.loop && trTrim === 0) {
          audioArgs.push('-stream_loop', '-1', '-i', tr.fullPath);
          filterParts.push(`[${inputIdx}:a]atrim=0:${videoDur.toFixed(3)},asetpts=PTS-STARTPTS${fiPart}${foPart},volume=${trVol},aresample=48000${delayPart}[tr_${ti}]`);
        } else {
          audioArgs.push('-i', tr.fullPath);
          filterParts.push(`[${inputIdx}:a]atrim=start=${trTrim.toFixed(3)}:duration=${trDur.toFixed(3)},asetpts=PTS-STARTPTS${fiPart}${foPart},volume=${trVol},aresample=48000${delayPart}[tr_${ti}]`);
        }
        mixLabels.push(`[tr_${ti}]`);
        inputIdx++;
      }

      if (mixLabels.length === 1) {
        filterParts.push(`${mixLabels[0]}acopy[aout]`);
      } else {
        filterParts.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=2[aout]`);
      }

      const audioScript = path.join(tempDir, 'filter_audio.txt');
      fs.writeFileSync(audioScript, filterParts.join(';\n'), 'utf8');
      audioArgs.push(
        '-filter_complex_script', audioScript,
        '-map', '0:v',
        '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-shortest',
        finalOutput
      );

      await runProcess(ffmpegPath, audioArgs);
    }

    onProgress({
      phase: 'done',
      percent: 100,
      message: 'Exportação concluída!',
      outputPath: finalOutput,
      filename: path.basename(finalOutput)
    });
    return finalOutput;
  } finally {
    // Clean up temp directory
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}
