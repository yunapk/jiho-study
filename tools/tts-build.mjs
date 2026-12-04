// 페이지에서 쓰는 사람 같은 목소리 파일을 만들어 sounds/ 에 저장해요 (Google Cloud TTS, Chirp 3 HD).
// 사용법:  node tools/tts-build.mjs           (없는 파일만 새로 만들어요)
//          node tools/tts-build.mjs --force   (모두 다시 만들어요)
// 새 단어를 넣으면 index.html 의 WORDS 를 읽어서 sounds/en/<단어>.mp3 도 자동으로 만들어요.
// API 키는 .env 의 GOOGLE_TTS_API_KEY (깃허브에 올라가지 않아요).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KO_VOICE = 'ko-KR-Chirp3-HD-Zephyr';   // 2026-12-04 부모가 고름 (밝은 여자 목소리)
const EN_VOICE = 'en-US-Chirp3-HD-Sulafat';  // 2026-12-04 부모가 고름 (따뜻한 여자 목소리)
const EN_RATE = 0.85;                        // 또박또박, 조금 천천히

// 한국어: 파일 이름(id) → 말
const KO = {
  // 숫자 정답 뒤 칭찬 (매번 다르게)
  jalhaesseo: '잘했어!', choegoya: '최고야!', dingdongdaeng: '딩동댕!', meotjida: '멋지다!', 'wa-daedanhae': '와, 대단해!', jeongdabiya: '정답이야!',
  // 영어 말하기 정답 (순서대로)
  majasseo: '맞았어!', maja: '맞아!', geureochi: '그렇지!',
  // 틀렸을 때
  'retry-count': '다시 세어볼까?', 'retry-again': '한 번 더 해보자!', 'retry-try': '한 번 더 해볼까?',
  // 차고 알림
  'garage-race': '경주차가 차고에 들어왔어요!', 'garage-bus': '노란 버스가 차고에 들어왔어요!', 'garage-police': '경찰차가 차고에 들어왔어요!',
  'garage-fire': '소방차가 차고에 들어왔어요!', 'garage-dig': '포클레인이 차고에 들어왔어요!', 'garage-car': '파란 자동차가 차고에 들어왔어요!',
  // 10 만들기 단계 질문 (2026-12-05)
  'mk-1': '주차장에 빈칸이 몇 개 있을까?', 'mk-2': '빈칸에 차를 넣어서 주차장을 꽉 채워 볼까?', 'mk-3': '꽉 찼다! 남은 차는 몇 대일까?',
  'mk-4-1': '열이랑 하나를 합치면?',
  'mk-4-2': '열이랑 둘을 합치면?',
  'mk-4-3': '열이랑 셋을 합치면?',
  'mk-4-4': '열이랑 넷을 합치면?',
  'mk-4-5': '열이랑 다섯을 합치면?',
  'mk-4-6': '열이랑 여섯을 합치면?',
  'mk-4-7': '열이랑 일곱을 합치면?',
  'mk-4-8': '열이랑 여덟을 합치면?',
  // 차고 2층·3층 (2026-12-05)
  'garage-taxi': '택시가 차고에 들어왔어요!',
  'garage-amb': '구급차가 차고에 들어왔어요!',
  'garage-mixer': '레미콘이 차고에 들어왔어요!',
  'garage-tow': '견인차가 차고에 들어왔어요!',
  'garage-garbage': '쓰레기차가 차고에 들어왔어요!',
  'garage-camper': '캠핑카가 차고에 들어왔어요!',
  'garage-ice': '아이스크림 트럭이 차고에 들어왔어요!',
  'garage-double': '이층버스가 차고에 들어왔어요!',
  'garage-excav': '굴착기가 차고에 들어왔어요!',
  'garage-sports': '스포츠카가 차고에 들어왔어요!',
  'garage-monster': '몬스터 트럭이 차고에 들어왔어요!',
  'garage-train': '꼬마 기차가 차고에 들어왔어요!',
  'garage-dozer': '불도저가 차고에 들어왔어요!',
  'garage-crane': '크레인차가 차고에 들어왔어요!',
  'garage-mail': '우편 배달차가 차고에 들어왔어요!',
  'garage-ladder': '사다리 소방차가 차고에 들어왔어요!',
  'garage-pizza': '피자 배달 오토바이가 차고에 들어왔어요!',
  'garage-rover': '우주 탐사차가 차고에 들어왔어요!',
  // 집 짓기 완성
  'house-done': '집 완성!',
};
// 숫자 0~29 (고유어로 셈: 열일곱!)
const ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스물'];
for (let n = 0; n <= 29; n++) KO[`num-${n}`] = (n === 0 ? '영' : TENS[Math.floor(n / 10)] + ONES[n % 10]) + '!';

function loadKey() {
  const p = join(ROOT, '.env');
  const m = existsSync(p) && readFileSync(p, 'utf8').match(/^\s*GOOGLE_TTS_API_KEY\s*=\s*(.+?)\s*$/m);
  if (!m || m[1].includes('여기에')) { console.error('.env 에 GOOGLE_TTS_API_KEY 가 없어요.'); process.exit(1); }
  return m[1].replace(/^["']|["']$/g, '');
}

async function synth(key, name, text, rate) {
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({ input: { text }, voice: { languageCode: name.slice(0, 5), name }, audioConfig: { audioEncoding: 'MP3', speakingRate: rate } }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${data.error?.message}`);
  return Buffer.from(data.audioContent, 'base64');
}

const force = process.argv.includes('--force');
const key = loadKey();
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const words = [...new Set([...html.matchAll(/\{w:'([a-z]+)'/g)].map(m => m[1]))];
// 따라 말하기 문장: {lv:1, t:'a red hen'} → sounds/say/a-red-hen.mp3 (보통) + a-red-hen-slow.mp3 (천천히, 보통의 0.75배)
const SAY_RATE = 0.85, SAY_SLOW = 0.85 * 0.75;
const sayId = t => t.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const sentences = [...html.matchAll(/\{lv:\d, t:'([^']+)'/g)].map(m => m[1]);
const sayText = t => t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
const jobs = [
  ...Object.entries(KO).map(([id, text]) => ({ file: `sounds/ko/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...words.map(w => ({ file: `sounds/en/${w}.mp3`, voice: EN_VOICE, text: w[0].toUpperCase() + w.slice(1) + '.', rate: EN_RATE })),
  ...sentences.flatMap(t => [
    { file: `sounds/say/${sayId(t)}.mp3`, voice: EN_VOICE, text: sayText(t), rate: SAY_RATE },
    { file: `sounds/say/${sayId(t)}-slow.mp3`, voice: EN_VOICE, text: sayText(t), rate: SAY_SLOW },
  ]),
];
mkdirSync(join(ROOT, 'sounds', 'ko'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'en'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'say'), { recursive: true });
let made = 0, skipped = 0, failed = 0;
for (const j of jobs) {
  const out = join(ROOT, j.file);
  if (!force && existsSync(out)) { skipped++; continue; }
  try { writeFileSync(out, await synth(key, j.voice, j.text, j.rate)); made++; console.log('만듦:', j.file, j.text); }
  catch (e) { failed++; console.error('실패:', j.file, e.message); }
}
console.log(`새로 만듦 ${made}, 이미 있음 ${skipped}, 실패 ${failed} (영어 단어 ${words.length}개, 문장 ${sentences.length}개)`);
