/**
 * Shared calculation helpers matching the SALES ORDER - TRADING Excel workbook.
 */

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function formatNum(val, decimals = 2) {
  return Number(val || 0).toLocaleString('en-AE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

export function createEmptyRow() {
  return {
    partNo: '',
    colours: '',
    qty: '',
    salesPrice: '',
    purchasePrice: '',
    supplierTerms: ''
  };
}

export function createDefaultRows(count = 10) {
  return Array.from({ length: count }, () => createEmptyRow());
}

export function parseNum(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val || '').replace(/,/g, '').trim();
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function calcRow(row) {
  const qty = Math.max(0, parseNum(row.qty));
  const salesPrice = Math.max(0, parseNum(row.salesPrice));
  const purchasePrice = Math.max(0, parseNum(row.purchasePrice));
  const salesTotal = round2(qty * salesPrice);
  const purchaseTotal = round2(qty * purchasePrice);
  const margins = round2(salesTotal - purchaseTotal);
  return { qty, salesPrice, purchasePrice, salesTotal, purchaseTotal, margins };
}

export function calcTradingSummary(rows = []) {
  let totalQty = 0;
  let totalSalesUsd = 0;
  let totalPurchaseUsd = 0;
  let totalMarginsUsd = 0;

  for (const r of rows) {
    const c = calcRow(r);
    totalQty += c.qty;
    totalSalesUsd += c.salesTotal;
    totalPurchaseUsd += c.purchaseTotal;
    totalMarginsUsd += c.margins;
  }

  totalQty = round2(totalQty);
  totalSalesUsd = round2(totalSalesUsd);
  totalPurchaseUsd = round2(totalPurchaseUsd);
  totalMarginsUsd = round2(totalMarginsUsd);
  const avgMarginPerUnit = totalQty > 0 ? round2(totalMarginsUsd / totalQty) : 0;

  // Excel Rows 31-37 exact formulas
  const grossSalesAed = round2(totalSalesUsd * 3.675);
  const grossPurchaseAed = round2(totalPurchaseUsd * 3.674);
  const grossMarginAed = round2(grossSalesAed - grossPurchaseAed);

  const financeCharges = round2(grossMarginAed * 0.03);
  const forexRevenue = round2(totalPurchaseUsd * 0.001);
  const commissionUsd = round2(totalQty * 2);
  const commissionAed = round2(commissionUsd * 3.675);
  const reserveUsd = round2(totalQty * 5);
  const reserveAed = round2(reserveUsd * 3.675);

  const netTotal = round2(
    grossMarginAed - financeCharges - forexRevenue - commissionAed - reserveAed
  );
  const grossProfitPct = grossSalesAed > 0 ? round2((grossMarginAed / grossSalesAed) * 100) : 0;

  return {
    totalQty,
    totalSalesUsd,
    totalPurchaseUsd,
    totalMarginsUsd,
    avgMarginPerUnit,
    grossSalesAed,
    grossPurchaseAed,
    grossMarginAed,
    financeCharges,
    forexRevenue,
    commissionUsd,
    commissionAed,
    reserveUsd,
    reserveAed,
    netTotal,
    grossProfitPct
  };
}
