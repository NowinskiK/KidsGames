// Wspólny moduł gier: logowanie przez Google (Supabase) i zapis postępów.
// Bez konfiguracji albo bez zalogowania działa w trybie gościa (localStorage w tej przeglądarce).
// Użycie w grze:  Gry.mountBar(elementNaglowka);  Gry.saveRound({...});  await Gry.weakItems("fiszki")
(() => {
  const cfg = window.GRY_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const sb = configured
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      })
    : null;

  const GUEST_KEY = "gry-guest-v1";
  const listeners = new Set();
  let user = null, profile = null, lang = "pl";

  const TXT = {
    pl: { login: "Zaloguj przez Google", logout: "Wyloguj", pts: "pkt", guest: "Gość", local: "Wyniki zapisują się tylko w tej przeglądarce", saved: "Zapisano", saveErr: "Nie udało się zapisać wyniku" },
    en: { login: "Sign in with Google", logout: "Sign out", pts: "pts", guest: "Guest", local: "Scores are saved in this browser only", saved: "Saved", saveErr: "Could not save the score" }
  };
  const t = k => TXT[lang][k];

  // ---------- tryb gościa ----------
  const guestLoad = () => { try { return JSON.parse(localStorage.getItem(GUEST_KEY)) || { rounds: [], answers: [] }; } catch (e) { return { rounds: [], answers: [] }; } };
  const guestSave = d => {
    d.answers = d.answers.slice(-3000); d.rounds = d.rounds.slice(-500);
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(d)); } catch (e) {}
  };

  // ---------- logowanie ----------
  function setUser(u) {
    user = u ? {
      id: u.id,
      email: u.email,
      name: (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name) || u.email || "").split(" ")[0],
      avatar: u.user_metadata && u.user_metadata.avatar_url
    } : null;
    profile = null;
    if (user) {
      sb.from("profiles").select("display_name").eq("id", user.id).maybeSingle()
        .then(({ data }) => { if (data) { profile = data; user.name = data.display_name || user.name; emit(); } });
    }
    emit();
  }
  function emit() { listeners.forEach(fn => { try { fn(user); } catch (e) { console.error(e); } }); }

  const ready = (async () => {
    if (!sb) return null;
    try {
      const { data } = await sb.auth.getSession();
      setUser(data.session ? data.session.user : null);
      sb.auth.onAuthStateChange((_ev, session) => {
        const u = session ? session.user : null;
        if ((u && u.id) !== (user && user.id)) setUser(u);
      });
      // usuń ?code=... z adresu po powrocie z logowania
      const url = new URL(location.href);
      if (url.searchParams.has("code")) { url.searchParams.delete("code"); history.replaceState(null, "", url.pathname + url.search + url.hash); }
    } catch (e) { console.error("Supabase:", e); }
    return user;
  })();

  async function signIn() {
    if (!sb) return;
    const back = location.origin + location.pathname;
    await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back, queryParams: { prompt: "select_account" } } });
  }
  async function signOut() { if (sb) await sb.auth.signOut(); setUser(null); }

  // ---------- zapis i odczyt ----------
  // round = { game:"fiszki"|"mapa", mode:"words", total, correct, points, answers:[{item, correct, typed}] }
  async function saveRound(round) {
    const r = {
      game: round.game, mode: String(round.mode || "").slice(0, 60),
      total: round.total | 0, correct: round.correct | 0, points: Math.max(0, Math.round(round.points || 0))
    };
    const ans = (round.answers || []).map(a => ({ item: String(a.item).slice(0, 100), correct: !!a.correct, typed: a.typed == null ? null : String(a.typed).slice(0, 100) }));
    await ready;
    if (!user) {
      const d = guestLoad(), now = new Date().toISOString();
      d.rounds.push({ ...r, created_at: now });
      ans.forEach(a => d.answers.push({ ...a, game: r.game, created_at: now }));
      guestSave(d); emit();
      return { ok: true, local: true };
    }
    try {
      const { data, error } = await sb.from("rounds").insert(r).select("id").single();
      if (error) throw error;
      if (ans.length) {
        const { error: e2 } = await sb.from("answers").insert(ans.map(a => ({ ...a, game: r.game, round_id: data.id })));
        if (e2) throw e2;
      }
      emit();
      return { ok: true };
    } catch (e) {
      console.error("Zapis wyniku:", e);
      // nie trać wyniku: odłóż lokalnie
      const d = guestLoad(), now = new Date().toISOString();
      d.rounds.push({ ...r, created_at: now, pending: true }); guestSave(d);
      return { ok: false, error: e };
    }
  }

  // { fiszki:{rounds, points, correct, answered}, mapa:{...}, all:{...} }
  async function totals() {
    await ready;
    const out = { fiszki: z(), mapa: z(), all: z() };
    function z() { return { rounds: 0, points: 0, correct: 0, answered: 0 }; }
    let rows;
    if (user) {
      const { data, error } = await sb.from("my_totals").select("game,rounds,points,correct,answered");
      if (error) { console.error(error); return out; }
      rows = data || [];
    } else {
      const m = {};
      guestLoad().rounds.forEach(r => { const g = m[r.game] = m[r.game] || { game: r.game, rounds: 0, points: 0, correct: 0, answered: 0 }; g.rounds++; g.points += r.points; g.correct += r.correct; g.answered += r.total; });
      rows = Object.values(m);
    }
    rows.forEach(r => { if (out[r.game]) { out[r.game] = { rounds: r.rounds, points: r.points, correct: r.correct, answered: r.answered }; } ["rounds", "points", "correct", "answered"].forEach(k => out.all[k] += r[k]); });
    return out;
  }

  async function recentRounds(limit = 10) {
    await ready;
    if (user) {
      const { data, error } = await sb.from("rounds").select("game,mode,total,correct,points,created_at").order("created_at", { ascending: false }).limit(limit);
      if (error) { console.error(error); return []; }
      return data || [];
    }
    return guestLoad().rounds.slice(-limit).reverse();
  }

  // Elementy, z którymi gracz ma kłopot: [{item, seen, wrong}] od najtrudniejszych.
  async function weakItems(game, limit = 20) {
    await ready;
    let rows;
    if (user) {
      const { data, error } = await sb.from("my_item_stats").select("item,seen,wrong").eq("game", game).gt("wrong", 0).order("wrong", { ascending: false }).limit(200);
      if (error) { console.error(error); return []; }
      rows = data || [];
    } else {
      const m = {};
      guestLoad().answers.filter(a => a.game === game).forEach(a => { const s = m[a.item] = m[a.item] || { item: a.item, seen: 0, wrong: 0 }; s.seen++; if (!a.correct) s.wrong++; });
      rows = Object.values(m).filter(s => s.wrong > 0);
    }
    return rows.sort((a, b) => (b.wrong / b.seen) - (a.wrong / a.seen) || b.wrong - a.wrong).slice(0, limit);
  }

  // ---------- pasek gracza ----------
  const css = `
.gbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font:800 15px Nunito,system-ui,sans-serif;color:#fff}
.gbar .gpts{background:rgba(255,255,255,.16);padding:6px 12px;border-radius:999px;white-space:nowrap}
.gbar .gname{display:flex;align-items:center;gap:6px;white-space:nowrap}
.gbar img{width:28px;height:28px;border-radius:50%}
.gbar button{height:36px;padding:0 14px;border-radius:999px;border:2px solid rgba(255,255,255,.35);background:transparent;color:#fff;font:800 14px Nunito,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.gbar button.glogin{background:#fff;color:#1f1f1f;border-color:#fff;display:flex;align-items:center;gap:8px}
.gbar button:focus-visible{outline:3px solid #ffd23f;outline-offset:2px}
.gbar .gnote{font-weight:700;font-size:13px;opacity:.8}
.gtoast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#12204a;color:#fff;font:800 15px Nunito,system-ui,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:50}`;
  const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function mountBar(el, opts = {}) {
    if (!el) return;
    if (!document.getElementById("gbar-css")) { const s = document.createElement("style"); s.id = "gbar-css"; s.textContent = css; document.head.appendChild(s); }
    if (opts.lang) lang = opts.lang;
    el.classList.add("gbar");
    const paint = async () => {
      const tot = await totals();
      const pts = `<span class="gpts">${tot.all.points.toLocaleString(lang === "pl" ? "pl-PL" : "en-GB")} ${t("pts")}</span>`;
      if (user) {
        el.innerHTML = `<span class="gname">${user.avatar ? `<img src="${esc(user.avatar)}" alt="" referrerpolicy="no-referrer">` : ""}${esc(user.name)}</span>${pts}<button type="button" data-a="out">${t("logout")}</button>`;
      } else if (configured) {
        el.innerHTML = `${pts}<button type="button" class="glogin" data-a="in">${G}${t("login")}</button>`;
      } else {
        el.innerHTML = `<span class="gname">${t("guest")}</span>${pts}`;
        el.title = t("local");
      }
    };
    el.addEventListener("click", e => {
      const a = e.target.closest("button") && e.target.closest("button").dataset.a;
      if (a === "in") signIn(); else if (a === "out") signOut();
    });
    listeners.add(paint);
    el._gpaint = paint;
    ready.then(paint);
  }

  function toast(msg) {
    const d = document.createElement("div"); d.className = "gtoast"; d.textContent = msg; d.setAttribute("role", "status");
    document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
  }

  window.Gry = {
    configured, ready, signIn, signOut, saveRound, totals, recentRounds, weakItems, mountBar, toast,
    get user() { return user; },
    setLang(l) { if (TXT[l]) { lang = l; emit(); } },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    t
  };
})();
