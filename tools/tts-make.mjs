// 글자 소리 후보를 Google Cloud Text-to-Speech로 만들어 tts-candidates/ 에 mp3로 저장해요.
// 사용법:  node tools/tts-make.mjs c o      (글자를 생략하면 LETTERS에 있는 글자를 모두 만들어요)
// API 키는 .env 파일의 GOOGLE_TTS_API_KEY 에서 읽어요. .env 는 .gitignore 에 들어 있어요.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tts-candidates');

// 글자별 발음기호(IPA). 새 글자를 바꾸고 싶으면 여기에 한 줄 추가하세요.
const LETTERS = {
  c: { ph: 'k', label: '/k/ (cat의 c)' },
  o: { ph: 'ɑ', label: '짧은 o /ɑ/ (dog의 o)' },
  i: { ph: 'ɪ', label: '짧은 i /ɪ/ (pig의 i)' },
  // ph 를 여러 개 주면 발음기호마다 후보를 만들어요(파일 이름: l-a1-…, l-b1-…)
  p: { ph: ['pʰə', 'pʌ'], label: '/p/ (pig의 p, "프"에 가까운 소리)' },
  l: { ph: ['lə', 'lʌ', 'lɪ'], label: '/l/ (lip의 l, "르"에 가까운 소리)' },
};

// 후보 목소리 (모두 미국 영어, SSML phoneme 지원). Chirp 목소리는 SSML을 지원하지 않아 빼요.
const VOICES = ['en-US-Neural2-F', 'en-US-Neural2-D', 'en-US-Wavenet-H'];
const RATE = 0.85; // 아이가 듣기 좋게 조금 천천히

function loadKey() {
  if (process.env.GOOGLE_TTS_API_KEY) return process.env.GOOGLE_TTS_API_KEY.trim();
  const envPath = join(ROOT, '.env');
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, 'utf8').match(/^\s*GOOGLE_TTS_API_KEY\s*=\s*(.+?)\s*$/m);
    if (m && !m[1].includes('여기에')) return m[1].replace(/^["']|["']$/g, '');
  }
  console.error('API 키가 없어요. .env 파일에 GOOGLE_TTS_API_KEY=키 를 넣어 주세요.');
  process.exit(1);
}

async function synth(key, voice, ssml) {
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: { ssml },
      voice: { languageCode: 'en-US', name: voice },
      audioConfig: { audioEncoding: 'MP3', speakingRate: RATE },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${data.error?.message ?? JSON.stringify(data)}`);
  return Buffer.from(data.audioContent, 'base64');
}

const key = loadKey();
const want = process.argv.slice(2).map(s => s.toLowerCase());
const letters = want.length ? want : Object.keys(LETTERS);
mkdirSync(OUT, { recursive: true });

for (const ch of letters) {
  const spec = LETTERS[ch];
  if (!spec) { console.error(`'${ch}'는 LETTERS에 없어요. tools/tts-make.mjs 에 추가해 주세요.`); continue; }
  const phs = Array.isArray(spec.ph) ? spec.ph : [spec.ph];
  for (const [k, ph] of phs.entries()) {
    const ssml = `<speak><phoneme alphabet="ipa" ph="${ph}">${ch}</phoneme></speak>`;
    const tag = phs.length > 1 ? String.fromCharCode(97 + k) : '';
    for (const [i, voice] of VOICES.entries()) {
      const name = `${ch}-${tag}${i + 1}-${voice}.mp3`;
      try {
        writeFileSync(join(OUT, name), await synth(key, voice, ssml));
        console.log(`만듦: tts-candidates/${name}  (${ph}, ${spec.label})`);
      } catch (e) {
        console.error(`실패: ${ch} ${ph} / ${voice}: ${e.message}`);
      }
    }
  }
}
