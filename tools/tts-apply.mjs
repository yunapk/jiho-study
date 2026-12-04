// 고른 mp3 하나로 index.html 의 SOUNDS 에서 그 글자만 바꿔요.
// 사용법:  node tools/tts-apply.mjs c tts-candidates/c-1-en-US-Neural2-F.mp3

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [ch, mp3Path] = process.argv.slice(2);
if (!/^[a-z]$/.test(ch ?? '') || !mp3Path) {
  console.error('사용법: node tools/tts-apply.mjs <글자> <mp3 파일>');
  process.exit(1);
}

const htmlPath = join(ROOT, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
const re = new RegExp(`"${ch}":"data:audio/(?:mpeg|wav);base64,[A-Za-z0-9+/=]*"`);
const mime = mp3Path.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg';
const matches = html.match(new RegExp(re.source, 'g')) ?? [];
if (matches.length !== 1) {
  console.error(`SOUNDS에서 '${ch}' 항목을 정확히 하나 찾지 못했어요 (찾은 개수: ${matches.length}).`);
  process.exit(1);
}

const b64 = readFileSync(resolve(mp3Path)).toString('base64');
writeFileSync(htmlPath, html.replace(re, `"${ch}":"data:${mime};base64,${b64}"`));
console.log(`index.html 의 SOUNDS["${ch}"]를 ${mp3Path} 로 바꿨어요.`);
