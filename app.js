// Matematiğin Sesi – ekran, hoparlör ve mikrofon. Bilgehan BALCI
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'matematigin-sesi';
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const QUIET = ['welcome', 'break', 'done'];           // bu ekranlarda mikrofon kendiliğinden açılmaz
  const TIME_LIMIT = 30000;

  // ---------- Google sesi ve karşılama kaydı ----------
  // Cümleler gerektiğinde Google Cloud Text-to-Speech'ten istenir ve cihazda saklanır; aynı cümle ikinci kez istenmez.
  const GOOGLE = 'Google', GOOGLE_VOICE = 'tr-TR-Wavenet-B', STORE = 'google-ses-1', STORE_LIMIT = 800;
  let googleOffUntil = self.GOOGLE_TTS_KEY ? 0 : Infinity;                 // hata olursa bir süre cihaz sesi kullanılır
  const googleReady = () => Date.now() > googleOffUntil;
  const player = new Audio();                           // tek oynatıcı: iPhone izni ilk dokunuşta buna verir
  player.preload = 'auto';
  let greeting = null, playerUrl = null;
  fetch('giris-sesi.m4a').then(r => (r.ok ? r.arrayBuffer() : Promise.reject())).then(d => {
    greeting = new Blob([d], { type: 'audio/mp4' });
  }).catch(() => {});

  const store = window.caches ? caches.open(STORE).catch(() => null) : Promise.resolve(null);
  store.then(async c => {                               // eski kayıtları at ki telefonda yer kaplamasın
    const keys = c ? await c.keys() : [];
    for (const k of keys.slice(0, Math.max(0, keys.length - STORE_LIMIT))) await c.delete(k);
  }).catch(() => {});
  const pending = new Map();
  function googleClip(text) {                           // cümlenin sesini verir: önce cihazdan, yoksa Google'dan
    const pitch = app.set.deep ? -5 : 0, id = `ses/${GOOGLE_VOICE}/${pitch}/${encodeURIComponent(text)}`;
    if (!pending.has(id)) pending.set(id, fetchClip(id, text, pitch).finally(() => pending.delete(id)));
    return pending.get(id);
  }
  async function fetchClip(id, text, pitch) {
    const c = await store, old = c && await c.match(id).catch(() => null);
    if (old) return old.blob();
    if (!googleReady()) throw new Error('google kapalı');
    const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 7000);
    try {
      const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
        method: 'POST', signal: stop.signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': self.GOOGLE_TTS_KEY },
        body: JSON.stringify({ input: { text }, voice: { languageCode: 'tr-TR', name: GOOGLE_VOICE }, audioConfig: { audioEncoding: 'MP3', speakingRate: 1, pitch } })
      });
      if (!r.ok) throw new Error('google ' + r.status);
      const raw = atob((await r.json()).audioContent);
      const blob = new Blob([Uint8Array.from(raw, x => x.charCodeAt(0))], { type: 'audio/mpeg' });
      if (c) c.put(id, new Response(blob)).catch(() => {});
      return blob;
    } catch (e) {
      googleOffUntil = Date.now() + (/google 4/.test(e.message) ? 600000 : 30000);   // kota/izin hatası: 10 dk, bağlantı: 30 sn
      throw e;
    } finally { clearTimeout(limit); }
  }

  let state = 'idle';                                   // idle | speaking | listening
  let turn = 0;                                         // eski ses olaylarını yok saymak için
  let rec = null, silent = 0, micBlocked = false, timer = 0, watchdog = 0, audio = null, shownScreen = null, current = null;

  // ---------- Hoparlör ----------
  // Google sesi çalışmazsa kullanılacak cihaz sesleri; en doğal olan başa gelir.
  const quality = v => (/ahmet/i.test(v.name) ? 4 : /natural|neural/i.test(v.name) ? 3 : /premium|enhanced|gelişmiş|geliştirilmiş|siri/i.test(v.name + v.voiceURI) ? 2 : /google|online/i.test(v.name) ? 1 : 0);
  const voices = () => (synth ? synth.getVoices() : []).filter(v => /^tr/i.test(v.lang)).sort((a, b) => quality(b) - quality(a));
  if (synth) synth.getVoices();                         // Chrome sesleri geç yükler

  const pieces = MS.pieces;                             // uzun metin bazı tarayıcılarda yarıda kesilir
  function stopAll() {
    turn++;
    clearTimeout(timer); clearTimeout(watchdog);
    if (synth) synth.cancel();
    player.onended = player.onerror = null; player.pause();
    if (rec) { const r = rec; rec = null; r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch (e) { /* zaten kapalı */ } }
    setState('idle');
  }
  function say(text, then, deviceOnly) {
    const busy = synth && (synth.speaking || synth.pending);
    stopAll();
    const mine = turn;
    $('spoken').textContent = text;
    const done = () => { if (mine === turn) { clearTimeout(watchdog); setState('idle'); (then || afterSpeech)(); } };
    if (app.set.reader || !synth) {                     // yazıyı ekran okuyucu okusun
      $('live').textContent = '';
      setTimeout(() => { if (mine === turn) $('live').textContent = text.replace(/(\d)\.(?=\s|$)/g, '$1;'); }, 80);
      watchdog = setTimeout(done, 1500 + text.length * 75);
      return;
    }
    setState('speaking');
    const list = pieces(text), tr = voices();
    let voice = tr.find(v => v.name === app.set.voice);
    if (text === MS.WELCOME && greeting && !deviceOnly) { unlock(); return play(greeting, mine, done, () => say(text, then, true)); }
    if (!voice && !deviceOnly) {                        // başka ses seçilmediyse Google sesi
      unlock();
      const clips = list.map(p => googleClip(p));
      clips.forEach(c => c.catch(() => {}));
      const next = n => {
        if (mine !== turn) return;
        if (n >= list.length) return done();
        const device = () => { if (mine === turn) speakOnDevice(n); };                // Google olmadı: kaldığı yerden cihaz sesi
        clips[n].then(b => { if (mine === turn) play(b, mine, () => next(n + 1), device); }, device);
      };
      return next(0);
    }
    speakOnDevice(0);
    function speakOnDevice(i) {
    voice = voice || tr[0];
    const step = () => {
      if (mine !== turn) return;
      if (i >= list.length) return done();
      const part = list[i++];
      let ended = false;
      const go = () => { if (!ended) { ended = true; clearTimeout(watchdog); step(); } };
      const u = current = new SpeechSynthesisUtterance(part);
      u.lang = 'tr-TR'; if (voice) u.voice = voice;
      u.rate = app.set.rate; u.pitch = app.set.deep ? 0.7 : 1;
      u.onend = go;
      u.onerror = e => {
        if (mine !== turn) return;
        if (e.error === 'not-allowed') return needTouch();
        const local = voice && voice.localService === false && tr.find(v => v.localService);
        if (local && !ended) { voice = local; i--; }     // internet sesi çalışmadı: aynı cümleyi cihazın sesiyle oku
        go();
      };
      watchdog = setTimeout(go, 4000 + part.length * 200 / app.set.rate);   // ses motoru takılırsa devam et
      synth.speak(u);
    };
    // iPhone ilk sesi yalnızca dokunuşun içinde başlatır; bekleme sadece önceki ses kesildiyse gerekir.
    if (busy) setTimeout(step, 60); else step();
    }
  }
  // iPhone okuma sesine ve oynatıcıya ancak dokunuş içinde izin verir; ikisini de ilk fırsatta sessizce aç.
  let unlocked = false;
  const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQgAAAAAAAAAAAAAAA==';
  function unlock() {
    if (unlocked || !(navigator.userActivation ? navigator.userActivation.isActive : app.screen !== 'welcome')) return;
    unlocked = true;
    const u = current = new SpeechSynthesisUtterance(' ');
    u.volume = 0; synth.speak(u);
    player.src = SILENCE;
    player.play().catch(() => {});
  }
  function play(blob, mine, done, fallback) {
    const speed = app.set.rate / 0.9;                   // "daha yavaş" ve "daha hızlı"
    const failed = e => { if (mine === turn && !(e && e.name === 'AbortError')) { if (e && e.name === 'NotAllowedError') needTouch(); else fallback(); } };
    if (playerUrl) URL.revokeObjectURL(playerUrl);
    player.src = playerUrl = URL.createObjectURL(blob);
    player.defaultPlaybackRate = player.playbackRate = speed;
    player.onended = done;
    player.onerror = failed;
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { player.pause(); failed(); }, 10000);                // ses hiç başlamazsa cihaz sesine geç
    player.onloadedmetadata = () => {
      if (mine !== turn) return;
      const length = Number.isFinite(player.duration) ? player.duration : 30;         // bazı telefonlar süreyi bilmez; konuşmayı kesme
      clearTimeout(watchdog); watchdog = setTimeout(done, length / speed * 1000 + 4000);
    };
    player.play().catch(failed);
  }
  // "Başla" sesle söylendi ama tarayıcı dokunulmadan ses çıkarmaya izin vermedi.
  function needTouch() {
    stopAll();
    app.screen = 'welcome'; app.q = null; render(); setState('idle');
    $('spoken').textContent = $('live').textContent = `${MS.INTRO} ${MS.TOUCH}`;   // ses çıkmıyorsa dinleme de: yalnızca dokunuş ses iznini açar
  }
  // Mikrofona daha önce izin verildiyse "başla" demek de yeter.
  function listenForStart() {
    if (!Recognition || !navigator.permissions || app.set.reader) return;
    const mine = turn;
    navigator.permissions.query({ name: 'microphone' })
      .then(p => { if (p.state === 'granted' && mine === turn && app.screen === 'welcome' && !document.hidden) listen(); }).catch(() => {});
  }
  function afterSpeech() {
    if (app.screen === 'race' && app.set.timed) timer = setTimeout(() => app.timeUp(), TIME_LIMIT);
    if (!app.set.reader && !QUIET.includes(app.screen)) listen();
  }

  function tone(freqs, length) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      freqs.forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * length;
        o.frequency.value = f; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
        o.connect(g).connect(audio.destination); o.start(t); o.stop(t + length);
      });
    } catch (e) { /* ses efekti şart değil */ }
  }

  // ---------- Mikrofon ----------
  function listen() {
    if (!Recognition || micBlocked) return;
    const mine = turn;
    const r = rec = new Recognition();
    r.lang = 'tr-TR'; r.interimResults = false; r.maxAlternatives = 3;
    let heard = null, error = null;
    r.onstart = () => { if (mine === turn) { setState('listening'); if (!silent) tone([880], 0.12); } };
    r.onresult = e => { heard = Array.from(e.results[0], a => a.transcript); };
    r.onerror = e => { error = e.error; };
    r.onend = () => {
      if (mine !== turn) return;
      rec = null; setState('idle');
      if (app.screen === 'welcome') {                   // açılışta yalnızca "başla" sözünü bekle
        if (heard && heard.some(t => ['start', 'yes', 'resume'].includes(MS.parseCommand(t)))) { silent = 0; return input('başla'); }
        if ((!error || error === 'no-speech') && ++silent < 10) listen();
        return;
      }
      if (heard) { silent = 0; return input(heard.find(t => MS.parseCommand(t) || MS.parseNumber(t) !== null) || heard[0]); }
      if (error === 'not-allowed' || error === 'service-not-allowed') {
        micBlocked = true;
        return notice('Mikrofonu kullanamıyorum. Tarayıcı ayarlarından mikrofona izin ver. Şimdilik düğmelere dokunabilir veya cevabını yazabilirsin.');
      }
      if (error === 'audio-capture') { micBlocked = true; return notice('Mikrofon bulamadım. Düğmelere dokunabilir veya cevabını yazabilirsin.'); }
      if (error === 'network' || error === 'language-not-supported') { micBlocked = true; return notice('Ses tanıma şu an çalışmıyor. İnternetini kontrol et. Düğmelere dokunabilir veya cevabını yazabilirsin.'); }
      if (++silent < 3) return listen();
      silent = 0;
      notice('Seni duyamadım. Konuşmak için ekranın en altındaki büyük düğmeye dokun.');
    };
    try { r.start(); } catch (e) { rec = null; setState('idle'); }
  }
  function notice(text) {                               // bilgi verir; süre sayacını korur, mikrofonu açmaz
    say(text, () => { if (app.screen === 'race' && app.set.timed) timer = setTimeout(() => app.timeUp(), TIME_LIMIT); });
  }

  function input(text) {
    $('heard').textContent = `Senden gelen: ${text}`;
    app.handle(text);
  }

  // ---------- Ekran ----------
  function setState(s) {
    state = s;
    $('mic').classList.toggle('listening', s === 'listening');
    const label = app && app.screen === 'welcome' ? (s === 'listening' ? '“Başla” de veya dokun' : 'Başlamak için dokun')
      : app && app.screen === 'break' ? 'Devam etmek için dokun'
      : app && app.screen === 'done' ? 'Yeniden başlamak için dokun'
      : s === 'listening' ? 'Seni dinliyorum'
      : s === 'speaking' ? 'Sözümü kesmek için dokun'
      : !Recognition ? 'Ses tanıma bu tarayıcıda yok' : 'Konuşmak için dokun';
    if ($('micText').textContent !== label) $('micText').textContent = label;
  }
  function render() {
    const v = app.view(), box = $('buttons');
    $('title').textContent = v.title;
    document.title = v.title === 'Matematiğin Sesi' ? v.title : `${v.title} – Matematiğin Sesi`;
    $('sub').textContent = v.sub || '';
    $('question').textContent = v.q || '';
    $('question').classList.toggle('story', !!v.story);
    $('score').replaceChildren(...(v.score || []).map(t => Object.assign(document.createElement('span'), { textContent: t })));
    $('form').hidden = QUIET.includes(app.screen);
    $('typed').inputMode = app.asking ? 'numeric' : 'text';
    document.body.classList.toggle('welcome', app.screen === 'welcome');
    box.classList.toggle('single', v.buttons.length < 7);
    // Düğmeleri yerinde güncelle ki ekran okuyucunun odağı kaybolmasın.
    while (box.children.length > v.buttons.length) box.lastChild.remove();
    v.buttons.forEach((b, i) => {
      let el = box.children[i];
      if (!el) { el = document.createElement('button'); el.type = 'button'; box.append(el); }
      if (el.textContent !== b.label) el.textContent = b.label;
      el.dataset.color = b.color; el.dataset.say = b.say;
      if (b.on === undefined) el.removeAttribute('aria-pressed'); else el.setAttribute('aria-pressed', String(!!b.on));
    });
    if (shownScreen !== null && shownScreen !== app.screen) { $('heard').textContent = ''; $('title').focus({ preventScroll: true }); window.scrollTo(0, 0); }
    shownScreen = app.screen;
  }

  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  let app = null;
  app = new MS.App({
    load,
    save: d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* gizli pencere */ } },
    random: Math.random,
    today: () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); },
    say, changed: render,
    sound: k => (k === 'good' ? tone([660, 880], 0.13) : tone([260], 0.25)),
    nextVoice: () => {
      const list = [...(self.GOOGLE_TTS_KEY ? [GOOGLE] : []), ...new Set(voices().map(v => v.name))];
      if (list.length < 2) return null;
      const now = Math.max(0, list.indexOf(app.set.voice));
      app.set.voice = list[(now + 1) % list.length]; app.save();
      return app.set.voice;
    }
  });

  function micPressed() {
    silent = 0;
    if (QUIET.includes(app.screen)) return app.handle('devam');
    if (state === 'listening') return stopAll();
    stopAll();
    if (!Recognition) return notice('Bu tarayıcı konuşmanı anlayamıyor. Düğmelere dokunabilir veya cevabını yazabilirsin. Android telefonda Chrome, iPhone’da Safari dene.');
    micBlocked = false;                                 // izin sonradan verilmiş olabilir
    listen();
  }
  $('mic').addEventListener('click', micPressed);
  $('buttons').addEventListener('click', e => {
    const el = e.target.closest('button');
    if (el) { silent = 0; $('heard').textContent = ''; app.handle(el.dataset.say); }
  });
  $('form').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('typed').value.trim();
    if (text) { $('typed').value = ''; silent = 0; input(text); }
  });
  document.addEventListener('click', e => {             // ilk ekranda her yer "Başla" düğmesidir
    if (app.screen === 'welcome' && !e.target.closest('button')) app.handle('başla');
  });
  document.addEventListener('keydown', e => {           // klavyede boşluk tuşu = mikrofon
    if (e.code === 'Space' && !e.repeat && !e.target.closest('button, input')) { e.preventDefault(); micPressed(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.screen !== 'welcome') stopAll(); });
  window.addEventListener('pagehide', stopAll);

  render(); setState('idle');
  // Çağrıyı seslendirmeyi dene; tarayıcı izin vermezse yazı ekranda kalır ve ekran okuyucuya iletilir.
  say(`${MS.INTRO} ${MS.TOUCH}`, listenForStart);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
