// 자음 소리 후보 만들기. 자음 하나만 발음기호로 주면 Google TTS가 무시하고 알파벳 이름("씨")을 읽어서,
// 모음이 붙은 소리를 만든 뒤 모음이 시작되는 곳에서 잘라 내요.
//   방법 A: 발음기호 ph (예: kʰə)를 읽게 한 뒤 뒤의 모음을 잘라요.
//   방법 B: 단어 (예: cat)를 읽게 한 뒤 앞의 자음 부분만 남겨요.
// 사용법:  node tools/tts-cut.mjs c
// 결과는 tts-candidates/ 에 WAV로 저장돼요 (컴퓨터에 mp3 인코더가 없어서 WAV를 써요. 페이지에서도 그대로 재생돼요).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tts-candidates');
const SR = 24000;

// 새 자음을 바꾸고 싶으면 여기에 추가하세요. A: 자음+모음 발음기호, B: 그 자음으로 시작하는 단어.
const CONSONANTS = {
  c: { A: 'kʰə', B: 'cat' },
  p: { A: 'pʰə', B: 'pig' },
};
const VOICES = ['en-US-Neural2-F', 'en-US-Neural2-D', 'en-US-Wavenet-H'];

function loadKey() {
  if (process.env.GOOGLE_TTS_API_KEY) return process.env.GOOGLE_TTS_API_KEY.trim();
  const p = join(ROOT, '.env');
  const m = existsSync(p) && readFileSync(p, 'utf8').match(/^\s*GOOGLE_TTS_API_KEY\s*=\s*(.+?)\s*$/m);
  if (m && !m[1].includes('여기에')) return m[1].replace(/^["']|["']$/g, '');
  console.error('API 키가 없어요. .env 파일에 GOOGLE_TTS_API_KEY=키 를 넣어 주세요.');
  process.exit(1);
}

async function synthPCM(key, voice, input) {
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input, voice: { languageCode: 'en-US', name: voice },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: SR, speakingRate: 0.85 },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${data.error?.message}`);
  const buf = Buffer.from(data.audioContent, 'base64');
  const pcm = new Float32Array((buf.length - 44) / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = buf.readInt16LE(44 + i * 2) / 32768;
  return pcm;
}

// 소리가 시작되는 곳과, 그 뒤에 목소리(모음)가 시작되는 곳을 찾아요.
function findCut(x) {
  const F = SR * 0.005, W = SR * 0.025; // 5ms 간격, 25ms 창
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  const rms = i => { let s = 0; for (let j = i; j < i + W && j < x.length; j++) s += x[j] * x[j]; return Math.sqrt(s / W); };
  const voiced = i => { // 80~400Hz 주기성(자기상관)이 강하면 목소리
    let e = 0; for (let j = 0; j < W; j++) e += x[i + j] ** 2;
    if (e === 0) return 0;
    let best = 0;
    for (let lag = SR / 400 | 0; lag <= SR / 80; lag++) {
      let c = 0, e2 = 0;
      for (let j = 0; j < W; j++) { c += x[i + j] * x[i + j + lag]; e2 += x[i + j + lag] ** 2; }
      best = Math.max(best, c / Math.sqrt(e * e2 || 1));
    }
    return best;
  };
  let maxR = 0; for (let i = 0; i + W < x.length; i += F) maxR = Math.max(maxR, rms(i));
  let start = -1, onset = -1;
  for (let i = 0; i + W + SR / 80 < x.length; i += F) {
    const r = rms(i);
    if (start < 0 && r > maxR * 0.03) start = i;
    if (start >= 0 && i > start && r > maxR * 0.25 && voiced(i) > 0.7) { onset = i; break; }
  }
  return { start, onset, peak };
}

function makeClip(x, start, end) {
  const pre = SR * 0.02 | 0, fade = SR * 0.012 | 0;
  const a = Math.max(0, start - pre);
  const clip = x.slice(a, end);
  for (let i = 0; i < fade && i < clip.length; i++) clip[clip.length - 1 - i] *= i / fade; // 끝을 부드럽게
  let pk = 0; for (const v of clip) pk = Math.max(pk, Math.abs(v));
  const g = pk ? 0.85 / pk : 1; // 크기 맞추기
  const tail = new Float32Array(SR * 0.05 | 0); // 뒤에 짧은 무음
  return Float32Array.from([...clip.map(v => v * g), ...tail]);
}

function wav(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  return b;
}

const key = loadKey();
mkdirSync(OUT, { recursive: true });
const ms = n => Math.round(n / SR * 1000);

for (const ch of process.argv.slice(2)) {
  const spec = CONSONANTS[ch];
  if (!spec) { console.error(`'${ch}'는 CONSONANTS에 없어요.`); continue; }
  const methods = {
    A: { ssml: `<speak><phoneme alphabet="ipa" ph="${spec.A}">${ch}</phoneme></speak>` },
    B: { text: spec.B },
  };
  for (const [m, input] of Object.entries(methods)) {
    for (const [i, voice] of VOICES.entries()) {
      try {
        const x = await synthPCM(key, voice, input);
        const { start, onset } = findCut(x);
        if (start < 0 || onset < 0) { console.error(`실패: ${ch}-${m}${i + 1} ${voice}: 모음 시작점을 못 찾았어요`); continue; }
        const variants = [['', onset], ['-plus-vowel', onset + SR * 0.03]]; // 딱 자르기 / 모음을 30ms 남기기
        for (const [suffix, end] of variants) {
          const name = `${ch}-${m}${i + 1}${suffix}-${voice}.wav`;
          const clip = makeClip(x, start, end | 0);
          writeFileSync(join(OUT, name), wav(clip));
          console.log(`만듦: ${name}  (자음 ${ms(onset - start)}ms${suffix ? ' + 모음 30ms' : ''}, 전체 ${ms(clip.length)}ms)`);
        }
      } catch (e) { console.error(`실패: ${ch}-${m}${i + 1} ${voice}: ${e.message}`); }
    }
  }
}
