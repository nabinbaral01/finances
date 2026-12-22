import ExcelJS from "exceljs";
import { getCtx } from "@/lib/context";
import { adToBs, fyLabel } from "@/lib/dates";
import { LEDGER_EXPORT, REPORTS, type RCol } from "@/lib/reports";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Text that a spreadsheet would run as a formula is neutralised. */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const cell = (c: RCol, v: any) => v == null || v === "" ? null : c.kind === "date" ? adToBs(v) : c.kind && c.kind !== "text" ? Number(v) : typeof v === "number" ? v : safe(String(v));

export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  const { user, office, fy } = await getCtx(), { report } = await params;
  if (user.role === "REQUESTER") return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams, iso = (k: string) => (ISO.test(q.get(k) ?? "") ? q.get(k)! : undefined);
  const run = report === "ledger" ? LEDGER_EXPORT : Object.hasOwn(REPORTS, report) ? REPORTS[report].run : null;
  const r = await run?.({ officeId: office.id, fy, from: iso("from"), to: iso("to"), itemId: q.get("item") ?? undefined });
  if (!r) return new Response("Not found", { status: 404 });

  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("प्रतिवेदन", { pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToHeight: 0 } });
  const n = r.cols.length, grouped = r.cols.some((c) => c.group), first = grouped ? 5 : 4;
  [office.name, r.title, `आर्थिक वर्ष ${fyLabel(fy.startYear)}`].forEach((t, i) => { ws.mergeCells(i + 1, 1, i + 1, n); const c = ws.getCell(i + 1, 1); c.value = t; c.alignment = { horizontal: "center" }; c.font = { bold: i < 2, size: i === 1 ? 14 : 11 }; });
  r.cols.forEach((c, i) => {
    ws.getCell(first, i + 1).value = c.label;
    if (grouped && !c.group) { ws.getCell(4, i + 1).value = c.label; ws.mergeCells(4, i + 1, 5, i + 1); }
    if (c.group && r.cols[i - 1]?.group !== c.group) { ws.getCell(4, i + 1).value = c.group; const span = r.cols.filter((x) => x.group === c.group).length; if (span > 1) ws.mergeCells(4, i + 1, 4, i + span); }
    const col = ws.getColumn(i + 1);
    col.width = c.key === "name" ? 28 : c.key === "remarks" || c.key === "idNos" ? 26 : 14;
    if (c.kind === "money") col.numFmt = "#,##0.00"; else if (c.kind === "rate") col.numFmt = "#,##0.00##"; else if (c.kind === "qty") col.numFmt = "#,##0.###";
  });
  for (const row of r.rows) ws.addRow(r.cols.map((c) => cell(c, row[c.key])));
  if (r.totals) ws.addRow(r.cols.map((c, i) => (i === 0 ? "जम्मा" : cell(c, r.totals![c.key])))).font = { bold: true };
  const thin = { style: "thin" as const };
  for (let y = 4; y <= ws.rowCount; y++) for (let x = 1; x <= n; x++) { const c = ws.getCell(y, x); c.border = { top: thin, left: thin, bottom: thin, right: thin }; if (y <= first) { c.font = { bold: true }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; } }
  ws.views = [{ state: "frozen", ySplit: first }];
  return new Response((await wb.xlsx.writeBuffer()) as ArrayBuffer, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${report}-${fyLabel(fy.startYear).replace("/", "-")}.xlsx"`, "Cache-Control": "no-store",
  } });
}
