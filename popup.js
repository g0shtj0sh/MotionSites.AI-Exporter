const exportBtn = document.getElementById("exportBtn");
const statusEl = document.getElementById("status");

function setStatus(text, cls) {
  statusEl.textContent = text;
  statusEl.className = cls || "";
}

function connectionHint() {
  setStatus(
    "Rechargez la page motionsites.ai (F5) puis réessayez — le script de la page doit être chargé.",
    "error"
  );
}

exportBtn.addEventListener("click", async () => {
  setStatus("");
  exportBtn.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      setStatus("Aucun onglet actif.", "error");
      return;
    }
    const url = tab.url || "";
    if (!url.includes("motionsites.ai")) {
      setStatus("Ouvrez d’abord https://motionsites.ai/ dans cet onglet.", "error");
      return;
    }
    setStatus("Extraction des prompts et des backgrounds… (cela peut prendre un moment)");
    const res = await chrome.tabs.sendMessage(tab.id, { type: "EXPORT_ALL" });
    if (!res?.ok) {
      setStatus(res?.error || "Échec de l’export.", "error");
      return;
    }
    let msg = `Fichier : ${res.fileName}\n${res.promptCount} prompt(s), ${res.withText} texte(s) récupéré(s).`;
    if (res.bgError) {
      msg += `\nBackgrounds : erreur — ${res.bgError}`;
    } else {
      msg += `\n${res.bgCount} background(s), ${res.withUrl} URL(s) récupérée(s).`;
    }
    setStatus(msg, "ok");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Could not establish connection")) {
      connectionHint();
    } else {
      setStatus(msg, "error");
    }
  } finally {
    exportBtn.disabled = false;
  }
});
