// Voice messages (Bryan 12-18): iPhones record AAC in .mp4, Android phones mostly Opus in .webm, which iPhones may not play.
// Once the phone has sent the file, the server makes an .m4a (AAC) copy that every phone plays, unless it already is one.
const os = require('os'), path = require('path'), fs = require('fs/promises');
const {execFile} = require('child_process');
const run = (bin, args) => new Promise(res => execFile(bin, args, {timeout: 50000, maxBuffer: 1 << 20}, (e, out, err) => res({e, err: String(err || '')})));
const ffmpeg = () => { try { return require('ffmpeg-static'); } catch (e) { return null; } };
// → {path, url, aac} for the playable copy, or null if nothing had to be done
async function toAac(bucket, src, getDownloadURL) {
  const bin = ffmpeg(); if (!bin) return null;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vc-')), inF = path.join(tmp, 'in'), outF = path.join(tmp, 'out.m4a');
  try {
    await bucket.file(src).download({destination: inF});
    const probe = await run(bin, ['-hide_banner', '-i', inF]);   // ffmpeg prints what is inside (and "no output" as an error)
    if (/Audio: aac/i.test(probe.err) && /mov|mp4|m4a/i.test(probe.err)) return {aac: true, path: src, url: ''};
    const r = await run(bin, ['-hide_banner', '-y', '-i', inF, '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', outF]);
    if (r.e) throw new Error('ffmpeg: ' + r.err.slice(-300));
    const dst = src.replace(/\.[^./]+$/, '') + '-aac.m4a';   // never the phone's own file
    await bucket.upload(outF, {destination: dst, metadata: {contentType: 'audio/mp4'}});
    return {aac: true, path: dst, url: await getDownloadURL(bucket.file(dst))};
  } finally { fs.rm(tmp, {recursive: true, force: true}).catch(() => {}); }
}
module.exports = {toAac};
