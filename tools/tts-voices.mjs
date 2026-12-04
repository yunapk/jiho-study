// 목소리 고르기용 후보: 같은 말을 여러 Chirp 3 HD 목소리로 만들어 tts-candidates/voices/ 에 저장해요.
// 사용법:  node tools/tts-voices.mjs
// API 키는 .env 의 GOOGLE_TTS_API_KEY (깃허브에 올라가지 않아요).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tts-candidates', 'voices');

// 밝고 다정한 느낌으로 알려진 목소리 (F 여자 / M 남자)
const VOICES = [
  ['Zephyr', 'F', '밝음'], ['Leda', 'F', '앳됨'], ['Autonoe', 'F', '밝음'], ['Laomedeia', 'F', '신남'],
  ['Aoede', 'F', '산뜻함'], ['Sulafat', 'F', '따뜻함'], ['Achird', 'M', '친근함'], ['Puck', 'M', '신남'], ['Fenrir', 'M', '활기참'],
];
const JOBS = [
  { lang: 'ko-KR', text: '잘했어!', rate: 1.0, file: 'ko-jalhaesseo' },
  { lang: 'en-US', text: 'Bus.', rate: 0.85, file: 'en-bus' }, // 또박또박, 조금 천천히
];

function loadKey() {
  const p = join(ROOT, '.env');
  const m = existsSync(p) && readFileSync(p, 'utf8').match(/^\s*GOOGLE_TTS_API_KEY\s*=\s*(.+?)\s*$/m);
  if (!m || m[1].includes('여기에')) { console.error('.env 에 GOOGLE_TTS_API_KEY 가 없어요.'); process.exit(1); }
  return m[1].replace(/^["']|["']$/g, '');
}

export async function synth(key, { lang, voice, text, rate = 1 }) {
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: lang, name: `${lang}-Chirp3-HD-${voice}` },
      audioConfig: { audioEncoding: 'MP3', speakingRate: rate },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${data.error?.message}`);
  return Buffer.from(data.audioContent, 'base64');
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('tts-voices.mjs')) {
  const key = loadKey();
  mkdirSync(OUT, { recursive: true });
  const rows = [];
  for (const job of JOBS) {
    for (const [i, [voice, g, feel]] of VOICES.entries()) {
      const name = `${job.file}-${i + 1}-${voice}.mp3`;
      try {
        writeFileSync(join(OUT, name), await synth(key, { ...job, voice }));
        rows.push({ job, i, voice, g, feel, name });
        console.log('만듦:', name);
      } catch (e) { console.error('실패:', name, e.message); }
    }
  }
  const sec = job => `<h2>${job.lang === 'ko-KR' ? '한국어' : '영어'} — “${job.text}”</h2>` +
    rows.filter(r => r.job === job).map(r => `<p><b>${r.i + 1}. ${r.voice}</b> <small>(${r.g === 'F' ? '여자' : '남자'} · ${r.feel})</small><br><audio controls preload=auto src="${r.name}"></audio></p>`).join('');
  writeFileSync(join(OUT, 'listen.html'), `<!DOCTYPE html><meta charset="utf-8"><title>목소리 후보</title><body style="font:17px sans-serif;padding:16px;max-width:640px">${JOBS.map(sec).join('')}`);
  console.log('듣기 페이지: tts-candidates/voices/listen.html');
}
