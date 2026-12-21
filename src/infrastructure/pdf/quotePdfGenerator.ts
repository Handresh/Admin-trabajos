import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP, formatDateCL } from '@/domain/currency';
import { getClientFacingQuoteItems } from '@/domain/quoteCalculator';
import type { Client, CompanySettings, Quote } from '@/domain/types';
import { QUOTE_STATUS_META } from '@/domain/workflows';

function buildQuotePdfDocument(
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
  const margin = 16;

  // Franja superior acento macOS
  doc.setFillColor(0, 122, 255);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Datos de la empresa (izquierda)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(29, 29, 31);
  doc.text(company.companyName || 'Mi Empresa', margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(95, 99, 104);
  const companyLines = [
    company.rut ? `RUT: ${company.rut}` : null,
    company.address || null,
    [company.phone, company.email].filter(Boolean).join('  •  ') || null,
  ].filter((line): line is string => Boolean(line));

  let leftY = 24;
  for (const line of companyLines) {
    doc.text(line, margin, leftY);
    leftY += 4.5;
  }

  // Caja de folio y estado (derecha)
  const boxWidth = 68;
  const boxX = pageWidth - margin - boxWidth;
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

  // Datos del cliente
  let currentY = Math.max(leftY + 6, 45);
  const isCompanyClient = client?.clientType === 'empresa';
  const clientBoxHeight = isCompanyClient ? 31 : 26;
  doc.setFillColor(250, 250, 252);
  doc.setDrawColor(228, 228, 232);
  doc.roundedRect(margin, currentY, pageWidth - margin * 2, clientBoxHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 115);
  doc.text(isCompanyClient ? 'CLIENTE EMPRESA' : 'CLIENTE', margin + 4, currentY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(29, 29, 31);
  doc.text(getClientDisplayName(client), margin + 4, currentY + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(80, 80, 85);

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

    if (line1) doc.text(line1, margin + 4, currentY + 17.5);
    if (line2) doc.text(line2, margin + 4, currentY + 22.5);
    if (line3) doc.text(line3, margin + 4, currentY + 27.5);
  } else {
    const clientInfo1 = [
      client?.rut ? `RUT: ${client.rut}` : null,
      client?.phone ? `Tel: ${client.phone}` : null,
      client?.email,
    ]
      .filter(Boolean)
      .join('   •   ');
    const clientInfo2 = client?.address ?? '';
    if (clientInfo1) doc.text(clientInfo1, margin + 4, currentY + 17.5);
    if (clientInfo2) doc.text(clientInfo2, margin + 4, currentY + 22.5);
  }

  // Estado y responsable
  const statusLabel = QUOTE_STATUS_META[quote.status].label;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 122, 255);
  doc.text(`Estado: ${statusLabel}`, pageWidth - margin - 4, currentY + 6, { align: 'right' });
  if (creatorName) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 110, 115);
    doc.text(`Preparado por: ${creatorName}`, pageWidth - margin - 4, currentY + 11.5, {
      align: 'right',
    });
  }

  // Título del presupuesto y descripción
  currentY += clientBoxHeight + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(29, 29, 31);
  doc.text(quote.title, margin, currentY);

  if (quote.description) {
    currentY += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(80, 80, 85);
    const wrapped = doc.splitTextToSize(quote.description, pageWidth - margin * 2);
    doc.text(wrapped, margin, currentY);
    currentY += wrapped.length * 4.5 + 3;
  } else {
    currentY += 6;
  }

  // Tabla de ítems (el porcentaje de utilidades se integra en cada ítem sin mostrarse al cliente)
  const displayItems = getClientFacingQuoteItems(quote.items, quote.profitMarginPercent ?? 0);
  const displaySubtotal = displayItems.reduce((acc, item) => acc + item.subtotal, 0);

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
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
  let summaryY = lastTableY + 8;
  if (summaryY > 225) {
    doc.addPage();
    summaryY = 20;
  }

  const summaryX = pageWidth - margin - 76;
  const labelX = summaryX + 4;
  const valueX = pageWidth - margin - 4;

  doc.setFillColor(248, 248, 250);
  doc.setDrawColor(228, 228, 232);
  const boxHeight = quote.discountPercent > 0 ? 37 : 31;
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

  // Condiciones y notas
  const notesText = quote.notes || company.defaultQuoteNotes;
  if (notesText) {
    const notesY = summaryY + boxHeight + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(95, 99, 104);
    doc.text('Condiciones y Observaciones', margin, notesY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 110, 115);
    const wrappedNotes = doc.splitTextToSize(notesText, pageWidth - margin * 2);
    doc.text(wrappedNotes, margin, notesY + 5);
  }

  // Pie de página
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 155);
    doc.text(
      `${company.companyName} • Documento generado desde WorkDesk`,
      margin,
      pageHeight - 10,
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 10, {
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
