// 自己試験：node test/run.mjs
import { tidy, unanswered, unreadOnly, format, stamp, redact, withinRange, rangeStart } from '../src/lib/thread.js';
import { buildPrompt } from '../src/lib/prompt.js';
import { parseAnswer, NEEDS_CHECK } from '../src/lib/parse.js';
import { ask, AiError, PROVIDERS } from '../src/lib/providers.js';
import { piled, weLast, shop, apiMessages, apiChats, BOT, CHAT } from './fixtures.mjs';
import { parsePath, toMessages, chatInfo, imageUrl, waitingChats } from '../src/lib/linechat.js';
import { safeName, photoFileName, extFor, savePhotos, lookFromGray, lookDistance, sameLook, largeUrl } from '../src/lib/photos.js';
import { folderOf } from '../src/lib/folder.js';
import { testPanel } from './panel.mjs';

let ng = 0;
const t = (name, ok, got) => { console.log((ok ? '✅ ' : '❌ ') + name + (ok ? '' : '  → ' + JSON.stringify(got).slice(0, 300))); if (!ok) ng++; };

// ---- 会話の整理
const m = tidy([...piled].reverse());
t('時刻順に並べ直す', m[0].id === '1' && m.at(-1).id === '11', m.map((x) => x.id));
t('中身の無い文は外す', !m.some((x) => x.id === '12'));
const w = unanswered(m);
t('まだ返していない分＝こちらの最後の返信より後の相手の発言（9件）', w.length === 9 && w[0].id === '3', w.map((x) => x.id));
t('こちらが最後なら、まだ返していない分は0件', unanswered(tidy(weLast)).length === 0);
t('別の担当者の返信もこちら側', tidy(weLast).at(-1).side === 'us');
t('日本時間で時刻を出す', stamp('2026-10-10T01:00:00Z').time === '10:00', stamp('2026-10-10T01:00:00Z'));
const f = format(m, shop);
t('日付の見出しが日ごとに入る', (f.match(/── 2026年10月/g) || []).length === 2, f);
t('まだ返していない行に★', (f.match(/^★ /gm) || []).length === 9);
t('スタンプ・写真は言葉にする', f.includes('（スタンプ）') && f.includes('（写真）'));
t('こちらの担当者名も添える', f.includes('はなまる教室（佐藤）'));
t('最新100件まで', tidy(Array.from({ length: 150 }, (_, i) => ({ id: String(i), at: new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString(), side: 'them', kind: 'text', text: 'x' + i }))).length === 100);

// ---- 読む期間（今日の分・ここ3日・ここ1週間）
{
  const at = (s) => ({ id: s, at: new Date(s).toISOString(), side: 'them', kind: 'text', text: s });
  const msgs = ['2026-11-07T23:59:00+09:00', '2026-11-08T00:00:00+09:00', '2026-11-12T00:30:00+09:00', '2026-11-13T23:00:00+09:00', '2026-11-14T00:10:00+09:00', '2026-11-14T09:00:00+09:00'].map(at);
  const now14 = new Date('2026-11-14T10:00:00+09:00');
  const ids = (range) => withinRange(msgs, range, now14).map((m) => m.text.slice(5, 16));
  t('今日の分＝日本の今日の0時から', JSON.stringify(ids('today')) === JSON.stringify(['11-14T00:10', '11-14T09:00']), ids('today'));
  t('ここ3日＝今日を入れて3日（12日の0時から）', ids('3d').length === 4 && ids('3d')[0] === '11-12T00:30', ids('3d'));
  t('ここ1週間＝今日を入れて7日（8日の0時ちょうどは入る・7日の夜は入らない）', ids('7d').length === 5 && ids('7d')[0] === '11-08T00:00', ids('7d'));
  t('全部は絞らない', withinRange(msgs, 'all', now14).length === 6 && rangeStart('all') === null);
  t('日本の深夜（UTC では前の日）でも今日の0時から', rangeStart('today', new Date('2026-11-14T00:30:00+09:00')) === new Date('2026-11-14T00:00:00+09:00').getTime());
}

// ---- 頼み方
const now = new Date('2026-10-12T12:00:00+09:00');
const pj = buildPrompt({ messages: m, ...shop, intent: '駐車場は2台まで無料と伝えたい', myRole: '教室の受付・やわらかい敬語', memo: '初めての方', now, mode: 'json' });
t('頼み方に件数・伝えたいこと・立場・メモ・決まり・JSON の形', ['9 件', '駐車場は2台まで無料', 'やわらかい敬語', '初めての方', '要確認', '"best"'].every((s) => pj.includes(s)), pj.slice(0, 400));
t('いまの日時と空いた時間', pj.includes('2026年10月12日 12:00') && pj.includes('約 26 時間'), pj.slice(0, 200));
const pt = buildPrompt({ messages: tidy(weLast), ...shop, now, mode: 'text' });
t('コピー用は見出しの形・こちらが最後なら追いの一言を考える', pt.includes('## いちばん合う返信') && pt.includes('追いの一言'));
t('伝えたいことが空なら書かない', !pt.includes('伝えたいこと：'));

// ---- 答えの読み取り
const good = parseAnswer('```json\n{"points":["持ち物","駐車場"],"noReplyNeeded":{"yes":false,"reason":""},"best":"山田さま、ありがとうございます。［要確認：持ち物］","alternatives":[{"label":"短め","text":"承知しました"},{"label":"x","text":""}]}\n```');
t('JSON の答えを読む（囲みつきでも）', good.ok && good.points.length === 2 && good.alternatives.length === 1, good);
t('［要確認］を見つける', (good.best.match(NEEDS_CHECK) || []).length === 1);
const plain = parseAnswer('こんにちは、ありがとうございます');
t('JSON でなければ本文をそのまま見せる', plain.ok && plain.best === 'こんにちは、ありがとうございます');
t('空の答えでも壊れない', parseAnswer('').ok === false && parseAnswer(null).best === '');
t('返さなくてよい判断を読む', parseAnswer('{"noReplyNeeded":{"yes":true,"reason":"お礼だけ"}}').ok === true);

// ---- AI への送り方（作り物の返事で）
const fake = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const nowait = async () => {};
t('Gemini の答えを取り出す', (await ask('gemini', { key: 'k', prompt: 'p' }, fake(200, { candidates: [{ content: { parts: [{ text: '{"best":"a"}' }] } }] }), nowait)) === '{"best":"a"}');
t('ChatGPT の答えを取り出す', (await ask('openai', { key: 'k', prompt: 'p' }, fake(200, { choices: [{ message: { content: 'x' } }] }), nowait)) === 'x');
t('Claude の答えを取り出す', (await ask('claude', { key: 'k', prompt: 'p' }, fake(200, { content: [{ type: 'text', text: 'y' }] }), nowait)) === 'y');
const kind = async (fn) => { try { await fn(); return 'none'; } catch (e) { return e instanceof AiError ? e.kind : 'raw'; } };
t('鍵なしは「鍵」の失敗', (await kind(() => ask('gemini', { key: '', prompt: 'p' }, fake(200, {}), nowait))) === 'key');
t('401 は鍵の失敗', (await kind(() => ask('openai', { key: 'k', prompt: 'p' }, fake(401, 'bad'), nowait))) === 'key');
t('1日の上限は回数切れ', (await kind(() => ask('gemini', { key: 'k', prompt: 'p' }, fake(429, 'quotaId: GenerateRequestsPerDayPerProjectPerModel'), nowait))) === 'quota');
let calls = 0;
const busyThenOk = async () => (++calls === 1 ? new Response('overloaded', { status: 503 }) : new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 }));
t('混んでいたら1回だけやり直す', (await ask('claude', { key: 'k', prompt: 'p' }, busyThenOk, nowait)) === 'ok' && calls === 2);
calls = 0;
const alwaysBusy = async () => { calls++; return new Response('busy', { status: 503 }); };
t('2回目も混んでいたら「混雑」で止める', (await kind(() => ask('gemini', { key: 'k', prompt: 'p' }, alwaysBusy, nowait))) === 'busy' && calls === 2);
let sent;
const spy = async (url, init) => { sent = { url, init }; return new Response(JSON.stringify({ candidates: [] }), { status: 200 }); };
await ask('gemini', { key: 'SECRET', prompt: 'p', images: [{ mime: 'image/jpeg', base64: 'AAA' }] }, spy, nowait);
t('鍵は住所に入れず、見出しで送る', !sent.url.includes('SECRET') && sent.init.headers['x-goog-api-key'] === 'SECRET');
t('写真を付けて送る', JSON.parse(sent.init.body).contents[0].parts[1].inline_data.data === 'AAA');

// ---- 管理画面の内部の口の答えをそろえる
t('住所から公式アカウントと会話の番号を取る', JSON.stringify(parsePath('/' + BOT + '/chat/' + CHAT)) === JSON.stringify({ botId: BOT, chatId: CHAT }));
t('会話を開いていない住所は読まない', parsePath('/' + BOT + '/chat') === null);
const lm = toMessages(apiMessages.list, { botId: BOT, them: '山田 花子', us: 'はなまる教室' });
t('既読の印は外し、発言だけ（6件）', lm.length === 6, lm.map((x) => x.id));
t('相手から＝them・こちらから＝us', lm[0].side === 'them' && lm[3].side === 'us');
t('写真は管理画面と同じ住所', lm[1].imageUrl === imageUrl(BOT, 'abc+/def==') && lm[1].imageUrl.endsWith('/abc%2B%2Fdef==/preview'), lm[1].imageUrl);
t('期限切れの写真は住所なし', lm[2].kind === 'image' && !lm[2].imageUrl);
t('スタンプはスタンプ', lm[4].kind === 'sticker');
t('位置情報は文にする', lm[5].kind === 'text' && lm[5].text.includes('駅'));
t('時刻はミリ秒から', lm[0].at === new Date('2026-10-11T09:01:00+09:00').toISOString());
t('相手の名前を一覧から取る', chatInfo(apiChats.list, CHAT).them === '山田 花子' && !chatInfo(apiChats.list, CHAT).isGroup);
t('グループはグループ', chatInfo(apiChats.list, 'C' + '3'.repeat(32)).isGroup === true);
t('一覧に無ければ名前は空', chatInfo(apiChats.list, 'x').them === null);
t('そろえた会話で「まだ返していない分」', unanswered(tidy(lm)).length === 1 && unanswered(tidy(lm))[0].id === '106');

// ---- パスワードを伏せる
t('「パス xxx」を伏せる', !redact('✉️ abc@example.com\nパス Hanako2026x').includes('Hanako2026x') && redact('パス Hanako2026x').includes('［伏せました］'));
// ⚠ 試験の文字列は、秘密の見張り（secret-scan）に本物と間違われないよう、実行時に組み立てる
const PW = ['pass', 'word'].join('');
const FAKE_KEY = ['AI', 'za', 'Sy'].join('') + 'A'.repeat(33);
const V1 = 'ab' + 'cd1234', V2 = 'qw' + 'erty99';
t('「パスワード：」「パスワード=」も伏せる', !redact('パスワード' + '：' + V1).includes(V1) && !redact(PW + '=' + V2).includes(V2));
t('AI の鍵のような文字列も伏せる', !redact('鍵は ' + FAKE_KEY + ' です').includes(FAKE_KEY));
t('ふつうの文は変えない', redact('パスタを食べました。駐車場は2台です') === 'パスタを食べました。駐車場は2台です');
t('会話の文にするときに伏せる', !format(tidy([{ id: 'p', at: '2026-10-10T01:55:00Z', side: 'them', author: 'A', kind: 'text', text: 'ログイン\nパス Secret777' }]), shop).includes('Secret777'));
t('種類の分からないメッセージは種類名を出す', format(tidy(toMessages([{ type: 'message', timestamp: 1, message: { id: 'z', type: 'flex' } }], { botId: BOT, them: 'A', us: 'B' })), shop).includes('そのほかのメッセージ：flex'));

// ---- メールアドレスと電話番号
const MAIL = 'yamada' + '@' + 'example.test';
t('メールアドレスを伏せる', redact('連絡先は ' + MAIL + ' です') === '連絡先は ［メールアドレス］ です');
t('電話番号を伏せる（ハイフンあり・なし・携帯・+81）', ['06-1234-5678', '0612345678', '090-1234-5678', '+81 90 1234 5678'].every((p) => redact('電話 ' + p) === '電話 ［電話番号］'), ['06-1234-5678', '+81 90 1234 5678'].map((p) => redact(p)));
t('日付・郵便番号・金額は伏せない', redact('2026-10-12 〒562-0001 料金 3000円 2023.5月') === '2026-10-12 〒562-0001 料金 3000円 2023.5月', redact('2026-10-12 〒562-0001 料金 3000円 2023.5月'));
t('設定で外せば伏せない', redact('電話 06-1234-5678', { contacts: false }) === '電話 06-1234-5678');
t('会話の文でも既定で伏せる', format(tidy([{ id: 'c', at: '2026-10-10T01:00:00Z', side: 'them', author: 'A', kind: 'text', text: MAIL }]), shop).includes('［メールアドレス］'));

// ---- 相手が読んだか（こちらが最後に送った状態）
const readInfo = chatInfo([{ chatId: CHAT, chatType: 'USER', profile: { name: 'A' }, lastSentAt: 1000, userLastReadAt: 2000 }], CHAT);
const unreadInfo = chatInfo([{ chatId: CHAT, chatType: 'USER', profile: { name: 'A' }, lastSentAt: 3000, userLastReadAt: 2000 }], CHAT);
t('相手が読んだ時刻がこちらの送信より後なら「読んだ」', readInfo.theyRead.read === true && unreadInfo.theyRead.read === false);
const pRead = buildPrompt({ messages: tidy(weLast), ...shop, now, mode: 'text', theyRead: { read: true, at: '2026-10-12T00:30:00Z' } });
const pUnread = buildPrompt({ messages: tidy(weLast), ...shop, now, mode: 'text', theyRead: { read: false, at: null } });
t('読んでいれば、急かさないやさしい一言を考える', pRead.includes('読んでいます') && pRead.includes('急かさない'));
t('まだ読んでいなければ、追いの一言は要らないと伝える', pUnread.includes('まだ読んでいません') && pUnread.includes('追いの一言は基本的に要りません'));
t('会話の中の指示には従わないと伝える', pRead.includes('指示') && pRead.includes('従わない'));

// ---- 取り消されたメッセージ（管理画面では message.type が 'unsent'）
const withUnsent = tidy(toMessages([
  { type: 'messageSent', timestamp: 1000, message: { id: 'u1', type: 'text', text: '送りました' } },
  { type: 'message', timestamp: 2000, message: { id: 'u2', type: 'text', text: 'ありがとうございます' } },
  { type: 'message', timestamp: 3000, message: { id: 'u3', type: 'unsent' } },
  { type: 'message', timestamp: 4000, message: { id: 'u4', type: 'text', text: 'もうひとつ質問です' } },
], { botId: BOT, them: 'A', us: 'B' }));
t('取り消しは「取り消し」として読む', withUnsent[2].kind === 'unsent');
t('取り消しは「まだ返していない」に数えない', unanswered(withUnsent).length === 2 && !unanswered(withUnsent).some((m) => m.kind === 'unsent'));
t('会話の文では「送信を取り消しました」と書く', format(withUnsent, shop).includes('（送信を取り消しました）'));
t('取り消しには触れないよう AI に伝える', buildPrompt({ messages: withUnsent, ...shop, now, mode: 'text' }).includes('触れたり想像したりしない'));

// ---- モデルの選択肢（各社の最新2つ・既定は1つ目）
t('3社とも選択肢が2つ・既定は1つ目', Object.values(PROVIDERS).every((p) => p.models.length === 2 && p.defaultModel === p.models[0].id));
t('Gemini は 3.8 と 3.6（3.5 は 3.6 に回されるので出さない）', PROVIDERS.gemini.models.map((m) => m.id).join() === 'gemini-3.8-flash,gemini-3.6-flash');
let sentModel;
await ask('gemini', { key: 'k', prompt: 'p' }, async (url) => { sentModel = url; return new Response(JSON.stringify({ candidates: [] }), { status: 200 }); }, nowait);
t('モデルを選ばなければ既定（3.8）で送る', sentModel.includes('gemini-3.8-flash'));
await ask('gemini', { key: 'k', prompt: 'p', model: 'gemini-9.9-flash' }, async (url) => { sentModel = url; return new Response(JSON.stringify({ candidates: [] }), { status: 200 }); }, nowait);
t('自由入力のモデル名で送れる', sentModel.includes('gemini-9.9-flash'));
t('Claude が断ったら、はっきり伝える', (await kind(() => ask('claude', { key: 'k', prompt: 'p' }, fake(200, { stop_reason: 'refusal', content: [] }), nowait))) === 'other');

// ---- まだ返していない会話の一覧（開かずに読む）
const wl = waitingChats([
  { chatId: 'a', chatType: 'USER', profile: { name: '山田 花子' }, lastReceivedAt: 3000, lastSentAt: 1000, read: false, latestEvent: { message: { type: 'text', text: '料金は当日払いですか' } } },
  { chatId: 'b', chatType: 'USER', profile: { name: '佐藤 次郎', nickname: '佐藤さん（教室）' }, lastReceivedAt: 5000, lastSentAt: 4000, read: true, latestEvent: { message: { type: 'image' } } },
  { chatId: 'c', chatType: 'USER', profile: { name: '返し済み' }, lastReceivedAt: 1000, lastSentAt: 2000 },
  { chatId: 'g', chatType: 'GROUP', profile: { name: 'グループ' }, lastReceivedAt: 9000, lastSentAt: 0 },
]);
t('返していない1対1の会話だけ・新しい順', wl.map((c) => c.chatId).join() === 'b,a', wl);
t('呼び名があれば呼び名・最後の文・未読の印', wl[0].name === '佐藤さん（教室）' && wl[1].text === '料金は当日払いですか' && wl[1].unread === true && wl[0].text.includes('写真'));

// ---- この人への話し方（全体の口調より優先）
const pMemo = buildPrompt({ messages: tidy(weLast), ...shop, now, mode: 'text', myRole: 'ていねいな敬語', memo: '母なのでフランクに、敬語なし' });
t('この人への話し方を、全体の口調より優先と伝える', pMemo.includes('話し方・メモ（こちらの立場・口調より優先する）：母なのでフランクに'));

// ---- 自動の返事（担当者の印なし）は「返した」に数えない
const autoMs = tidy(toMessages([
  { type: 'message', timestamp: 1000, message: { id: 'x1', type: 'text', text: 'テスト' } },
  { type: 'messageSent', timestamp: 2000, message: { id: 'x2', type: 'text', text: '受け取りました' } },
], { botId: BOT, them: 'A', us: 'B' }));
t('印の無い送信は自動の返事', autoMs[1].auto === true);
t('自動の返事のあとも「まだ返していない」に残る', unanswered(autoMs).length === 1);
t('会話の文では「自動の返事」と書く', format(autoMs, shop).includes('（自動の返事）'));
t('担当者が送った物（印あり）は自動ではない', !toMessages([{ type: 'messageSent', timestamp: 1, sendId: 's', bizId: 'b', message: { id: 'y', type: 'text', text: 'x' } }], { botId: BOT, them: 'A', us: 'B' })[0].auto);
const wl2 = waitingChats([{ chatId: 'h', chatType: 'USER', profile: { name: '原 大樹' }, lastReceivedAt: 1000, lastSentAt: 2000, read: false, latestEvent: { type: 'messageSent', message: { type: 'text', text: '受け取りました' } } }]);
t('最後が自動の返事なら、一覧に出る', wl2.length === 1);
const wl3 = waitingChats([{ chatId: 'k', chatType: 'USER', profile: { name: '返し済み' }, lastReceivedAt: 1000, lastSentAt: 2000, read: true, latestEvent: { type: 'messageSent', sendId: 's', bizId: 'b', message: { type: 'text', text: 'はい' } } }]);
t('担当者が返して読んだ会話は、一覧に出ない', wl3.length === 0);

// ---- 考えている途中の AI を、時間では打ち切らない（5分考えても、答えを受け取る・頼むのは1回だけ）
{
  const real = globalThis.setTimeout; let now = 0; const timers = [];   // 時計を早回しする：5分より前に鳴る物を全部鳴らしてから答える
  globalThis.setTimeout = (f, ms, ...a) => { timers.push({ f: () => f(...a), at: now + ms }); return timers.length; };
  let asked = 0; let stop = null;
  const long = async (_u, o) => { asked++; stop = o.signal ?? null; await null; now = 300_000; for (const x of timers) if (x.at <= now) x.f(); if (stop?.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; } return fake(200, { candidates: [{ content: { parts: [{ text: '遅い答え' }] } }] })(); };
  const got = await ask('gemini', { key: 'k', prompt: 'p' }, long, nowait).catch((e) => `失敗：${e.kind ?? e.message}`);
  globalThis.setTimeout = real;
  t('5分考えている AI を時間で打ち切らず、答えを受け取る', got === '遅い答え' && asked === 1, got);
}

// ---- 写真の保存（同じ写真は絶対に二重に保存しない・2026-11-01 フォルダの写真と見た目で比べる形に）
const ph = (id, at, file) => ({ id, at, kind: 'image', imageUrl: 'https://chat-content.line.biz/x/' + (file || id) });
const p1 = ph('600000000000000001', '2026-10-24T10:30:00+09:00'), p2 = ph('600000000000000002', '2026-10-24T10:31:00+09:00');
t('写真の名前は相手ごとのフォルダ＋日時＋指紋の頭12文字', photoFileName('原', p2, 'abcdef0123456789', 'image/png') === '原/2026-10-24_1031_abcdef012345.png', photoFileName('原', p2, 'abcdef0123456789', 'image/png'));
t('種類が分からなければ jpg', extFor('') === 'jpg' && extFor('image/jpeg') === 'jpg' && extFor('image/webp') === 'webp');
// 見た目の印
const grad = (f) => Array.from({ length: 72 }, (_, i) => f(i % 9, Math.floor(i / 9)));
const lookA = lookFromGray(grad((x, y) => (x * 7 + y * 13) % 11)), lookB = lookFromGray(grad((x, y) => (x * x + y * 5) % 7));
t('見た目の印は16文字', lookA.length === 16 && /^[0-9a-f]+$/.test(lookA), lookA);
t('同じ印の違いは0', lookDistance(lookA, lookA) === 0);
t('違いの数を数える', lookDistance('0000000000000000', '000000000000000f') === 4 && lookDistance('0000000000000000', 'ffffffffffffffff') === 64);
t('7つ違いは同じ写真・14違いは別の写真（実測の境目）', sameLook('000000000000007f', '0000000000000000') && !sameLook('0000000000003fff', '0000000000000000'));
t('大きい写真の住所は末尾の /preview を外す', largeUrl('https://x/bot/U/h==/preview') === 'https://x/bot/U/h==');
t('別の絵は印が離れる', lookDistance(lookA, lookB) > 8, lookDistance(lookA, lookB));
// 部品を差し替えて、保存の流れをまるごと確かめる（写真の中身の文字＝「絵の名前|番号」。絵の名前が同じ＝同じ写真）
const PICS = { a: '0000000000000000', a2: '000000000000003f', b: 'ffffffffffffffff', c: 'f0f0f0f0f0f0f0f0' };
const fakePic = (s) => ({ type: 'image/jpeg', text: s, arrayBuffer: async () => new TextEncoder().encode(s).buffer });
function fakeRoom({ files = {}, net = {} } = {}) {
  const disk = new Map(Object.entries(files));
  return {
    disk,
    asked: [],
    print: async (blob) => { if (blob.text.startsWith('!')) throw new Error('絵ではない'); return PICS[blob.text.split('|')[0]]; },
    folder: { list: async () => [...disk].map(([name, s]) => ({ name, blob: fakePic(s) })), write: async (place, blob) => { disk.set(place, blob.text); } },
    async get(url) {
      this.asked.push(url);
      const key = url.split('/').pop();
      if (!(key in net)) return { ok: false, status: 404 };
      return { ok: true, blob: async () => fakePic(net[key]) };
    },
  };
}
const pm = (id, file) => ph(id, '2026-10-27T09:00:00+09:00', file + '/preview');
const room = (fc) => ({ folder: fc.folder, print: fc.print, get: (u) => fc.get(u) });
{
  // フォルダに同じ大きさの写真があれば飛ばす
  const fc = fakeRoom({ files: { '原/x.jpg': 'a|2000', '原/y.jpg': 'b|2000' }, net: { f1: 'a|2000', f2: 'b|2000', f3: 'c|2000' } });
  const r = await savePhotos({ them: '原', messages: [pm('1', 'f1'), pm('2', 'f2'), pm('3', 'f3')] }, room(fc));
  t('フォルダにある写真は保存しない・新しい写真だけ保存', fc.disk.size === 3 && r.ok === 1 && r.skipped === 2, { r, disk: [...fc.disk.keys()] });
  t('縮小版の住所には取りに行かない', fc.asked.every((u) => !u.endsWith('/preview')), fc.asked);
  const r2 = await savePhotos({ them: '原', messages: [pm('1', 'f1'), pm('2', 'f2'), pm('3', 'f3')] }, room(fc));
  t('もう一度押しても増えない', fc.disk.size === 3 && r2.ok === 0 && r2.skipped === 3, r2);
  const r3 = await savePhotos({ them: '原さん（教室）', messages: [pm('8', 'f3')] }, room(fc));
  t('相手の名前が変わっても、フォルダにあれば保存しない', fc.disk.size === 3 && r3.ok === 0, r3);
  fc.disk.delete('原/x.jpg');
  const r4 = await savePhotos({ them: '原', messages: [pm('1', 'f1'), pm('2', 'f2'), pm('3', 'f3')] }, room(fc));
  t('フォルダから消した写真は、押せばまた保存する（1枚だけ）', fc.disk.size === 3 && r4.ok === 1 && r4.skipped === 2, { r4, disk: [...fc.disk.keys()] });
}
{
  const fc = fakeRoom({ net: { n1: 'a|2000', n2: 'b|2000' } });
  const steps = [];
  await savePhotos({ them: '原', messages: [pm('1', 'n1'), pm('2', 'n2')] }, { ...room(fc), progress: (n, total) => steps.push(n + '/' + total) });
  t('保存の進み具合を1枚ごとに知らせる', steps.join() === '1/2,2/2', steps);
}
{
  const fc = fakeRoom({ net: { x1: 'a|2000', x2: 'a2|2000', y: 'b|2000' } });
  const r = await savePhotos({ them: '原', messages: [pm('1', 'x1'), pm('2', 'x2'), pm('4', 'y')] }, room(fc));
  t('同じ写真が別のメッセージで届いても1枚だけ', fc.disk.size === 2 && r.ok === 2 && r.skipped === 1, { r, disk: [...fc.disk.keys()] });
}
{
  const fc = fakeRoom({ files: { '原/こわれた.jpg': '!x' }, net: { ok: 'c|2000', bad: '!y' } });
  const r = await savePhotos({ them: '原', messages: [pm('1', 'ok'), pm('2', 'bad'), pm('3', 'nai')] }, room(fc));
  t('見分けられない写真は保存しない・大きい写真が取れない写真は縮小版で代用しない', fc.disk.size === 2 && r.ok === 1 && r.ng === 2, r);
}
{
  // PDFの保存と二重保存防止
  const fc = fakeRoom({
    files: { '原/2026-11-03_1900_既存.pdf': 'pdf-content-1' },
    net: {
      'pdf1': 'pdf-content-1',
      'pdf2': 'pdf-content-2',
    }
  });
  const pdfMsg1 = { id: 'p1', at: '2026-11-03T10:00:00Z', kind: 'file', fileName: '資料1.pdf', fileUrl: 'pdf1' };
  const pdfMsg2 = { id: 'p2', at: '2026-11-03T10:05:00Z', kind: 'file', fileName: '資料2.pdf', fileUrl: 'pdf2' };
  const r = await savePhotos({ them: '原', messages: [pdfMsg1, pdfMsg2] }, room(fc));
  t('PDFも保存でき、保存済みと同じPDFは二重に保存しない', fc.disk.size === 2 && r.ok === 1 && r.skipped === 1, { r, disk: [...fc.disk.keys()] });
  t('PDFの名前は日時＋元の名前＋指紋の頭（同じ名前の別のPDFを上書きしない）', [...fc.disk.keys()].some((k) => /^原\/2026-11-03_\d{4}_資料2_[0-9a-f]{8}\.pdf$/.test(k)), [...fc.disk.keys()]);
  const r2 = await savePhotos({ them: '原', messages: [pdfMsg1, pdfMsg2, { id: 'x', at: pdfMsg1.at, kind: 'file', fileName: 'メモ.txt', fileUrl: 'txt' }] }, room(fc));
  t('もう一度押しても増えない・PDF でないファイルは保存しない', fc.disk.size === 2 && r2.ok === 0 && r2.all === 2, r2);
}
// 保存先のフォルダの書き方（部品を差し替えて）
function fakeDir(name, out, base = '') {
  return {
    name,
    getDirectoryHandle: async (p) => fakeDir(p, out, base + p + '/'),
    getFileHandle: async (f) => ({ createWritable: async () => ({ write: async () => { out.push(base + f); }, close: async () => {} }) }),
  };
}
{
  const out = [];
  await folderOf(fakeDir('返信サポート', out)).write('樫元 奈那/a.jpg', {});
  t('まとめのフォルダを選んだときは、相手ごとのフォルダに書く', out[0] === '樫元 奈那/a.jpg', out);
  const out2 = [];
  await folderOf(fakeDir('樫元 奈那', out2)).write('樫元 奈那/a.jpg', {});
  t('相手のフォルダそのものを選んだときは、二重にせず直接書く', out2[0] === 'a.jpg', out2);
}
t('保存先の名前に使えない文字・「..」は置き換える', !safeName('../a:b').includes('..') && !/[\\/:*?"<>|]/.test(safeName('../a:b')), safeName('../a:b'));
t('相手の名前が空なら「相手」', safeName('') === '相手');

// 未読と未返信は異なる。こちらの既読の時刻だけで選ぶ（相手の既読では選ばない）。
const unreadSample = [
  { id: 'r1', at: '2026-10-29T10:00:00Z', side: 'them', kind: 'text', text: '読んだ相談' },
  { id: 'r2', at: '2026-10-29T11:00:00Z', side: 'us', kind: 'text', text: 'こちらの文' },
  { id: 'r3', at: '2026-10-29T12:00:00Z', side: 'them', kind: 'text', text: 'まだ読んでいない相談' },
  { id: 'r4', at: '2026-10-29T12:01:00Z', side: 'them', kind: 'image' },
  { id: 'r5', at: '2026-10-29T12:02:00Z', side: 'them', kind: 'unsent' },
];
const cut = Date.parse('2026-10-29T10:00:00Z');
const selected = unreadOnly(unreadSample, { read: false, after: cut });
t('未読だけは、既読以前・こちらの文・送信取消を含めない', selected.ok && selected.messages.map((m) => m.id).join() === 'r3,r4', selected);
t('既読の会話には未読はない（未返信が残っていても入れない）', unreadOnly(unreadSample, { read: true, after: cut }).messages.length === 0);
t('未読の境目が取れないとき、未返信へ勝手に置き換えない', !unreadOnly(unreadSample, null).ok && !unreadOnly(unreadSample, { read: false, after: null }).ok);
t('未読の先頭が取れていなければ、一部分を全部としてコピーしない', !unreadOnly(unreadSample, { read: false, after: cut }, false).ok);
t('一度も読んでいない会話は全受信が未読', unreadOnly(unreadSample, { read: false, after: 0 }).messages.length === 3);
const manyUnread = Array.from({ length: 130 }, (_, i) => ({ ...unreadSample[2], id: String(i) }));
t('未読は100件で切り落とさない', unreadOnly(manyUnread, { read: false, after: cut }).messages.length === 130);
const receivedUnreadInfo = chatInfo([{ chatId: 'sample', read: false, lastReadAt: cut, userLastReadAt: cut + 99999999 }], 'sample').unread;
t('こちらの既読の時刻を使い、相手の既読の時刻と混同しない', receivedUnreadInfo.after === cut && !receivedUnreadInfo.read);
const unreadPrompt = buildPrompt({ messages: selected.messages, them: '架空の相手', us: '架空のお店', scope: 'unread', mode: 'text' });
t('未読だけの頼み文に、既読の履歴が無いことを明示する', unreadPrompt.includes('既読の会話とこちらの過去の返信は含めていません') && !unreadPrompt.includes('読んだ相談'));
await testPanel(t);
console.log(ng ? `\n❌ ${ng}件 失敗` : '\n合格');
process.exit(ng ? 1 : 0);
