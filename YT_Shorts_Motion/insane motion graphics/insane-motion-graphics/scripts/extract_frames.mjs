#!/usr/bin/env node
/**
 * Windows-compatible FFmpeg Frame & Scene-Change Extractor
 * Zero external npm dependencies — uses only Node.js built-ins + ffmpeg/ffprobe.
 *
 * Usage:
 *   node extract_frames.mjs [input_dir_or_file] [output_root] [options]
 *
 * Options:
 *   --fps <num>            Frames per second to sample (default: 2.5)
 *   --scene-thresh <num>   FFmpeg scene-change threshold 0..1 (default: 0.28)
 *   --max-height <px>      Max output height in pixels, preserving aspect ratio (default: 720)
 *   --quality <2..31>      JPEG quality (-q:v, lower is sharper; default: 2)
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v']);

function parseArgs(argv) {
  const positional = [];
  const opts = {
    fps: 2.5,
    sceneThresh: 0.28,
    maxHeight: 720,
    quality: 2,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--fps' && argv[i + 1]) opts.fps = parseFloat(argv[++i]);
    else if (a === '--scene-thresh' && argv[i + 1]) opts.sceneThresh = parseFloat(argv[++i]);
    else if (a === '--max-height' && argv[i + 1]) opts.maxHeight = parseInt(argv[++i], 10);
    else if (a === '--quality' && argv[i + 1]) opts.quality = parseInt(argv[++i], 10);
    else if (a.startsWith('--')) throw new Error(`Unknown flag: ${a}`);
    else positional.push(a);
  }
  return {
    input: positional[0] || 'reference_videos',
    outputRoot: positional[1] || 'analysis_frames',
    ...opts,
  };
}

function findBinary(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const check = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' });
  if (check.status === 0 && check.stdout.trim()) {
    return check.stdout.trim().split(/\r?\n/)[0];
  }
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', exe),
      path.join('C:\\ffmpeg\\bin', exe),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    const wingetPkgs = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgs)) {
      for (const entry of fs.readdirSync(wingetPkgs)) {
        if (!entry.toLowerCase().includes('ffmpeg')) continue;
        const pkgDir = path.join(wingetPkgs, entry);
        const found = walkForFile(pkgDir, exe, 4);
        if (found) return found;
      }
    }
  }
  return name;
}

function walkForFile(dir, targetLower, maxDepth) {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && e.name.toLowerCase() === targetLower.toLowerCase()) return full;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      const hit = walkForFile(path.join(dir, e.name), targetLower, maxDepth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

function formatTs(sec) {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}m${rem.toFixed(3).padStart(6, '0')}s`;
}

function safeFolderName(filePath) {
  return path.parse(filePath).name.replace(/[<>:"/\\|?*\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

function probeVideo(ffprobeBin, filePath) {
  const res = spawnSync(ffprobeBin, [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });

  if (res.status !== 0) {
    throw new Error(`ffprobe failed on ${filePath}: ${res.stderr}`);
  }
  const data = JSON.parse(res.stdout);
  const vStream = (data.streams || []).find(s => s.codec_type === 'video');
  const aStream = (data.streams || []).find(s => s.codec_type === 'audio');
  if (!vStream) throw new Error(`No video stream found in ${filePath}`);

  const parseRate = (r) => {
    if (!r || !r.includes('/')) return parseFloat(r) || 0;
    const [n, d] = r.split('/').map(Number);
    return d ? n / d : 0;
  };

  return {
    file: path.resolve(filePath),
    filename: path.basename(filePath),
    width: vStream.width,
    height: vStream.height,
    aspectRatio: vStream.width && vStream.height ? +(vStream.width / vStream.height).toFixed(4) : null,
    codec: vStream.codec_name,
    pixFmt: vStream.pix_fmt,
    fps: +parseRate(vStream.avg_frame_rate || vStream.r_frame_rate).toFixed(3),
    durationSec: +(parseFloat(data.format?.duration || vStream.duration || 0)).toFixed(3),
    sizeBytes: parseInt(data.format?.size || 0, 10),
    hasAudio: Boolean(aStream),
    audioCodec: aStream?.codec_name || null,
  };
}

function parseShowinfoTimestamps(stderrText) {
  const entries = [];
  const lines = stderrText.split(/\r?\n/);
  for (const line of lines) {
    if (!line.includes('showinfo') || !line.includes('pts_time:')) continue;
    const nMatch = line.match(/\bn:\s*(\d+)/);
    const tMatch = line.match(/\bpts_time:([0-9.eE+-]+)/);
    if (tMatch) {
      entries.push({
        n: nMatch ? parseInt(nMatch[1], 10) : entries.length,
        ptsTime: parseFloat(tMatch[1]),
      });
    }
  }
  return entries;
}

function renameWithTimestamps(dir, tempPrefix, finalPrefix, timestamps) {
  const tempFiles = fs.readdirSync(dir)
    .filter(f => f.startsWith(tempPrefix) && f.endsWith('.jpg'))
    .sort();

  const items = [];
  for (let i = 0; i < tempFiles.length; i++) {
    const oldName = tempFiles[i];
    const pts = timestamps[i]?.ptsTime ?? 0;
    const newName = `${finalPrefix}_${String(i + 1).padStart(4, '0')}_${formatTs(pts)}.jpg`;
    const oldPath = path.join(dir, oldName);
    const newPath = path.join(dir, newName);
    if (fs.existsSync(newPath)) fs.unlinkSync(newPath);
    fs.renameSync(oldPath, newPath);
    items.push({ index: i + 1, timestampSec: +pts.toFixed(3), file: newName });
  }
  return items;
}

function extractForVideo(ffmpegBin, ffprobeBin, videoPath, outputRoot, opts) {
  const name = safeFolderName(videoPath);
  const outDir = path.join(outputRoot, name);
  const fpsDir = path.join(outDir, 'fps_frames');
  const sceneDir = path.join(outDir, 'scene_keyframes');

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(fpsDir, { recursive: true });
  fs.mkdirSync(sceneDir, { recursive: true });

  const meta = probeVideo(ffprobeBin, videoPath);
  const scaleFilter = `scale=-2:'min(${opts.maxHeight},ih)'`;

  // 1. Fixed FPS extraction (e.g. 2.5 FPS) with exact timestamps
  const fpsRes = spawnSync(ffmpegBin, [
    '-hide_banner',
    '-y',
    '-i', videoPath,
    '-vf', `fps=${opts.fps},${scaleFilter},showinfo`,
    '-fps_mode', 'vfr',
    '-q:v', String(opts.quality),
    path.join(fpsDir, 'tmp_%04d.jpg'),
  ], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });

  if (fpsRes.status !== 0) {
    throw new Error(`FPS extraction failed on ${videoPath}:\n${fpsRes.stderr.slice(-1200)}`);
  }
  const fpsTimes = parseShowinfoTimestamps(fpsRes.stderr);
  const fpsFrames = renameWithTimestamps(fpsDir, 'tmp_', 'fps', fpsTimes);

  // 2. Scene-change keyframe extraction (+ first frame at t=0 via eq(n,0))
  const sceneRes = spawnSync(ffmpegBin, [
    '-hide_banner',
    '-y',
    '-i', videoPath,
    '-vf', `select='eq(n,0)+gt(scene,${opts.sceneThresh})',${scaleFilter},showinfo`,
    '-fps_mode', 'vfr',
    '-q:v', String(opts.quality),
    path.join(sceneDir, 'tmp_%04d.jpg'),
  ], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });

  if (sceneRes.status !== 0) {
    throw new Error(`Scene extraction failed on ${videoPath}:\n${sceneRes.stderr.slice(-1200)}`);
  }
  const sceneTimes = parseShowinfoTimestamps(sceneRes.stderr);
  const sceneKeyframes = renameWithTimestamps(sceneDir, 'tmp_', 'scene', sceneTimes);

  // 3. Generate a compact labeled contact sheet of scene keyframes (and fps samples) for fast visual orientation
  const manifest = {
    video: meta,
    extraction: {
      fps: opts.fps,
      sceneThreshold: opts.sceneThresh,
      maxHeight: opts.maxHeight,
      jpegQuality: opts.quality,
      fpsFrameCount: fpsFrames.length,
      sceneKeyframeCount: sceneKeyframes.length,
    },
    fpsFrames,
    sceneKeyframes,
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { name, outDir, manifest };
}

function collectVideos(inputPath) {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) throw new Error(`Input path not found: ${resolved}`);
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  return fs.readdirSync(resolved)
    .filter(f => VIDEO_EXTS.has(path.extname(f).toLowerCase()))
    .sort()
    .map(f => path.join(resolved, f));
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ffmpegBin = findBinary('ffmpeg');
  const ffprobeBin = findBinary('ffprobe');
  const videos = collectVideos(opts.input);

  if (videos.length === 0) {
    console.error(`No video files found in: ${opts.input}`);
    process.exit(1);
  }

  fs.mkdirSync(opts.outputRoot, { recursive: true });
  const summary = [];

  for (const v of videos) {
    process.stdout.write(`Extracting ${path.basename(v)} ... `);
    const res = extractForVideo(ffmpegBin, ffprobeBin, v, opts.outputRoot, opts);
    console.log(
      `${res.manifest.video.width}x${res.manifest.video.height} ` +
      `${res.manifest.video.durationSec}s @ ${res.manifest.video.fps}fps -> ` +
      `${res.manifest.extraction.fpsFrameCount} fps frames + ${res.manifest.extraction.sceneKeyframeCount} scene keyframes`
    );
    summary.push({
      video: res.manifest.video.filename,
      folder: res.outDir,
      durationSec: res.manifest.video.durationSec,
      resolution: `${res.manifest.video.width}x${res.manifest.video.height}`,
      fps: res.manifest.video.fps,
      fpsFrames: res.manifest.extraction.fpsFrameCount,
      sceneKeyframes: res.manifest.extraction.sceneKeyframeCount,
    });
  }

  fs.writeFileSync(path.join(opts.outputRoot, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(`\nDone. Summary written to ${path.join(opts.outputRoot, 'summary.json')}`);
}

main();
