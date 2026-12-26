import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP, formatDateCL } from '@/domain/currency';
import { getClientFacingQuoteItems } from '@/domain/quoteCalculator';
import type { Client, CompanySettings, Quote } from '@/domain/types';
import { QUOTE_STATUS_META } from '@/domain/workflows';

export interface PaginatedTextChunk {
  pageOffset: number;
  startY: number;
  lines: string[];
  isContinuation: boolean;
}

export function needsPageBreak(
  currentY: number,
  blockHeight: number,
  safeBottomY: number,
): boolean {
  return currentY + blockHeight > safeBottomY;
}

export function paginateTextLines(
  lines: string[],
  startY: number,
  lineHeight: number,
  safeBottomY: number,
  newPageTopY: number,
  headingHeight: number,
): PaginatedTextChunk[] {
  if (lines.length === 0) return [];

  const totalHeight = headingHeight + lines.length * lineHeight;
  if (!needsPageBreak(startY, totalHeight, safeBottomY)) {
    return [{ pageOffset: 0, startY, lines, isContinuation: false }];
  }

  const singlePageHeight = safeBottomY - newPageTopY;
  if (totalHeight <= singlePageHeight) {
    return [{ pageOffset: 1, startY: newPageTopY, lines, isContinuation: false }];
  }

  const chunks: PaginatedTextChunk[] = [];
  let pageOffset = 0;
  let cursorY = startY;
  let remaining = [...lines];
  let isContinuation = false;

  const minFirstChunkHeight = headingHeight + Math.min(2, remaining.length) * lineHeight;
  if (needsPageBreak(cursorY, minFirstChunkHeight, safeBottomY)) {
    pageOffset += 1;
    cursorY = newPageTopY;
  }

  while (remaining.length > 0) {
    const availableForLines = safeBottomY - cursorY - headingHeight;
    const maxLines = Math.floor(availableForLines / lineHeight);
    if (maxLines <= 0) {
      pageOffset += 1;
      cursorY = newPageTopY;
      continue;
    }

    const slice = remaining.slice(0, maxLines);
    chunks.push({
      pageOffset,
      startY: cursorY,
      lines: slice,
      isContinuation,
    });

    remaining = remaining.slice(maxLines);
    if (remaining.length > 0) {
      pageOffset += 1;
      cursorY = newPageTopY;
      isContinuation = true;
    }
  }

  return chunks;
}

export function buildQuotePdfDocument(
  quote: Quote,
  client: Client | undefined,
  company: CompanySettings,
  creatorName?: string,
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const footerY = pageHeight - 10;
  const safeBottomY = pageHeight - 18;
  const newPageTopY = 20;

  // Franja superior acento macOS
  doc.setFillColor(0, 122, 255);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Caja de folio y estado (derecha)
  const boxWidth = 68;
  const boxX = pageWidth - margin - boxWidth;
  const leftMaxWidth = boxX - margin - 6;

  // Datos de la empresa (izquierda) con ajuste de línea
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(29, 29, 31);
  const wrappedCompanyName = doc.splitTextToSize(
    company.companyName || 'Mi Empresa',
    leftMaxWidth,
  ) as string[];
  let leftY = 18;
  for (const nameLine of wrappedCompanyName) {
    doc.text(nameLine, margin, leftY);
    leftY += 6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(95, 99, 104);
  const companyLines = [
    company.rut ? `RUT: ${company.rut}` : null,
    company.address || null,
    [company.phone, company.email].filter(Boolean).join('  •  ') || null,
  ].filter((line): line is string => Boolean(line));

  for (const line of companyLines) {
    const wrapped = doc.splitTextToSize(line, leftMaxWidth) as string[];
    for (const part of wrapped) {
      doc.text(part, margin, leftY);
      leftY += 4.5;
    }
  }

  doc.setFillColor(245, 245, 247);
  doc.setDrawColor(220, 220, 226);
  doc.roundedRect(boxX, 12, boxWidth, 27, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 122, 255);
  doc.text('PRESUPUESTO', boxX + 5, 18);

  doc.setFontSize(quote.quoteNumber.length > 14 ? 10.5 : 12);
  doc.setTextColor(29, 29, 31);
  doc.text(quote.quoteNumber, boxX + 5, 24.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(95, 99, 104);
  doc.text(`Emisión: ${formatDateCL(quote.createdAt)}`, boxX + 5, 29.5);
  doc.text(
    `Válido hasta: ${quote.validUntil ? formatDateCL(quote.validUntil) : 'A convenir'}`,
    boxX + 5,
    34,
  );

  // Datos del cliente con envoltura y altura dinámica
  let currentY = Math.max(leftY + 6, 45);
  const isCompanyClient = client?.clientType === 'empresa';
  const metaColWidth = 56;
  const clientNameMaxWidth = contentWidth - 8 - metaColWidth - 4;
  const detailMaxWidth = contentWidth - 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const wrappedClientName = doc.splitTextToSize(
    getClientDisplayName(client),
    clientNameMaxWidth,
  ) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const wrappedCreator = creatorName
    ? (doc.splitTextToSize(`Preparado por: ${creatorName}`, metaColWidth) as string[])
    : [];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const rawDetailLines: string[] = [];
  if (isCompanyClient && client) {
    const line1 = [
      client.rut ? `RUT: ${client.rut}` : null,
      client.phone ? `Tel: ${client.phone}` : null,
      client.email,
    ]
      .filter(Boolean)
      .join('   •   ');
    const line2 = [
      client.address ? `Matriz: ${client.address}` : null,
      client.branchAddress ? `Local: ${client.branchAddress}` : null,
    ]
      .filter(Boolean)
      .join('   •   ');
    const line3 = [
      client.contactName ? `Contacto: ${client.contactName}` : null,
      client.contactRut ? `RUT: ${client.contactRut}` : null,
      client.contactPhone,
      client.contactEmail,
    ]
      .filter(Boolean)
      .join('   •   ');
    if (line1) rawDetailLines.push(line1);
    if (line2) rawDetailLines.push(line2);
    if (line3) rawDetailLines.push(line3);
  } else {
    const clientInfo1 = [
      client?.rut ? `RUT: ${client.rut}` : null,
      client?.phone ? `Tel: ${client.phone}` : null,
      client?.email,
    ]
      .filter(Boolean)
      .join('   •   ');
    const clientInfo2 = client?.address ?? '';
    if (clientInfo1) rawDetailLines.push(clientInfo1);
    if (clientInfo2) rawDetailLines.push(clientInfo2);
  }

  const wrappedDetailLines: string[] = [];
  for (const line of rawDetailLines) {
    const parts = doc.splitTextToSize(line, detailMaxWidth) as string[];
    wrappedDetailLines.push(...parts);
  }

  const nameBlockHeight = wrappedClientName.length * 4.8;
  const detailBlockHeight = wrappedDetailLines.length * 4.3;
  const leftHeight = 6 + 4.5 + nameBlockHeight + detailBlockHeight + 4;
  const rightHeight = 6 + 5.5 + wrappedCreator.length * 4 + 4;
  const clientBoxHeight = Math.max(isCompanyClient ? 31 : 26, leftHeight, rightHeight);

  doc.setFillColor(250, 250, 252);
  doc.setDrawColor(228, 228, 232);
  doc.roundedRect(margin, currentY, contentWidth, clientBoxHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 115);
  doc.text(isCompanyClient ? 'CLIENTE EMPRESA' : 'CLIENTE', margin + 4, currentY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(29, 29, 31);
  let clientTextY = currentY + 12;
  for (const namePart of wrappedClientName) {
    doc.text(namePart, margin + 4, clientTextY);
    clientTextY += 4.8;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(80, 80, 85);
  clientTextY += 0.7;
  for (const detailLine of wrappedDetailLines) {
    doc.text(detailLine, margin + 4, clientTextY);
    clientTextY += 4.3;
  }

  // Estado y responsable (alineados a la derecha)
  const statusLabel = QUOTE_STATUS_META[quote.status].label;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 122, 255);
  doc.text(`Estado: ${statusLabel}`, pageWidth - margin - 4, currentY + 6, { align: 'right' });
  if (wrappedCreator.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 110, 115);
    let creatorY = currentY + 11.5;
    for (const cLine of wrappedCreator) {
      doc.text(cLine, pageWidth - margin - 4, creatorY, { align: 'right' });
      creatorY += 4;
    }
  }

  // Título del presupuesto y descripción con envoltura
  currentY += clientBoxHeight + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(29, 29, 31);
  const wrappedTitle = doc.splitTextToSize(quote.title, contentWidth) as string[];
  for (const tLine of wrappedTitle) {
    doc.text(tLine, margin, currentY);
    currentY += 5.2;
  }

  if (quote.description) {
    currentY += 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(80, 80, 85);
    const wrapped = doc.splitTextToSize(quote.description, contentWidth) as string[];
    doc.text(wrapped, margin, currentY);
    currentY += wrapped.length * 4.5 + 3;
  } else {
    currentY += 4;
  }

  // Tabla de ítems (el porcentaje de utilidades se integra en cada ítem sin mostrarse al cliente)
  const displayItems = getClientFacingQuoteItems(quote.items, quote.profitMarginPercent ?? 0);
  const displaySubtotal = displayItems.reduce((acc, item) => acc + item.subtotal, 0);

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin, top: 18, bottom: 20 },
    head: [['#', 'Descripción', 'Cant.', 'Precio Unit. (CLP)', 'Subtotal (CLP)']],
    body: displayItems.map((item, idx) => [
      String(idx + 1),
      item.description,
      String(item.quantity),
      formatCLP(item.unitPrice),
      formatCLP(item.subtotal),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 3.2,
      textColor: [29, 29, 31],
      lineColor: [230, 230, 235],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [242, 242, 247],
      textColor: [60, 60, 67],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 'auto' },
      2: { halign: 'right', cellWidth: 18 },
      3: { halign: 'right', cellWidth: 36 },
      4: { halign: 'right', cellWidth: 36, fontStyle: 'bold' },
    },
  });

  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
    ?.finalY ?? currentY + 30;

  // Resumen de totales CLP + IVA 19%
  const boxHeight = quote.discountPercent > 0 ? 37 : 31;
  let summaryY = lastTableY + 8;
  if (needsPageBreak(summaryY, boxHeight, safeBottomY)) {
    doc.addPage();
    summaryY = newPageTopY;
  }

  const summaryX = pageWidth - margin - 76;
  const labelX = summaryX + 4;
  const valueX = pageWidth - margin - 4;

  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(228, 228, 232);
  doc.roundedRect(summaryX, summaryY, 76, boxHeight, 2.5, 2.5, 'FD');

  let rowY = summaryY + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 80, 85);
  doc.text('Subtotal:', labelX, rowY);
  doc.text(formatCLP(displaySubtotal), valueX, rowY, { align: 'right' });

  if (quote.discountPercent > 0) {
    rowY += 5.5;
    doc.text(`Descuento (${quote.discountPercent}%):`, labelX, rowY);
    doc.text(`-${formatCLP(quote.discountAmount)}`, valueX, rowY, { align: 'right' });
  }

  rowY += 5.5;
  doc.text('Neto:', labelX, rowY);
  doc.text(formatCLP(quote.netTotal), valueX, rowY, { align: 'right' });

  rowY += 5.5;
  doc.text(`IVA (${quote.taxPercent}%):`, labelX, rowY);
  doc.text(formatCLP(quote.taxAmount), valueX, rowY, { align: 'right' });

  rowY += 2.5;
  doc.setDrawColor(210, 210, 216);
  doc.line(labelX, rowY, valueX, rowY);

  rowY += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 122, 255);
  doc.text('TOTAL CLP:', labelX, rowY);
  doc.text(formatCLP(quote.total), valueX, rowY, { align: 'right' });

  // Condiciones y notas con salto de página automático
  const notesText = quote.notes || company.defaultQuoteNotes;
  if (notesText) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const wrappedNotes = doc.splitTextToSize(notesText, contentWidth) as string[];
    const chunks = paginateTextLines(
      wrappedNotes,
      summaryY + boxHeight + 10,
      4.2,
      safeBottomY,
      newPageTopY,
      6,
    );

    let previousPageOffset = 0;
    for (const chunk of chunks) {
      if (chunk.pageOffset > previousPageOffset) {
        doc.addPage();
        previousPageOffset = chunk.pageOffset;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(95, 99, 104);
      doc.text(
        chunk.isContinuation ? 'Condiciones y Observaciones (cont.)' : 'Condiciones y Observaciones',
        margin,
        chunk.startY,
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(110, 110, 115);
      chunk.lines.forEach((line, idx) => {
        doc.text(line, margin, chunk.startY + 5 + idx * 4.2);
      });
    }
  }

  // Pie de página
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 155);
    const pageLabel = `Página ${i} de ${totalPages}`;
    const footerMaxWidth = contentWidth - doc.getTextWidth(pageLabel) - 6;
    const rawFooterLeft = `${company.companyName} • Documento generado desde WorkDesk`;
    const footerLeftLines = doc.splitTextToSize(rawFooterLeft, footerMaxWidth) as string[];
    const footerLeft =
      footerLeftLines.length > 1
        ? `${footerLeftLines[0].slice(0, Math.max(0, footerLeftLines[0].length - 1))}…`
        : footerLeftLines[0];
    doc.text(footerLeft, margin, footerY);
    doc.text(pageLabel, pageWidth - margin, footerY, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadQuotePdf(
  quote: Quote,
  client: Client | undefined,
  company: CompanySettings,
  creatorName?: string,
): void {
  const doc = buildQuotePdfDocument(quote, client, company, creatorName);
  doc.save(`Presupuesto-${quote.quoteNumber}.pdf`);
}

export function createQuotePdfBlobUrl(
  quote: Quote,
  client: Client | undefined,
  company: CompanySettings,
  creatorName?: string,
): string {
  const doc = buildQuotePdfDocument(quote, client, company, creatorName);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}
