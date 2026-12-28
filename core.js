// Matematiğin Sesi – uygulamanın beyni. Bilgehan BALCI
// Ekran, hoparlör ve mikrofon burada yok; bu yüzden testler.js ile denenebilir.
(function (root) {
  'use strict';

  // ---------- Metni cümlelere ayırma ----------
  // Sayıdan sonraki nokta atılır: ses "Soru 1." yazısını "soru birinci" diye okuyor.
  function pieces(text) { return (text.match(/[^.!?]+[.!?]*['’"]?\s*/g) || [text]).map(s => s.trim().replace(/(\d)\.$/, '$1')).filter(Boolean); }

  // ---------- Söyleneni anlama ----------
  function norm(s) {
    return String(s).toLocaleLowerCase('tr')
      .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
      .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1')      // 1.000 -> 1000
      .replace(/(\d)['’][a-zçğıöşü]+/g, '$1')       // 6'dır -> 6
      .replace(/[^a-z0-9çğıöşü]+/g, ' ').trim();
  }

  const NUM = {
    'sıfır': 0, 'bir': 1, 'iki': 2, 'üç': 3, 'dört': 4, 'beş': 5, 'altı': 6, 'yedi': 7, 'sekiz': 8, 'dokuz': 9,
    'on': 10, 'yirmi': 20, 'otuz': 30, 'kırk': 40, 'elli': 50, 'altmış': 60, 'yetmiş': 70, 'seksen': 80, 'doksan': 90,
    'yüz': 100, 'bin': 1000
  };
  const NUM_WORDS = Object.keys(NUM).sort((a, b) => b.length - a.length);

  // "yirmidört" -> ["yirmi","dört"]; tamamı sayı değilse null
  function splitNumberWord(w) {
    if (w === '') return [];
    for (const k of NUM_WORDS) {
      if (w.startsWith(k)) {
        const rest = splitNumberWord(w.slice(k.length));
        if (rest) return [k].concat(rest);
      }
    }
    return null;
  }

  // Cümledeki son sayıyı bulur: "cevap yirmi dört" -> 24
  function parseNumber(text) {
    const n = norm(text).replace(/(^| )bir (daha|dakika|örnek|soru|ipucu|şey)(?= |$)/g, ' ');
    const found = [];
    let total = 0, part = 0, limit = Infinity, open = false;
    const close = () => { if (open) found.push(total + part); total = part = 0; limit = Infinity; open = false; };
    for (const w of n.split(' ')) {
      if (/^\d+$/.test(w)) { close(); found.push(Number(w)); continue; }
      const words = w ? splitNumberWord(w) : null;
      if (!words) { close(); continue; }
      for (const k of words) {
        const v = NUM[k];
        if (v === 1000) {
          if (total) close();
          total = (part || 1) * 1000; part = 0; limit = 1000; open = true;
        } else if (v === 100) {
          if (part >= 10) close();
          part = (part || 1) * 100; limit = 100; open = true;
        } else {
          const size = v >= 10 ? 100 : 10;
          if (size > limit) close();
          part += v; limit = v >= 10 ? 10 : 1; open = true;
        }
      }
    }
    close();
    return found.length ? found[found.length - 1] : null;
  }

  // Sıra önemlidir: ilk uyan komut seçilir. Sonu $ olan kelime tam eşleşmelidir.
  const COMMANDS = [
    ['menu', ['ana menü', 'menü', 'ana sayfa']],
    ['help', ['yardım']],
    ['hint', ['ipucu', 'ip ucu']],
    ['slower', ['daha yavaş', 'yavaş']],
    ['faster', ['daha hızlı', 'hızlı', 'hızlan']],
    ['yes', ['bir daha dene', 'tekrar dene', 'yeniden dene', 'örnek daha', 'bir örnek']],
    ['repeat', ['tekrar', 'bir daha', 'yeniden oku']],
    ['next', ['sonraki', 'geç$', 'geçelim', 'atla$', 'yeni soru']],
    ['break', ['mola']],
    ['finish', ['bitir', 'bitti']],
    ['resume', ['devam']],
    ['voice', ['sesi değiştir', 'başka ses']],
    ['deep', ['kalın ses']],
    ['normalTone', ['normal ses']],
    ['reader', ['ekran okuyucu']],
    ['settings', ['ayar']],
    ['stats', ['başarı', 'ilerleme', 'gelişim']],
    ['untimed', ['süresiz', 'süre sınırı olmadan']],
    ['timed', ['süreli']],
    ['friend', ['arkadaş']],
    ['computer', ['bilgisayar']],
    ['race', ['yarış', 'düello', 'yeniden yarış']],
    ['score', ['puan', 'kaç kaç']],
    ['level:kolay', ['kolay$']],
    ['level:orta', ['orta$']],
    ['level:zor', ['zor$']],
    ['topic:+', ['toplama']],
    ['topic:-', ['çıkarma']],
    ['topic:*', ['çarpma']],
    ['topic:/', ['bölme']],
    ['topic:mix', ['karışık']],
    ['learn', ['konu', 'öğren']],
    ['solve', ['soru çöz']],
    ['start', ['başla']],
    ['no', ['hayır', 'istemiyorum', 'istemem', 'yok$']],
    ['yes', ['evet', 'tamam', 'olur$', 'dene', 'isterim', 'istiyorum', 'hazırım']]
  ];
  function parseCommand(text) {
    const n = ' ' + norm(text) + ' ';
    for (const [name, phrases] of COMMANDS) {
      if (phrases.some(p => n.includes(' ' + (p.endsWith('$') ? p.slice(0, -1) + ' ' : p)))) return name;
    }
    return null;
  }

  // ---------- Sorular ----------
  const OPS = {
    '+': { name: 'toplama', say: 'artı', sign: '+' },
    '-': { name: 'çıkarma', say: 'eksi', sign: '−' },
    '*': { name: 'çarpma', say: 'çarpı', sign: '×' },
    '/': { name: 'bölme', say: 'bölü', sign: '÷' }
  };
  const LEVELS = ['kolay', 'orta', 'zor'];

  // Sayı aralıkları 5. sınıf düzeyine göre seçildi.
  function makeQuestion(op, level, rnd, plain) {
    const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
    let a, b, answer;
    if (op === '+' || op === '-') {
      const [lo, hi] = { kolay: [15, 99], orta: [101, 499], zor: [250, 999] }[level];
      const x = int(lo, hi), y = int(lo, hi);
      if (op === '+') { a = x; b = y; answer = x + y; } else { a = x + y; b = y; answer = x; }
    } else {
      const [x, y] = level === 'kolay' ? [int(6, 12), int(3, 9)]
        : level === 'orta' ? [int(11, 25), int(3, 9)] : [int(12, 30), int(11, 15)];
      if (op === '*') { a = x; b = y; answer = x * y; } else { a = x * y; b = y; answer = x; }
    }
    const q = { op, a, b, answer };
    if (!plain && rnd() < 0.4) {
      const stories = {
        '+': [`Sepette ${a} elma var. ${b} elma daha koyarsak kaç elma olur?`,
              `Kumbarada ${a} lira var. ${b} lira daha atarsak kaç lira olur?`],
        '-': [`${a} balon var. ${b} tanesi patlarsa geriye kaç balon kalır?`,
              `Rafta ${a} kitap var. ${b} tanesini alırsak rafta kaç kitap kalır?`],
        '*': [`${a} kutu var. Her kutuda ${b} kalem var. Toplam kaç kalem eder?`,
              `${a} vazo var. Her vazoda ${b} çiçek var. Toplam kaç çiçek eder?`],
        '/': [`${a} elma ${b} çocuğa eşit dağıtılırsa her çocuğa kaç elma düşer?`,
              `${a} kalem ${b} kutuya eşit paylaştırılırsa her kutuda kaç kalem olur?`]
      }[op];
      q.text = q.show = stories[int(0, stories.length - 1)];
      q.story = true;
    } else {
      q.text = `${a} ${OPS[op].say} ${b} kaç eder?`;
      q.show = `${a} ${OPS[op].sign} ${b} = ?`;
    }
    return q;
  }

  function hintFor({ op, a, b, answer, hint }) {
    if (hint) return hint;
    if (op === '+') {
      const big = b >= 100 ? Math.floor(b / 100) * 100 : Math.floor(b / 10) * 10;
      if (big && b - big) return `İkinci sayıyı parçala. ${a} artı ${big}, ${a + big} eder. Şimdi ${b - big} daha ekle.`;
      if (big) return `${b} sayısının birler basamağı sıfır. Bu yüzden ${a} sayısının birler basamağı değişmez.`;
      const gap = (10 - a % 10) % 10;
      if (gap && b > gap) return `Önce onluğa tamamla. ${a} artı ${gap}, ${a + gap} eder. Geriye eklemen gereken ${b - gap} kaldı.`;
      return `${a} sayısından başla ve ${b} tane ileri say.`;
    }
    if (op === '-') {
      const big = b >= 100 ? Math.floor(b / 100) * 100 : Math.floor(b / 10) * 10;
      if (big && b - big) return `İkinci sayıyı parçala. ${a} eksi ${big}, ${a - big} eder. Şimdi ${b - big} daha çıkar.`;
      if (big) return `${b} sayısının birler basamağı sıfır. Bu yüzden ${a} sayısının birler basamağı değişmez.`;
      return `Tersinden düşün. ${b} sayısına kaç eklersen ${a} eder?`;
    }
    if (op === '*') {
      if (b > 10) return `İkinci sayıyı parçala. ${a} çarpı 10, ${a * 10} eder. ${a} çarpı ${b - 10}, ${a * (b - 10)} eder. İkisini topla.`;
      const tens = Math.floor(a / 10) * 10;
      if (a > 10 && a === tens) return `Önce sıfırı düşünme. ${a / 10} çarpı ${b}, ${a / 10 * b} eder. Sonra sonuna bir sıfır koy.`;
      if (a > 10) return `İlk sayıyı parçala. ${tens} çarpı ${b}, ${tens * b} eder. ${a - tens} çarpı ${b}, ${(a - tens) * b} eder. İkisini topla.`;
      return `${a - 1} çarpı ${b}, ${(a - 1) * b} eder. Üzerine bir tane daha ${b} ekle.`;
    }
    const near = answer > 10 ? 10 : answer - 1;
    return `Çarpmayı düşün. ${b} ile hangi sayıyı çarparsan ${a} eder? ${b} çarpı ${near}, ${b * near} eder. Cevap ${near} sayısından büyük.`;
  }

  function lessonFor(op, rnd, first) {
    const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
    if (op === '*') {
      const a = first ? 4 : int(2, 5), b = first ? 3 : int(2, 5);
      return `Çarpma, aynı sayıyı tekrar tekrar toplamaktır. ${a} çarpı ${b} demek, ${a} tane ${b} demektir. `
        + `${Array(a).fill(b).join(' artı ')}, ${a * b} eder. Yani ${a} çarpı ${b}, ${a * b} eder.`;
    }
    if (op === '/') {
      const b = first ? 4 : int(2, 5), c = first ? 3 : int(2, 5);
      return `Bölme, eşit paylaştırmaktır. ${b * c} cevizi ${b} çocuğa eşit paylaştıralım. Her çocuğa ${c} ceviz düşer. `
        + `Çünkü ${b} çarpı ${c}, ${b * c} eder. Yani ${b * c} bölü ${b}, ${c} eder.`;
    }
    if (op === '+') {
      const a = first ? 8 : int(6, 9), b = first ? 5 : int(5, 9), gap = 10 - a;
      return `Toplama, sayıları bir araya getirmektir. ${a} artı ${b} işlemini yapalım. Önce ${a} sayısını 10 yapalım. `
        + `Bunun için ${gap} ekleriz. ${b} sayısından geriye ${b - gap} kalır. 10 artı ${b - gap}, ${a + b} eder.`;
    }
    const b = first ? 9 : int(6, 9), a = first ? 14 : 10 + int(2, 5);
    return `Çıkarma, bir sayıdan eksiltmektir. ${a} eksi ${b} işlemini yapalım. Önce ${a - 10} çıkarırız, 10 kalır. `
      + `Çıkarmamız gereken ${b - (a - 10)} daha var. 10 eksi ${b - (a - 10)}, ${a - b} eder. Yani ${a} eksi ${b}, ${a - b} eder.`;
  }

  // ---------- Zihinden matematik ----------
  // steps: çözümün adımları (sonuncusu cevabı söyler). tip: ipucunda son adımın yerine geçen yönlendirme.
  const tensOf = n => Math.floor(n / 10) * 10;
  const MENTAL = [
    { name: 'onlukları ve birlikleri ayırma', op: '+', first: [47, 35],
      why: 'Önce onlukları, sonra birlikleri toplarız.',
      make: int => [int(2, 6) * 10 + int(1, 9), int(2, 6) * 10 + int(1, 9)],
      steps: (a, b) => { const t = tensOf(a) + tensOf(b), u = a % 10 + b % 10;
        return [`${tensOf(a)} artı ${tensOf(b)}, ${t} eder.`, `${a % 10} artı ${b % 10}, ${u} eder.`, `${t} artı ${u}, ${a + b} eder.`]; },
      tip: () => 'Şimdi bu iki sonucu topla.' },
    { name: 'toplarken yuvarlama', op: '+', first: [56, 29],
      why: 'Sonu 9 olan sayıyı toplamak için onu bir sonraki onluğa yuvarlarız.',
      make: int => [int(2, 8) * 10 + int(1, 8), int(1, 7) * 10 + 9],
      steps: (a, b) => [`${b} yerine ${b + 1} ekleyelim.`, `${a} artı ${b + 1}, ${a + b + 1} eder.`,
        `1 fazla ekledik, onu geri çıkarırız. ${a + b + 1} eksi 1, ${a + b} eder.`],
      tip: () => '1 fazla ekledik. Şimdi 1 çıkar.' },
    { name: 'parça parça çıkarma', op: '-', first: [85, 32],
      why: 'Çıkaracağımız sayının önce onluklarını, sonra birliklerini çıkarırız.',
      make: int => { const b = int(1, 5) * 10 + int(1, 8); return [b + int(12, 60), b]; },
      steps: (a, b) => [`${a} eksi ${tensOf(b)}, ${a - tensOf(b)} eder.`, `${a - tensOf(b)} eksi ${b % 10}, ${a - b} eder.`],
      tip: (a, b) => `Şimdi ${b % 10} daha çıkar.` },
    { name: 'çıkarırken yuvarlama', op: '-', first: [74, 19],
      why: 'Sonu 9 olan sayıyı çıkarmak için onu bir sonraki onluğa yuvarlarız.',
      make: int => { const b = int(1, 6) * 10 + 9; return [b + int(12, 60), b]; },
      steps: (a, b) => [`${b} yerine ${b + 1} çıkaralım.`, `${a} eksi ${b + 1}, ${a - b - 1} eder.`,
        `1 fazla çıkardık, onu geri ekleriz. ${a - b - 1} artı 1, ${a - b} eder.`],
      tip: () => '1 fazla çıkardık. Şimdi 1 ekle.' },
    { name: 'parçalayarak çarpma', op: '*', first: [14, 6],
      why: 'Büyük sayıyı onluk ve birlik olarak ayırır, ikisini de çarparız.',
      make: int => [int(1, 3) * 10 + int(1, 9), int(3, 8)],
      steps: (a, b) => { const t = tensOf(a) * b, u = a % 10 * b;
        return [`${tensOf(a)} çarpı ${b}, ${t} eder.`, `${a % 10} çarpı ${b}, ${u} eder.`, `${t} artı ${u}, ${a * b} eder.`]; },
      tip: () => 'Şimdi bu iki sonucu topla.' },
    { name: '5 ile kolay çarpma', op: '*', first: [18, 5],
      why: '5 sayısı, 10 sayısının yarısıdır. Bu yüzden 10 ile çarpar, sonra yarısını alırız.',
      make: int => [int(6, 24) * 2, 5],
      steps: a => [`${a} çarpı 10, ${a * 10} eder.`, `${a * 10} sayısının yarısı ${a * 5} eder.`],
      tip: () => 'Şimdi bu sayının yarısını bul.' },
    { name: '9 ile kolay çarpma', op: '*', first: [13, 9],
      why: '9 sayısı, 10 sayısından 1 eksiktir. Bu yüzden 10 ile çarpar, sonra sayının kendisini bir kez çıkarırız.',
      make: int => [int(11, 25), 9],
      steps: a => [`${a} çarpı 10, ${a * 10} eder.`, `${a * 10} eksi ${a}, ${a * 9} eder.`],
      tip: a => `Şimdi ${a} çıkar.` },
    { name: 'parçalayarak bölme', op: '/', first: [84, 6],
      why: 'Sayıyı, kolay bölünen iki parçaya ayırırız.',
      make: int => { const b = int(3, 9); return [b * int(11, 19), b]; },
      steps: (a, b) => { const r = a - 10 * b;
        return [`${a} sayısını ${10 * b} ve ${r} olarak ayıralım.`, `${10 * b} bölü ${b}, 10 eder.`, `${r} bölü ${b}, ${r / b} eder.`, `10 artı ${r / b}, ${a / b} eder.`]; },
      tip: () => 'Şimdi bu iki sonucu topla.' }
  ];
  // Bir yöntemin anlatımı ve aynı yöntemle çözülecek yeni bir soru
  function mentalLesson(way, rnd, first) {
    const m = MENTAL[way], int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
    const [a, b] = first ? m.first : m.make(int);
    let c, d;
    do [c, d] = m.make(int); while (c === a && d === b);
    const o = OPS[m.op], answer = { '+': c + d, '-': c - d, '*': c * d, '/': c / d }[m.op];
    return {
      lesson: `Yöntemimiz: ${m.name}. ${m.why} ${a} ${o.say} ${b} işlemini yapalım. ${m.steps(a, b).join(' ')}`,
      q: { op: m.op, a: c, b: d, answer, text: `${c} ${o.say} ${d} kaç eder?`, show: `${c} ${o.sign} ${d} = ?`,
        hint: `${m.steps(c, d).slice(0, -1).join(' ')} ${m.tip(c, d)}` }
    };
  }

  // ---------- Uygulama ----------
  const WELCOME = 'Merhaba! Matematiğin Sesi’ne hoş geldin. Burada matematik öğrenebilir, soru çözebilir veya yarışma yapabilirsin. '
    + 'Seçimini ve cevaplarını sesli söyle. Yardım almak için ‘yardım’, soruyu yeniden dinlemek için ‘tekrar et’ diyebilirsin. Hazırsan başlayalım!';
  const TOUCH = 'Başlamak için ekranda herhangi bir yere dokun.';
  const INTRO = 'Matematiğin Sesi. Hazırlayan: Bilgehan Balcı.';
  const MENU = 'Ana menü. Seçenekler: Soru çöz. Konu öğren. Yarışma. Yardım. Hangisini istersin?';
  const COMMAND_LIST = 'Şu komutları kullanabilirsin: '
    + 'Başla. Tekrar et. Daha yavaş. Daha hızlı. İpucu ver. Sonraki soru. Yardım. Ana menüye dön. Mola. Bitir.';
  const HELP = 'Yardım. Soruyu dinle ve cevabını söyle. ' + COMMAND_LIST + ' '
    + 'Kolay, orta veya zor diyerek seviyeyi değiştirebilirsin. '
    + 'Mikrofon düğmesi ekranın en altındadır. Ben konuşurken ona dokunursan susarım ve seni dinlerim. '
    + 'Matematiğin Sesi, Bilgehan Balcı tarafından hazırlandı.';
  const PRAISE = ['Tebrikler! Doğru cevap.', 'Harika gidiyorsun! Doğru cevap.', 'Çok güzel! Doğru cevap.', 'Aferin! Doğru cevap.'];
  const COURAGE = ['Bu cevap doğru değil.', 'Olmadı ama başarabilirsin!', 'Henüz değil, çok uğraşıyorsun!'];
  const RATES = [0.6, 0.75, 0.9, 1, 1.2, 1.4];
  const RACE_LENGTH = 5, POINTS = 10;

  class App {
    // io: say(metin), sound(ad), changed(), nextVoice(), load(), save(veri), random(), today()
    constructor(io) {
      this.io = io;
      const d = io.load() || {};
      this.set = Object.assign({ rate: 0.9, level: 'kolay', topic: 'mix', timed: false, deep: false, reader: false, voice: null }, d.set);
      this.log = Array.isArray(d.log) ? d.log : [];       // { d: gün, ok: doğru, first: ilk denemede doğru }
      this.total = d.total || { n: 0, ok: 0 };
      this.screen = 'welcome';
      this.session = { n: 0, ok: 0 };
      this.last = '';
      this.lessonsSeen = {};
      this.way = null;                             // zihinden matematik yöntemi; null: tek işlem anlatımı
    }
    save() { this.io.save({ set: this.set, log: this.log, total: this.total }); }
    pick(list) { return list[Math.floor(this.io.random() * list.length)]; }
    say(text, then) { this.last = text; this.io.changed(); this.io.say(text, then); }
    get asking() { return !!this.q && ['solve', 'learn', 'race'].includes(this.screen) && this.phase !== 'after'; }
    get levelText() {
      return `Seviye ${this.set.level}, konu ${this.set.topic === 'mix' ? 'karışık' : OPS[this.set.topic].name}.`;
    }

    // --- Ekran geçişleri ---
    open() {                                    // ilk dokunuştan sonra
      this.screen = 'menu';
      this.say(WELCOME, () => this.menu());       // metin belgedekinin aynısı, ekleme yapma; bitince menü okunur
    }
    menu(before) { this.screen = 'menu'; this.q = null; this.say((before ? before + ' ' : '') + MENU); }
    startSolve() {
      this.screen = 'solve'; this.count = 0;
      this.ask('Soru çözelim.');
    }
    startMental(way, before) {
      this.screen = 'learn'; this.way = way;
      const key = 'yöntem' + way, { lesson, q } = mentalLesson(way, this.io.random, !this.lessonsSeen[key]);
      this.lessonsSeen[key] = true;
      this.lesson = lesson; this.q = q; this.phase = 'ask'; this.tries = 0;
      this.say(`${before} ${lesson} Şimdi sıra sende. ${q.text}`);
    }
    startLearn(op) {                              // "çarpma" gibi bir işlem adı söylenince
      this.screen = 'learn'; this.op = op; this.way = null;
      const first = !this.lessonsSeen[op];
      this.lessonsSeen[op] = true;
      this.lesson = lessonFor(op, this.io.random, first);
      this.newQuestion(op, 'kolay', true);
      this.say(`${this.lesson} Şimdi sıra sende. ${this.q.text}`);
    }
    startRace(rival) {
      this.screen = 'race';
      this.race = { rival, me: 0, other: 0, turn: 0, round: 1 };
      const how = rival === 'computer'
        ? `Bilgisayarla yarışıyorsun. ${RACE_LENGTH} soru var.`
        : `Arkadaşınla yarışıyorsun. Sırayla cevap vereceksiniz. Her birinize ${RACE_LENGTH} soru soracağım.`;
      this.ask(`Yarışma başlıyor! ${how} Her doğru cevap ${POINTS} puan. ${this.set.timed ? 'Her soru için 30 saniyen var.' : 'Süre sınırı yok, rahatça düşün.'}`);
    }

    // --- Soru sorma ---
    newQuestion(op, level, plain) {
      const old = this.q && this.q.text;
      for (let i = 0; i < 20; i++) {
        this.q = makeQuestion(op === 'mix' ? this.pick(Object.keys(OPS)) : op, level, this.io.random, plain);
        if (this.q.text !== old) break;
      }
      this.phase = 'ask'; this.tries = 0;
    }
    questionText() {
      if (this.screen === 'solve') return `Soru ${this.count}. ${this.q.text}`;
      if (this.screen === 'race') {
        const who = this.race.rival === 'friend' ? (this.race.turn ? 'Sıra ikinci oyuncuda. ' : 'Sıra birinci oyuncuda. ') : '';
        return `${who}Soru ${this.race.round}. ${this.q.text}`;
      }
      return this.q.text;
    }
    ask(before) {
      this.newQuestion(this.set.topic, this.set.level, this.screen === 'race');
      if (this.screen === 'solve') this.count++;
      this.say(`${before} ${this.questionText()}`);
    }
    next(before) { 
      if (this.screen !== 'learn') return this.ask(before);
      if (this.way === null) return this.startLearn(this.op);
      this.startMental((this.way + 1) % MENTAL.length, before);
    }

    record(ok, first) {
      this.log.push({ d: this.io.today(), ok, first });
      if (this.log.length > 500) this.log.shift();
      for (const t of [this.total, this.session]) { t.n++; if (ok) t.ok++; }
      this.save();
    }

    answer(value) {
      if (this.screen === 'race') return this.raceAnswer(value);
      this.tries++;
      if (value === this.q.answer) {
        this.record(true, this.tries === 1);
        this.phase = 'after';
        this.io.sound('good');
        return this.say(`${this.pick(PRAISE)} ${this.screen === 'learn' ? 'Bir örnek daha ister misin?' : 'Sonraki soruya geçelim mi?'}`);
      }
      this.phase = 'retry';
      this.io.sound('bad');
      this.say(`${value} dedin. ${this.pick(COURAGE)} Bir daha denemek ister misin? İpucu verebilirim.`);
    }
    giveUp() {
      if (this.tries) this.record(false, false);
      const text = `Doğru cevap ${this.q.answer}.`;
      if (this.screen === 'learn') {
        this.phase = 'after';
        return this.say(`${text} Bir örnek daha ister misin?`);
      }
      this.ask(`${text} Yeni soruya geçiyoruz.`);
    }

    raceAnswer(value) {                         // null: boş geçti veya süre doldu
      const r = this.race, right = value === this.q.answer;
      if (!r.turn) this.record(right, right);
      if (right) { if (r.turn) r.other += POINTS; else r.me += POINTS; }
      this.io.sound(right ? 'good' : 'bad');
      let text = right ? this.pick(PRAISE) : `${value === null ? 'Bu soru boş geçti.' : value + ' doğru değil.'} Doğru cevap ${this.q.answer}.`;
      if (r.rival === 'computer') {
        const hit = this.io.random() < 0.65;
        if (hit) r.other += POINTS;
        text += hit ? ' Bilgisayar da bildi.' : ' Bilgisayar bilemedi.';
        if (hit && !right) text = text.replace('Bilgisayar da bildi', 'Bilgisayar bildi');
        r.round++;
      } else if (r.turn) { r.turn = 0; r.round++; } else r.turn = 1;
      if (r.round > RACE_LENGTH) return this.raceEnd(text);
      if (!r.turn) text += ' ' + this.scoreText();
      this.ask(text);
    }
    scoreText() {
      const r = this.race;
      return r.rival === 'computer' ? `Sen ${r.me} puan, bilgisayar ${r.other} puan.` : `Birinci oyuncu ${r.me} puan, ikinci oyuncu ${r.other} puan.`;
    }
    raceEnd(before) {
      const r = this.race;
      this.screen = 'raceEnd'; this.q = null;
      const result = r.me === r.other ? 'Berabere kaldınız!'
        : r.rival === 'friend' ? `${r.me > r.other ? 'Birinci' : 'İkinci'} oyuncu kazandı! İkiniz de çok güzel yarıştınız.`
        : r.me > r.other ? 'Tebrikler, sen kazandın!' : 'Bu sefer bilgisayar kazandı. Bir daha dene, başarabilirsin!';
      this.say(`${before} Yarışma bitti. ${this.scoreText()} ${result} Yeniden yarışmak ister misin?`);
    }
    timeUp() { if (this.screen === 'race' && this.q) this.handleRaceTimeout(); }
    handleRaceTimeout() { this.raceAnswer(null); }

    statsText() {
      const { n, ok } = this.total;
      if (!n) return 'Henüz soru çözmedin. Soru çözdükçe başarılarını burada dinleyebilirsin.';
      const today = this.log.filter(x => x.d === this.io.today());
      let text = `Bugüne kadar ${n} soru çözdün, ${ok} tanesini doğru yaptın. Bugün ${today.length} soru çözdün, ${today.filter(x => x.ok).length} doğru yaptın. `;
      if (this.log.length < 20) return text + `Gelişimini söyleyebilmem için ${20 - this.log.length} soru daha çözmelisin.`;
      const firsts = list => list.filter(x => x.first).length;
      const now = firsts(this.log.slice(-10)), before = firsts(this.log.slice(-20, -10));
      text += `Son 10 soruda ilk denemede ${now} doğru yaptın. Ondan önceki 10 soruda ${before} doğru yapmıştın. `;
      return text + (now > before ? 'Gelişiyorsun, harika!' : now === before ? 'Aynı düzeyde ilerliyorsun, böyle devam!' : 'Biraz daha alıştırma iyi gelecek, başarabilirsin!');
    }
    settingsText() {
      return `Ayarlar. ${this.levelText} Yarışma ${this.set.timed ? 'süreli' : 'süresiz'}. `
        + 'Kolay, orta veya zor diyebilirsin. Toplama, çıkarma, çarpma, bölme veya karışık diyebilirsin. '
        + 'Ayrıca daha yavaş, daha hızlı, sesi değiştir, kalın ses, normal ses, süreli ve süresiz diyebilirsin.';
    }

    // --- Gelen her sözü işle ---
    handle(raw) {
      const cmd = parseCommand(raw), num = parseNumber(raw);
      if (this.screen === 'welcome') {
        this.set.reader = cmd === 'reader';
        return this.open();
      }
      if (this.screen === 'break') {
        if (cmd === 'menu') return this.menu();
        if (cmd === 'finish') return this.finish();
        return this.resume();
      }
      if (this.screen === 'done') { this.session = { n: 0, ok: 0 }; return this.menu(); }
      if (this.asking && num !== null && (!cmd || cmd === 'yes' || cmd === 'no')) return this.answer(num);

      if (cmd && cmd.startsWith('level:')) return this.change({ level: cmd.slice(6) });
      if (cmd && cmd.startsWith('topic:')) {
        const op = cmd.slice(6);
        if (op !== 'mix' && this.screen === 'learn') return this.startLearn(op);
        return this.change({ topic: op });
      }
      switch (cmd) {
        case 'menu': return this.menu();
        case 'help': return this.aside(HELP);
        case 'stats': this.screen = 'stats'; this.q = null; return this.say('Başarılarım. ' + this.statsText());
        case 'settings': this.screen = 'settings'; this.q = null; return this.say(this.settingsText());
        case 'slower': case 'faster': return this.speed(cmd === 'slower' ? -1 : 1);
        case 'voice': {
          const name = this.io.nextVoice();
          return this.aside(name ? 'Merhaba, artık bu sesle konuşuyorum.' : 'Bu cihazda başka Türkçe ses bulamadım.');
        }
        case 'deep': case 'normalTone':
          this.set.deep = cmd === 'deep'; this.save();
          return this.aside(cmd === 'deep' ? 'Daha kalın sesle konuşuyorum.' : 'Normal sesle konuşuyorum.');
        case 'reader':
          this.set.reader = !this.set.reader; this.save();
          return this.aside(this.set.reader
            ? 'Ekran okuyucu modu açık. Yazıları telefonunun ekran okuyucusu okuyacak. Konuşmak için mikrofon düğmesine dokun.'
            : 'Ekran okuyucu modu kapalı. Ben konuşacağım.');
        case 'timed': case 'untimed':
          this.set.timed = cmd === 'timed'; this.save();
          return this.aside(cmd === 'timed' ? 'Yarışmada her soru için 30 saniye olacak.' : 'Yarışmada süre sınırı olmayacak.');
        case 'break':
          this.before = this.screen; this.screen = 'break';
          return this.say('Mola verdik. Hazır olduğunda ekranın en altındaki büyük düğmeye dokun, kaldığımız yerden devam edelim.');
        case 'finish': return this.finish();
        case 'learn': return this.startMental(0, 'Zihinden matematik ile başlayalım.');
        case 'solve': return this.startSolve();
        case 'race': this.screen = 'racePick'; this.q = null;
          return this.say('Yarışma. Bilgisayarla mı, arkadaşınla mı yarışmak istersin? Süre sınırı istersen önce süreli de.');
        case 'computer': case 'friend':
          if (['racePick', 'raceEnd', 'menu'].includes(this.screen)) return this.startRace(cmd);
          break;
        case 'score': if (this.screen === 'race') return this.say(`${this.scoreText()} ${this.questionText()}`); return this.aside(this.statsText());
        case 'repeat':
          if (this.screen === 'learn' && this.phase === 'ask') return this.say(`${this.lesson} Şimdi sıra sende. ${this.q.text}`);
          return this.say(this.asking ? this.questionText() : this.last);
        case 'hint':
          if (!this.asking) return this.aside('İpucunu soru sorduğumda verebilirim.');
          if (this.screen === 'race') return this.say(`Yarışmada ipucu yok. ${this.questionText()}`);
          this.phase = 'ask';
          return this.say(`İpucu: ${hintFor(this.q)} ${this.q.text}`);
        case 'next':
          if (this.screen === 'race') return this.raceAnswer(null);
          if (this.asking) return this.giveUp();
          if (this.q) return this.next('Yeni soru geliyor.');
          return this.startSolve();
        case 'yes': case 'start': case 'resume':
          if (this.asking) {
            if (this.phase === 'retry') { this.phase = 'ask'; return this.say(`Bir daha dene, başarabilirsin! ${this.q.text}`); }
            return this.say(this.questionText());
          }
          if (this.q) return this.next('Harika, devam!');
          if (this.screen === 'raceEnd') return this.startRace(this.race.rival);
          if (this.screen === 'racePick') return this.startRace('computer');
          return this.startSolve();
        case 'no':
          if (this.asking && this.phase === 'retry') return this.giveUp();
          if (this.asking) return this.say(this.questionText());
          return this.menu('Tamam.');
      }
      this.aside('Bunu anlayamadım. Yardım almak için yardım diyebilirsin.');
    }

    // Kısa bir bilgi verir; soru varsa hemen ardından soruyu hatırlatır.
    aside(text) { this.say(this.asking ? `${text} Şimdi soruya dönelim. ${this.questionText()}` : text); }
    speed(step) {
      let i = RATES.findIndex(r => r >= this.set.rate);
      if (i < 0) i = RATES.length - 1;
      const j = Math.min(RATES.length - 1, Math.max(0, i + step));
      this.set.rate = RATES[j]; this.save();
      const text = i === j ? (step < 0 ? 'En yavaş hızdayım.' : 'En hızlı hızdayım.') : (step < 0 ? 'Daha yavaş konuşuyorum.' : 'Daha hızlı konuşuyorum.');
      this.say(this.asking ? `${text} ${this.questionText()}` : text);
    }
    change(part) {
      Object.assign(this.set, part); this.save();
      const text = part.level ? `Tamam. Seviye ${part.level}.` : `Tamam. Konu ${part.topic === 'mix' ? 'karışık' : OPS[part.topic].name}.`;   // yalnızca değişeni söyle
      if (this.screen === 'solve') return this.ask(text);
      this.aside(text);
    }
    resume() {
      this.screen = this.before || 'menu';
      if (this.asking) return this.say(`Kaldığımız yerden devam! ${this.questionText()}`);
      if (this.q) return this.next('Kaldığımız yerden devam!');
      this.menu('Yeniden hoş geldin!');
    }
    finish() {
      if (this.asking && this.tries) this.record(false, false);
      this.screen = 'done'; this.q = null;
      const { n, ok } = this.session;
      this.say(n ? `${n} soru çözdün, ${ok} tanesini doğru yaptın. Bugün çok güzel çalıştın! Görüşmek üzere!` : 'Görüşmek üzere! Yine bekleriz.');
    }

    // --- Ekranda ne var? Her düğme, sesli komutla aynı sözü gönderir. ---
    view() {
      const b = (label, color, say, on) => ({ label, color: color || 'plain', say: say || label, on });
      const qButtons = this.phase === 'after'
        ? [b(this.screen === 'learn' ? 'Bir örnek daha' : 'Sonraki soru', 'yellow')]
        : [b('Tekrar et'), b('İpucu ver'), b('Sonraki soru', 'yellow')];
      const home = b('Ana menüye dön', 'purple');
      const s = this.set;
      switch (this.screen) {
        case 'welcome': return { title: 'Matematiğin Sesi', sub: 'Hazırlayan: Bilgehan BALCI', buttons: [b(TOUCH, 'yellow', 'başla'), b('Ekran okuyucuyla başla', 'blue')] };
        case 'menu': return { title: 'Ana menü', buttons: [b('Soru çöz', 'blue'), b('Konu öğren', 'green'), b('Yarışma', 'yellow'), b('Yardım', 'purple')] };
        case 'learn': return { title: this.way === null ? 'Konu öğren' : 'Zihinden matematik', sub: this.way === null ? OPS[this.op].name : MENTAL[this.way].name, q: this.q.show, buttons: [...qButtons, home] };
        case 'solve': return { title: 'Soru çöz', sub: `Soru ${this.count}`, q: this.q.show, story: this.q.story, buttons: [...qButtons, home] };
        case 'racePick': return { title: 'Yarışma', buttons: [b('Bilgisayarla', 'blue'), b('Arkadaşımla', 'green'), home] };
        case 'race': {
          const r = this.race, pc = r.rival === 'computer';
          return { title: 'Yarışma', score: [`${pc ? 'Sen' : 'Birinci oyuncu'}: ${r.me} puan`, `${pc ? 'Rakibin' : 'İkinci oyuncu'}: ${r.other} puan`],
            sub: `Soru ${r.round} / ${RACE_LENGTH}` + (pc ? '' : ` – ${r.turn ? 'ikinci' : 'birinci'} oyuncu`), q: this.q.show,
            buttons: [b('Tekrar et'), b('Sonraki soru', 'yellow'), home] };
        }
        case 'raceEnd': return { title: 'Yarışma bitti', score: [this.scoreText()], buttons: [b('Yeniden yarış', 'yellow', 'evet'), home] };
        case 'stats': return { title: 'Başarılarım', buttons: [b('Tekrar et'), home] };
        case 'settings': return { title: 'Ayarlar', buttons: [
          ...LEVELS.map(l => b(l[0].toLocaleUpperCase('tr') + l.slice(1), 'green', l, s.level === l)),
          ...[['+', 'Toplama'], ['-', 'Çıkarma'], ['*', 'Çarpma'], ['/', 'Bölme'], ['mix', 'Karışık']].map(([t, l]) => b(l, 'blue', l, s.topic === t)),
          b('Daha yavaş'), b('Daha hızlı'), b('Sesi değiştir'),
          b('Kalın ses', 'plain', s.deep ? 'normal ses' : 'kalın ses', s.deep),
          b('Süreli yarışma', 'yellow', s.timed ? 'süresiz' : 'süreli', s.timed),
          b('Ekran okuyucu modu', 'yellow', 'ekran okuyucu', s.reader), home] };
        case 'break': return { title: 'Mola', buttons: [b('Devam et', 'yellow'), b('Bitir')] };
        case 'done': return { title: 'Görüşmek üzere', buttons: [b('Yeniden başla', 'yellow')] };
      }
    }
  }

  const api = { App, pieces, norm, parseNumber, parseCommand, makeQuestion, hintFor, lessonFor, mentalLesson, MENTAL, WELCOME, TOUCH, INTRO, OPS, LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MS = api;
})(typeof self !== 'undefined' ? self : this);
