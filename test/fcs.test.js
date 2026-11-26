import test from "node:test";
import assert from "node:assert/strict";
import { parseFcsFile, parseFcsHeader, parseFcsTextSegment } from "../web/src/modules/fcs.js";

function pad8(n) {
  return String(n).padStart(8, " ");
}

function encodeLatin1(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}

test("fcs: parseFcsHeader reads segment offsets", () => {
  const header = "FCS3.0    " + pad8(58) + pad8(80) + pad8(81) + pad8(88) + pad8(0) + pad8(0);
  assert.equal(header.length, 58);
  const buf = new ArrayBuffer(58);
  new Uint8Array(buf).set(encodeLatin1(header));
  const h = parseFcsHeader(buf);
  assert.equal(h.version, "FCS3.0");
  assert.equal(h.textStart, 58);
  assert.equal(h.textEnd, 80);
  assert.equal(h.dataStart, 81);
  assert.equal(h.dataEnd, 88);
});

test("fcs: parseFcsTextSegment supports escaped delimiter in values", () => {
  const text = "|$TOT|2|$PAR|1|$P1N|FSC||A|";
  const bytes = encodeLatin1(text);
  const buf = new ArrayBuffer(bytes.length);
  new Uint8Array(buf).set(bytes);
  const keywords = parseFcsTextSegment(buf, 0, bytes.length - 1);
  assert.equal(keywords.get("$TOT"), "2");
  assert.equal(keywords.get("$PAR"), "1");
  assert.equal(keywords.get("$P1N"), "FSC|A");
});

test("fcs: parseFcsFile reads preview points from DATA segment", async () => {
  const delim = "|";
  const nEvents = 2;
  const nParams = 2;

  // We'll place TEXT right after header.
  let text = delim;
  text += "$TOT" + delim + String(nEvents) + delim;
  text += "$PAR" + delim + String(nParams) + delim;
  text += "$DATATYPE" + delim + "I" + delim;
  text += "$BYTEORD" + delim + "1,2,3,4" + delim;
  text += "$P1N" + delim + "FSC-A" + delim;
  text += "$P1B" + delim + "16" + delim;
  text += "$P2N" + delim + "SSC-A" + delim;
  text += "$P2B" + delim + "16" + delim;
  // $BEGINDATA/$ENDDATA filled later after we compute offsets.

  const textStart = 58;
  const textBytesBase = encodeLatin1(text);
  const textEndBase = textStart + textBytesBase.length - 1;

  const dataStart = textEndBase + 1 + 64; // give some slack to update text with offsets

  const bytesPerEvent = 4; // 2 params * 2 bytes
  const dataEnd = dataStart + bytesPerEvent * nEvents - 1;

  // Now rebuild TEXT with data offsets.
  text += "$BEGINDATA" + delim + String(dataStart) + delim;
  text += "$ENDDATA" + delim + String(dataEnd) + delim;
  const textBytes = encodeLatin1(text);
  const textEnd = textStart + textBytes.length - 1;

  const headerStr =
    "FCS3.0    " + pad8(textStart) + pad8(textEnd) + pad8(dataStart) + pad8(dataEnd) + pad8(0) + pad8(0);

  const totalLen = dataEnd + 1;
  const file = new Uint8Array(totalLen);
  file.set(encodeLatin1(headerStr), 0);
  file.set(textBytes, textStart);

  // DATA: little endian uint16 pairs
  const dv = new DataView(file.buffer);
  // event 0
  dv.setUint16(dataStart + 0, 1000, true);
  dv.setUint16(dataStart + 2, 2000, true);
  // event 1
  dv.setUint16(dataStart + 4, 1500, true);
  dv.setUint16(dataStart + 6, 2500, true);

  const parsed = await parseFcsFile(file.buffer);
  assert.equal(parsed.nEvents, 2);
  assert.equal(parsed.params.length, 2);
  assert.equal(parsed.preview.n, 2);
  assert.deepEqual(Array.from(parsed.preview.channels[0]), [1000, 1500]);
  assert.deepEqual(Array.from(parsed.preview.channels[1]), [2000, 2500]);
});

test("fcs: parseFcsFile keeps zero-event files as zero events", async () => {
  const delim = "|";
  let text = delim;
  text += "$TOT" + delim + "0" + delim;
  text += "$PAR" + delim + "2" + delim;
  text += "$DATATYPE" + delim + "F" + delim;
  text += "$BYTEORD" + delim + "1,2,3,4" + delim;
  text += "$P1N" + delim + "FSC-A" + delim;
  text += "$P1B" + delim + "32" + delim;
  text += "$P2N" + delim + "SSC-A" + delim;
  text += "$P2B" + delim + "32" + delim;
  text += "$BEGINDATA" + delim + "0" + delim;
  text += "$ENDDATA" + delim + "0" + delim;

  const textStart = 58;
  const textBytes = encodeLatin1(text);
  const textEnd = textStart + textBytes.length - 1;
  const headerStr =
    "FCS3.0    " + pad8(textStart) + pad8(textEnd) + pad8(0) + pad8(0) + pad8(0) + pad8(0);

  // Include extra trailing bytes to ensure parser does not infer fake events.
  const file = new Uint8Array(textEnd + 1 + 256);
  file.set(encodeLatin1(headerStr), 0);
  file.set(textBytes, textStart);

  const parsed = await parseFcsFile(file.buffer);
  assert.equal(parsed.nEvents, 0);
  assert.equal(parsed.preview.n, 0);
  assert.equal(parsed.params.length, 2);
  assert.equal(parsed.preview.channels[0].length, 0);
  assert.equal(parsed.preview.channels[1].length, 0);
});

test("fcs: uses declared big-endian order and rejects truncated DATA", async () => {
  const text = "|$TOT|2|$PAR|1|$DATATYPE|D|$BYTEORD|8,7,6,5,4,3,2,1|$P1N|FL1-A|$P1B|64|";
  const dataStart = 58 + text.length;
  const dataEnd = dataStart + 15;
  const header = "FCS3.1    " + [58, dataStart - 1, dataStart, dataEnd, 0, 0].map(pad8).join("");
  const bytes = new Uint8Array(dataEnd + 1);
  bytes.set(encodeLatin1(header + text));
  const view = new DataView(bytes.buffer);
  view.setFloat64(dataStart, -100.5, false);
  view.setFloat64(dataStart + 8, 4512.125, false);
  const parsed = await parseFcsFile(bytes.buffer);
  assert.deepEqual(Array.from(parsed.preview.channels[0]), [-100.5, 4512.125]);
  await assert.rejects(parseFcsFile(bytes.buffer.slice(0, -1)), /DATA segment/);
});
