const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TEMPLATE_PATH = path.join(__dirname, '..', 'templates', 'sales-order-template.xlsx');

// Standard CRC32 table for ZIP archive creation
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readZipEntries(zipBuf) {
  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Invalid XLSX/ZIP template: EOCD not found');

  const cdCount = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  const entries = [];
  let ptr = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory header');
    }
    const method = zipBuf.readUInt16LE(ptr + 10);
    const crc = zipBuf.readUInt32LE(ptr + 16);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);
    const name = zipBuf.toString('utf8', ptr + 46, ptr + 46 + nameLen);

    const lhNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const rawCompressed = zipBuf.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) {
      data = Buffer.from(rawCompressed);
    } else if (method === 8) {
      data = zlib.inflateRawSync(rawCompressed);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }

    entries.push({ name, data, method, crc, uncompSize });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncomp = entry.data;
    const crc = crc32(uncomp);
    const comp = zlib.deflateRawSync(uncomp);
    const useDeflate = comp.length < uncomp.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? comp : uncomp;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0x5421, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(uncomp.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0x5421, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(uncomp.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }

  const cdSize = cdParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...cdParts, eocd]);
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function setTextCell(rowXml, cellRef, text) {
  const clean = String(text ?? '');
  const cellRe = new RegExp(`<c r="${cellRef}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  return rowXml.replace(cellRe, (_, attrs) => {
    const cleanAttrs = attrs.replace(/\s*t="[^"]*"/g, '');
    if (!clean) return `<c r="${cellRef}"${cleanAttrs}/>`;
    return `<c r="${cellRef}"${cleanAttrs} t="inlineStr"><is><t>${escapeXml(clean)}</t></is></c>`;
  });
}

function setNumCell(rowXml, cellRef, num) {
  const val = Number(num) || 0;
  const cellRe = new RegExp(`<c r="${cellRef}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  return rowXml.replace(cellRe, (_, attrs) => {
    const cleanAttrs = attrs.replace(/\s*t="[^"]*"/g, '');
    return `<c r="${cellRef}"${cleanAttrs}><v>${val}</v></c>`;
  });
}

function setFormulaCell(rowXml, cellRef, formula, cachedNum) {
  const val = Number(cachedNum) || 0;
  const cellRe = new RegExp(`<c r="${cellRef}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  return rowXml.replace(cellRe, (_, attrs) => {
    const cleanAttrs = attrs.replace(/\s*t="[^"]*"/g, '');
    return `<c r="${cellRef}"${cleanAttrs}><f>${escapeXml(formula)}</f><v>${val}</v></c>`;
  });
}

function shiftRowNumber(rowXml, oldRow, newRow) {
  return rowXml
    .replace(new RegExp(`<row r="${oldRow}"`), `<row r="${newRow}"`)
    .replace(new RegExp(`(<c r="[A-Z]+)${oldRow}"`, 'g'), `$1${newRow}"`);
}

function buildItemRowXml(rowNum, item) {
  const qty = Number(item?.qty) || 0;
  const salesPrice = Number(item?.salesPrice) || 0;
  const purchasePrice = Number(item?.purchasePrice) || 0;
  const salesTotal = Math.round(qty * salesPrice * 100) / 100;
  const purchaseTotal = Math.round(qty * purchasePrice * 100) / 100;
  const margins = Math.round((salesTotal - purchaseTotal) * 100) / 100;

  let row = `<row r="${rowNum}" ht="15.75" customHeight="1" spans="1:12">` +
    `<c r="A${rowNum}" s="47"/>` +
    `<c r="B${rowNum}" s="47"/>` +
    `<c r="C${rowNum}" s="47"/>` +
    `<c r="D${rowNum}" s="47"/>` +
    `<c r="E${rowNum}" s="48"/>` +
    `<c r="F${rowNum}" s="49"><f>D${rowNum}*E${rowNum}</f><v>${salesTotal}</v></c>` +
    `<c r="G${rowNum}" s="50"/>` +
    `<c r="H${rowNum}" s="51"><f>D${rowNum}*G${rowNum}</f><v>${purchaseTotal}</v></c>` +
    `<c r="I${rowNum}" s="52"><f>F${rowNum}-H${rowNum}</f><v>${margins}</v></c>` +
    `<c r="J${rowNum}" s="53"/>` +
    `<c r="K${rowNum}" s="54"/>` +
    `<c r="L${rowNum}" s="46"/>` +
    `</row>`;

  if (item) {
    row = setTextCell(row, `A${rowNum}`, item.partNo || '');
    row = setTextCell(row, `C${rowNum}`, item.colours || '');
    if (qty > 0 || item.partNo) {
      row = setNumCell(row, `D${rowNum}`, qty);
      row = setNumCell(row, `E${rowNum}`, salesPrice);
      row = setNumCell(row, `G${rowNum}`, purchasePrice);
    }
    row = setTextCell(row, `J${rowNum}`, item.supplierTerms || '');
  }
  return row;
}

function generateSalesOrderExcelBuffer(order) {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error('Sales order Excel template file not found.');
  }

  const templateBuf = fs.readFileSync(TEMPLATE_PATH);
  const entries = readZipEntries(templateBuf);
  const sheetEntry = entries.find(e => e.name === 'xl/worksheets/sheet1.xml');
  if (!sheetEntry) throw new Error('Worksheet XML not found in template.');

  let xml = sheetEntry.data.toString('utf8');

  const items = Array.isArray(order.items) ? order.items : [];
  const itemSlots = Math.max(18, items.length); // Template natively has rows 11..28 (18 rows)
  const shift = itemSlots - 18;
  const lastItemRow = 10 + itemSlots; // 28 when <= 18 items

  // Extract all original rows into a map
  const rowMap = new Map();
  const rowMatches = [...xml.matchAll(/<row r="(\d+)"[^>]*>[\s\S]*?<\/row>/g)];
  for (const m of rowMatches) {
    rowMap.set(parseInt(m[1], 10), m[0]);
  }

  const soNo = order.salesOrderNo || order.soNumber || '';

  // Populate Header Rows 2..8
  let r2 = rowMap.get(2);
  r2 = setTextCell(r2, 'A2', soNo ? `SALES ORDER-NO- ${soNo}` : 'SALES ORDER-NO-');
  rowMap.set(2, r2);

  let r3 = rowMap.get(3);
  r3 = setTextCell(r3, 'E3', order.orderDate || '');
  rowMap.set(3, r3);

  let r4 = rowMap.get(4);
  r4 = setTextCell(r4, 'B4', order.salesPerson || '');
  r4 = setTextCell(r4, 'E4', order.supplierLpoNo || '');
  rowMap.set(4, r4);

  let r5 = rowMap.get(5);
  r5 = setTextCell(r5, 'B5', soNo);
  r5 = setTextCell(r5, 'E5', order.paymentTermsCustomer || '');
  rowMap.set(5, r5);

  let r6 = rowMap.get(6);
  r6 = setTextCell(r6, 'B6', order.customerName || '');
  r6 = setTextCell(r6, 'E6', order.localExport || 'Local');
  rowMap.set(6, r6);

  let r7 = rowMap.get(7);
  r7 = setTextCell(r7, 'B7', order.currentExposure || '');
  r7 = setTextCell(r7, 'E7', order.tradeLicenseVat || '');
  r7 = setTextCell(r7, 'H7', order.verified || '');
  rowMap.set(7, r7);

  let r8 = rowMap.get(8);
  r8 = setTextCell(r8, 'B8', order.pdcInHand || '');
  r8 = setTextCell(r8, 'E8', order.idPpEid || '');
  rowMap.set(8, r8);

  // Build final rows XML in order
  const newRowsXml = [];
  for (let rn = 1; rn <= 10; rn++) {
    if (rowMap.has(rn)) newRowsXml.push(rowMap.get(rn));
  }

  for (let i = 0; i < itemSlots; i++) {
    const rn = 11 + i;
    newRowsXml.push(buildItemRowXml(rn, items[i] || null));
  }

  // Summary rows 29..46 shifted by `shift`
  const r29Num = 29 + shift;
  const r31Num = 31 + shift;
  const r32Num = 32 + shift;
  const r33Num = 33 + shift;
  const r34Num = 34 + shift;
  const r35Num = 35 + shift;
  const r36Num = 36 + shift;
  const r37Num = 37 + shift;
  const r38Num = 38 + shift;
  const r39Num = 39 + shift;
  const r41Num = 41 + shift;
  const r43Num = 43 + shift;
  const r45Num = 45 + shift;

  const grossProfitDecimal = (Number(order.grossSalesAed) || 0) > 0
    ? (Number(order.grossMarginAed) || 0) / Number(order.grossSalesAed)
    : 0;

  for (let orig = 29; orig <= 46; orig++) {
    let rXml = rowMap.get(orig);
    if (!rXml) continue;
    const newRn = orig + shift;
    if (shift !== 0) {
      rXml = shiftRowNumber(rXml, orig, newRn);
    }

    if (orig === 29) {
      rXml = setFormulaCell(rXml, `D${newRn}`, `SUM(D11:D${lastItemRow})`, order.totalQty);
      rXml = setFormulaCell(rXml, `F${newRn}`, `SUM(F11:F${lastItemRow})`, order.totalSalesUsd);
      rXml = setFormulaCell(rXml, `H${newRn}`, `SUM(H11:H${lastItemRow})`, order.totalPurchaseUsd);
      rXml = setFormulaCell(rXml, `I${newRn}`, `SUM(I11:I${lastItemRow})`, order.totalMarginsUsd);
      rXml = setFormulaCell(rXml, `J${newRn}`, `IF(D${newRn}=0,0,I${newRn}/D${newRn})`, order.avgMarginPerUnit);
    } else if (orig === 31) {
      rXml = setFormulaCell(rXml, `F${newRn}`, `F${r29Num}*3.675`, order.grossSalesAed);
      rXml = setFormulaCell(rXml, `H${newRn}`, `H${r29Num}*3.674`, order.grossPurchaseAed);
      rXml = setFormulaCell(rXml, `I${newRn}`, `F${newRn}-H${newRn}`, order.grossMarginAed);
    } else if (orig === 32) {
      rXml = setFormulaCell(rXml, `I${newRn}`, `I${r31Num}*3%`, order.financeCharges);
    } else if (orig === 33) {
      rXml = setFormulaCell(rXml, `I${newRn}`, `H${r29Num}*0.001`, order.forexRevenue);
    } else if (orig === 34) {
      rXml = setFormulaCell(rXml, `C${newRn}`, `D${r29Num}*2`, order.commissionUsd);
      rXml = setFormulaCell(rXml, `I${newRn}`, `C${newRn}*3.675`, order.commissionAed);
    } else if (orig === 35) {
      rXml = setFormulaCell(rXml, `C${newRn}`, `D${r29Num}*5`, order.reserveUsd);
      rXml = setFormulaCell(rXml, `I${newRn}`, `C${newRn}*3.675`, order.reserveAed);
    } else if (orig === 36) {
      rXml = setFormulaCell(
        rXml,
        `I${newRn}`,
        `I${r31Num}-I${r32Num}-I${r34Num}-I${r33Num}-I${r35Num}`,
        order.netTotal
      );
    } else if (orig === 37) {
      rXml = setFormulaCell(rXml, `D${newRn}`, `IF(F${r31Num}=0,0,I${r31Num}/F${r31Num})`, grossProfitDecimal);
    } else if (orig === 38) {
      rXml = setTextCell(rXml, `D${newRn}`, order.remarks || '');
    } else if (orig === 39) {
      rXml = setTextCell(rXml, `D${newRn}`, order.approvedBy || 'Faisal');
    } else if (orig === 41) {
      rXml = setTextCell(rXml, `D${newRn}`, order.creditOfficer || 'Chandana');
    } else if (orig === 43) {
      rXml = setTextCell(rXml, `D${newRn}`, order.creditController || 'Sumaya');
    } else if (orig === 45) {
      const prepName = order.preparedBy || order.salesPerson || order.createdByName || '';
      rXml = setTextCell(rXml, `D${newRn}`, prepName);
      if (order.preparedBySignature) {
        rXml = rXml.replace(/(<row r="\d+"[^>]*?)ht="[^"]*"/, '$1ht="26" customHeight="1"');
      }
    } else if (orig === 46 && order.preparedBySignature) {
      rXml = rXml.replace(/(<row r="\d+"[^>]*?)ht="[^"]*"/, '$1ht="26" customHeight="1"');
    }

    newRowsXml.push(rXml);
  }

  // Replace <sheetData>...</sheetData>
  xml = xml.replace(/<sheetData>[\s\S]*?<\/sheetData>/, `<sheetData>${newRowsXml.join('')}</sheetData>`);

  // Update dimension and mergeCells if shifted beyond 46
  if (shift !== 0) {
    xml = xml.replace(/<dimension ref="A1:L46"\/>/, `<dimension ref="A1:L${46 + shift}"/>`);
    xml = xml.replace(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g, (full, c1, r1Str, c2, r2Str) => {
      const r1 = parseInt(r1Str, 10);
      const r2n = parseInt(r2Str, 10);
      const nr1 = r1 >= 29 ? r1 + shift : r1;
      const nr2 = r2n >= 29 ? r2n + shift : r2n;
      return `<mergeCell ref="${c1}${nr1}:${c2}${nr2}"/>`;
    });
  }

  sheetEntry.data = Buffer.from(xml, 'utf8');

  // Embed digital signature PNG next to Prepared BY name (inside merged F45:J46)
  const sigMatch = String(order.preparedBySignature || '').match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (sigMatch) {
    const sigBuf = Buffer.from(sigMatch[1], 'base64');
    entries.push({ name: 'xl/media/image2.png', data: sigBuf });

    const relsEntry = entries.find(e => e.name === 'xl/drawings/_rels/drawing1.xml.rels');
    if (relsEntry) {
      let relsXml = relsEntry.data.toString('utf8');
      if (!relsXml.includes('Id="rId2"')) {
        relsXml = relsXml.replace(
          '</Relationships>',
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image2.png"/></Relationships>'
        );
        relsEntry.data = Buffer.from(relsXml, 'utf8');
      }
    }

    const drawingEntry = entries.find(e => e.name === 'xl/drawings/drawing1.xml');
    if (drawingEntry) {
      let drXml = drawingEntry.data.toString('utf8');
      if (shift !== 0) {
        drXml = drXml.replace(/<xdr:row>37<\/xdr:row>/, `<xdr:row>${37 + shift}</xdr:row>`);
      }
      const sigRowFrom = 44 + shift;
      const sigRowTo = 45 + shift;
      const sigAnchor =
        `<xdr:twoCellAnchor editAs="oneCell">` +
        `<xdr:from><xdr:col>5</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>${sigRowFrom}</xdr:row><xdr:rowOff>35000</xdr:rowOff></xdr:from>` +
        `<xdr:to><xdr:col>7</xdr:col><xdr:colOff>220000</xdr:colOff><xdr:row>${sigRowTo}</xdr:row><xdr:rowOff>260000</xdr:rowOff></xdr:to>` +
        `<xdr:pic>` +
        `<xdr:nvPicPr><xdr:cNvPr id="5" name="PreparedBySignature"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>` +
        `<xdr:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
        `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>` +
        `</xdr:pic><xdr:clientData/>` +
        `</xdr:twoCellAnchor>`;
      drXml = drXml.replace('</xdr:wsDr>', sigAnchor + '</xdr:wsDr>');
      drawingEntry.data = Buffer.from(drXml, 'utf8');
    }
  }

  return buildZipBuffer(entries);
}

module.exports = { generateSalesOrderExcelBuffer, readZipEntries };
