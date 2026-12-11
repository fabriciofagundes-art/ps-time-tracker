let currentDialog;

async function requestPrivacyChoice({ closed = false, name = "", offerErase = true, offerClose = true, offerCopy = false } = {}) {
  if (currentDialog) return "cancel";
  const dialog = document.getElementById("privacy-dialog");
  const message = dialog.querySelector("#privacy-message");
  const details = dialog.querySelector("#privacy-details");
  const buttons = [
    ["privacy-erase", "erase", !closed && offerErase],
    ["privacy-copy", "copy", !closed && offerCopy],
    ["privacy-keep", "keep", !closed && offerClose],
    ["privacy-reopen", "reopen", closed],
    ["privacy-cancel", "cancel", true]
  ];
  message.textContent = closed
    ? "Um documento que pode conter dados do PS Time Tracker foi fechado."
    : "Privacidade de " + name;
  details.textContent = closed
    ? "Antes de compartilhar o arquivo, reabra o PSD para remover o histórico do tracker."
    : offerErase
      ? "Apague os dados do tracker deste PSD." + (offerCopy ? " Para preservar o histórico, crie uma cópia de entrega." : "")
        + " Salve o documento escolhido para gravar a limpeza."
      : "O documento pode ser fechado com as opções de salvamento do Photoshop.";
  const cleanup = buttons.map(([id, value, visible]) => {
    const button = dialog.querySelector("#" + id);
    button.style.display = visible ? "inline-block" : "none";
    if (!visible) return () => {};
    const choose = () => dialog.close(value);
    button.addEventListener("click", choose);
    return () => button.removeEventListener("click", choose);
  });
  currentDialog = dialog;
  try {
    return await dialog.uxpShowModal({ title: "Privacidade do PS Time Tracker",
      resize: "none", size: { width: 460, height: 270 } });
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
