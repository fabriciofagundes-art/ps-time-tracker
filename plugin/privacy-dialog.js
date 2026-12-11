let currentDialog;

async function requestPrivacyChoice({ closed = false, name = "", offerErase = true, offerClose = true } = {}) {
  if (currentDialog) return "cancel";
  const dialog = document.getElementById("privacy-dialog");
  const message = dialog.querySelector("#privacy-message");
  const details = dialog.querySelector("#privacy-details");
  const buttons = [
    ["privacy-erase", "erase", !closed && offerErase],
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
      ? "Apagar remove tempos, artistas, etapas, valores e demais dados do tracker. Depois, salve o PSD para gravar a limpeza."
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
      resize: "none", size: { width: 460, height: 240 } });
  } finally {
    currentDialog = undefined;
    for (const remove of cleanup) remove();
  }
}

function cancelPrivacyChoice() {
  currentDialog?.close("cancel");
}

module.exports = { requestPrivacyChoice, cancelPrivacyChoice };
