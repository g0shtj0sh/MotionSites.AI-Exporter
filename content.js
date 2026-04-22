/**
 * MotionSites — export des prompts (même API que le bouton « Copy »).
 * Les IDs + titres + catégories sont extraits du bundle JS ; le texte vient de
 * POST /functions/v1/get-prompt avec le jeton présent dans localStorage (session Supabase).
 */

const MODULE_SCRIPT_RE = /src="(\/assets\/index-[^"]+\.js)"/;
const SUPABASE_RE =
  /const lG="(https:\/\/[^"]+\.supabase\.co)",cG="([^"]+)"/;
const CARD_RE =
  /id:"([^"]+)",title:"([^"]*)",image:[a-zA-Z0-9_$]+,poster:[a-zA-Z0-9_$]+,category:"([^"]*)"/g;

/** Requêtes HTTP/2 multiplexées : 32 tâches en vol maximise le débit sans saturer la mémoire. */
const EXPORT_CONCURRENCY = 32;

/**
 * Exécite mapper sur chaque élément avec au plus `limit` appels en parallèle ; l’ordre du tableau résultat suit `items`.
 */
async function mapWithConcurrency(items, limit, mapper) {
  if (items.length === 0) return [];
  const results = new Array(items.length);
  let next = 0;

  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await mapper(items[i], i);
    }
  }

  const n = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

function projectRefFromSupabaseUrl(url) {
  try {
    const host = new URL(url).hostname;
    const sub = host.replace(/\.supabase\.co$/i, "");
    return sub || null;
  } catch {
    return null;
  }
}

function readAccessToken(supabaseUrl) {
  const ref = projectRefFromSupabaseUrl(supabaseUrl);
  if (!ref) return null;
  const raw = localStorage.getItem(`sb-${ref}-auth-token`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed?.access_token || null;
  } catch {
    return null;
  }
}

async function fetchMainModuleSrc() {
  const origin = window.location.origin;
  const fromDom = document.querySelector('script[type="module"][src*="/assets/index"]');
  if (fromDom?.src) return fromDom.src;
  const res = await fetch(`${origin}/`, { credentials: "omit" });
  const html = await res.text();
  const m = html.match(MODULE_SCRIPT_RE);
  if (!m) throw new Error("Impossible de trouver le bundle JS (index-*.js) dans la page.");
  return new URL(m[1], origin).href;
}

function parseSupabaseFromBundle(bundleText) {
  const sm = bundleText.match(SUPABASE_RE);
  if (!sm) {
    throw new Error(
      "Impossible de lire l’URL Supabase ou la clé anon dans le bundle (site mis à jour ?)."
    );
  }
  return { supabaseUrl: sm[1], anonKey: sm[2] };
}

function parseBundle(bundleText) {
  const { supabaseUrl, anonKey } = parseSupabaseFromBundle(bundleText);
  const items = [];
  let m;
  CARD_RE.lastIndex = 0;
  while ((m = CARD_RE.exec(bundleText)) !== null) {
    items.push({
      id: m[1],
      title: m[2],
      category: m[3],
    });
  }
  if (items.length === 0) {
    throw new Error("Aucune carte prompt trouvée dans le bundle (format changé ?).");
  }
  return { supabaseUrl, anonKey, items };
}

async function fetchMotionVideos(supabaseUrl, anonKey, accessToken) {
  const base = supabaseUrl.replace(/\/$/, "");
  const url = `${base}/rest/v1/motion_videos?select=id,title,thumbnail_url,is_premium,created_at&order=created_at.desc`;
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken || anonKey}`,
  };
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const snippet = (await res.text()).slice(0, 240);
    throw new Error(`Liste des backgrounds inaccessible (${res.status}). ${snippet}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("Réponse motion_videos inattendue.");
  return rows;
}

async function fetchBackgroundVideoUrl(supabaseUrl, anonKey, accessToken, videoId) {
  const url = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/get-video-url`;
  const headers = {
    "Content-Type": "application/json",
    apikey: anonKey,
    Authorization: `Bearer ${accessToken || anonKey}`,
  };
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ video_id: videoId }),
  });
  const data = await res.json().catch(() => ({}));
  const videoUrl = data?.video_url ?? null;
  const code = data?.code ?? null;
  if (videoUrl) {
    return { ok: true, code: null, url: String(videoUrl) };
  }
  if (!res.ok) {
    return { ok: false, code: code || `http_${res.status}`, url: null };
  }
  return { ok: false, code: code || "empty", url: null };
}

async function fetchPromptText(supabaseUrl, anonKey, accessToken, promptId) {
  const url = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/get-prompt`;
  const headers = {
    "Content-Type": "application/json",
    apikey: anonKey,
    Authorization: `Bearer ${accessToken || anonKey}`,
  };
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ prompt_id: promptId }),
  });
  const data = await res.json().catch(() => ({}));
  const text = data?.prompt_text ?? null;
  const code = data?.code ?? null;
  if (text) {
    return { ok: true, code: null, text: String(text) };
  }
  if (!res.ok) {
    return { ok: false, code: code || `http_${res.status}`, text: null };
  }
  return { ok: false, code: code || "empty", text: null };
}

function buildTxtFile(sections) {
  const parts = [];
  for (const s of sections) {
    parts.push(s.title);
    parts.push(s.category);
    parts.push("");
    parts.push(s.body);
    parts.push("");
    parts.push("—".repeat(72));
    parts.push("");
  }
  return parts.join("\n").trim() + "\n";
}

function downloadTxt(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = filename;
  a.style.display = "none";
  document.documentElement.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(u);
}

async function collectPromptSections(supabaseUrl, anonKey, accessToken, items) {
  const raw = await mapWithConcurrency(items, EXPORT_CONCURRENCY, async (it) => {
    const r = await fetchPromptText(supabaseUrl, anonKey, accessToken, it.id);
    let body;
    if (r.ok && r.text) {
      body = r.text;
    } else if (r.code === "access_denied") {
      body =
        "[Non disponible : accès refusé — connectez-vous avec un compte ayant l’accès illimité (Unlimited), comme pour le bouton Copier.]";
    } else if (r.code === "not_found") {
      body = "[Texte du prompt indisponible côté serveur pour cet ID.]";
    } else {
      body = `[Échec de la récupération : ${r.code || "erreur inconnue"}]`;
    }
    return {
      title: it.title,
      category: it.category,
      body,
      gotText: !!(r.ok && r.text),
    };
  });
  let withText = 0;
  const sections = raw.map((s) => {
    if (s.gotText) withText++;
    const { gotText: _g, ...rest } = s;
    return rest;
  });
  return { sections, withText };
}

async function collectBackgroundLinesFromRows(supabaseUrl, anonKey, accessToken, rows) {
  const raw = await mapWithConcurrency(rows, EXPORT_CONCURRENCY, async (row) => {
    const r = await fetchBackgroundVideoUrl(supabaseUrl, anonKey, accessToken, row.id);
    let line;
    if (r.ok && r.url) {
      line = r.url;
    } else if (r.code === "access_denied" || r.code === "http_403") {
      line =
        "[URL indisponible — compte Unlimited requis, comme pour le bouton « Copy URL » sur le site.]";
    } else {
      line = `[URL non récupérée — ${r.code || "erreur inconnue"}]`;
    }
    return { line, gotUrl: !!(r.ok && r.url) };
  });
  const lines = raw.map((x) => x.line);
  const withUrl = raw.reduce((n, x) => n + (x.gotUrl ? 1 : 0), 0);
  return { rows, lines, withUrl };
}

function buildBackgroundsTxt(rows, lines) {
  const parts = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const premium = row.is_premium ? "premium" : "gratuit";
    parts.push(`${row.title || "(sans titre)"} — ${premium}`);
    parts.push(lines[i]);
    parts.push("");
    parts.push("—".repeat(72));
    parts.push("");
  }
  return parts.join("\n").trim() + "\n";
}

function buildCombinedExportTxt(isoStamp, promptSections, bgRows, bgLines, bgError) {
  const promptsBlock = buildTxtFile(promptSections).trimEnd();
  let backgroundsBlock;
  if (bgError) {
    backgroundsBlock = `[Section backgrounds non incluse : ${bgError}]`;
  } else {
    backgroundsBlock = buildBackgroundsTxt(bgRows, bgLines).trimEnd();
  }
  const parts = [
    "MotionSites — export complet (prompts + backgrounds)",
    `Généré le : ${isoStamp}`,
    "",
    "═".repeat(72),
    "PROMPTS",
    "═".repeat(72),
    "",
    promptsBlock,
    "",
    "═".repeat(72),
    "BACKGROUNDS (URLs vidéo)",
    "═".repeat(72),
    "",
    backgroundsBlock,
    "",
  ];
  return parts.join("\n");
}

async function runExportAll() {
  const moduleSrc = await fetchMainModuleSrc();
  const bundleRes = await fetch(moduleSrc, { credentials: "omit" });
  if (!bundleRes.ok) throw new Error(`Téléchargement du bundle échoué (${bundleRes.status}).`);
  const bundleText = await bundleRes.text();
  const { supabaseUrl, anonKey, items } = parseBundle(bundleText);
  const accessToken = readAccessToken(supabaseUrl);

  const promptsPromise = collectPromptSections(supabaseUrl, anonKey, accessToken, items);
  const videosPromise = fetchMotionVideos(supabaseUrl, anonKey, accessToken).then(
    (rows) => ({ ok: true, rows }),
    (err) => ({
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    })
  );

  const [{ sections, withText }, videosOutcome] = await Promise.all([
    promptsPromise,
    videosPromise,
  ]);

  let bgRows = [];
  let bgLines = [];
  let withUrl = 0;
  let bgError = null;
  try {
    if (!videosOutcome.ok) {
      bgError = videosOutcome.message;
    } else {
      const bg = await collectBackgroundLinesFromRows(
        supabaseUrl,
        anonKey,
        accessToken,
        videosOutcome.rows
      );
      bgRows = bg.rows;
      bgLines = bg.lines;
      withUrl = bg.withUrl;
    }
  } catch (e) {
    bgError = e instanceof Error ? e.message : String(e);
  }

  const isoStamp = new Date().toISOString();
  const txt = buildCombinedExportTxt(isoStamp, sections, bgRows, bgLines, bgError);
  const stamp = isoStamp.slice(0, 19).replace(/[:T]/g, "-");
  const fileName = `motionsites-export-complet-${stamp}.txt`;
  downloadTxt(fileName, txt);
  return {
    fileName,
    promptCount: items.length,
    withText,
    bgCount: bgRows.length,
    withUrl,
    bgError,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "EXPORT_ALL") return false;
  (async () => {
    try {
      const r = await runExportAll();
      sendResponse({ ok: true, ...r });
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      sendResponse({ ok: false, error: err });
    }
  })();
  return true;
});
