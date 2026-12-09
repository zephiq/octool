// Octool : outils réels (FFmpeg, yt-dlp, gallery-dl, tar) et écran dédié à chaque outil.
// Principe : on analyse d'abord ce qu'on reçoit (fichier ou lien), puis on ne propose que ce qui a du sens.
// S'appuie sur index.html : S, st, $, grab, release, openSec, closeSec, crumb, toast, say, setMood, size, idx, panel, stage, dz, look, RM.
const T = window.__TAURI__, invoke = T.core.invoke;

/* ---------- Fichiers ---------- */
const EXT = {
  video: ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'wmv', 'flv', 'ts', 'mts'],
  audio: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'opus', 'aac', 'wma'],
  image: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'avif', 'gif'],
  pdf: ['pdf'],
  archive: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz'],
};
const nameOf = p => p.split(/[\\/]/).pop();
const dirOf = p => p.replace(/[\\/][^\\/]*$/, '');
const stemOf = n => n.replace(/\.[^.]+$/, '');
const extOf = n => (n.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
const kindOf = p => Object.keys(EXT).find(k => EXT[k].includes(extOf(p))) || 'other';
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dur = s => { s = Math.round(s); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0') };
// « 1:30 », « 90 », « 0:01:30.5 » → secondes (NaN si illisible)
const tsec = v => { v = String(v).trim().replace(',', '.'); return /^\d+(:\d+){0,2}(\.\d+)?$/.test(v) ? v.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0) : NaN };
const ratio = r => { const [a, b] = String(r || '0').split('/').map(Number); return b ? a / b : a || 0 };
const even = n => Math.round(n / 2) * 2;
const BITMAP_SUBS = ['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle', 'xsub'];

// Analyse d'un fichier : durée, image, pistes son et sous-titres, transparence, contenu d'archive.
const WEB_IMG = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'];
const src = p => T.core.convertFileSrc(p);
const hash = t => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36) };
async function thumbOf(f) {
  if (f.kind == 'image' && WEB_IMG.includes(extOf(f.name))) return src(f.path);
  if (f.kind == 'pdf') {
    if (f.locked || f.broken) return '';
    try {
      const out = await invoke('write_temp', { name: `octool-th-${hash(f.path + f.bytes)}.png`, content: '' });
      await invoke('capture', { prog: 'mutool', args: ['draw', '-q', '-r', '40', '-o', out, f.path, '1'] });
      return src(out) + '?' + Date.now();
    } catch { return '' }
  }
  if (f.kind != 'image' && !(f.kind == 'video' && f.w)) return '';
  try {
    const out = await invoke('write_temp', { name: `octool-th-${hash(f.path + f.bytes)}.jpg`, content: '' });
    await invoke('capture', { prog: 'ffmpeg', args: ['-v', 'error', '-y', ...(f.dur ? ['-ss', String(f.dur * .1)] : []), '-i', f.path, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', out] });
    return src(out) + '?' + Date.now();
  } catch { return '' }
}
async function fileInfo(path) {
  const f = { path, name: nameOf(path), kind: kindOf(path), bytes: await invoke('file_size', { path }) };
  f.size = size(f.bytes);
  if (['video', 'audio', 'image'].includes(f.kind)) {
    try {
      const j = JSON.parse(await invoke('probe', { path }) || '{}'), ss = j.streams || [];
      const v = ss.find(s => s.codec_type == 'video' && !s.disposition?.attached_pic);
      f.dur = f.kind == 'image' ? 0 : parseFloat(j.format?.duration) || 0;
      f.audio = ss.filter(s => s.codec_type == 'audio').length;
      f.acodec = ss.find(s => s.codec_type == 'audio')?.codec_name;
      f.subs = ss.filter(s => s.codec_type == 'subtitle').map((s, i) => ({ i, codec: s.codec_name, text: !BITMAP_SUBS.includes(s.codec_name), lang: s.tags?.language, title: s.tags?.title }));
      if (v) {
        const rot = Math.abs(parseInt(v.side_data_list?.find(d => d.rotation != null)?.rotation ?? v.tags?.rotate ?? 0)) % 180 == 90;
        f.w = rot ? v.height : v.width; f.h = rot ? v.width : v.height;
        f.fps = Math.round(ratio(v.avg_frame_rate || v.r_frame_rate) * 100) / 100;
        f.vcodec = v.codec_name; f.alpha = /^(rgba|argb|bgra|abgr|yuva|ya|gbrap|pal8)/.test(v.pix_fmt || '');
      }
      if (f.kind == 'video' && !v) f.kind = 'audio'; // ex. un .mp4 qui ne contient que du son
    } catch { }
  }
  if (f.kind == 'archive') {
    try {
      const raw = (await invoke('capture', { prog: 'tar', args: ['-tf', path] })).split(/\r?\n/).filter(Boolean);
      const list = raw.filter(x => !/(^|\/)(__MACOSX\/|\._)/.test(x.replace(/\\/g, '/')));
      // mot de passe : le contenu d'un zip se liste sans mot de passe, mais lire la plus petite entrée échoue
      try {
        const sizes = (await invoke('capture', { prog: 'tar', args: ['-tvf', path] })).split(/\r?\n/).filter(Boolean).map(l => +l.trim().split(/\s+/)[4]);
        const k = raw.map((n, i) => i).filter(i => sizes.length == raw.length && !raw[i].endsWith('/') && !/^-|[*?[\]\\]/.test(raw[i]) && sizes[i] > 0).sort((a, b) => sizes[a] - sizes[b])[0];
        if (k != null) await invoke('capture', { prog: 'tar', args: ['-xOf', path, raw[k].replace(/[^ -~]+/g, '*')] }); // accents : on passe par un motif
      } catch (e) { if (/passphrase|encrypted/i.test(String(e))) f.locked = true }
      f.entries = list.filter(x => !x.endsWith('/')).length;
      const tops = new Set(list.map(x => x.replace(/\\/g, '/').split('/')[0]));
      f.top = tops.size == 1 && list.some(x => /[\\/]/.test(x)) ? [...tops][0] : null;
    } catch (e) { /passphrase|encrypted/i.test(String(e)) ? f.locked = true : f.broken = String(e) }
  }
  if (f.kind == 'pdf') {
    try {
      const out = await invoke('capture', { prog: 'mutool', args: ['info', path, '1'] });
      f.pages = parseInt(out.match(/Pages:\s*(\d+)/)?.[1]) || null;
      f.locked = /Encryption/i.test(out) && /password/i.test(out);
    } catch (e) { f.locked = /password/i.test(String(e)); f.broken = !f.locked }
  }
  f.thumb = await thumbOf(f);
  return f;
}
function describe(f) {
  return [f.w && `${f.w}×${f.h}`, f.fps && f.kind == 'video' && `${Math.round(f.fps)} i/s`, f.dur && dur(f.dur), f.entries != null && `${f.entries} fichier${f.entries > 1 ? 's' : ''}`, f.pages && `${f.pages} page${f.pages > 1 ? 's' : ''}`, f.locked && 'protégé', f.size,
  f.kind == 'video' && f.audio === 0 && 'sans son', f.subs?.length && `${f.subs.length} sous-titre${f.subs.length > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
}
async function outPath(f, suffix, ext) {
  const name = extOf(f.name) == ext ? `${stemOf(f.name)} (${suffix}).${ext}` : `${stemOf(f.name)}.${ext}`;
  return invoke('unique_path', { path: dirOf(f.path) + '\\' + name });
}

/* ---------- Recettes FFmpeg ---------- */
const EVEN = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
const FF = a => {
  a = [...a];
  if (a.includes('libx264') && !a.includes('-filter_complex')) { const i = a.indexOf('-vf'); i >= 0 ? a[i + 1] += ',' + EVEN : a.splice(a.indexOf('-c:v'), 0, '-vf', EVEN) }
  return { prog: 'ffmpeg', args: ['-hide_banner', '-y', '-nostats', '-progress', 'pipe:1', ...a] };
};
// son copié dans un MP4 seulement si ce conteneur l'accepte, sinon AAC
const aToMp4 = f => f.acodec && !COPY_OK.mp4.a.includes(f.acodec) ? AAC : ['-c:a', 'copy'];
const X264 = (crf = 20, preset = 'medium') => ['-c:v', 'libx264', '-crf', String(crf), '-preset', preset, '-pix_fmt', 'yuv420p'];
const AAC = ['-c:a', 'aac', '-b:a', '160k'];
const ACODEC = {
  mp3: ['-c:a', 'libmp3lame', '-q:a', '2', '-ac', '2'], m4a: ['-c:a', 'aac', '-b:a', '192k'], aac: ['-c:a', 'aac', '-b:a', '192k'],
  opus: ['-c:a', 'libopus', '-b:a', '128k'], ogg: ['-c:a', 'libvorbis', '-q:a', '5'], flac: ['-c:a', 'flac'], wav: ['-c:a', 'pcm_s16le'],
};
const audioOut = f => ACODEC[extOf(f.name)] || [];
// filtres audio sur une vidéo : on garde l'image telle quelle
const keepVideo = f => f.kind == 'video' ? ['-map', '0:v?', '-map', '0:a', '-c:v', 'copy', ...(extOf(f.name) == 'webm' ? ACODEC.opus : AAC)] : audioOut(f);
const one = fn => async (files, v) => [await fn(files[0], v)];
const needSound = c => { const x = c.files.find(f => f.kind == 'video' && f.audio === 0); return x ? (c.files.length > 1 ? `« ${x.name} » n'a pas de son : retire-la de la liste.` : 'Cette vidéo n\'a pas de son : rien à traiter.') : '' };
// image avec transparence vers un format qui n'en a pas : on pose l'image sur du blanc
const flatten = (f, ext) => f.alpha && ['jpg', 'bmp'].includes(ext) && f.w ? ['-filter_complex', `color=white:s=${f.w}x${f.h}[b];[b][0:v]overlay=shortest=1`] : [];
const alphaNote = (c, fmt) => c.files.some(f => f.alpha) && ['JPG', 'BMP'].includes(fmt) ? 'Image transparente : la transparence sera remplacée par du blanc. Choisis PNG ou WEBP pour la garder.' : '';

const TIME = (k, label, def) => ({ k, label, type: 'text', def, hint: 'Format 1:30 ou 0:01:30' });
let MICS = null, MICERR = '', RECDIR = '';
const SOON = msg => ({ soon: msg });
const V2X = (f, args, out) => ({ prog: 'video2x', args: ['-i', f.path, '-o', out, ...args, '-c', 'libx264', '-e', 'crf=18', '-e', 'preset=medium'], out, expect: -1 });

const ffCut = one(async (f, v) => {
  const s = tsec(v.start), e = tsec(v.end);
  if (isNaN(s) || isNaN(e)) throw 'Écris les temps comme 1:30 ou 0:01:30.';
  if (e <= s) throw 'La fin doit être après le début.';
  if (f.dur && s >= f.dur) throw `Le début dépasse la fin du fichier (${dur(f.dur)}).`;
  const end = f.dur ? Math.min(e, f.dur) : e;
  const codec = v.mode == 'copy' ? ['-c', 'copy', '-avoid_negative_ts', 'make_zero'] : f.kind == 'video' ? [...X264(18, 'fast'), ...(f.audio ? AAC : [])] : audioOut(f);
  const out = await outPath(f, 'extrait', extOf(f.name));
  return { ...FF(['-ss', String(s), '-to', String(end), '-i', f.path, ...codec, out]), out, expect: end - s };
});
const cutFields = [
  TIME('start', 'Début', '0:00'), { ...TIME('end', 'Fin', ''), def: f => f?.dur ? dur(f.dur) : '', hint: c => c.f?.dur ? `Le fichier dure ${dur(c.f.dur)}.` : 'Format 1:30 ou 0:01:30' },
  { k: 'mode', label: 'Méthode', type: 'cards', def: 'copy', opts: [['copy', 'Instantané', "Sans réencodage, coupe à l'image clé la plus proche"], ['precis', 'Précis', "À l'image près, un peu plus long"]] },
];

// Conteneurs qui acceptent les pistes telles quelles (sinon il faut réencoder)
const COPY_OK = {
  mp4: { v: ['h264', 'hevc', 'av1', 'mpeg4', 'vp9'], a: ['aac', 'mp3', 'ac3', 'eac3', 'opus', 'alac', 'flac'] },
  mov: { v: ['h264', 'hevc', 'mpeg4', 'prores', 'mjpeg'], a: ['aac', 'mp3', 'ac3', 'alac', 'pcm_s16le'] },
  mkv: { v: null, a: null },
  webm: { v: ['vp8', 'vp9', 'av1'], a: ['opus', 'vorbis'] },
  avi: { v: ['mpeg4', 'h264', 'mjpeg', 'msmpeg4v3'], a: ['mp3', 'ac3', 'pcm_s16le'] },
};
const canCopy = (f, ext) => { const r = COPY_OK[ext]; return !!f && (!r.v || r.v.includes(f.vcodec)) && (!f.acodec || !r.a || r.a.includes(f.acodec)) };
const sameFormat = (a, b) => a.w == b.w && a.h == b.h && a.vcodec == b.vcodec && Math.abs((a.fps || 0) - (b.fps || 0)) < .5 && !!a.audio == !!b.audio && a.acodec == b.acodec;

const D = {
  'video:Convertir': {
    accept: ['video'], desc: 'Change le format de la vidéo.',
    fields: [{ k: 'fmt', label: 'Format', type: 'seg', opts: ['MP4', 'MKV', 'WEBM', 'MOV', 'AVI'], def: 'MP4' },
    {
      k: 'mode', label: 'Méthode', type: 'cards', def: 'copy', opts: c => [
        ['copy', 'Instantané', canCopy(c.f, c.v.fmt.toLowerCase()) ? 'Sans perte : change juste l\'emballage, en quelques secondes' : 'Pas possible avec cette vidéo dans ce format', !canCopy(c.f, c.v.fmt.toLowerCase())],
        ['re', 'Compatible', 'Réencode : lisible partout, plus long']]
    }],
    build: one(async (f, v) => {
      const ext = v.fmt.toLowerCase();
      const c = v.mode == 'copy' ? ['-c', 'copy', '-map', '0:v', '-map', '0:a?'] : ext == 'webm' ? ['-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-row-mt', '1', '-c:a', 'libopus', '-b:a', '128k']
        : ext == 'avi' ? ['-c:v', 'mpeg4', '-q:v', '3', '-c:a', 'libmp3lame', '-q:a', '3'] : [...X264(20), ...AAC];
      const out = await outPath(f, 'converti', ext);
      return { ...FF(['-i', f.path, ...c, out]), out, expect: f.dur };
    }),
  },
  'video:Compresser': {
    accept: ['video'], desc: 'Rend la vidéo plus légère. Choisis un préréglage, Octool règle le reste.',
    fields: [
      { k: 'preset', label: 'Préréglage', type: 'cards', def: 'rapide', opts: [['rapide', 'Rapide', 'Bon compromis, encodage rapide (H.264)'], ['equilibre', 'Équilibré', 'Environ 2× plus léger, un peu plus lent (H.265)'], ['taille', 'Taille précise', 'Vise un poids exact : Discord, WhatsApp, e-mail'], ['max', 'Qualité max', 'Presque aucune perte visible']] },
      { k: 'mb', label: 'Taille visée (Mo)', type: 'text', def: '25', show: v => v.preset == 'taille', hint: c => c.f?.dur ? `La vidéo fait ${c.f.size}. Minimum possible : ${Math.ceil(228 * c.f.dur / 8192)} Mo.` : '' },
      // on ne propose que des résolutions plus petites que l'originale
      { k: 'res', label: 'Résolution', type: 'seg', def: 'Originale', opts: c => [['Originale', c.f?.h ? `Originale (${c.f.h}p)` : 'Originale'], ...[1080, 720, 480].filter(h => !c.f?.h || h < c.f.h).map(h => h + 'p')] },
    ],
    build: one(async (f, v) => {
      const vf = v.res == 'Originale' ? [] : ['-vf', `scale=-2:min(ih\\,${parseInt(v.res)})`];
      let c = { rapide: X264(23, 'veryfast'), max: X264(18, 'slow'), equilibre: ['-c:v', 'libx265', '-crf', '28', '-preset', 'medium', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p'] }[v.preset];
      if (v.preset == 'taille') {
        const mb = parseFloat(String(v.mb).replace(',', '.'));
        if (!(mb > 0)) throw 'Indique une taille en Mo, par exemple 25.';
        if (!f.dur) throw 'Durée de la vidéo inconnue : impossible de viser une taille.';
        if (mb * 1048576 >= f.bytes) throw `La vidéo fait déjà ${f.size} : vise une taille plus petite.`;
        const kb = Math.floor(mb * 8192 / f.dur - (f.audio ? 128 : 0));
        if (kb < 100) throw `Trop petit pour ${dur(f.dur)} de vidéo : vise au moins ${Math.ceil(228 * f.dur / 8192)} Mo.`;
        c = ['-c:v', 'libx264', '-b:v', kb + 'k', '-maxrate', kb + 'k', '-bufsize', 2 * kb + 'k', '-preset', 'medium', '-pix_fmt', 'yuv420p'];
      }
      const out = await outPath(f, 'compressé', 'mp4');
      return { ...FF(['-i', f.path, ...vf, ...c, ...(f.audio ? ['-c:a', 'aac', '-b:a', '128k'] : []), '-movflags', '+faststart', out]), out, expect: f.dur };
    }),
  },
  'video:Couper': { accept: ['video'], marks: { start: 'start', end: 'end' }, desc: 'Garde seulement un passage de la vidéo. Lance la lecture et clique « Début ici » puis « Fin ici ».', fields: cutFields, build: ffCut },
  'video:Fusionner': {
    accept: ['video'], multi: true, desc: 'Met plusieurs vidéos bout à bout, dans l\'ordre de la liste.',
    fields: [],
    note: c => c.files.length < 2 ? 'Ajoute au moins deux vidéos.' : c.files.every(f => sameFormat(f, c.files[0]))
      ? 'Les vidéos ont le même format : assemblage instantané, sans perte.'
      : `Les vidéos n'ont pas le même format (taille, images par seconde ou codec) : Octool les met toutes au format de la première (${c.files[0].w}×${c.files[0].h}). C'est plus long.`,
    build: async files => {
      if (files.length < 2) throw 'Ajoute au moins deux vidéos.';
      const total = files.reduce((a, f) => a + (f.dur || 0), 0), f0 = files[0];
      if (files.every(f => sameFormat(f, f0))) {
        const list = await invoke('write_temp', { name: `octool-${Date.now()}.txt`, content: files.map(f => `file '${f.path.replace(/'/g, "'\\''")}'`).join('\n') });
        const out = await outPath(f0, 'fusion', extOf(f0.name));
        return [{ ...FF(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out]), out, expect: total }];
      }
      // formats différents : même taille (avec bandes si besoin), même cadence, même son
      const W = even(f0.w || 1280), H = even(f0.h || 720), R = Math.round(f0.fps || 30), inputs = [], fc = [];
      let extra = files.length;
      files.forEach((f, i) => {
        inputs.push('-i', f.path);
        fc.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${R},format=yuv420p[v${i}]`);
      });
      files.forEach((f, i) => {
        if (f.audio) fc.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`);
        else { inputs.push('-f', 'lavfi', '-t', String(f.dur || 1), '-i', 'anullsrc=r=48000:cl=stereo'); fc.push(`[${extra++}:a]anull[a${i}]`) }
      });
      fc.push(files.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${files.length}:v=1:a=1[v][a]`);
      const out = await outPath(f0, 'fusion', 'mp4');
      return [{ ...FF([...inputs, '-filter_complex', fc.join(';'), '-map', '[v]', '-map', '[a]', ...X264(20), ...AAC, '-movflags', '+faststart', out]), out, expect: total }];
    },
  },
  'video:Éditer': {
    accept: ['video'], desc: 'Vitesse, rotation, effet miroir.',
    fields: [
      { k: 'speed', label: 'Vitesse', type: 'seg', opts: ['0.5×', '0.75×', '1×', '1.25×', '1.5×', '2×'], def: '1×' },
      { k: 'rot', label: 'Rotation', type: 'seg', opts: ['Aucune', '90° ↻', '90° ↺', '180°'], def: 'Aucune' },
      { k: 'mir', label: 'Miroir', type: 'seg', opts: ['Aucun', 'Horizontal', 'Vertical'], def: 'Aucun' },
    ],
    build: one(async (f, v) => {
      const sp = parseFloat(v.speed), vf = [], af = [];
      if (sp != 1) { vf.push(`setpts=PTS/${sp}`); af.push(`atempo=${sp}`) }
      const r = { '90° ↻': 'transpose=1', '90° ↺': 'transpose=2', '180°': 'transpose=1,transpose=1' }[v.rot]; if (r) vf.push(r);
      const m = { Horizontal: 'hflip', Vertical: 'vflip' }[v.mir]; if (m) vf.push(m);
      if (!vf.length) throw 'Choisis au moins une modification.';
      const a = !f.audio ? ['-an'] : af.length ? ['-af', af.join(','), ...AAC] : aToMp4(f);
      const out = await outPath(f, 'édité', 'mp4');
      return { ...FF(['-i', f.path, '-vf', vf.join(','), ...X264(20), ...a, out]), out, expect: f.dur / sp };
    }),
  },
  'video:Sous-titres': {
    accept: ['video'], desc: 'Récupère les sous-titres d\'une vidéo, ou grave un fichier .srt dans l\'image.',
    fields: [
      {
        k: 'mode', label: 'Action', type: 'cards', def: 'ext', opts: c => {
          const n = c.f?.subs?.filter(s => s.text).length ?? 1;
          return [['ext', 'Extraire', !c.f ? 'Sauvegarde les sous-titres intégrés en .srt' : n ? `Sauvegarde en .srt (${n} piste${n > 1 ? 's' : ''} dans cette vidéo)` : c.f.subs.length ? 'Les sous-titres de cette vidéo sont des images : impossible de les convertir en texte' : 'Cette vidéo n\'a pas de sous-titres intégrés', c.f && !n],
          ['burn', 'Incruster', 'Grave un fichier .srt dans l\'image']];
        }
      },
      { k: 'track', label: 'Piste', type: 'seg', show: (v, c) => v.mode == 'ext' && c.f?.subs?.length > 1, opts: c => c.f.subs.map(s => [String(s.i), [s.lang, s.title].filter(Boolean).join(' · ') || `Piste ${s.i + 1}`, !s.text]) },
      { k: 'srt', label: 'Fichier de sous-titres', type: 'file', exts: ['srt', 'ass', 'vtt'], show: v => v.mode == 'burn' },
    ],
    build: one(async (f, v) => {
      if (v.mode == 'ext') {
        const t = f.subs.find(s => String(s.i) == v.track) || f.subs.find(s => s.text);
        if (!t) throw 'Cette vidéo n\'a pas de sous-titres texte à extraire.';
        const out = await outPath(f, ['sous-titres', t.lang].filter(Boolean).join(' '), 'srt');
        return { ...FF(['-i', f.path, '-map', `0:s:${t.i}`, '-c:s', 'srt', out]), out, expect: 0 };
      }
      if (!v.srt) throw 'Choisis le fichier de sous-titres à incruster.';
      const p = v.srt.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
      const out = await outPath(f, 'sous-titré', 'mp4');
      return { ...FF(['-i', f.path, '-vf', `subtitles='${p}'`, ...X264(20), ...aToMp4(f), out]), out, expect: f.dur };
    }),
  },
  'video:Vers GIF': {
    accept: ['video'], marks: { start: 'start', end: 'len' }, desc: 'Transforme un passage de la vidéo en GIF animé. Repère le passage dans le lecteur.',
    fields: [TIME('start', 'Début', '0:00'), { k: 'len', label: 'Durée (secondes)', type: 'text', def: '5' },
    { k: 'fps', label: 'Images par seconde', type: 'seg', def: '15', opts: c => ['10', '15', '24'].filter(x => !c.f?.fps || +x <= Math.round(c.f.fps)) },
    { k: 'w', label: 'Largeur (px)', type: 'seg', def: '480', opts: c => { const o = ['320', '480', '720'].filter(x => !c.f?.w || +x <= c.f.w); return o.length ? o : [String(c.f.w)] } }],
    build: one(async (f, v) => {
      const s = tsec(v.start), len = parseFloat(String(v.len).replace(',', '.'));
      if (isNaN(s)) throw 'Écris le début comme 1:30 ou 0:01:30.';
      if (f.dur && s >= f.dur) throw `Le début dépasse la fin de la vidéo (${dur(f.dur)}).`;
      if (!(len > 0 && len <= 60)) throw 'Choisis une durée entre 1 et 60 secondes.';
      const out = await outPath(f, 'gif', 'gif'), l = f.dur ? Math.min(len, f.dur - s) : len;
      return { ...FF(['-ss', String(s), '-t', String(l), '-i', f.path, '-vf', `fps=${v.fps},scale=${v.w}:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`, '-loop', '0', out]), out, expect: l };
    }),
  },
  'video:Extraire une image': {
    accept: ['video'], marks: { pic: 't' }, desc: 'Enregistre une image de la vidéo en PNG. Lance la lecture, mets en pause sur l\'image voulue, puis clique « Capturer ici ».',
    fields: [{ ...TIME('t', 'Instant', ''), hint: c => c.f?.dur ? `La vidéo dure ${dur(c.f.dur)}. Vide : on prend la position du lecteur.` : 'Vide : on prend la position du lecteur.' }],
    build: one(async (f, v) => {
      const t = String(v.t).trim() ? tsec(v.t) : $('#tplay video')?.currentTime;
      if (t == null || isNaN(t)) throw 'Écris l\'instant comme 1:30 ou 0:01:30, ou clique « Capturer ici ».';
      if (f.dur && t >= f.dur) throw `Cet instant dépasse la fin de la vidéo (${dur(f.dur)}).`;
      const out = await outPath(f, 'image', 'png');
      return { ...FF(['-ss', String(t), '-i', f.path, '-frames:v', '1', '-update', '1', out]), out, expect: 0 };
    }),
  },
  'video:Upscale IA': {
    accept: ['video'], desc: 'Agrandit une vidéo par IA en recréant les détails, image par image, sur la carte graphique. Le moteur (≈ 190 Mo) est téléchargé au premier usage.',
    check: c => c.f?.w && c.f.w * 2 > 7680 ? 'Cette vidéo est déjà trop grande pour être agrandie.' : '',
    note: c => {
      const f = c.f; if (!f?.w) return '';
      const s = c.v.m == 'plus' ? 4 : +c.v.s || 2, frames = Math.round((f.dur || 0) * (f.fps || 30));
      return `${f.w}×${f.h} → ${f.w * s}×${f.h * s}. ${frames ? `${frames} images à traiter : ` : ''}compte plusieurs minutes par minute de vidéo${c.v.m == 'plus' ? ', et bien plus en mode Réaliste' : ''}. Le son est gardé.`;
    },
    fields: [{ k: 'm', label: 'Modèle', type: 'cards', def: 'fast', opts: [['fast', 'Rapide', 'Fait pour la vidéo, net et rapide'], ['plus', 'Réaliste', 'Plus de détails sur les films, très lent']] },
    { k: 's', label: 'Agrandir', type: 'seg', def: c => c?.w && c.w * 4 > 3840 ? '2' : '4', show: v => v.m != 'plus', opts: c => [['2', '×2'], ['4', '×4']].map(([v, n]) => [v, n + (c.f?.w ? ` · ${c.f.w * v}×${c.f.h * v}` : '')]) }],
    build: one(async (f, v) => {
      const out = await outPath(f, 'IA ×' + (v.m == 'plus' ? 4 : v.s), 'mp4');
      return V2X(f, v.m == 'plus' ? ['-p', 'realesrgan', '-s', '4', '--realesrgan-model', 'realesrgan-plus'] : ['-p', 'realesrgan', '-s', v.s, '--realesrgan-model', 'realesr-animevideov3'], out);
    }),
  },
  'video:60 FPS': {
    accept: ['video'], desc: 'Rend le mouvement plus fluide en calculant des images intermédiaires.',
    check: c => c.f?.fps >= 59 ? `Cette vidéo est déjà à ${Math.round(c.f.fps)} images par seconde.` : '',
    note: c => c.f?.fps ? `${Math.round(c.f.fps)} → ${c.v.ia == 'ia' ? Math.round(c.f.fps * 2) : c.v.fps} images par seconde.` : '',
    fields: [{ k: 'ia', label: 'Méthode', type: 'cards', def: 'ia', opts: [['ia', 'IA (recommandé)', 'Double les images, très fluide. Carte graphique, moteur téléchargé au premier usage'], ['classic', 'Classique', 'Sans IA, marche partout mais lent et moins propre']] },
    { k: 'fps', label: 'Images par seconde', type: 'seg', def: '60', show: v => v.ia != 'ia', opts: c => ['50', '60'].filter(x => !c.f?.fps || +x > c.f.fps + 1) }],
    build: one(async (f, v) => {
      if (v.ia == 'ia') { const out = await outPath(f, `${Math.round((f.fps || 30) * 2)} fps`, 'mp4'); return V2X(f, ['-p', 'rife', '-m', '2', '--rife-model', 'rife-v4.6'], out) }
      const out = await outPath(f, `${v.fps} fps`, 'mp4');
      return { ...FF(['-i', f.path, '-vf', `minterpolate=fps=${v.fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`, ...X264(20), ...aToMp4(f), out]), out, expect: f.dur };
    }),
  },

  'audio:Convertir': {
    accept: ['audio', 'video'], multi: true, desc: 'Change le format d\'un ou plusieurs sons, ou extrait la bande son de vidéos.', check: needSound,
    fields: [{ k: 'fmt', label: 'Format', type: 'seg', opts: ['MP3', 'M4A', 'WAV', 'FLAC', 'OGG', 'OPUS'], def: 'MP3' },
    { k: 'q', label: 'Qualité', type: 'seg', opts: ['Haute', 'Moyenne'], def: 'Haute', show: v => !['WAV', 'FLAC'].includes(v.fmt) }],
    build: (files, v) => Promise.all(files.map(async f => {
      const ext = v.fmt.toLowerCase(), hi = v.q == 'Haute';
      const c = { mp3: ['-c:a', 'libmp3lame', '-q:a', hi ? '0' : '4'], m4a: ['-c:a', 'aac', '-b:a', hi ? '256k' : '160k'], wav: ['-c:a', 'pcm_s16le'], flac: ['-c:a', 'flac'], ogg: ['-c:a', 'libvorbis', '-q:a', hi ? '8' : '5'], opus: ['-c:a', 'libopus', '-b:a', hi ? '160k' : '96k'] }[ext];
      const out = await outPath(f, 'converti', ext);
      return { ...FF(['-i', f.path, '-vn', '-map', '0:a:0', ...c, out]), out, expect: f.dur };
    })),
  },
  'audio:Couper': { accept: ['audio'], marks: { start: 'start', end: 'end' }, desc: 'Garde seulement un passage du son. Lance la lecture et clique « Début ici » puis « Fin ici ».', fields: cutFields, build: ffCut },
  'audio:Fusionner': {
    accept: ['audio'], multi: true, desc: 'Met plusieurs sons bout à bout, dans l\'ordre de la liste.', fields: [],
    note: c => c.files.length < 2 ? 'Ajoute au moins deux fichiers audio.' : '',
    build: async files => {
      if (files.length < 2) throw 'Ajoute au moins deux fichiers audio.';
      const fc = files.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`).join(';') + ';' + files.map((_, i) => `[a${i}]`).join('') + `concat=n=${files.length}:v=0:a=1[a]`;
      const out = await outPath(files[0], 'fusion', extOf(files[0].name));
      return [{ ...FF([...files.flatMap(f => ['-i', f.path]), '-filter_complex', fc, '-map', '[a]', ...audioOut(files[0]), out]), out, expect: files.reduce((a, f) => a + (f.dur || 0), 0) }];
    },
  },
  'audio:Réduire le bruit': {
    accept: ['audio', 'video'], multi: true, desc: 'Atténue le souffle et les bruits de fond.', check: needSound,
    fields: [{ k: 'lvl', label: 'Intensité', type: 'seg', opts: ['Léger', 'Moyen', 'Fort'], def: 'Moyen' }],
    build: (files, v) => Promise.all(files.map(async f => {
      const nr = { Léger: 10, Moyen: 20, Fort: 30 }[v.lvl], out = await outPath(f, 'débruité', extOf(f.name));
      return { ...FF(['-i', f.path, '-af', `afftdn=nr=${nr}:nf=-25`, ...keepVideo(f), out]), out, expect: f.dur };
    })),
  },
  'audio:Égaliseur': {
    accept: ['audio', 'video'], multi: true, desc: 'Renforce ou adoucit les graves et les aigus.', check: needSound,
    fields: [{ k: 'bass', label: 'Graves (dB)', type: 'range', min: -12, max: 12, def: 0 }, { k: 'treble', label: 'Aigus (dB)', type: 'range', min: -12, max: 12, def: 0 }],
    build: (files, v) => {
      if (+v.bass == 0 && +v.treble == 0) throw 'Déplace au moins un curseur.';
      return Promise.all(files.map(async f => {
        const out = await outPath(f, 'égalisé', extOf(f.name));
        return { ...FF(['-i', f.path, '-af', `bass=g=${v.bass},treble=g=${v.treble}`, ...keepVideo(f), out]), out, expect: f.dur };
      }));
    },
  },
  'audio:Volume': {
    accept: ['audio', 'video'], multi: true, desc: 'Uniformise ou change le volume d\'un ou plusieurs fichiers.', check: needSound,
    fields: [{ k: 'mode', label: 'Action', type: 'cards', def: 'norm', opts: [['norm', 'Normaliser', 'Volume régulier au niveau standard (−16 LUFS)'], ['gain', 'Ajuster', 'Monter ou baisser de quelques décibels']] },
    { k: 'gain', label: 'Gain (dB)', type: 'range', min: -20, max: 20, def: 6, show: v => v.mode == 'gain' }],
    build: async (files, v) => {
      if (v.mode != 'norm' && !+v.gain) throw 'Déplace le curseur pour changer le volume.';
      const af = v.mode == 'norm' ? 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000' : `volume=${v.gain}dB${v.gain > 0 ? ',alimiter=limit=0.97' : ''}`;
      return Promise.all(files.map(async f => {
        const out = await outPath(f, 'volume', extOf(f.name));
        return { ...FF(['-i', f.path, '-af', af, ...keepVideo(f), out]), out, expect: f.dur };
      }));
    },
  },
  // Micro : ffmpeg écoute via dshow. « Annuler » devient « Arrêter » : stop_job écrit « q » sur l'entrée de ffmpeg,
  // qui ferme alors proprement le fichier (un taskkill laisserait un WAV sans taille ou un MP3 tronqué).
  'audio:Enregistrer': {
    nofile: true, desc: 'Enregistre ta voix avec le micro. Clique sur Lancer pour commencer, puis sur Arrêter : le fichier est rangé dans ton dossier Musique.',
    init: async () => {
      MICS = null; MICERR = '';
      try {
        const txt = await invoke('capture_err', { prog: 'ffmpeg', args: ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'] });
        let audio = false; MICS = [];
        for (const l of txt.split(/\r?\n/)) {
          const m = l.match(/"([^"]+)"\s+\(audio\)/) || (audio && !/Alternative name/.test(l) && l.match(/^\[dshow[^\]]*\]\s+"([^"]+)"\s*$/)); // ancien format : noms sous « audio devices »
          if (/DirectShow video devices/.test(l)) audio = false; else if (/DirectShow audio devices/.test(l)) audio = true;
          if (m && !MICS.includes(m[1])) MICS.push(m[1]);
        }
      } catch (e) { MICS = []; MICERR = String(e) }
    },
    check: () => MICS === null ? 'Recherche des micros…' : MICS.length ? '' : MICERR || 'Aucun micro détecté. Branche un micro puis rouvre cet outil.',
    where: () => `Dans ${RECDIR || 'ton dossier Musique'}.`,
    fields: [{ k: 'mic', label: 'Micro', type: 'seg', opts: () => MICS || [] },
    { k: 'fmt', label: 'Format', type: 'seg', opts: [['MP3', 'MP3 (léger)'], ['WAV', 'WAV (sans perte)']], def: 'MP3' }],
    build: async (files, v) => {
      if (!v.mic) throw 'Choisis un micro.';
      const ext = v.fmt.toLowerCase(), d = new Date(), z = n => String(n).padStart(2, '0');
      RECDIR = RECDIR || await T.path.audioDir().catch(() => '') || DLDIR;
      const out = await invoke('unique_path', { path: `${RECDIR}\\Enregistrement ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}h${z(d.getMinutes())}.${ext}` });
      return [{ ...FF(['-f', 'dshow', '-i', 'audio=' + v.mic, ...ACODEC[ext], out]), out, expect: 0, stop: true }];
    },
  },

  'image:Convertir': {
    accept: ['image'], multi: true, desc: 'Change le format d\'une ou plusieurs images.',
    note: c => alphaNote(c, c.v.fmt),
    fields: [{ k: 'fmt', label: 'Format', type: 'seg', def: 'JPG', opts: c => ['JPG', 'PNG', 'WEBP', 'BMP', 'TIFF'].map(x => [x, x, c.files.length && c.files.every(f => extOf(f.name).replace('jpeg', 'jpg').replace('tif', 'tiff') == x.toLowerCase())]) }],
    build: (files, v) => Promise.all(files.map(async f => {
      const ext = v.fmt.toLowerCase(), q = ext == 'jpg' ? ['-q:v', '2'] : ext == 'webp' ? ['-quality', '90'] : [];
      const out = await outPath(f, 'converti', ext);
      return { ...FF(['-i', f.path, ...flatten(f, ext), ...q, '-frames:v', '1', '-update', '1', out]), out, expect: 0 };
    })),
  },
  'image:Compresser': {
    accept: ['image'], multi: true, desc: 'Allège une ou plusieurs images.',
    note: c => alphaNote(c, c.v.fmt),
    fields: [{ k: 'q', label: 'Qualité', type: 'range', min: 30, max: 95, def: 75 }, { k: 'fmt', label: 'Format', type: 'seg', def: c => c?.alpha ? 'WEBP' : 'JPG', opts: ['JPG', 'WEBP'] }],
    build: (files, v) => Promise.all(files.map(async f => {
      const ext = v.fmt.toLowerCase(), q = ext == 'jpg' ? ['-q:v', String(Math.round(2 + (95 - v.q) / 65 * 29))] : ['-quality', String(v.q)];
      const out = await outPath(f, 'compressé', ext);
      return { ...FF(['-i', f.path, ...flatten(f, ext), ...q, '-frames:v', '1', '-update', '1', out]), out, expect: 0 };
    })),
  },
  'image:Redimensionner': {
    accept: ['image'], multi: true, desc: 'Change la taille d\'une ou plusieurs images, sans les déformer.',
    note: c => {
      const f = c.f; if (!f?.w) return '';
      const w = c.v.mode == 'Largeur' ? parseInt(c.v.w) : Math.round(f.w * parseInt(c.v.pct) / 100);
      if (!(w > 0)) return '';
      const h = Math.round(f.h * w / f.w), many = c.files.length > 1 ? ' (pour la première image)' : '';
      return `${f.w}×${f.h} → ${w}×${h}${many}` + (w > f.w ? '. Attention : agrandir une image la rend floue.' : '.');
    },
    fields: [{ k: 'mode', label: 'Méthode', type: 'seg', opts: ['Largeur', 'Pourcentage'], def: 'Largeur' },
    { k: 'w', label: 'Largeur (px)', type: 'text', def: f => f?.w ? String(Math.min(1280, Math.round(f.w / 2))) : '1280', show: v => v.mode == 'Largeur' },
    { k: 'pct', label: 'Taille', type: 'seg', opts: ['25 %', '50 %', '75 %'], def: '50 %', show: v => v.mode == 'Pourcentage' }],
    build: (files, v) => {
      const w = parseInt(v.w);
      if (v.mode == 'Largeur' && !(w > 0 && w < 20000)) throw 'Indique une largeur en pixels, par exemple 1280.';
      const sc = v.mode == 'Largeur' ? `scale=${w}:-2` : `scale=trunc(iw*${parseInt(v.pct) / 100}/2)*2:-2`;
      return Promise.all(files.map(async f => {
        const ext = ['heic', 'avif'].includes(extOf(f.name)) ? 'jpg' : extOf(f.name), q = ext == 'jpg' || ext == 'jpeg' ? ['-q:v', '2'] : ext == 'webp' ? ['-quality', '90'] : [];
        const out = await outPath(f, v.mode == 'Largeur' ? `${w}px` : v.pct.replace(' ', ''), ext);
        return { ...FF(['-i', f.path, '-vf', sc, ...q, '-frames:v', '1', '-update', '1', out]), out, expect: 0 };
      }));
    },
  },
  'image:Pivoter': {
    accept: ['image'], multi: true, desc: 'Tourne une ou plusieurs images, ou les retourne en miroir.',
    fields: [{ k: 'rot', label: 'Action', type: 'seg', def: 'right', opts: [['right', '90° à droite ↻'], ['left', '90° à gauche ↺'], ['180', '180°'], ['mh', 'Miroir horizontal'], ['mv', 'Miroir vertical']] }],
    build: (files, v) => Promise.all(files.map(async f => {
      const vf = { right: 'transpose=1', left: 'transpose=2', 180: 'transpose=1,transpose=1', mh: 'hflip', mv: 'vflip' }[v.rot];
      const ext = ['heic', 'avif'].includes(extOf(f.name)) ? 'jpg' : extOf(f.name), q = ext == 'jpg' || ext == 'jpeg' ? ['-q:v', '2'] : ext == 'webp' ? ['-quality', '90'] : [];
      const out = await outPath(f, 'pivoté', ext);
      return { ...FF(['-i', f.path, '-vf', vf, ...q, '-frames:v', '1', '-update', '1', out]), out, expect: 0 };
    })),
  },
  'image:Détourage': {
    accept: ['image'], multi: true, raw: true, desc: 'Retire le fond d\'une ou plusieurs images grâce à une IA qui tourne sur ton PC. Le résultat est un PNG posé à côté de l\'original. Le modèle (≈ 170 Mo) est téléchargé au premier usage.',
    check: c => (x => x ? `« ${x.name} » : formats acceptés JPG, PNG, WEBP et BMP.` : '')(c.files.find(f => !['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(extOf(f.name))))
      || (c.v.fond == 'c' && !/^#?[0-9a-f]{6}$/i.test(c.v.col.trim()) ? 'Écris la couleur comme #FF0000 (rouge) ou #00B140 (vert).' : ''),
    note: c => c.files.length ? `Compte quelques secondes par image${c.files.length > 1 ? ` (${c.files.length} images)` : ''}. Marche mieux quand le sujet se détache bien du fond.` : '',
    fields: [{ k: 'fond', label: 'Fond', type: 'seg', def: 'none', opts: [['none', 'Transparent'], ['#FFFFFF', 'Blanc'], ['c', 'Couleur']] },
    { k: 'col', label: 'Couleur', type: 'text', def: '#00B140', ph: '#RRVVBB', hint: 'Code couleur, par exemple #FF0000 pour du rouge.', show: v => v.fond == 'c' }],
    build: async (files, v) => {
      const bg = v.fond == 'none' ? null : v.fond == 'c' ? v.col.trim() : v.fond, jobs = [];
      for (const f of files) { const out = await outPath(f, 'détouré', 'png'); jobs.push({ prog: 'detourage', cmd: 'detour', args: { input: f.path, output: out, bg }, out, expect: 0 }) }
      return jobs;
    },
  },
  'image:Upscale IA': {
    accept: ['image'], multi: true, desc: 'Agrandit une image 4 fois en recréant les détails, grâce à une IA qui tourne sur ton PC (avec la carte graphique). Le moteur (≈ 45 Mo) est téléchargé au premier usage.',
    check: c => (x => x ? `« ${x.name} » : formats acceptés JPG, PNG et WEBP.` : '')(c.files.find(f => !['jpg', 'jpeg', 'png', 'webp'].includes(extOf(f.name)))),
    note: c => c.f?.w ? `${c.f.w}×${c.f.h} → ${c.f.w * 4}×${c.f.h * 4}${c.files.length > 1 ? ' (pour la première image)' : ''}. Compte quelques secondes à une minute par image.` : '',
    fields: [{ k: 'm', label: 'Type d\'image', type: 'seg', opts: [['realesrgan-x4plus', 'Photo'], ['realesrgan-x4plus-anime', 'Dessin, anime']], def: 'realesrgan-x4plus' }],
    build: async (files, v) => {
      const jobs = [];
      for (const f of files) { const out = await outPath(f, '×4', 'png'); jobs.push({ prog: 'realesrgan-ncnn-vulkan', args: ['-i', f.path, '-o', out, '-n', v.m, '-f', 'png'], out, expect: 0 }) }
      return jobs;
    },
  },

  'arch:Extraire': {
    accept: ['archive'], desc: 'Décompresse une archive à côté d\'elle, dans un nouveau dossier.',
    fields: [{ k: 'pw', label: 'Mot de passe', type: 'password', def: '', show: (v, c) => c.f?.locked }],
    check: c => c.f?.broken ? 'Cette archive est illisible.' : '',
    note: c => c.f?.locked ? 'Cette archive est protégée par un mot de passe : écris-le pour l\'ouvrir.' : c.f?.entries == null ? '' : `${c.f.entries} fichier${c.f.entries > 1 ? 's' : ''} : ils seront rangés dans un nouveau dossier à côté de l'archive.`,
    build: one(async (f, v) => {
      if (f.locked && !v.pw) throw 'Écris le mot de passe de l\'archive.';
      const out = await invoke('unique_path', { path: dirOf(f.path) + '\\' + stemOf(f.name) });
      await invoke('make_dir', { path: out });
      // un seul dossier racine : on le remonte ; en cas d'échec le dossier partiel part à la corbeille
      return { prog: 'tar', args: [...(f.locked ? ['--passphrase', v.pw] : []), '-xf', f.path, '-C', out], out, expect: 0, trash: out, after: () => invoke('hoist_dir', { path: out }) };
    }),
  },
  'arch:Créer': {
    accept: null, multi: true, desc: 'Rassemble des fichiers et des dossiers dans une archive.', dirs: true,
    note: c => c.files.length ? `${c.files.length} fichier${c.files.length > 1 ? 's' : ''} · ${size(c.files.reduce((a, f) => a + f.bytes, 0))} au total.` : '',
    fields: [{ k: 'fmt', label: 'Format', type: 'seg', opts: [['ZIP', 'ZIP (s\'ouvre partout)'], ['TAR', 'TAR']], def: 'ZIP' }],
    build: async (files, v) => {
      const base = files.length == 1 ? stemOf(files[0].name) : 'archive';
      const out = await invoke('unique_path', { path: `${dirOf(files[0].path)}\\${base}.${v.fmt.toLowerCase()}` });
      return [{ prog: 'tar', args: [...(v.fmt == 'ZIP' ? ['--options', 'zip:hdrcharset=UTF-8'] : []), '-a', '-c', '-f', out, ...files.flatMap(f => ['-C', dirOf(f.path), './' + f.name])], out, expect: 0 }];
    },
  },

  // Le lien est analysé d'abord (lien.info) : les options proposées dépendent de ce qu'il contient.
  'dl:Télécharger': {
    url: true, desc: 'Colle un lien de vidéo ou de photo. Octool regarde d\'abord ce qu\'il contient, puis te propose les bons choix. Tout arrive dans ton dossier Téléchargements.',
    check: c => c.info.kind == 'photos' && c.v.ph != 'a' && engines['gallery-dl'] === false ? 'gallery-dl n\'est pas installé : impossible de récupérer les photos.' : '',
    note: c => dlNote(c),
    fields: [
      { k: 'ph', label: 'Récupérer', type: 'cards', def: 'img', show: (v, c) => c.info?.kind == 'photos', opts: [['img', 'Les photos', 'Toutes les images du diaporama'], ['img+a', 'Photos + musique', 'Les images et le son en MP3'], ['a', 'La musique seule', 'Le son du diaporama en MP3']] },
      { k: 'scope', label: 'Playlist', type: 'seg', def: 'one', show: (v, c) => c.info?.kind == 'video' && c.info.inList, opts: [['one', 'Cette vidéo'], ['all', 'Toute la playlist']] },
      { k: 'fmt', label: 'Vidéo', type: 'seg', def: 'MP4', show: (v, c) => ['video', 'playlist'].includes(c.info?.kind), opts: c => [['MP4', 'MP4 (lisible partout)'], 'MKV', 'WEBM'] },
      { k: 'fmt', label: c => ['video', 'playlist'].includes(c.info?.kind) ? 'Ou audio seul' : 'Format', type: 'seg', show: (v, c) => ['video', 'playlist', 'audio'].includes(c.info?.kind), opts: ['MP3', 'M4A', 'OPUS', 'WAV'] },
      { k: 'vq', label: 'Qualité', type: 'seg', show: (v, c) => VFMT.includes(v.fmt) && ['video', 'playlist'].includes(c.info?.kind), opts: c => vqOpts(c), def: '' },
      { k: 'aq', label: 'Qualité', type: 'seg', def: '192', show: (v, c) => v.fmt == 'MP3' && c.info?.kind != 'photos', opts: c => [['192', 'Haute · 192 kb/s' + aSize(c, 192)], ['128', 'Légère · 128 kb/s' + aSize(c, 128)]] },
    ],
    build: async (v, info) => dlJobs(v, info),
  },
};
// OCR : le Tesseract intégré à mutool (draw -F ocr.pdf), avec les modèles de langue téléchargés au premier usage.
// Analyse d'abord : combien des premières pages ont déjà du texte sélectionnable (résultat gardé sur le fichier).
const OCR_SCAN = 20, OCR_MB = { fra: 4, eng: 15 };
function ocrScan(f) {
  if (f.textPages !== undefined || !f.pages) return;
  f.textPages = null; // analyse en cours
  invoke('capture', { prog: 'mutool', args: ['draw', '-q', '-F', 'txt', f.path, `1-${Math.min(f.pages, OCR_SCAN)}`] })
    .then(t => t.split('\f').filter(p => (p.match(/\w/g) || []).length >= 20).length, () => 0)
    .then(n => { f.textPages = n; if (ts.files[0] == f) renderTool() });
}
D['pdf:OCR'] = {
  accept: ['pdf'], desc: 'Reconnaît le texte d\'un PDF scanné : le texte devient sélectionnable et cherchable. Tout se fait sur ton PC.',
  check: c => pdfGuard(c),
  note: c => {
    const f = c.f; if (!f) return ''; ocrScan(f);
    const n = Math.min(f.pages || 0, OCR_SCAN), miss = c.v.mode != 'txt' && String(c.v.lang).split('+').filter(l => engines['ocr-' + l] === false);
    const dl = miss.length ? ` Au premier usage, Octool télécharge les données de cette langue (≈ ${miss.reduce((a, l) => a + OCR_MB[l], 0)} Mo).` : '';
    if (f.textPages == null) return 'Octool regarde si le document contient déjà du texte…';
    if (!f.textPages) return `Aucun texte sélectionnable : c'est bien un scan. ${f.pages} page${f.pages > 1 ? 's' : ''} à lire, compte quelques secondes par page.${dl}`;
    return `Ce PDF contient déjà du texte sélectionnable (${f.textPages} page${f.textPages > 1 ? 's' : ''} sur ${n} vérifiée${n > 1 ? 's' : ''}). ` + (c.v.mode == 'txt' ? 'Octool copie ce texte tel quel, sans OCR.' : `L'OCR refait chaque page en image avec un nouveau texte reconnu : pour juste récupérer le texte, choisis « Copier le texte existant ».${dl}`);
  },
  fields: [
    { k: 'mode', label: 'Résultat', type: 'cards', def: 'pdf', opts: c => [['pdf', 'PDF cherchable', 'Le même document, avec du texte sélectionnable'], ['both', 'PDF + fichier texte', 'En plus, tout le texte dans un .txt'],
      ...(c.f?.textPages ? [['txt', 'Copier le texte existant', 'Seulement un .txt, sans OCR, instantané']] : [])] },
    { k: 'lang', label: 'Langue du document', type: 'seg', def: 'fra', opts: [['fra', 'Français'], ['eng', 'Anglais'], ['fra+eng', 'Les deux']], show: v => v.mode != 'txt', hint: 'La bonne langue aide à reconnaître les mots et les accents.' },
  ],
  build: async (files, v) => {
    const f = files[0], pct = p => p.replace(/%/g, '%%'); // mutool draw lit « % » comme un numéro de page
    const txt = await invoke('unique_path', { path: `${dirOf(f.path)}\\${stemOf(f.name)}.txt` });
    if (v.mode == 'txt') return [MU(['draw', '-q', '-F', 'txt', '-o', pct(txt), f.path], txt)];
    const out = await outPath(f, 'OCR', 'pdf'), dir = await invoke('engines_dir');
    const tmp = await invoke('write_temp', { name: 'octool-ocr.pdf', content: '' });
    // 300 dpi : la résolution conseillée pour l'OCR ; le PDF obtenu (images sans perte) est ensuite recompressé en JPEG
    const jobs = [{ ...MU(['draw', '-r', '300', '-t', v.lang, '-d', dir, '-o', tmp, '-F', 'ocr.pdf', f.path], tmp), needs: v.lang.split('+').map(l => 'ocr-' + l), pages: f.pages }];
    if (v.mode == 'both') jobs.push(MU(['draw', '-q', '-F', 'txt', '-o', pct(txt), tmp], txt));
    jobs.push({ ...MU(['clean', '-gggg', '-z', '--color-image-recompress-method=jpeg:80', '--gray-image-recompress-method=jpeg:80', tmp, out], out), after: async () => { await invoke('remove_file', { path: tmp }); return out } });
    return jobs;
  },
};
const PDF_IMG = ['jpg', 'jpeg', 'png', 'bmp', 'gif', 'tif', 'tiff'];
const WM_JS = `var a = scriptArgs, doc = Document.openDocument(a[0]), n = doc.countPages();
for (var i = 0; i < n; i++) {
  var page = doc.loadPage(i), b = page.getBounds(), w = b[2] - b[0], h = b[3] - b[1];
  var size = Math.min(72, Math.max(14, w * 1.5 / Math.max(4, a[2].length)));
  var an = page.createAnnotation("FreeText");
  an.setRect([b[0] + w * 0.04, b[1] + h / 2 - size, b[2] - w * 0.04, b[1] + h / 2 + size]);
  an.setContents(a[2]); an.setDefaultAppearance("Helv", size, [0.5, 0.5, 0.5]);
  an.setQuadding(1); an.setBorderWidth(0); an.setOpacity(parseFloat(a[3])); an.update();
}
doc.bake(); doc.save(a[1], "garbage,compress");`;
const SIGN_JS = `var a = scriptArgs, doc = Document.openDocument(a[0]), n = doc.countPages();
var page = doc.loadPage(Math.min(n, Math.max(1, parseInt(a[3]) || n)) - 1), b = page.getBounds(), img = new Image(a[2]);
var pw = b[2] - b[0], ph = b[3] - b[1], W = pw * parseFloat(a[5]), H = W * img.getHeight() / img.getWidth(), p = a[4].split(",");
var x0 = Math.max(b[0], Math.min(b[2] - W, b[0] + pw * parseFloat(p[0]) - W / 2)), y0 = Math.max(b[1], Math.min(b[3] - H, b[1] + ph * parseFloat(p[1]) - H / 2));
var an = page.createAnnotation("Stamp");
an.setRect([x0, y0, x0 + W, y0 + H]); an.setStampImage(img); an.update();
doc.bake(); doc.save(a[1], "garbage,compress");`;
const muScript = async (name, js) => invoke('write_temp', { name, content: js });
Object.assign(D, {
  'pdf:Filigrane': {
    accept: ['pdf'], multi: true, desc: 'Écrit un texte en travers de chaque page (par exemple « CONFIDENTIEL » ou « COPIE »).',
    check: c => pdfGuard(c), note: c => c.f?.pages ? `Sur les ${c.f.pages} pages.` : '',
    fields: [{ k: 'txt', label: 'Texte', type: 'text', def: 'CONFIDENTIEL' },
    { k: 'op', label: 'Visibilité', type: 'seg', opts: [['0.2', 'Discret'], ['0.4', 'Normal'], ['0.7', 'Marqué']], def: '0.4' }],
    build: async (files, v) => {
      const t = String(v.txt).trim();
      if (!t) throw 'Écris le texte du filigrane.';
      const js = await muScript('octool-filigrane.js', WM_JS), jobs = [];
      for (const f of files) { const out = await outPath(f, 'filigrane', 'pdf'); jobs.push(MU(['run', js, f.path, out, t, v.op], out)) }
      return jobs;
    },
  },
  'pdf:Signer': {
    accept: ['pdf'], desc: 'Pose l\'image de ta signature (photo ou scan, PNG transparent idéalement) sur une page. Ce n\'est pas une signature électronique certifiée.',
    check: c => pdfGuard(c),
    fields: [{ k: 'img', label: 'Image de la signature', type: 'file', exts: ['png', 'jpg', 'jpeg'], def: () => { try { return localStorage.getItem('octool.sign') || '' } catch { return '' } } },
    { k: 'pg', label: 'Page (clique sur celle à signer)', type: 'pages', def: f => String(f?.pages || 1) },
    { k: 'at', label: 'Position : clique sur la page, ou flèches pour déplacer', type: 'place', def: '0.75,0.88' },
    { k: 'sz', label: 'Taille', type: 'seg', opts: [['0.2', 'Petite'], ['0.3', 'Moyenne'], ['0.4', 'Grande']], def: '0.3' }],
    build: one(async (f, v) => {
      if (!v.img) throw 'Choisis l\'image de ta signature.';
      const out = await outPath(f, 'signé', 'pdf');
      return MU(['run', await muScript('octool-signer.js', SIGN_JS), f.path, out, v.img, v.pg, v.at, v.sz], out);
    }),
  },
});
/* ---------- PDF (mutool) ---------- */
const MU = (args, out) => ({ prog: 'mutool', args, out, expect: 0 });
const pdfGuard = c => c.files.find(f => f.broken) ? `« ${c.files.find(f => f.broken).name} » est illisible.` : c.files.find(f => f.locked) ? `« ${c.files.find(f => f.locked).name} » est protégé par un mot de passe : ouvre-le d'abord avec « Protéger » → Retirer.` : '';
// "1-3, 5" → "1-3,5" ; vérifie que les pages existent
function pageList(s, n) {
  const t = String(s).replace(/\s/g, '');
  if (!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(t)) throw 'Écris les pages comme ceci : 1-3, 5, 8-10';
  for (const p of t.split(',')) {
    const [x, y = x] = p.split('-').map(Number);
    if (x < 1 || y < x || (n && y > n)) throw `Pages invalides : « ${p} »${n ? ` (le document a ${n} pages)` : ''}.`;
  }
  return t;
}
Object.assign(D, {
  'pdf:Fusionner': {
    accept: ['pdf'], multi: true, desc: 'Assemble plusieurs PDF en un seul, dans l\'ordre de la liste.',
    check: c => pdfGuard(c) || (c.files.length && c.files.length < 2 ? 'Ajoute au moins un deuxième PDF.' : ''),
    note: c => c.files.length > 1 ? `${c.files.length} documents · ${c.files.reduce((a, f) => a + (f.pages || 0), 0)} pages au total.` : '',
    fields: [],
    build: async files => {
      const out = await invoke('unique_path', { path: `${dirOf(files[0].path)}\\${stemOf(files[0].name)} (fusion).pdf` });
      return [MU(['merge', '-o', out, ...files.map(f => f.path)], out)];
    },
  },
  'pdf:Découper': {
    accept: ['pdf'], desc: 'Garde seulement certaines pages, ou sépare chaque page dans son propre fichier.',
    check: c => pdfGuard(c) || (c.f?.pages == 1 ? 'Ce document n\'a qu\'une seule page.' : ''),
    note: c => c.f?.pages ? `Le document a ${c.f.pages} pages.` : '',
    fields: [{ k: 'mode', label: 'Méthode', type: 'cards', def: 'keep', opts: [['keep', 'Garder des pages', 'Un nouveau PDF avec les pages choisies'], ['each', 'Une page par fichier', 'Chaque page devient un PDF']] },
    { k: 'pages', label: 'Pages à garder', type: 'text', def: c => c?.pages ? `1-${Math.min(c.pages, Math.ceil(c.pages / 2))}` : '1', hint: 'Par exemple 1-3, 5, 8-10', show: v => v.mode == 'keep' },
    { k: 'pages', label: 'Ou clique sur les pages à garder', type: 'pages', many: true, show: v => v.mode == 'keep' }],
    build: async (files, v) => { const f = files[0];
      if (v.mode == 'keep') {
        const pages = pageList(v.pages, f.pages), out = await outPath(f, 'pages ' + pages.replace(/,/g, ' '), 'pdf');
        return [MU(['merge', '-o', out, f.path, pages], out)];
      }
      if (!f.pages) throw 'Impossible de compter les pages de ce document.';
      const dir = await invoke('unique_path', { path: `${dirOf(f.path)}\\${stemOf(f.name)} (pages)` });
      await invoke('make_dir', { path: dir });
      // shortcut: une commande par page, lent au-delà de quelques centaines de pages
      return Array.from({ length: f.pages }, (_, i) => MU(['merge', '-o', `${dir}\\page ${String(i + 1).padStart(String(f.pages).length, '0')}.pdf`, f.path, String(i + 1)], dir));
    },
  },
});

Object.assign(D, {
  'pdf:Compresser': {
    accept: ['pdf'], multi: true, desc: 'Allège un PDF en réorganisant et en recompressant son contenu. Le texte et les images restent nets.',
    check: pdfGuard,
    note: () => 'Le gain dépend du document : fort sur un PDF mal enregistré, faible sur un PDF déjà optimisé.',
    fields: [],
    build: files => Promise.all(files.map(async f => {
      const out = await outPath(f, 'compressé', 'pdf');
      return MU(['clean', '-gggg', '-z', '-f', '-i', f.path, out], out);
    })),
  },
  'pdf:Protéger': {
    accept: ['pdf'], desc: 'Ajoute un mot de passe à un PDF, ou retire celui d\'un PDF protégé (si tu le connais).',
    check: c => c.f?.broken ? `« ${c.f.name} » est illisible.` : '',
    note: c => c.f ? (c.f.locked ? 'Ce PDF est protégé : Octool va en créer une copie sans mot de passe.' : 'Le mot de passe sera demandé à chaque ouverture du PDF.') : '',
    fields: [{ k: 'pw', label: c => c.f?.locked ? 'Mot de passe actuel' : 'Nouveau mot de passe', type: 'password', def: '', hint: 'Au moins 4 caractères. Note-le bien : sans lui, le PDF ne s\'ouvre plus.' }],
    build: one(async (f, v) => {
      if (String(v.pw).length < 4) throw 'Choisis un mot de passe d\'au moins 4 caractères.';
      const out = await outPath(f, f.locked ? 'sans mot de passe' : 'protégé', 'pdf');
      return f.locked ? MU(['clean', '-p', v.pw, '-D', f.path, out], out) : MU(['clean', '-E', 'aes-256', '-U', v.pw, '-O', v.pw, f.path, out], out);
    }),
  },
  'pdf:PDF ↔ images': {
    accept: ['pdf', 'image'], multi: true, desc: 'Transforme chaque page d\'un PDF en images PNG, ou rassemble des images dans un PDF.',
    check: c => c.files.some(f => f.kind == 'pdf') && c.files.some(f => f.kind != 'pdf') ? 'Mets soit un PDF, soit des images, pas les deux.' : c.files.some(f => f.kind == 'pdf') ? pdfGuard(c) || (c.files.length > 1 ? 'Un seul PDF à la fois.' : '')
      : (x => x ? `« ${x.name} » : format non pris en charge ici. Convertis-le d'abord en JPG ou PNG avec l'outil Images.` : '')(c.files.find(f => !PDF_IMG.includes(extOf(f.name)))),
    note: c => !c.files.length ? '' : c.f.kind == 'pdf' ? `${c.f.pages || '?'} page${c.f.pages > 1 ? 's' : ''} → ${c.f.pages || '?'} image${c.f.pages > 1 ? 's' : ''}, dans un nouveau dossier.` : `${c.files.length} image${c.files.length > 1 ? 's' : ''} → 1 PDF, une image par page, dans l'ordre de la liste.`,
    fields: [{ k: 'dpi', label: 'Résolution', type: 'seg', opts: [['96', 'Écran'], ['150', 'Standard'], ['300', 'Impression']], def: '150', show: (v, c) => c.f?.kind == 'pdf' }],
    build: async (files, v) => {
      const f = files[0];
      if (f.kind != 'pdf') {
        const out = await invoke('unique_path', { path: `${dirOf(f.path)}\\${files.length == 1 ? stemOf(f.name) : 'images'}.pdf` });
        if (files.length == 1) return [MU(['convert', '-o', out, f.path], out)];
        // une page par image, puis on assemble
        const tmp = dirOf(await invoke('write_temp', { name: 'octool-pdf.txt', content: '' })), stamp = Date.now();
        const parts = files.map((x, i) => `${tmp}\\octool-${stamp}-${i}.pdf`);
        return [...files.map((x, i) => MU(['convert', '-o', parts[i], x.path], out)), { ...MU(['merge', '-o', out, ...parts], out), after: async () => { await Promise.all(parts.map(path => invoke('remove_file', { path }))); return out } }];
      }
      const dir = await invoke('unique_path', { path: `${dirOf(f.path)}\\${stemOf(f.name)} (images)` });
      await invoke('make_dir', { path: dir });
      return [MU(['draw', '-q', '-r', v.dpi, '-o', `${dir.replace(/%/g, '%%')}\\page %03d.png`, f.path], dir)];
    },
  },
});


/* ---------- Envoyer : petit serveur sur le Wi-Fi local, ouvert par QR code ---------- */
const RECV = () => `${DLDIR}\\Octool reçus`;
let sendOn = null; // adresse du partage en cours
async function showQr(text, extra) {
  const svg = await invoke('qr_svg', { text });
  $('#tout').innerHTML = `<div class="qr" role="img" aria-label="QR code de ${esc(text)}">${svg}</div><p class="mono qurl">${esc(text)}</p>${extra}`;
}
async function startShare(files) {
  const url = await invoke('send_start', { files: files.map(f => f.path), recv: RECV() });
  sendOn = url;
  await showQr(url, `<p>Scanne ce code avec l'appareil photo du téléphone, connecté au <b>même Wi-Fi</b>. ${files.length ? `Il pourra récupérer ${files.length > 1 ? `les ${files.length} fichiers` : 'le fichier'}, et aussi` : 'Il pourra'} envoyer des fichiers vers ce PC : ils arriveront dans <b>${esc(RECV())}</b>.</p>
    <p class="note">Si Windows demande d'autoriser Octool, accepte pour les réseaux privés. Le partage s'arrête seul après 15 minutes sans activité.</p>
    <ul id="recvl" aria-live="polite"></ul><div class="sact"><button class="seg" id="qcopy">Copier le lien</button><button class="cta" id="qstop"><span class="bite">Arrêter le partage</span></button></div>`);
  $('#tgo').hidden = true;
  $('#qcopy').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Lien copié'), () => toast('Copie impossible : recopie le lien à la main.'));
  $('#qstop').onclick = () => stopShare();
  $('#qstop').focus(); say('Partage actif.');
}
async function stopShare(msg = 'Partage arrêté.') {
  await invoke('send_stop'); sendOn = null;
  if (ts.def?.serve) { const l = $('#recvl'); $('#tout').textContent = msg; if (l?.children.length) $('#tout').append(l); $('#tgo').hidden = false; $('#tgo').focus() }
  say(msg);
}
T.event.listen('send-recv', e => {
  const [path, n] = e.payload;
  toast(`<b>Reçu</b>${esc(nameOf(path))}`);
  $('#recvl')?.insertAdjacentHTML('beforeend', `<li>${esc(nameOf(path))} · ${size(n)}</li>`);
  addRec({ n: nameOf(path), a: 'reçu du téléphone', s: size(n), out: path, sec: 'send', t: 'Vers PC' });
});
T.event.listen('send-stop', () => sendOn && stopShare('Partage arrêté après 15 minutes sans activité.'));
Object.assign(D, {
  'send:Vers téléphone': {
    accept: null, multi: true, serve: true, fields: [],
    desc: 'Partage des fichiers avec un téléphone sur le même Wi-Fi : il scanne un QR code et les récupère dans son navigateur. Aucune app à installer, rien ne passe par internet.',
    note: c => `${c.files.length} fichier${c.files.length > 1 ? 's' : ''} · ${size(c.files.reduce((s, f) => s + f.bytes, 0))} à partager.`,
    go: () => startShare(ts.files),
  },
  'send:Vers PC': {
    nofile: true, serve: true, fields: [],
    desc: 'Le téléphone envoie des photos ou des fichiers vers ce PC depuis son navigateur, sur le même Wi-Fi. Aucune app à installer.',
    note: () => `Les fichiers reçus arriveront dans ${RECV()}.`,
    go: () => startShare([]),
  },
  'send:QR code': {
    nofile: true, desc: 'Transforme un texte ou un lien en QR code, sans internet.',
    fields: [{ k: 'txt', label: 'Texte ou lien', type: 'text', def: '', ph: 'https://…' }],
    go: async () => {
      const t = String(ts.v.txt || '').trim();
      if (!t) throw 'Écris d\'abord un texte ou un lien.';
      await showQr(t, '<p>Fais une capture d\'écran pour le garder.</p>');
    },
  },
});

/* ---------- Téléchargement : analyse du lien ---------- */
const VFMT = ['MP4', 'MKV', 'WEBM'];
const SITES = { Youtube: 'YouTube', TikTok: 'TikTok', Instagram: 'Instagram', Twitter: 'X', Vimeo: 'Vimeo', Twitch: 'Twitch', Facebook: 'Facebook', Reddit: 'Reddit', Soundcloud: 'SoundCloud', Dailymotion: 'Dailymotion' };
let DLDIR = '';
T.path.downloadDir().then(d => DLDIR = d);
const mb = b => b ? ` · ≈ ${size(b)}` : '';
const fsz = (f, d) => f.filesize || f.filesize_approx || (f.tbr && d ? f.tbr * 125 * d : 0);
const ACODEC_ORDER = ['av01', 'vp9', 'vp09', 'hev1', 'hvc1', 'avc1', 'h264'];
const cpref = f => { const i = ACODEC_ORDER.findIndex(x => (f.vcodec || '').startsWith(x)); return i < 0 ? 99 : i };
// Estime le poids pour une hauteur et un conteneur, comme yt-dlp choisira (H.264 d'abord en MP4)
function vSize(info, h, fmt) {
  const d = info.dur, all = info.vids.filter(f => f.height == h && fsz(f, d));
  if (!all.length) return 0;
  // les flux découpés (m3u8) n'ont pas de poids fiable : on préfère les fichiers directs
  const direct = all.filter(f => !/m3u8/.test(f.protocol || '')), at = direct.length ? direct : all;
  const pick = fmt == 'MP4' ? (at.find(f => /^avc1|^h264/.test(f.vcodec) && f.ext == 'mp4') || at.find(f => f.ext == 'mp4'))
    : fmt == 'WEBM' ? at.find(f => f.ext == 'webm') : null;
  const v = pick || [...at].sort((a, b) => cpref(a) - cpref(b))[0];
  if (v.acodec && v.acodec != 'none') return fsz(v, d); // vidéo et son déjà ensemble
  const auds = info.auds.filter(f => fsz(f, d)), a = (fmt == 'MP4' ? auds.filter(f => f.ext == 'm4a') : auds.filter(f => f.acodec == 'opus'));
  const best = (a.length ? a : auds).sort((x, y) => (y.abr || y.tbr || 0) - (x.abr || x.tbr || 0))[0];
  return fsz(v, d) + (best ? fsz(best, d) : 0);
}
function vqOpts(c) {
  const i = c.info;
  if (i.kind == 'playlist') return [['', 'La meilleure'], ['1080', '1080p max'], ['720', '720p max'], ['480', '480p max']];
  if (!i.heights.length) return [['', 'La meilleure disponible']];
  return i.heights.map(h => [String(h), `${h}p${i.fps[h] > 30 ? Math.round(i.fps[h]) : ''}${mb(vSize(i, h, c.v.fmt))}`]);
}
const aSize = (c, kb) => c.info?.dur ? mb(kb * 125 * c.info.dur) : '';
function dlNote(c) {
  const i = c.info;
  if (!i || i.state != 'ok') return '';
  if (i.kind == 'photos') return 'Les photos arrivent dans Téléchargements\\Photos.';
  if (i.kind == 'playlist' || c.v.scope == 'all') return 'Chaque vidéo de la playlist sera enregistrée, dans un dossier à son nom.';
  if (c.v.fmt == 'MP4' && +c.v.vq > i.maxH264) return `Au-delà de ${i.maxH264}p, ce site ne fournit pas de H.264 : la vidéo sera en VP9/AV1, lisible avec VLC ou un lecteur récent.`;
  if (c.v.fmt == 'M4A' || c.v.fmt == 'OPUS') return 'Le son est récupéré tel quel quand le site le fournit dans ce format : aucune perte de qualité.';
  return '';
}
function dlJobs(v, i) {
  const url = i.url, out = { out: '', expect: -1 };
  if (i.kind == 'photos') {
    const jobs = [];
    if (v.ph != 'a') jobs.push({ prog: 'gallery-dl', args: ['-o', 'extractor.tiktok.audio=false', '-D', DLDIR + '\\Photos', url], ...out });
    if (v.ph != 'img') jobs.push(ytdlp(url.replace('/photo/', '/video/'), ['-x', '--audio-format', 'mp3', '--audio-quality', '192K']));
    return jobs;
  }
  const list = i.kind == 'playlist' || v.scope == 'all';
  const where = BY_AUTHOR.includes(i.site) && !list ? ['-o', '%(uploader)s - %(title).80B [%(id)s].%(ext)s'] : list ? ['--yes-playlist', '-o', '%(playlist_title)s/%(playlist_index)03d - %(title)s.%(ext)s'] : [];
  // titre générique : l'identifiant évite d'écraser ou d'ignorer un autre fichier du même nom
  if (i.generic && !where.length) where.push('-o', '%(title)s [%(id)s].%(ext)s');
  const fmt = v.fmt.toLowerCase();
  if (!VFMT.includes(v.fmt)) {
    const pick = { m4a: ['-f', 'ba[ext=m4a]/ba/b'], opus: ['-f', 'ba[acodec=opus]/ba/b'] }[fmt] || [];
    return [ytdlp(url, [...where, ...pick, '-x', '--audio-format', fmt, ...(fmt == 'mp3' ? ['--audio-quality', (v.aq || 192) + 'K'] : [])], list)];
  }
  const sort = [v.vq ? `height:${v.vq}` : '', fmt == 'mp4' ? 'vcodec:h264,ext:mp4:m4a' : fmt == 'webm' ? 'ext:webm:webm' : ''].filter(Boolean).join(',');
  return [ytdlp(url, [...where, ...(sort ? ['-S', sort] : []), '--merge-output-format', fmt], list)];
}
const CLEAN_TITLE = ['--replace-in-metadata', 'title', '\\s*#\\S+', '', '--replace-in-metadata', 'title', '^\\s+|\\s+$', '', '--replace-in-metadata', 'title', '^\\d{6,}$', '', '--replace-in-metadata', 'title', '^$', 'vidéo'];
// sites où le « titre » est une légende : on nomme « auteur - légende »
const BY_AUTHOR = ['TikTok', 'Instagram', 'X', 'Facebook'];
function ytdlp(url, extra, list) {
  return { prog: 'yt-dlp', args: ['--newline', '--progress', '--no-simulate', ...CLEAN_TITLE, '--trim-filenames', '120', ...(list ? [] : ['--no-playlist']), '--print', 'after_move:filepath', '-P', DLDIR, '-o', '%(title)s.%(ext)s', ...extra, url], out: '', expect: -1 };
}
function urlError(e) {
  e = String(e);
  if (/Unsupported URL/.test(e)) return 'Ce site n\'est pas pris en charge.';
  if (/Private video|private/i.test(e)) return 'Cette vidéo est privée.';
  if (/unavailable|removed|deleted|not found|404/i.test(e)) return 'Cette vidéo n\'existe pas ou a été supprimée.';
  if (/Unable to download|Failed to resolve|getaddrinfo|Network is unreachable|timed out|WinError 100/i.test(e)) return 'Impossible de joindre le site. Vérifie ta connexion internet.';
  if (/Sign in|log ?in|age.restricted|confirm your age|cookies/i.test(e)) return 'Ce contenu demande d\'être connecté au site (vidéo réservée, limite d\'âge…).';
  if (/getaddrinfo|Unable to download webpage|timed out|connection/i.test(e)) return 'Impossible de joindre le site. Vérifie ta connexion internet.';
  if (/introuvable/.test(e)) return 'yt-dlp n\'est pas installé sur ce PC.';
  return 'Octool n\'a pas réussi à lire ce lien.\n' + e.split('\n').filter(l => /ERROR/.test(l)).slice(-1).join('');
}
let urlToken = 0, urlTimer;
async function analyzeUrl(raw) {
  // texte collé (« Regarde ça https://… ») : on garde le premier lien
  const url = (raw.match(/https?:\/\/[^\s<>"']+/)?.[0].replace(/[.,;:!?)\]]+$/, '')) || raw.trim(), tok = ++urlToken;
  const inp = $('#lurl'); if (inp && url != inp.value && /^https?:/.test(url)) inp.value = url;
  if (!url) { ts.info = null; return renderTool() }
  if (!/^https?:\/\/\S+\.\S+/.test(url)) { ts.info = { state: 'err', msg: 'Colle un lien complet, qui commence par https://' }; return renderTool() }
  ts.info = { state: 'loading', url }; renderTool();
  let info;
  try {
    let u = url;
    if (/tiktok\.com/i.test(u)) u = await invoke('final_url', { url: u });
    if (/tiktok\.com\/.*\/photo\//i.test(u)) info = { state: 'ok', kind: 'photos', url: u, site: 'TikTok', title: 'Diaporama photo' };
    else {
      const j = JSON.parse(await invoke('capture', { prog: 'yt-dlp', args: ['-J', '--flat-playlist', '--no-playlist', '--no-warnings', u] }));
      const base = { state: 'ok', url: u, title: j.title, site: SITES[(j.extractor_key || '').replace(/Tab$/, '')] || (j.extractor_key || j.extractor || '').replace(/Tab$/, ''), by: j.uploader || j.channel, generic: !j.title || /^\d{6,}$/.test(j.title) || /^(video|vidéo)( \d+)?$/i.test(j.title) || /^(\s*#\S+)+\s*$/.test(j.title), thumb: j.thumbnail || j.thumbnails?.at(-1)?.url };
      if (j._type == 'playlist') {
        const es = j.entries || [];
        info = { ...base, kind: 'playlist', count: j.playlist_count || es.length, dur: es.reduce((a, e) => a + (e.duration || 0), 0), thumb: base.thumb || es[0]?.thumbnails?.at(-1)?.url };
      } else if (j.is_live) info = { state: 'err', msg: 'C\'est un direct : Octool ne peut pas l\'enregistrer en cours de diffusion.' };
      else {
        const fm = j.formats || [], vids = fm.filter(f => f.vcodec && f.vcodec != 'none' && f.height), auds = fm.filter(f => f.acodec && f.acodec != 'none' && (!f.vcodec || f.vcodec == 'none'));
        const heights = [...new Set(vids.map(f => f.height))].sort((a, b) => b - a), fps = {};
        for (const f of vids) fps[f.height] = Math.max(fps[f.height] || 0, f.fps || 0);
        const audioOnly = !vids.length && (auds.length || j.vcodec == 'none');
        info = {
          ...base, kind: audioOnly ? 'audio' : 'video', dur: j.duration, vids, auds, heights, fps,
          maxH264: Math.max(0, ...vids.filter(f => /^avc1|^h264/.test(f.vcodec)).map(f => f.height)) || 9999,
          inList: /[?&]list=(?!RD)/.test(u), // les Mix (list=RD) sont sans fin : pas de « toute la playlist »
        };
      }
    }
  } catch (e) { info = { state: 'err', msg: urlError(e) } }
  if (tok != urlToken) return; // un autre lien a été collé entre-temps
  ts.info = info;
  if (info.kind == 'video' || info.kind == 'playlist') { if (!VFMT.includes(ts.v.fmt) && !['MP3', 'M4A', 'OPUS', 'WAV'].includes(ts.v.fmt)) ts.v.fmt = 'MP4'; ts.v.vq = info.heights?.find(h => h <= 1080)?.toString() ?? '' }
  if (info.kind == 'audio') ts.v.fmt = 'MP3';
  renderTool();
  if (info.kind == 'photos' && engines['gallery-dl'] !== false) // on compte les images en arrière-plan
    invoke('capture', { prog: 'gallery-dl', args: ['-g', '-o', 'extractor.tiktok.audio=false', info.url] }).then(o => {
      const n = o.split(/\r?\n/).filter(l => /^https?:/.test(l)).length;
      if (tok == urlToken && n) { info.title = `Diaporama de ${n} photo${n > 1 ? 's' : ''}`; renderTool() }
    }).catch(() => { });
}
function renderLink() {
  if (!tin.querySelector('#lurl')) {
    tin.innerHTML = `<div class="fld"><span>Lien</span><input type="text" id="lurl" placeholder="https://…" autocomplete="off" spellcheck="false" aria-describedby="lcard"></div><div id="lcard" aria-live="polite"></div><div class="sact"><button class="link" id="ytup">Mettre à jour le moteur de téléchargement</button><span class="note" id="ytupr" role="status"></span></div>`;
    $('#ytup').onclick = async () => {
      if (st.busy) return toast('Une tâche est déjà en cours.');
      const r = $('#ytupr'), b = $('#ytup'); b.disabled = true; r.textContent = 'Mise à jour…';
      try { r.textContent = /up to date/i.test(await invoke('capture', { prog: 'yt-dlp', args: ['-U'] })) ? 'Le moteur est déjà à jour.' : 'Moteur mis à jour.' }
      catch (e) { r.textContent = /introuvable/.test(e) ? 'yt-dlp n\'est pas installé sur ce PC.' : 'Mise à jour impossible. Vérifie ta connexion internet.' }
      b.disabled = false;
    };
    const inp = tin.querySelector('#lurl');
    inp.value = ts.info?.url || '';
    inp.addEventListener('input', () => { clearTimeout(urlTimer); urlTimer = setTimeout(() => analyzeUrl(inp.value), 600) });
    inp.addEventListener('keydown', e => { if (e.key == 'Enter') { clearTimeout(urlTimer); analyzeUrl(inp.value) } });
  }
  const i = ts.info, card = tin.querySelector('#lcard');
  card.className = i ? 'lcard ' + i.state : '';
  card.innerHTML = !i ? '' : i.state == 'loading' ? '<div class="lwait"><i></i>Octool regarde ce que contient le lien…</div>'
    : i.state == 'err' ? `<p>${esc(i.msg)}</p>`
      : `${i.thumb ? `<img src="${esc(i.thumb)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div><b>${esc(i.title || 'Sans titre')}</b><small>${esc([i.site, i.by, i.kind == 'playlist' ? `playlist de ${i.count} vidéo${i.count > 1 ? 's' : ''}` : i.kind == 'audio' ? 'son uniquement' : i.kind == 'photos' ? 'photos' : '', i.dur && dur(i.dur)].filter(Boolean).join(' · '))}</small></div>`;
}

/* ---------- Écran d'un outil ---------- */
const tv = $('#toolv'), tin = $('#tin'), tf = $('#tfields');
const ts = { def: null, key: '', sec: -1, tool: '', files: [], v: {}, info: null, job: null, last: '' };
tv.style.clipPath = panel.style.clipPath;
const ctx = () => ({ v: ts.v, f: ts.files[0], files: ts.files, info: ts.info });
const val = (x, c) => typeof x == 'function' ? x(c) : x;
// options normalisées : [valeur, libellé, désactivée, détail]
const optsOf = (fd, c) => (val(fd.opts, c) || []).map(o => fd.type == 'cards' ? { v: o[0], n: o[1], s: o[2], off: !!o[3] } : Array.isArray(o) ? { v: o[0], n: o[1], off: !!o[2] } : { v: o, n: o, off: false });
const visible = c => (ts.def.fields || []).filter(fd => !fd.show || fd.show(ts.v, c));
function applyDefaults(force) {
  const f = ts.files[0];
  const newFirst = ts.defFor !== f?.path; ts.defFor = f?.path;
  for (const fd of ts.def.fields || []) if (fd.def !== undefined && (force || (typeof fd.def == 'function' && newFirst) || ts.v[fd.k] === undefined)) ts.v[fd.k] = typeof fd.def == 'function' ? fd.def(f) : fd.def;
}
// si un choix n'existe plus (autre fichier, autre lien), on prend le défaut s'il est possible, sinon le premier possible
function fixChoices(c) {
  const by = {};
  for (const fd of visible(c)) if (fd.type == 'seg' || fd.type == 'cards') (by[fd.k] = by[fd.k] || { fd, ok: [] }).ok.push(...optsOf(fd, c).filter(o => !o.off).map(o => o.v));
  for (const k in by) {
    const { fd, ok } = by[k];
    if (!ok.includes(ts.v[k])) { const d = typeof fd.def == 'function' ? fd.def(c.f) : fd.def; ts.v[k] = ok.includes(d) ? d : ok[0] }
  }
}

function openTool(i, t) {
  const key = S[i].id + ':' + t, def = D[key];
  if (st.sec != i) openSec(i);
  Object.assign(ts, { def, key, sec: i, tool: t, v: {}, info: null, last: '' });
  st.tool = t;
  const acc = def.accept === undefined ? [] : def.accept;
  ts.files = (st.files || []).filter(f => !acc || acc.includes(f.kind)).slice(0, def.multi ? 99 : 1);
  applyDefaults(true);
  $('#th').textContent = t; $('#tdesc').textContent = def.desc || '';
  tin.innerHTML = ''; $('#terr').textContent = ''; $('#treveal').hidden = true;
  renderTool();
  tv.classList.add('open'); tv.inert = false; panel.inert = true; crumb(2);
  if (def.init) def.init().then(() => ts.def == def && renderTool());
  setTimeout(() => (tv.querySelector('#lurl, #tin button, #tfields input, #tfields button:not([disabled])') || $('#th')).focus(), RM ? 0 : 300);
}
function closeTool() { if (!tv.classList.contains('open')) return; $('#tplay video, #tplay audio')?.pause(); tv.classList.remove('open'); tv.inert = true; panel.inert = st.sec < 0; st.tool = null; urlToken++ }
// fermer une section ferme aussi son outil
const _closeSec = closeSec;
closeSec = function (r) { closeTool(); _closeSec(r) };
// une section à outil unique (Téléchargement) se referme directement
const back = () => { if (S[ts.sec].t.length == 1) return closeSec(); const t = ts.tool; closeTool(); renderPanel(); crumb(1); ($('#tools').querySelector(`[data-t="${CSS.escape(t)}"]`) || $('#ph')).focus() };
$('#tback').onclick = $('#c1').onclick = back;

// Lecteur (Couper, Vers GIF) : on regarde, on clique « Début ici » / « Fin ici »
const fmtT = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}` };
function renderPlayer() {
  let box = $('#tplay');
  if (!box) { box = document.createElement('div'); box.id = 'tplay'; tin.after(box) }
  const f = ts.files[0], d = ts.def;
  if (!d.marks || !f || !['video', 'audio'].includes(f.kind)) { box.innerHTML = ''; box.dataset.p = ''; return }
  const pk = ts.key + '|' + f.path;
  if (box.dataset.p == pk) return; // même outil et même fichier : on ne recharge pas le lecteur
  box.dataset.p = pk;
  const tag = f.kind == 'video' ? 'video' : 'audio';
  box.innerHTML = `<${tag} src="${esc(src(f.path))}" controls preload="metadata" ${f.thumb ? `poster="${esc(f.thumb)}"` : ''}></${tag}>
    <div class="marks">${d.marks.pic ? '<button class="seg" data-mark="pic">Capturer ici</button>' : '<button class="seg" data-mark="start">⟦ Début ici</button><button class="seg" data-mark="end">Fin ici ⟧</button>'}<span class="mono" id="tpos"></span></div>`;
  const m = box.querySelector(tag);
  m.ontimeupdate = () => $('#tpos').textContent = fmtT(m.currentTime);
  m.onerror = () => { box.innerHTML = `<p class="note">Aperçu impossible pour ce format dans Octool : écris les temps à la main.</p>`; box.dataset.p = pk };
}
function mark(which) {
  const m = $('#tplay video, #tplay audio'); if (!m) return;
  const t = m.currentTime, k = ts.def.marks[which];
  if (k == 'len') { const s = tsec(ts.v.start) || 0; if (t <= s) return toast('La fin doit être après le début.'); ts.v.len = (t - s).toFixed(1) }
  else ts.v[k] = fmtT(t);
  renderTool();
}

function renderTool() {
  const d = ts.def, busy = !!ts.job;
  if (d.soon) {
    $('#tplay') && ($('#tplay').innerHTML = '', $('#tplay').dataset.p = '');
    tin.innerHTML = `<div class="soon"><b>Bientôt disponible</b>${esc(d.soon)}</div>`; tf.innerHTML = '';
    $('#tgo').hidden = true; $('#tout').textContent = 'Cet outil n\'est pas encore prêt.'; $('#terr').textContent = ''; return;
  }
  if (sendOn && !d.serve) stopShare();
  const c = ctx();
  fixChoices(c);
  $('#tgo').hidden = busy;
  // entrée : lien analysé, ou fichiers avec ce qu'Octool y a trouvé
  if (d.url) renderLink();
  else if (d.nofile) tin.innerHTML = '';
  else {
    const acc = d.accept ? d.accept.map(k => EXT[k].join(', .')).join(', .') : 'tous les fichiers';
    tin.innerHTML = ts.files.map((f, j) => `<div class="fbox">${f.thumb ? `<img class="fth" src="${esc(f.thumb)}" alt="">` : `<span class="fth ic">${ICON[f.kind] || ICON.other}</span>`}<div><b>${esc(f.name)}</b><small>${esc(describe(f))}</small></div>${d.multi && ts.files.length > 1 ? `<span class="mv"><button class="link" data-up="${j}" aria-label="Monter ${esc(f.name)}"${j ? '' : ' disabled'}>Monter</button><button class="link" data-down="${j}" aria-label="Descendre ${esc(f.name)}"${j < ts.files.length - 1 ? '' : ' disabled'}>Descendre</button></span>` : ''}${VIEW.includes(f.kind) ? `<button class="link" data-view="${j}" aria-label="Aperçu de ${esc(f.name)}">Aperçu</button>` : ''}<button class="link" data-rm="${j}" aria-label="Retirer ${esc(f.name)}">Retirer</button></div>`).join('') +
      (d.dirs ? '<button class="seg" id="fdir">Ajouter un dossier</button>' : '') + (!ts.files.length || d.multi ? `<button class="fdrop" id="fpick"><b>${ts.files.length ? 'Ajouter un fichier' : 'Choisis un fichier'}</b>ou glisse-le n'importe où sur la fenêtre${d.accept ? ` · .${acc}` : ''}</button>` : '');
  }
  renderPlayer();
  // blocage (ex. vidéo sans son) ou simple info : affichés avant les réglages
  const ready = d.url ? c.info?.state == 'ok' : d.nofile || ts.files.length > 0;
  const block = ready && d.check ? d.check(c).trim() : '', note = ready && !block && d.note ? d.note(c) : '';
  const head = block ? `<p class="note warn">${esc(block)}</p>` : note ? `<p class="note">${esc(note)}</p>` : '';
  const fields = block || (d.url && !ready) ? [] : visible(c);
  tf.innerHTML = head + fields.map(fd => {
    const v = ts.v[fd.k] ?? '', hint = val(fd.hint, c);
    const body = fd.type == 'seg' ? `<div>${optsOf(fd, c).map(o => `<button class="seg" data-k="${fd.k}" data-v="${esc(o.v)}" aria-pressed="${v == o.v}"${o.off ? ' disabled' : ''}>${esc(o.n)}</button>`).join('')}</div>`
      : fd.type == 'cards' ? `<div class="cards">${optsOf(fd, c).map(o => `<button class="card2" data-k="${fd.k}" data-v="${esc(o.v)}" aria-pressed="${v == o.v}"${o.off ? ' disabled' : ''}><b>${esc(o.n)}</b><small>${esc(o.s)}</small></button>`).join('')}</div>`
        : fd.type == 'range' ? `<div><input type="range" data-k="${fd.k}" min="${fd.min}" max="${fd.max}" step="1" value="${v}" aria-label="${esc(fd.label)}"> <output>${v > 0 ? '+' : ''}${v}</output></div>`
          : fd.type == 'pages' ? gridHtml(fd, v) : fd.type == 'place' ? placeHtml(v)
          : fd.type == 'file' ? `<div class="fbox"><div><b>${v ? esc(nameOf(v)) : 'Aucun fichier'}</b><small>.${fd.exts.join(', .')}</small></div><button class="link" data-file="${fd.k}">Choisir</button></div>`
            : `<input type="${fd.type == 'password' ? 'password' : 'text'}" data-k="${fd.k}" value="${esc(v)}" placeholder="${esc(fd.ph || '')}" autocomplete="off" spellcheck="false" aria-label="${esc(val(fd.label, c))}">${hint ? `<small style="color:var(--ink2)">${esc(hint)}</small>` : ''}`;
    return `<div class="fld"><span>${esc(val(fd.label, c))}</span>${body}${fd.type != 'text' && hint ? `<small style="color:var(--ink2)">${esc(hint)}</small>` : ''}</div>`;
  }).join('');
  if (sendOn && d.serve) { $('#tgo').hidden = true; return }
  const f = ts.files[0];
  $('#tout').textContent = d.where ? d.where() : d.go ? (d.nofile || f ? 'Le QR code apparaîtra ici.' : 'Choisis d\'abord un fichier.') : d.url ? `Dans ${DLDIR || 'Téléchargements'}.` : f ? `À côté du fichier d'origine, dans ${dirOf(f.path)}.` : 'Choisis d\'abord un fichier.';
  $('#tgo').disabled = busy || !ready || !!block;
}
tv.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || ts.job) return;
  if (b.dataset.k) { ts.v[b.dataset.k] = b.dataset.v; $('#terr').textContent = ''; renderTool(); return tf.querySelector(`[data-k="${b.dataset.k}"][data-v="${CSS.escape(b.dataset.v)}"]`)?.focus() }
  if (b.dataset.pg) {
    const n = +b.dataset.pg, k = b.dataset.pk, fd = ts.def.fields.find(x => x.k == k && x.type == 'pages');
    if (fd.many) { const s = pageSet(ts.v[k], ts.files[0].pages); s.has(n) ? s.delete(n) : s.add(n); ts.v[k] = pageStr(s) } else ts.v[k] = String(n);
    $('#terr').textContent = ''; renderTool(); return tf.querySelector(`[data-pg="${n}"]`)?.focus();
  }
  if (b.dataset.place) { if (!e.detail) return; const r = b.firstChild.getBoundingClientRect(); return placeAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
  if (b.dataset.view) return openView(ts.files[+b.dataset.view], null, false, b);
  if (b.dataset.vout) return openView(await fileInfo(ts.outs[0]), ts.outs.length == 1 && ts.ins.length == 1 ? ts.ins[0] : null, true, b);
  if (b.dataset.next) return chainTo(b.dataset.next);
  if (b.id == 'tother') { const o = ts.outs; closeSec(); return grabPaths(o) }
  if (b.id == 'tinter') { if (await trashOut(st.inter.map(out => ({ out })))) { st.inter = []; b.remove() } return }
  if (b.dataset.rm) { ts.files.splice(+b.dataset.rm, 1); applyDefaults(); renderTool(); return (tin.querySelector('[data-rm], #fpick'))?.focus() }
  if (b.dataset.up || b.dataset.down) {
    const i = +(b.dataset.up ?? b.dataset.down), j = b.dataset.up ? i - 1 : i + 1;
    [ts.files[i], ts.files[j]] = [ts.files[j], ts.files[i]]; applyDefaults(); renderTool();
    // le focus suit le fichier déplacé ; si son bouton est désormais grisé (en haut ou en bas), on prend l'autre
    return (tin.querySelector(`[data-${b.dataset.up ? 'up' : 'down'}="${j}"]:not([disabled])`) || tin.querySelector(`[data-${b.dataset.up ? 'down' : 'up'}="${j}"]:not([disabled])`))?.focus();
  }
  if (b.id == 'fpick') return pickFiles();
  if (b.id == 'fdir') {
    const p = await T.dialog.open({ directory: true }); if (!p) return;
    if (!ts.files.some(f => f.path == p)) ts.files.push({ path: p, name: nameOf(p), kind: 'folder', bytes: 0, size: 'dossier' });
    applyDefaults(); $('#terr').textContent = ''; return renderTool();
  }
  if (b.dataset.mark) return mark(b.dataset.mark);
  if (b.dataset.file) {
    const fd = ts.def.fields.find(x => x.k == b.dataset.file);
    const p = await T.dialog.open({ multiple: false, filters: [{ name: fd.label, extensions: fd.exts }] });
    if (p) { ts.v[fd.k] = p; if (fd.k == 'img') try { localStorage.setItem('octool.sign', p) } catch { } renderTool() }
  }
});
tv.addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  ts.v[k] = e.target.type == 'range' ? +e.target.value : e.target.value;
  if (e.target.type == 'range') e.target.nextElementSibling.textContent = (ts.v[k] > 0 ? '+' : '') + ts.v[k];
  $('#terr').textContent = '';
  if (k == 'pages') { const s = pageSet(ts.v.pages, ts.files[0]?.pages); tf.querySelectorAll('.pg[data-pk="pages"]').forEach(b => b.setAttribute('aria-pressed', s.has(+b.dataset.pg))) }
  // les notes qui dépendent d'un champ texte (ex. largeur → aperçu de taille) se mettent à jour sans perdre le curseur
  const n = tf.querySelector('.note:not(.warn)'), t = ts.def.note && ts.def.note(ctx());
  if (n && t) n.textContent = t;
});
async function pickFiles() {
  const d = ts.def, exts = d.accept ? d.accept.flatMap(k => EXT[k]) : null;
  const r = await T.dialog.open({ multiple: !!d.multi, filters: exts ? [{ name: 'Fichiers acceptés', extensions: exts }] : [] });
  if (r) addInputs([].concat(r));
}
async function addInputs(paths) {
  const d = ts.def;
  if (d.url || d.soon || d.nofile) return;
  const ok = paths.filter(p => !d.accept || d.accept.includes(kindOf(p)));
  if (!ok.length) { $('#terr').textContent = `${ts.tool} n'accepte pas ce type de fichier.`; return }
  tin.insertAdjacentHTML('beforeend', '<p class="note">Analyse du fichier…</p>');
  const infos = (await Promise.all(ok.map(fileInfo))).filter(f => !d.accept || d.accept.includes(f.kind));
  if (!infos.length) { $('#terr').textContent = `${ts.tool} n'accepte pas ce fichier.`; return renderTool() }
  ts.files = d.multi ? ts.files.concat(infos) : infos.slice(0, 1);
  applyDefaults();
  $('#terr').textContent = ''; renderTool();
}

/* ---------- Pages d'un PDF : grille cliquable, position de la signature ---------- */
// "1-3,5" ↔ ensemble de pages
const pageSet = (s, n) => { const r = new Set(); for (const p of String(s).replace(/\s/g, '').split(',')) { const [x, y = x] = p.split('-').map(Number); if (x >= 1 && y >= x) for (let i = x; i <= Math.min(y, n || y, x + 9999); i++) r.add(i) } return r };
const pageStr = set => { const a = [...set].sort((x, y) => x - y), o = []; for (let i = 0; i < a.length; i++) { const s = a[i]; while (a[i + 1] == a[i] + 1) i++; o.push(a[i] > s ? `${s}-${a[i]}` : `${s}`) } return o.join(', ') };
const GRID_MAX = 400;
function pdfGrid(f) { // vignettes de toutes les pages en une seule commande, gardées pour ce fichier
  if (!f.gridP) f.gridP = (async () => {
    const base = await invoke('write_temp', { name: `octool-pg-${hash(f.path + f.bytes)}-0.png`, content: '' }), at = i => base.replace(/-0\.png$/, `-${i}.png`);
    await invoke('capture', { prog: 'mutool', args: ['draw', '-q', '-r', '16', '-o', at('%d'), f.path, `1-${f.pages}`] });
    f.grid = Array.from({ length: f.pages }, (_, i) => src(at(i + 1)) + '?' + f.bytes);
  })().catch(() => { f.grid = false }).then(() => ts.files[0] == f && renderTool());
  return '<small style="color:var(--ink2)">Affichage des pages…</small>';
}
function gridHtml(fd, v) {
  const f = ts.files[0]; if (!f?.pages || f.pages > GRID_MAX || f.locked || f.broken) return '';
  if (!f.grid) return f.grid === false ? '' : pdfGrid(f);
  const sel = fd.many ? pageSet(v, f.pages) : new Set([+v]);
  return `<div class="pgrid" role="group" aria-label="${esc(fd.label)}">${f.grid.map((u, i) => `<button class="pg" data-pg="${i + 1}" data-pk="${fd.k}" aria-pressed="${sel.has(i + 1)}" aria-label="Page ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy"><span>${i + 1}</span></button>`).join('')}</div>`;
}
function placeHtml(v) {
  const f = ts.files[0], pg = +ts.v.pg || 1; if (!f?.pages || f.locked || f.broken) return '';
  f.big = f.big || {};
  if (!f.big[pg]) {
    f.big[pg] = (async () => {
      const out = await invoke('write_temp', { name: `octool-pv-${hash(f.path + f.bytes)}-${pg}.png`, content: '' });
      await invoke('capture', { prog: 'mutool', args: ['draw', '-q', '-r', '50', '-o', out, f.path, String(pg)] });
      f.big[pg] = src(out) + '?' + f.bytes;
    })().catch(() => { f.big[pg] = 'x' }).then(() => ts.files[0] == f && renderTool());
  }
  if (typeof f.big[pg] != 'string') return '<small style="color:var(--ink2)">Affichage de la page…</small>';
  if (f.big[pg] == 'x') return '';
  const [x, y] = String(v).split(',').map(Number), w = (+ts.v.sz || .3) * 100;
  const sig = ts.v.img ? `<img class="sig" src="${esc(src(ts.v.img))}" alt="" style="left:${x * 100}%;top:${y * 100}%;width:${w}%">` : `<span class="sig box" style="left:${x * 100}%;top:${y * 100}%;width:${w}%"></span>`;
  return `<button class="place" data-place="at" aria-label="Position de la signature sur la page ${pg}. Flèches pour la déplacer."><img src="${esc(f.big[pg])}" alt="">${sig}</button>`;
}
const placeAt = (x, y) => { ts.v.at = `${Math.min(.98, Math.max(.02, x)).toFixed(3)},${Math.min(.98, Math.max(.02, y)).toFixed(3)}`; renderTool(); tf.querySelector('.place')?.focus() };

/* ---------- Aperçu plein écran ---------- */
const VIEW = ['image', 'video', 'audio', 'pdf'], viewer = $('#viewer'), vbody = $('#vbody');
let vw = null; // { cur, alt, isOut, page, back }
async function openView(f, alt, isOut, back) {
  vw = { cur: f, alt, isOut, page: 1, back }; viewer.hidden = false; await showView(); $('#vclose').focus();
}
function closeView() { if (viewer.hidden) return; vbody.querySelector('video, audio')?.pause(); vbody.innerHTML = ''; viewer.hidden = true; vw.back?.focus(); vw = null }
async function showView() {
  const f = vw.cur, old = vbody.querySelector('video, audio'), pos = old ? old.currentTime : 0, play = old && !old.paused;
  $('#vname').textContent = (vw.alt ? (vw.isOut ? 'Résultat · ' : 'Original · ') : '') + f.name;
  $('#vab').hidden = !vw.alt; $('#vab').textContent = vw.isOut ? 'Voir l\'original (A)' : 'Voir le résultat (A)';
  $('#vpage').textContent = '';
  const none = m => vbody.innerHTML = `<p>${esc(m)}</p>`;
  if (f.kind == 'image') WEB_IMG.includes(extOf(f.name)) ? vbody.innerHTML = `<img class="alpha" src="${esc(src(f.path))}" alt="${esc(f.name)}">` : none('Ce format d\'image ne s\'affiche pas ici. Convertis-le en PNG ou JPG pour le voir.');
  else if (f.kind == 'video' || f.kind == 'audio') {
    vbody.innerHTML = `<${f.kind} controls src="${esc(src(f.path))}"></${f.kind}>`;
    const m = vbody.firstChild; m.onerror = () => none('Ce format ne se lit pas dans l\'aperçu. Convertis-le en MP4 (ou MP3) pour le lire ici.');
    m.onloadedmetadata = () => { m.currentTime = Math.min(pos, m.duration || 0); if (play) m.play() };
  } else if (f.kind == 'pdf') {
    if (f.locked) return none('Ce PDF est protégé par un mot de passe : retire-le avec Protéger pour le voir.');
    const n = f.pages || 1; vw.page = Math.min(vw.page, n);
    $('#vpage').textContent = n > 1 ? `page ${vw.page} / ${n} · ← →` : '';
    try {
      const out = await invoke('write_temp', { name: `octool-pv-${hash(f.path + f.bytes)}-${vw.page}.png`, content: '' });
      await invoke('capture', { prog: 'mutool', args: ['draw', '-q', '-r', '110', '-o', out, f.path, String(vw.page)] });
      if (vw?.cur == f) vbody.innerHTML = `<img class="page" src="${esc(src(out))}?${Date.now()}" alt="Page ${vw.page}">`;
    } catch { none('Cette page n\'a pas pu être affichée.') }
  } else none('Pas d\'aperçu pour ce type de fichier.');
}
const swapView = () => { if (!vw?.alt) return; [vw.cur, vw.alt] = [vw.alt, vw.cur]; vw.isOut = !vw.isOut; showView() };
$('#vclose').onclick = closeView; $('#vab').onclick = swapView;

/* ---------- Enchaîner : le résultat devient l'entrée de l'outil suivant ---------- */
// outils proposés après chacun, dans l'ordre conseillé (compresser et protéger en dernier)
const NEXT = {
  'video:Convertir': ['video:Couper', 'video:Compresser'], 'video:Couper': ['video:Compresser', 'video:Vers GIF', 'video:Convertir'],
  'video:Fusionner': ['video:Couper', 'video:Compresser'], 'video:Éditer': ['video:Upscale IA', 'video:Compresser'],
  'video:Sous-titres': ['video:Compresser'], 'video:Vers GIF': ['image:Compresser'],
  'video:Extraire une image': ['image:Détourage', 'image:Upscale IA', 'image:Redimensionner'],
  'video:Upscale IA': ['video:Compresser'], 'video:60 FPS': ['video:Upscale IA', 'video:Compresser'],
  'image:Pivoter': ['image:Détourage', 'image:Redimensionner', 'image:Compresser'], 'image:Détourage': ['image:Redimensionner', 'image:Compresser'],
  'image:Upscale IA': ['image:Redimensionner', 'image:Compresser'], 'image:Redimensionner': ['image:Compresser', 'pdf:PDF ↔ images'],
  'image:Convertir': ['image:Redimensionner', 'image:Compresser'], 'image:Compresser': ['pdf:PDF ↔ images'],
  'audio:Enregistrer': ['audio:Réduire le bruit', 'audio:Couper', 'audio:Volume'], 'audio:Couper': ['audio:Volume', 'audio:Fusionner', 'audio:Convertir'],
  'audio:Réduire le bruit': ['audio:Égaliseur', 'audio:Volume'], 'audio:Égaliseur': ['audio:Volume', 'audio:Convertir'],
  'audio:Volume': ['audio:Convertir'], 'audio:Fusionner': ['audio:Volume'], 'audio:Convertir': ['audio:Couper'],
  'pdf:Fusionner': ['pdf:Filigrane', 'pdf:Compresser', 'pdf:Protéger'], 'pdf:Découper': ['pdf:Signer', 'pdf:Compresser', 'pdf:Protéger'],
  'pdf:OCR': ['pdf:Signer', 'pdf:Protéger'], 'pdf:Filigrane': ['pdf:Signer', 'pdf:Protéger'], 'pdf:Signer': ['pdf:Compresser', 'pdf:Protéger'],
  'pdf:Compresser': ['pdf:Protéger'], 'pdf:PDF ↔ images': ['pdf:OCR', 'pdf:Compresser', 'image:Upscale IA', 'image:Compresser'],
  'dl:Télécharger': ['video:Couper', 'video:Compresser', 'audio:Couper', 'audio:Convertir'],
};
st.made = new Set(); st.inter = []; // fichiers créés par Octool ; ceux qui ont servi d'étape
function nextTools(key, infos) {
  const fits = k => { const d = D[k]; return d && !d.soon && (infos.length == 1 || d.multi) && infos.every(f => !d.accept || d.accept.includes(f.kind)) && !(k.startsWith('pdf:') && k != 'pdf:Protéger' && infos.some(f => f.locked)) };
  return [...new Set([...(NEXT[key] || []), 'send:Vers téléphone'])].filter(k => k != key && fits(k)).slice(0, 4);
}
async function chainTo(k) {
  const [sec, tool] = k.split(':'), infos = await Promise.all(ts.outs.map(fileInfo));
  st.files = infos; openTool(idx(sec), tool);
}
function showNext(key, outs) {
  ts.outs = outs; if (!outs.length) return;
  Promise.all(outs.map(fileInfo)).then(infos => {
    if (ts.outs != outs) return;
    const nx = nextTools(key, infos), lbl = k => k.startsWith(key.split(':')[0] + ':') ? k.split(':')[1] : `${S[idx(k.split(':')[0])].n} · ${k.split(':')[1]}`;
    $('#tout').insertAdjacentHTML('beforeend', `<span class="tnext">${VIEW.includes(infos[0].kind) ? '<button class="link" data-vout="1">Voir le résultat</button>' : ''}`
      + `<small>Continuer avec ${outs.length > 1 ? `ces ${outs.length} fichiers` : 'ce fichier'} :</small>${nx.map(k => `<button class="seg" data-next="${esc(k)}">${esc(lbl(k))}</button>`).join('')}<button class="seg" id="tother">Autre outil…</button>`
      + (st.inter.length ? `<button class="link" id="tinter">Mettre à la corbeille ${st.inter.length > 1 ? `les ${st.inter.length} étapes intermédiaires` : 'l\'étape intermédiaire'}</button>` : '') + '</span>');
  });
}

/* ---------- Lancement et progression ---------- */
const q = $('#q'), stampEl = $('#stamp');
const ENG = { mutool: 'PDF', ffmpeg: 'FFmpeg', 'yt-dlp': 'yt-dlp', 'gallery-dl': 'gallery-dl', tar: 'tar' };
let engines = {};
function setProg(p) {
  const ind = p < 0, k = Math.max(0, Math.min(1, p));
  $('#tprog').classList.toggle('indet', ind);
  $('#tbar').style.strokeDashoffset = ind ? '' : 100 - k * 100;
  $('#qbar').style.strokeDashoffset = ind ? 50 : 100 - k * 100;
  const t = ind ? 'en cours…' : Math.round(k * 100) + ' %';
  $('#tpct').textContent = t; $('#qp').textContent = t;
}
T.event.listen('job-line', e => {
  const [id, line] = e.payload, j = ts.job; if (!j || id != j.id) return;
  let m;
  if (j.stop && (m = line.match(/^out_time_us=(\d+)/))) { $('#tpct').textContent = $('#qp').textContent = 'Enregistrement : ' + dur(m[1] / 1e6); return }
  if ((m = line.match(/^out_time_us=(\d+)/)) && j.expect > 0) j.part = Math.min(1, m[1] / 1e6 / j.expect);
  else if ((m = line.match(/frame=\d+\/\d+ \(([\d.]+)%\)/))) j.part = m[1] / 100;
  else if (j.pages && (m = line.match(/^page .+ (\d+)$/))) j.part = Math.min(1, m[1] / j.pages); // mutool draw : page terminée
  else if ((m = line.match(/^\[download\] Downloading item (\d+) of (\d+)/))) { j.item = +m[1]; j.items = +m[2]; j.part = (j.item - 1) / j.items; $('#qn').textContent = `${j.item} / ${j.items}` }
  else if ((m = line.match(/^\[download\]\s+([\d.]+)%/))) j.part = Math.max(j.part || 0, j.items ? (j.item - 1 + m[1] / 100) / j.items : m[1] / 100); // vidéo puis son : on ne recule pas
  else if (/^\[(Merger|ExtractAudio)\]/.test(line)) return setProg(-1);
  else if (/has already been downloaded/.test(line)) { j.already = true; return }
  else if (j.prog != 'ffmpeg' && /^(# )?[A-Za-z]:\\/.test(line)) { j.out = line.replace(/^# /, ''); return } // chemin final imprimé par yt-dlp / gallery-dl
  else return;
  setProg((j.n + (j.part || 0)) / j.total);
});

$('#tgo').onclick = async () => {
  if (st.busy) return toast('Une tâche est déjà en cours.');
  if (ts.def.go) { $('#terr').textContent = ''; try { await ts.def.go() } catch (e) { $('#terr').textContent = String(e) } return }
  $('#terr').textContent = ''; $('#treveal').hidden = true;
  let jobs;
  try { jobs = ts.def.url ? await ts.def.build(ts.v, ts.info) : await ts.def.build(ts.files, ts.v) }
  catch (err) { $('#terr').textContent = String(err); return }
  const miss = [...new Set(jobs.flatMap(j => [j.prog, ...(j.needs || [])]))].filter(p => engines[p] === false);
  const lazy = ENGINES.filter(e => e.lazy && miss.includes(e.ids[0]));
  if (lazy.length) { lazy.forEach(e => wantLazy.add(e.ids[0])); return openSetup() }
  if (miss.length) { $('#terr').textContent = `${miss.map(p => ENG[p] || p).join(', ')} n'est pas installé sur ce PC.`; return }

  const label = ts.tool, def = ts.def, secId = S[ts.sec].id, src = ts.files[0], ins = [...ts.files], first = ts.def.url ? (ts.info.title || ts.info.url) : src ? src.name : label;
  st.busy = true; setMood('focus'); q.classList.remove('empty'); stampEl.classList.remove('go');
  $('#qn').textContent = jobs.length > 1 && !ts.def.url ? `${jobs.length} fichiers` : first; $('#qa').textContent = label; $('#qe').textContent = '';
  $('#tprog').hidden = false; $('#tgo').hidden = true; $('#tcancel').focus(); setProg(jobs.some(j => j.expect > 0) ? 0 : -1);
  say(`${label} lancé.`);
  let err = null, last = null;
  for (let n = 0; n < jobs.length && !err; n++) {
    const j = ts.job = { ...jobs[n], id: crypto.randomUUID(), n, total: jobs.length };
    if (!(j.expect > 0)) setProg(jobs.length > 1 ? n / jobs.length : -1);
    $('#tcancel').textContent = j.stop ? 'Arrêter' : 'Annuler';
    try { await (j.cmd ? invoke(j.cmd, j.args) : invoke('run_job', { id: j.id, prog: j.prog, args: j.args, keepStdin: !!j.stop })); if (j.after) j.out = await j.after(); last = j }
    catch (x) {
      // arrêt demandé par l'utilisateur : si le fichier existe, c'est un enregistrement réussi
      if (j.stopped && j.out && await invoke('file_size', { path: j.out }) > 0) { last = j; continue }
      err = String(x);
      if (j.trash) invoke('trash_files', { paths: [j.trash] }).catch(() => { });
      // pas de fichier cassé laissé à côté de l'original
      if (['ffmpeg', 'mutool', 'realesrgan-ncnn-vulkan', 'video2x'].includes(j.prog) && j.out && /\.[a-z0-9]{2,4}$/i.test(j.out)) invoke('remove_file', { path: j.out });
    }
  }
  ts.job = null; st.busy = false; $('#tprog').hidden = true; $('#tcancel').textContent = 'Annuler';
  if (err) {
    setMood('curious'); q.classList.add('empty');
    if (ts.def == def) $('#terr').textContent = err == 'Annulé.' ? 'Tâche annulée.' : explain(err);
    toast(err == 'Annulé.' ? 'Tâche annulée' : '<b style="color:#F09595">Échec</b> ' + esc(label));
    renderTool();
    if (ts.def == def && tv.classList.contains('open')) $('#tgo').focus();
    return;
  }
  const out = last.out, after = out ? await invoke('file_size', { path: out }) : 0;
  const sz = src && after && jobs.length == 1 ? `${src.size} → ${size(after)}` + (src.bytes > after ? ` (−${Math.round((1 - after / src.bytes) * 100)} %)` : '') : after ? size(after) : '';
  const same = ts.def == def; // si on est passé sur un autre outil, on ne touche pas à son écran
  if (same) ts.last = out;
  // sorties finales : pas les brouillons temporaires ni ce qu'un job suivant a consommé
  const outs = [...new Set(jobs.map(j => j.out).filter((o, i) => o && /\.[a-z0-9]{2,5}$/i.test(o) && !/^octool-/.test(nameOf(o)) && !jobs.slice(i + 1).some(k => Array.isArray(k.args) && k.args.includes(o))))];
  if (!last.already) {
    const used = (def.url ? [] : ins).filter(f => st.made.has(f.path) && !outs.includes(f.path) && !st.inter.includes(f.path));
    st.inter.push(...used.map(f => f.path)); outs.forEach(o => st.made.add(o));
  }
  void stampEl.offsetWidth; stampEl.classList.add('go'); setMood('proud'); setProg(1);
  $('#qe').textContent = 'terminé';
  const dup = last.already ? 'Ce fichier existait déjà dans Téléchargements : rien n\'a été retéléchargé.' : '';
  if (same) {
    $('#tout').textContent = dup || (sz ? `Terminé : ${sz}.` : 'Terminé.'); $('#tgo').hidden = false; $('#treveal').hidden = !out;
    $('#tout').tabIndex = -1; ($('#treveal').hidden ? $('#tout') : $('#treveal')).focus();
    if (label == 'Compresser' && jobs.length == ts.files.length) {
      const big = (await Promise.all(jobs.map(async (j, i) => j.out && await invoke('file_size', { path: j.out }) > ts.files[i].bytes))).filter(Boolean).length;
      if (big) $('#tout').insertAdjacentHTML('beforeend', `<span class="note warn" style="display:block;margin-top:10px">${jobs.length == 1 ? `Attention : le résultat (${size(after)}) est plus gros que l'original (${src.size}). Garde plutôt l'original, ou choisis un réglage plus fort.` : `Attention : pour ${big} fichier${big > 1 ? 's' : ''} sur ${jobs.length}, le résultat est plus gros que l'original. Garde plutôt les originaux, ou choisis un réglage plus fort.`}</span>`);
    }
    ts.ins = ins; showNext(ts.key, outs);
  } else renderTool();
  if (same && out && ['video', 'image', 'pdf'].includes(kindOf(out))) fileInfo(out).then(o => { if (o.thumb && ts.last == out) $('#tout').insertAdjacentHTML('afterbegin', `<img class="rth" src="${esc(o.thumb)}" alt="Aperçu du résultat">`) });
  toast(`<b>✓ Terminé</b>${esc(out ? nameOf(out) : first)}`); say(`Terminé : ${label}.`);
  addRec({ n: out ? nameOf(out) : first, a: label.toLowerCase(), s: sz, out, sec: secId, t: label });
  setTimeout(() => { if (!st.busy) { setMood('curious'); q.classList.add('empty'); stampEl.classList.remove('go') } }, 3000);
};
$('#tcancel').onclick = () => { const j = ts.job; if (!j) return; if (j.stop) j.stopped = true; invoke(j.stop ? 'stop_job' : 'cancel_job', { id: j.id }) };
$('#treveal').onclick = () => ts.last && T.opener.revealItemInDir(ts.last);
function explain(e) {
  if (/introuvable/.test(e) || ts.def.raw) return e;
  if (/language initialisation failed/.test(e)) return 'Les données de langue de l\'OCR n\'ont pas pu être chargées. Si le nom de ton dossier utilisateur Windows contient des accents, l\'OCR ne peut pas les lire.';
  if (ts.def.url) return urlError(e);
  if (/not divisible by 2|dimensions? .*(odd|even)/i.test(e)) return 'La largeur ou la hauteur de l\'image est un nombre impair, ce que ce format refuse. Choisis une taille paire.';
  if (/channel layout/i.test(e)) return 'La disposition des canaux du son n\'est pas prise en charge (son multicanal particulier). Essaie un autre format de sortie.';
  if (/Error (re)?initializing (the )?(filter|output)|Error while filtering|Filtergraph/i.test(e)) return 'Octool n\'a pas pu appliquer le réglage à ce fichier (taille, format d\'image ou son non compatible). Essaie d\'autres options.';
  if (/Invalid argument/i.test(e)) return 'Un réglage n\'est pas accepté pour ce fichier ou ce format. Essaie d\'autres options.';
  if (/dshow|Could not run graph|Immediate exit requested/.test(e)) return 'Micro inaccessible. Vérifie que Windows autorise les applications de bureau à utiliser le micro (Paramètres > Confidentialité > Micro) et qu\'aucune autre application ne le bloque.';
  if (/matches no streams/.test(e)) return 'Ce fichier n\'a pas la piste demandée.';
  if (/codec not currently supported in container|Could not write header|incompatible with output codec|not supported in container/.test(e)) return 'Ce format n\'accepte pas ces pistes telles quelles. Essaie la méthode « Compatible ».';
  if (/Non-monotonous|Invalid data found/.test(e)) return 'Fichier illisible ou abîmé.';
  if (/cannot authenticate password|Incorrect passphrase/i.test(e)) return 'Mot de passe incorrect.';
  if (/passphrase|encrypted|password/i.test(e)) return 'Cette archive est protégée par un mot de passe.';
  return 'Le moteur a renvoyé une erreur :\n' + e.split('\n').slice(-3).join('\n');
}

/* ---------- Récents ---------- */
const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  video: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>'),
  audio: I('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  image: I('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.8"/><path d="M3.5 18l5.5-5.5 4 4 2.5-2.5 5 5"/>'),
  pdf: I('<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><text x="12.5" y="17.5" font-size="5.6" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">PDF</text>'),
  archive: I('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v2m0 2v2m0 2v2"/><rect x="10.5" y="13" width="3" height="4" rx=".8"/>'),
  folder: I('<path d="M3 6.5A1.5 1.5 0 014.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0121 8.7v9.8a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18.5z"/>'),
  other: I('<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>'),
};
const recKind = r => r.out && !extOf(nameOf(r.out)) ? 'folder' : kindOf(r.out || r.n);
async function removeRec(i, li) {
  const next = li.nextElementSibling?.querySelector('.rx') || li.previousElementSibling?.querySelector('.rx');
  binItems.unshift(...st.rec.splice(i, 1)); saveBin(); localStorage.setItem('octool.rec', JSON.stringify(st.rec));
  li.querySelectorAll('button').forEach(b => b.disabled = true);
  if (window.crumpleToTrash) await window.crumpleToTrash(li);
  renderRec(); updateBin(); say('Mis à la corbeille.');
  (next && $('#rec').querySelector(`[aria-label="${CSS.escape(next.getAttribute('aria-label'))}"]`) || $('#rec').querySelector('.rx') || $('#k')).focus();
}
function addRec(r) { st.rec.unshift(r); st.rec.length = Math.min(st.rec.length, 5); localStorage.setItem('octool.rec', JSON.stringify(st.rec)); renderRec() }
function renderRec() {
  $('#rec').innerHTML = st.rec.length ? st.rec.map((r, i) => `<li><span class="ric">${ICON[recKind(r)] || ICON.other}</span><div class="rbody"><div class="rn">${esc(r.n)} <span>→ ${esc(r.a)}</span></div><div class="rs mono">${esc(r.s || '')}</div><div class="ra">${r.out ? `<button class="link" data-o="${i}">Afficher</button>` : ''}<button class="link" data-r="${i}">Refaire</button></div></div><button class="rx" data-x="${i}" aria-label="Retirer ${esc(r.n)} des récents" title="Retirer des récents">×</button></li>`).join('')
    : '<li class="rs">Tes derniers travaux apparaîtront ici.</li>';
}
$('#rec').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.x != null) return removeRec(+b.dataset.x, b.closest('li'));
  const r = st.rec[b.dataset.o ?? b.dataset.r];
  if (b.dataset.o != null) return T.opener.revealItemInDir(r.out);
  const i = idx(r.sec); openTool(i, D[`${r.sec}:${r.t}`] ? r.t : S[i].t[0]);
};
renderRec();
$('#rec').addEventListener('keydown', e => {
  if (e.key != 'Delete' && e.key != 'Backspace') return;
  const x = e.target.closest('li')?.querySelector('.rx'); if (!x || x.disabled) return;
  e.preventDefault(); removeRec(+x.dataset.x, x.closest('li'));
});

/* ---------- Corbeille : restaurer, oublier, ou supprimer vraiment le fichier créé ---------- */
const binItems = (() => { try { const v = JSON.parse(localStorage.getItem('octool.bin') || '[]'); return Array.isArray(v) ? v.filter(r => r && typeof r.n == 'string') : [] } catch { return [] } })();
const saveBin = () => { binItems.length = Math.min(binItems.length, 50); localStorage.setItem('octool.bin', JSON.stringify(binItems)) };
const binBtn = window.ctBin ? window.ctBin() : null;
const binP = document.createElement('div');
binP.id = 'binp'; binP.hidden = true; binP.setAttribute('role', 'dialog'); binP.setAttribute('aria-labelledby', 'binh');
document.body.appendChild(binP);
function updateBin() {
  if (!binBtn) return;
  const n = binItems.length;
  binBtn.setAttribute('aria-label', `Corbeille, ${n ? n + ' élément' + (n > 1 ? 's' : '') : 'vide'}`);
  binBtn.title = 'Corbeille';
  let b = binBtn.querySelector('.ct-n'); if (!b) { b = document.createElement('span'); b.className = 'ct-n'; binBtn.appendChild(b) }
  b.textContent = n; b.hidden = !n;
  if (!binP.hidden) renderBin();
}
function renderBin() {
  const n = binItems.length, files = binItems.filter(r => r.out).length;
  binP.innerHTML = `<h3 id="binh">Corbeille</h3>` + (n ? `<p class="bsub">Restaure un élément, oublie-le (le fichier reste sur ton PC), ou supprime le fichier créé par Octool : il part dans la Corbeille de Windows. Tes fichiers d'origine ne sont jamais touchés.</p>
    <ul>${binItems.map((r, i) => `<li><span class="ric">${ICON[recKind(r)] || ICON.other}</span><div class="rbody"><div class="rn">${esc(r.n)} <span>→ ${esc(r.a)}</span></div>
      <div class="bact"><button class="link" data-b="restore" data-i="${i}">Restaurer</button><button class="link" data-b="forget" data-i="${i}">Oublier</button>${r.out ? `<button class="link danger" data-b="trash" data-i="${i}">Supprimer le fichier</button>` : ''}</div></div></li>`).join('')}</ul>
    <div class="bfoot"><button class="seg" data-b="forget-all">Tout oublier</button>${files ? `<button class="seg danger" data-b="trash-all">Supprimer les ${files} fichier${files > 1 ? 's' : ''}</button>` : ''}</div>`
    : `<p class="bsub">La corbeille est vide. Ce que tu retires des récents arrive ici.</p>`);
}
function openBin() { renderBin(); binP.hidden = false; binBtn.setAttribute('aria-expanded', 'true'); (binP.querySelector('button') || binP).focus() }
function closeBin(refocus = true) { if (binP.hidden) return; binP.hidden = true; binBtn.setAttribute('aria-expanded', 'false'); if (refocus) binBtn.focus() }
async function trashOut(items) {
  const paths = items.filter(r => r.out).map(r => r.out); if (!paths.length) return false;
  const one = paths.length == 1;
  const ok = await T.dialog.ask(`${one ? `Supprimer « ${nameOf(paths[0])} » ?` : `Supprimer ces ${paths.length} fichiers ?`}\n\n${one ? 'Le fichier créé par Octool part' : 'Les fichiers créés par Octool partent'} dans la Corbeille de Windows : tu pourras encore ${one ? 'le' : 'les'} récupérer là-bas. Les fichiers d'origine ne sont pas touchés.`,
    { title: 'Supprimer', kind: 'warning', okLabel: 'Supprimer', cancelLabel: 'Annuler' });
  if (!ok) return false;
  try { const n = await invoke('trash_files', { paths }); toast(`<b>Corbeille de Windows</b>${n ? `${n} fichier${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}` : 'Fichier déjà absent'}`); return true }
  catch (e) { toast(`<b style="color:#F09595">Échec</b> ${esc(e)}`); return false }
}
if (binBtn) {
  binBtn.setAttribute('aria-haspopup', 'dialog'); binBtn.setAttribute('aria-expanded', 'false');
  binBtn.onclick = () => binP.hidden ? openBin() : closeBin();
  binP.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.i, act = b.dataset.b;
    if (act == 'restore') { st.rec.unshift(binItems.splice(i, 1)[0]); st.rec.length = Math.min(st.rec.length, 5); localStorage.setItem('octool.rec', JSON.stringify(st.rec)); renderRec(); say('Restauré dans les récents.') }
    else if (act == 'forget') binItems.splice(i, 1);
    else if (act == 'trash') { if (!await trashOut([binItems[i]])) return; binItems.splice(i, 1) }
    else if (act == 'forget-all') binItems.length = 0;
    else if (act == 'trash-all') { if (!await trashOut(binItems)) return; binItems.length = 0 }
    saveBin(); updateBin();
    (binP.querySelector(`[data-i="${Math.min(i, binItems.length - 1)}"]`) || binP.querySelector('button') || binBtn).focus();
  };
  document.addEventListener('pointerdown', e => { if (!binP.hidden && !binP.contains(e.target) && !binBtn.contains(e.target)) closeBin(false) });
  updateBin();
}

/* ---------- Dépôt de fichiers (chemins réels via Tauri) ---------- */
async function grabPaths(paths) {
  const infos = await Promise.all(paths.map(fileInfo));
  st.files = infos; const f = infos[0];
  grab({ ...f, name: infos.length > 1 ? `${f.name} +${infos.length - 1}` : f.name });
}
T.event.listen('tauri://drag-enter', () => { if (tv.classList.contains('open')) $('#fpick')?.classList.add('over'); else if (st.sec < 0) { dz.classList.add('over'); look(0, 6) } });
T.event.listen('tauri://drag-leave', () => { dz.classList.remove('over'); $('#fpick')?.classList.remove('over') });
T.event.listen('tauri://drag-drop', e => {
  dz.classList.remove('over'); const paths = e.payload.paths || []; if (!paths.length || ts.job) return;
  tv.classList.contains('open') ? addInputs(paths) : grabPaths(paths);
});
$('#pick').onclick = async () => { const r = await T.dialog.open({ multiple: true }); if (r) grabPaths([].concat(r)) };
const _release = release;
release = function () { st.files = []; _release() };
$('#dzReset').onclick = release;

/* ---------- Centrage de la rose et moteurs ---------- */
function center() {
  OX = Math.max(0, (stage.clientWidth - 840) / 2); OY = Math.max(0, (stage.clientHeight - 722) / 2);
  stage.style.setProperty('--ox', OX + 'px'); stage.style.setProperty('--oy', OY + 'px');
}
addEventListener('resize', center); center();
/* ---------- Premier lancement : téléchargement des moteurs officiels ---------- */
const ENGINES = [
  { ids: ['ffmpeg', 'ffprobe'], name: 'FFmpeg', what: 'vidéo, son et images', mb: 114, zip: true, url: 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' },
  { ids: ['yt-dlp'], name: 'yt-dlp', what: 'téléchargement de vidéos', mb: 23, url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' },
  { ids: ['mutool'], name: 'MuPDF', what: 'documents PDF', mb: 90, zip: true, inner: '*/', strip: 1, url: 'https://casper.mupdf.com/downloads/archive/mupdf-1.28.5-windows.zip' },
  { ids: ['realesrgan-ncnn-vulkan'], name: 'Agrandissement IA', what: 'agrandir les images', mb: 44, zip: true, strip: 0, lazy: true, files: ['realesrgan-ncnn-vulkan.exe', 'vcomp140.dll', 'models/realesrgan-x4plus.*', 'models/realesrgan-x4plus-anime.*'], url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip' },
  { ids: ['video2x'], name: 'IA vidéo', what: 'agrandir et fluidifier les vidéos', mb: 187, zip: true, strip: 0, lazy: true,
    files: ['video2x.exe', '*.dll', 'models/realesrgan/realesr-animevideov3-x2.*', 'models/realesrgan/realesr-animevideov3-x4.*', 'models/realesrgan/realesrgan-plus-x4.*', 'models/rife/rife-v4.6/*'],
    url: 'https://github.com/k4yt3x/video2x/releases/download/6.4.0/video2x-windows-amd64.zip' },
  // modèles de langue « best » (Apache-2.0), lus par le moteur OCR intégré à mutool
  { ids: ['ocr-fra'], name: 'Lecture de texte (français)', what: 'OCR des PDF scannés', mb: 4, lazy: true, file: 'fra.traineddata', url: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/4.1.0/fra.traineddata' },
  { ids: ['ocr-eng'], name: 'Lecture de texte (anglais)', what: 'OCR des PDF scannés', mb: 15, lazy: true, file: 'eng.traineddata', url: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/4.1.0/eng.traineddata' },
  { ids: ['detourage'], name: 'Détourage IA', what: 'retirer le fond des images', mb: 171, lazy: true, file: 'isnet-general-use.onnx', url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx' },
  { ids: ['gallery-dl'], name: 'gallery-dl', what: 'photos et galeries', mb: 22, url: 'https://codeberg.org/mikf/gallery-dl/releases/download/v1.32.22/gallery-dl.exe' },
];
const setupEl = document.createElement('div');
setupEl.id = 'setup'; setupEl.hidden = true; setupEl.setAttribute('role', 'dialog'); setupEl.setAttribute('aria-modal', 'true'); setupEl.setAttribute('aria-labelledby', 'suh');
document.body.appendChild(setupEl);
let setupBusy = false, setupJob = null;
let wantLazy = new Set(); // moteurs « à la demande » réclamés par un outil
const missingEngines = () => ENGINES.filter(e => (!e.lazy || wantLazy.has(e.ids[0])) && e.ids.some(id => engines[id] === false));
function renderSetup(state = {}) {
  const miss = missingEngines(), total = miss.reduce((a, e) => a + e.mb, 0);
  setupEl.innerHTML = `<div class="sbox"><h2 id="suh">Préparer Octool</h2>
    <p>Pour travailler sans internet, Octool a besoin de quelques moteurs open source. Ils sont téléchargés <b>une seule fois</b> depuis leurs sites officiels, puis tout marche hors ligne.</p>
    <ul>${miss.map(e => { const st = state[e.name] || {}; return `<li class="${st.done ? 'ok' : ''}"><div><b>${e.name}</b><small>${e.what} · ${e.mb} Mo</small></div><span class="mono">${st.done ? '✓' : st.err ? '✗' : st.pct != null ? st.pct + ' %' : ''}</span>${st.pct != null && !st.done ? `<i style="--p:${st.pct}%"></i>` : ''}</li>` }).join('')}</ul>
    ${state.err ? `<p class="note warn">${esc(state.err)}</p>` : ''}
    <div class="sact">${setupBusy ? '<button class="seg" id="sucancel">Annuler</button>' : `<button class="cta" id="sugo"><span class="bite">${state.err ? 'Réessayer' : `Télécharger (≈ ${total} Mo)`}</span></button><button class="seg" id="sulater">Plus tard</button>`}</div></div>`;
  setupEl.querySelector('#sugo')?.addEventListener('click', runSetup);
  setupEl.querySelector('#sulater')?.addEventListener('click', closeSetup);
  setupEl.querySelector('#sucancel')?.addEventListener('click', () => { setupBusy = false; setupJob && invoke('cancel_job', { id: setupJob }) });
}
function openSetup() { if (!missingEngines().length) return; renderSetup(); setupEl.hidden = false; setupEl.querySelector('button')?.focus() }
function closeSetup() { setupEl.hidden = true; $('#eng button')?.focus() }
async function runSetup() {
  const dir = await invoke('engines_dir'), state = {};
  setupBusy = true; renderSetup(state);
  try {
    for (const e of missingEngines()) {
      const dest = `${dir}\\${e.file || (e.zip ? e.ids[0] + '.zip' : e.ids[0] + '.exe')}`, part = dest + '.part';
      state[e.name] = { pct: 0 }; renderSetup(state);
      setupJob = crypto.randomUUID();
      const poll = setInterval(async () => { const b = await invoke('file_size', { path: part }); state[e.name].pct = Math.min(99, Math.round(b / (e.mb * 1048576) * 100)); renderSetup(state) }, 500);
      try { await invoke('run_job', { id: setupJob, prog: 'curl', args: ['-L', '--fail', '-sS', '--retry', '2', '-o', part, e.url] }) }
      finally { clearInterval(poll) }
      if (!setupBusy) throw 'Annulé.';
      if (e.zip) {
        await invoke('run_job', { id: crypto.randomUUID(), prog: 'tar', args: ['-xf', part, '--strip-components', String(e.strip ?? 2), '-C', dir, ...(e.files || e.ids.map(id => `${e.inner ?? '*/bin/'}${id}.exe`))] });
        await invoke('remove_file', { path: part });
      } else await invoke('move_file', { from: part, to: dest });
      e.ids.forEach(id => engines[id] = true);
      state[e.name] = { done: true }; renderSetup(state);
    }
    setupBusy = false;
    await refreshEngines();
    if (missingEngines().length) throw 'Un moteur ne démarre pas après le téléchargement.';
    closeSetup(); toast('<b>✓ Octool est prêt</b>Tous les moteurs sont installés.');
  } catch (err) {
    setupBusy = false;
    for (const k in state) if (!state[k].done) state[k] = { err: true };
    state.err = err == 'Annulé.' ? 'Téléchargement annulé.' : `Le téléchargement n'a pas abouti. Vérifie ta connexion internet.\n${String(err).split('\n').pop()}`;
    renderSetup(state);
  }
}
async function refreshEngines() {
  engines = await invoke('engines');
  const miss = Object.keys(ENG).filter(k => !engines[k]);
  $('#eng').innerHTML = miss.length ? `<button class="link" id="engfix"><b>manque : ${miss.map(k => ENG[k]).join(', ')}</b></button>` : 'moteurs prêts';
  $('#engfix')?.addEventListener('click', openSetup);
}
refreshEngines().then(openSetup);

/* ---------- Clavier : flèches entre les boutons, Échap = retour d'un cran ---------- */
const DIRS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
addEventListener('keydown', e => {
  const a = document.activeElement;
  if (!viewer.hidden) {
    if (e.key == 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return closeView() }
    if (e.key.toLowerCase() == 'a' && !e.ctrlKey) { e.preventDefault(); return swapView() }
    const n = vw.cur.pages || 1, dp = { ArrowRight: 1, ArrowLeft: -1, PageDown: 1, PageUp: -1 }[e.key];
    if (vw.cur.kind == 'pdf' && dp && vw.page + dp >= 1 && vw.page + dp <= n) { e.preventDefault(); vw.page += dp; showView() }
    if (e.key == 'Tab') { const fs = [...viewer.querySelectorAll('button:not([hidden]), video, audio')], i = fs.indexOf(a); e.preventDefault(); fs[(i + (e.shiftKey ? -1 : 1) + fs.length) % fs.length]?.focus() }
    return;
  }
  if (!setupEl.hidden) { if (e.key == 'Escape' && !setupBusy) { e.preventDefault(); e.stopImmediatePropagation(); closeSetup() } return }
  if (e.key == 'Escape' && !binP.hidden) { e.preventDefault(); e.stopImmediatePropagation(); return closeBin() }
  if (e.key == 'Escape' && tv.classList.contains('open') && a != $('#k')) { e.preventDefault(); e.stopImmediatePropagation(); return back() }
  const d = DIRS[e.key];
  if (d && a?.classList.contains('place')) { e.preventDefault(); const [x, y] = ts.v.at.split(',').map(Number), st2 = e.shiftKey ? .1 : .02; return placeAt(x + d[0] * st2, y + d[1] * st2) }
  if (!d || e.ctrlKey || e.altKey || !a || a.tagName != 'BUTTON' || a.closest('.seal')) return;
  // on se déplace parmi les boutons visibles de la même zone, vers le plus proche dans la direction
  const zone = a.closest('#toolv, #panel, #tabs, aside, #dz, #binp'); if (!zone) return;
  const r0 = a.getBoundingClientRect(), x0 = r0.x + r0.width / 2, y0 = r0.y + r0.height / 2;
  let best = null, bs = Infinity;
  for (const b of zone.querySelectorAll('button:not([disabled]):not([hidden])')) {
    const r = b.getBoundingClientRect(); if (b == a || !r.width) continue;
    const dx = r.x + r.width / 2 - x0, dy = r.y + r.height / 2 - y0, along = dx * d[0] + dy * d[1];
    if (along <= 4) continue;
    const s = along + 2.5 * Math.abs(dx * d[1] + dy * d[0]);
    if (s < bs) { bs = s; best = b }
  }
  if (best) { e.preventDefault(); best.focus() }
}, true);
