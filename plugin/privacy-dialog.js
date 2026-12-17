let currentDialog;

async function requestPrivacyChoice({ closed = false, name = "", offerErase = true } = {}) {
  if (currentDialog) return "cancel";
  const dialog = document.getElementById("privacy-dialog");
  const message = dialog.querySelector("#privacy-message");
  const details = dialog.querySelector("#privacy-details");
  const buttons = [
    ["privacy-erase", "erase", !closed && offerErase],
    ["privacy-reopen", "reopen", closed],
    ["privacy-cancel", "cancel", true]
  ];
  message.textContent = closed
    ? "Um documento que pode conter dados do PS Time Tracker foi fechado."
    : "Privacidade de " + name;
  details.textContent = closed
    ? "Antes de compartilhar o arquivo, reabra o PSD para remover o histórico do tracker."
    : offerErase
      ? "Apague os dados do tracker deste PSD e salve o arquivo para gravar a limpeza."
      : "Este documento não contém dados do tracker.";
  let chosen = false;
  const cleanup = buttons.map(([id, value, visible]) => {
    const button = dialog.querySelector("#" + id);
    button.style.display = visible ? "flex" : "none";
    button.setAttribute("tabindex", visible ? "0" : "-1");
    button.setAttribute("aria-hidden", String(!visible));
    if (!visible) return () => {};
    const choose = () => {
      if (chosen || currentDialog !== dialog) return;
      chosen = true;
      dialog.close(value);
    };
    const keydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (event.key === "Enter" && !event.repeat) choose();
    };
    const keyup = event => {
      if (event.key === " ") { event.preventDefault(); choose(); }
    };
    button.addEventListener("click", choose);
    button.addEventListener("keydown", keydown);
    button.addEventListener("keyup", keyup);
    return () => {
      button.removeEventListener("click", choose);
      button.removeEventListener("keydown", keydown);
      button.removeEventListener("keyup", keyup);
    };
  });
  currentDialog = dialog;
  try {
    const choice = await dialog.uxpShowModal({ title: "PS Time Tracker",
      resize: "none", size: { width: 360, height: 280 } });
    // The native title-bar close and Escape are always non-destructive.
    return buttons.some(([, value, visible]) => visible && value === choice) ? choice : "cancel";
  } finally {
    currentDialog = undefined;
    for (const remove of cleanup) remove();
  }
}

function cancelPrivacyChoice() {
  currentDialog?.close("cancel");
}

async function reviewAfterNativeClose({ app, action, core }, review) {
  if (await requestPrivacyChoice({ closed: true }) !== "reopen") return;
  const id = await core.executeAsModal(async () => {
    const existing = new Set(Array.from(app.documents, (doc) => doc.id));
    const [opened] = await action.batchPlay([{ _obj: "open", _options: { dialogOptions: "display" } }], {});
    if (opened?._obj === "error" && opened.result !== -128) {
      throw new Error("O Photoshop não abriu o seletor de arquivos.");
    }
    const selected = Array.from(app.documents).filter((doc) => !existing.has(doc.id));
    if (selected.length > 1) throw new Error("Selecione um PSD por vez para revisar a privacidade.");
    return selected[0]?.id;
  }, { commandName: "Open a PSD for privacy review", interactive: true });
  if (id !== undefined) return review(id);
}

module.exports = { requestPrivacyChoice, cancelPrivacyChoice, reviewAfterNativeClose };
