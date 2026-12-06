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
  // 틀렸을 때
  'retry-count': '다시 세어볼까?', 'retry-again': '한 번 더 해보자!',
  // 고르기 규칙 (2026-12-06): 틀린 뒤 맞힘 · 숨 고르기 · 보너스
  'pk-again': '맞았어! 다음엔 끝까지 잘 듣고 골라 보자!', 'pk-oops': '앗, 아니야! 다시 잘 들어 봐요', 'pk-count': '앗, 아니야! 다시 잘 세어 봐요', 'pk-bonus': '귀가 쫑긋! 보너스 별!',
  // 차고 새 차 목소리는 아래 GOT (got-<id>)
  // 10 만들기 단계 질문 (2026-12-05)
  'mk-1': '차를 넣어서 주차장을 꽉 채워 볼까?', 'mk-2': '꽉 찼다! 모두 몇 대일까?',
  // 10 친구 질문 (2026-12-05)
  'friend-q': '몇 대가 더 들어갈 수 있을까?',
  // 차고 2층·3층 (2026-12-05)
  // 집 짓기 완성
  'house-done': '집 완성!',
  // 갈림길 드라이브 (2026-12-06)
  'dv-q': '쪽으로 가 볼까?',
  'dv-sig': '깜빡이 잘 켰어요!',
  'dv-go': '쪽으로 출발!',
  'dv-end': '도착! 갈림길을 모두 지났어요!',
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
// 갈림길 드라이브 영어판 (2026-12-06): 질문(단어 다음 "Which way? Listen and go!")·추임새 등 고정 문장 → sounds/en-drive/
const END = { 'which-go': 'Which way? Listen and go!', ding: 'Ding-dong!', yes: 'Yes!', super: 'Super!', 'way-to-go': 'Way to go!', nice: 'Nice one!', great: 'Great job!', 'got-it': 'You got it!', awesome: 'Awesome!', woohoo: 'Woo-hoo!', perfect: 'Perfect!', 'lets-go': "Let's go this way!", oops: 'Oops! Listen again?', signal: 'Nice signal!', end: 'Great driving, Jiho!' };
// ABC 도로 영어 안내 (2026-12-06): index.html 의 EL(아이디, 문장) 을 모두 읽어 sounds/en-ui/<id>.mp3
const ELS = [...new Map([...html.matchAll(/EL\('([a-z0-9-]+)', (['"])(.*?)\2\)/g)].map(m => [m[1], m[3]])).entries()];
const sayText = t => t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
// 가나다 기찻길(2026-12-05): 글자 k-<글자 코드 16진수>(자음 10 × 모음 5 + 낱말 글자 + 받침 뺀 글자 + 2단계 듣고 고르기 K_SETS2), 낱말 kw-<id>
// 낱말은 index.html 의 {k:'나무', id:'namu'} 를 읽어요 (1단계 KWORDS + 2단계 KWORDS2). 글자 합체의 자음 이름(kj-*)은 2026-12-05에 지웠어요
const KC = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅎ', KV = 'ㅏㅓㅗㅜㅣ', CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const syl = (c, v) => String.fromCharCode(0xAC00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28);
const kwords = [...html.matchAll(/\{k:'([가-힣]+)', id:'([a-z]+)'\}/g)].map(m => ({ k: m[1], id: m[2] }));
const bare = ch => String.fromCharCode(ch.charCodeAt(0) - (ch.charCodeAt(0) - 0xAC00) % 28);   // 받침 뺀 글자 (낱말 기차 2단계의 헷갈리는 칸)
// 듣고 고르기 낱말(2026-12-05): K_HSETS1 · K_HSETS2 의 낱말 중 낱말 목록에 없는 것 → sounds/ko/kh-<글자 코드들>.mp3
const khwords = [...new Set([...html.matchAll(/const K_HSETS[12] = \[([^\]]*)\]/g)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].flatMap(x => x[1].split(' '))))].filter(w => !kwords.some(k => k.k === w));
const ksyls = [...new Set([...[...KC].flatMap(c => [...KV].map(v => syl(c, v))), ...kwords.flatMap(w => [...w.k].flatMap(ch => [ch, bare(ch)]))])];
// 차고(2026-12-05, 8층 72대): index.html 의 G-LIST-BEGIN ~ END 를 실행해 "짜잔! ○○를 얻었어요!" → sounds/ko/got-<id>.mp3
const GOT = (() => { const m = html.match(/G-LIST-BEGIN[\s\S]*?\*\/([\s\S]*?)\/\* G-LIST-END \*\//); const F = new Function(m[1] + '\nreturn G_FLOORS;')();
  const eul = w => (w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '을' : '를';
  return F.flatMap(f => f.cars.map(([id, name]) => [`got-${id}`, `짜잔! ${name}${eul(name)} 얻었어요!`])); })();
// 숫자 이야기(2026-12-05): index.html 의 STORY-LINES-BEGIN ~ END 부분을 그대로 실행해서 모든 숫자 조합의 문장을 얻어요 → sounds/ko-story/<id>.mp3
const STORY = (() => { const h = readFileSync(join(ROOT, 'index.html'), 'utf8'); const m = h.match(/\/\* STORY-LINES-BEGIN[\s\S]*?\*\/([\s\S]*?)\/\* STORY-LINES-END \*\//);
  return new Function(m[1] + '\nreturn STORY_ALL();')(); })();
// 123 공사장 빼기(풍선, 2026-12-05): sounds/ko-math/ bal-have-N(2~20) "풍선이 열일곱 개 있는데", bal-fly-N(1~19) "아홉 개가 날아갔어.", bal-left
const KNUM = n => n === 20 ? '스무' : (n >= 10 ? '열' : '') + ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'][n % 10];
const KOM = { 'bal-left': '그럼 몇 개가 남았을까?' };
for (let n = 2; n <= 20; n++) KOM[`bal-have-${n}`] = `풍선이 ${KNUM(n)} 개 있는데`;
for (let n = 1; n <= 19; n++) KOM[`bal-fly-${n}`] = `${KNUM(n)} 개가 날아갔어.`;
// 규칙 찾기(2026-12-05): sounds/ko-pattern/ — 색 이름(c-), "빨간" 꼴(a-), 차 이름(k-), 질문·칭찬 말. 페이지가 낱말을 0.35초 사이로 이어 읽어요
const KOP = { 'q-next': '다음엔 어떤 차가 올까?', 'q-gap': '빈자리에 어떤 차가 들어갈까?', go: '빵빵! 규칙대로 출발!', again: '다시 들어 볼까?', what: '뭘까?',
  'c-red': '빨강', 'c-blue': '파랑', 'c-yellow': '노랑', 'c-green': '초록', 'c-pink': '분홍',
  'a-red': '빨간', 'a-blue': '파란', 'a-yellow': '노란', 'a-green': '초록', 'a-pink': '분홍',
  'k-sedan': '승용차', 'k-truck': '트럭', 'k-bus': '버스', 'k-taxi': '택시', 'k-fire': '소방차', 'k-police': '경찰차', 'k-amb': '구급차' };
const KO_RATE = 0.9;
// 2026-12-05: 글자 하나만 주면 목소리가 거의 안 나오거나(고 구 두 미 아 이 차 하 허 후 히, 자는 아주 작게) 길게 늘어져서(도오오) "도!"처럼 느낌표를 붙여 읽혀요 (부모 요청)
const K_BANG = '고구두미차하허후히기도스여햄';
// 아 이 자는 "!" 하나로도 소리가 안 나서 "!!"에 보통 속도(1)로 읽혀요
const K_BANG2 = '아이자피해';
const jobs = [
  ...ksyls.map(ch => ({ file: `sounds/ko/k-${ch.charCodeAt(0).toString(16)}.mp3`, voice: KO_VOICE, text: K_BANG2.includes(ch) ? ch + '!!' : K_BANG.includes(ch) ? ch + '!' : ch, rate: K_BANG2.includes(ch) ? 1 : KO_RATE })),
  ...kwords.map(w => ({ file: `sounds/ko/kw-${w.id}.mp3`, voice: KO_VOICE, text: w.k, rate: KO_RATE })),
  ...khwords.map(w => ({ file: `sounds/ko/kh-${[...w].map(c => c.charCodeAt(0).toString(16)).join('-')}.mp3`, voice: KO_VOICE, text: w, rate: KO_RATE })),
  ...GOT.map(([id, text]) => ({ file: `sounds/ko/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...Object.entries(KOM).map(([id, text]) => ({ file: `sounds/ko-math/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...STORY.map(([id, text]) => ({ file: `sounds/ko-story/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...Object.entries(KOP).map(([id, text]) => ({ file: `sounds/ko-pattern/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...Object.entries(KO).map(([id, text]) => ({ file: `sounds/ko/${id}.mp3`, voice: KO_VOICE, text, rate: 1 })),
  ...words.map(w => ({ file: `sounds/en/${w}.mp3`, voice: EN_VOICE, text: w[0].toUpperCase() + w.slice(1) + '.', rate: EN_RATE })),
  ...ELS.map(([id, text]) => ({ file: `sounds/en-ui/${id}.mp3`, voice: EN_VOICE, text, rate: EN_RATE })),
  ...Object.entries(END).map(([id, text]) => ({ file: `sounds/en-drive/${id}.mp3`, voice: EN_VOICE, text, rate: EN_RATE })),
  ...sentences.flatMap(t => [
    { file: `sounds/say/${sayId(t)}.mp3`, voice: EN_VOICE, text: sayText(t), rate: SAY_RATE },
    { file: `sounds/say/${sayId(t)}-slow.mp3`, voice: EN_VOICE, text: sayText(t), rate: SAY_SLOW },
  ]),
];
mkdirSync(join(ROOT, 'sounds', 'ko'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'ko-math'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'ko-story'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'ko-pattern'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'en'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'say'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'en-drive'), { recursive: true });
mkdirSync(join(ROOT, 'sounds', 'en-ui'), { recursive: true });
let made = 0, skipped = 0, failed = 0;
for (const j of jobs) {
  const out = join(ROOT, j.file);
  if (!force && existsSync(out)) { skipped++; continue; }
  try { writeFileSync(out, await synth(key, j.voice, j.text, j.rate)); made++; console.log('만듦:', j.file, j.text); }
  catch (e) { failed++; console.error('실패:', j.file, e.message); }
}
console.log(`새로 만듦 ${made}, 이미 있음 ${skipped}, 실패 ${failed} (영어 단어 ${words.length}개, 문장 ${sentences.length}개, 한글 글자 ${ksyls.length}개 · 낱말 ${kwords.length}개)`);
