const { MAX_TEXT } = require("../core/work-log-schema.js");
const { readWorkLogProperty } = require("./work-log-xmp.js");
const MAX_SOURCE = 128 * 1024 * 1024;

function readPsdXmp(buffer) {
  const view = new DataView(buffer);
  const size = view.byteLength;
  if (size < 34 || view.getUint32(0) !== 0x38425053 || view.getUint16(4) !== 1) {
    throw new Error("Escolha um arquivo PSD válido.");
  }
  const section = 30 + view.getUint32(26);
  if (section + 4 > size) throw new Error("O PSD está incompleto.");
  const end = section + 4 + view.getUint32(section);
  if (end > size) throw new Error("A seção de metadados do PSD é inválida.");
  let packet = null;
  let blocks = 0;
  for (let offset = section + 4; offset < end;) {
    if (end - offset < 12 || ++blocks > 8192) throw new Error("A seção de metadados do PSD é inválida.");
    const id = view.getUint16(offset + 4);
    if (view.getUint32(offset) !== 0x3842494d) throw new Error("O PSD contém um bloco de metadados desconhecido.");
    const nameBytes = 1 + view.getUint8(offset + 6);
    const lengthOffset = offset + 6 + nameBytes + (nameBytes % 2);
    if (lengthOffset + 4 > end) throw new Error("O PSD está incompleto.");
    const length = view.getUint32(lengthOffset);
    const start = lengthOffset + 4;
    offset = start + length + (length % 2);
    if (offset > end) throw new Error("O PSD está incompleto.");
    if (id !== 1060) continue;
    if (packet !== null || length > MAX_TEXT * 8) throw new Error("O pacote XMP do PSD é inválido.");
    packet = new Blob([new Uint8Array(buffer, start, length)]);
  }
  return packet;
}

async function readPsdWorkLog(file, { storage, xmp }, synthetic = false) {
  const { size } = await file.getMetadata();
  if (!Number.isSafeInteger(size) || size < 34 || size > MAX_SOURCE) {
    throw new Error("Escolha um arquivo PSD válido de até 128 MiB.");
  }
  const buffer = await file.read({ format: storage.formats.binary });
  if (buffer.byteLength !== size) throw new Error("O PSD mudou durante a leitura. Selecione o arquivo novamente.");
  const packet = readPsdXmp(buffer);
  const text = packet && readWorkLogProperty(xmp, await packet.text(), synthetic);
  if (!text) throw new Error("O PSD escolhido não contém um registro do PS Time Tracker.");
  return text;
}

module.exports = { readPsdWorkLog };
