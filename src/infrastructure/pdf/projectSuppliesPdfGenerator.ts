import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { RowInput } from 'jspdf-autotable';
import { getClientDisplayName } from '@/domain/clientHelpers';
import type { ProjectSuppliesResult } from '@/domain/projectSupplies';
import { formatPdfCLP, formatPdfDate } from '@/domain/quotePdfHelpers';
import type { Client, CompanySettings, Project } from '@/domain/types';
import { DEFAULT_MAELSTROM_LOGO_DATA_URL } from './defaultCompanyLogo';

type RGB = [number, number, number];

const NAVY: RGB = [27, 54, 93];
const NAVY_MID: RGB = [36, 67, 110];
const NAVY_LINE: RGB = [43, 70, 107];
const HEADER_BG: RGB = [238, 242, 247];
const SOFT_BG: RGB = [248, 250, 252];
const BORDER: RGB = [208, 216, 228];
const TABLE_LINE: RGB = [216, 224, 234];
const TEXT_DARK: RGB = [30, 41, 59];
const TEXT_MUTED: RGB = [71, 85, 105];
const WEDGE_BG: RGB = [232, 240, 250];
const WHITE: RGB = [255, 255, 255];

type IconKind = 'bank' | 'idCard' | 'mail' | 'doc' | 'pin' | 'phone' | 'folder';

export interface ProjectSuppliesPdfInput {
  project: Project;
  result: ProjectSuppliesResult;
  client?: Client;
  company: CompanySettings;
}

export function buildProjectSuppliesPdfFilename(projectNumber: string): string {
  const sanitized = (projectNumber || 'proyecto')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `Insumos-${sanitized || 'proyecto'}.pdf`;
}

function drawIcon(
  doc: jsPDF,
  kind: IconKind,
  x: number,
  y: number,
  size: number,
  color: RGB = NAVY,
): void {
  const [r, g, b] = color;
  doc.setDrawColor(r, g, b);
  doc.setFillColor(r, g, b);
  doc.setLineWidth(Math.max(0.22, size * 0.075));

  switch (kind) {
    case 'idCard': {
      doc.roundedRect(x, y + size * 0.14, size, size * 0.72, size * 0.09, size * 0.09, 'S');
      doc.rect(x + size * 0.15, y + size * 0.34, size * 0.24, size * 0.3, 'F');
      doc.line(x + size * 0.48, y + size * 0.38, x + size * 0.84, y + size * 0.38);
      doc.line(x + size * 0.48, y + size * 0.56, x + size * 0.78, y + size * 0.56);
      break;
    }
    case 'pin': {
      const cx = x + size * 0.5;
      const cy = y + size * 0.38;
      doc.circle(cx, cy, size * 0.24, 'F');
      doc.triangle(
        cx - size * 0.22,
        cy + size * 0.08,
        cx + size * 0.22,
        cy + size * 0.08,
        cx,
        y + size * 0.92,
        'F',
      );
      doc.setFillColor(255, 255, 255);
      doc.circle(cx, cy, size * 0.09, 'F');
      break;
    }
    case 'phone': {
      doc.roundedRect(
        x + size * 0.24,
        y + size * 0.08,
        size * 0.52,
        size * 0.84,
        size * 0.1,
        size * 0.1,
        'S',
      );
      doc.line(x + size * 0.4, y + size * 0.22, x + size * 0.6, y + size * 0.22);
      doc.circle(x + size * 0.5, y + size * 0.78, size * 0.05, 'F');
      break;
    }
    case 'doc': {
      doc.roundedRect(
        x + size * 0.14,
        y + size * 0.06,
        size * 0.72,
        size * 0.88,
        size * 0.08,
        size * 0.08,
        'S',
      );
      doc.line(x + size * 0.3, y + size * 0.32, x + size * 0.7, y + size * 0.32);
      doc.line(x + size * 0.3, y + size * 0.5, x + size * 0.7, y + size * 0.5);
      doc.line(x + size * 0.3, y + size * 0.68, x + size * 0.56, y + size * 0.68);
      break;
    }
    case 'folder': {
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.26,
        size * 0.84,
        size * 0.58,
        size * 0.08,
        size * 0.08,
        'F',
      );
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.16,
        size * 0.36,
        size * 0.2,
        size * 0.06,
        size * 0.06,
        'F',
      );
      break;
    }
    case 'bank': {
      doc.triangle(
        x + size * 0.08,
        y + size * 0.34,
        x + size * 0.92,
        y + size * 0.34,
        x + size * 0.5,
        y + size * 0.1,
        'F',
      );
      doc.rect(x + size * 0.16, y + size * 0.39, size * 0.12, size * 0.34, 'F');
      doc.rect(x + size * 0.44, y + size * 0.39, size * 0.12, size * 0.34, 'F');
      doc.rect(x + size * 0.72, y + size * 0.39, size * 0.12, size * 0.34, 'F');
      doc.rect(x + size * 0.08, y + size * 0.78, size * 0.84, size * 0.12, 'F');
      break;
    }
    case 'mail': {
      doc.roundedRect(x + size * 0.08, y + size * 0.2, size * 0.84, size * 0.6, size * 0.08, size * 0.08, 'S');
      doc.line(x + size * 0.12, y + size * 0.26, x + size * 0.5, y + size * 0.55);
      doc.line(x + size * 0.88, y + size * 0.26, x + size * 0.5, y + size * 0.55);
      break;
    }
  }
}

function drawCompanyLogo(
  doc: jsPDF,
  company: CompanySettings,
  x: number,
  y: number,
  maxW: number,
): number {
  const dataUrl = (company.logoDataUrl ?? '').trim() || DEFAULT_MAELSTROM_LOGO_DATA_URL;
  const match = /^data:image\/(png|jpeg|jpg);base64,/i.exec(dataUrl);
  if (match) {
    try {
      const format = match[1].toUpperCase() === 'PNG' ? 'PNG' : 'JPEG';
      const props = doc.getImageProperties(dataUrl);
      const maxH = 13.5;
      const ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 4.52;
      let drawW = Math.min(maxW, 62);
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      doc.addImage(dataUrl, format, x, y + (maxH - drawH) / 2, drawW, drawH);
      return y + maxH + 2.4;
    } catch {
      // Fallback limpio si la imagen no puede decodificarse
    }
  }

  const rawName = (company.companyName || 'WorkDesk').trim().toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(rawName.length > 22 ? 12 : rawName.length > 14 ? 14.5 : 17);
  doc.setTextColor(...NAVY);
  const wrapped = doc.splitTextToSize(rawName, maxW) as string[];
  let cursorY = y + 6.5;
  for (const part of wrapped.slice(0, 2)) {
    doc.text(part, x, cursorY);
    cursorY += 6;
  }
  return Math.max(y + 15.8, cursorY + 1.5);
}

function drawContinuationHeader(
  doc: jsPDF,
  projectNumber: string,
  margin: number,
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 8.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text(`LISTADO DE INSUMOS · ${projectNumber} · CONTINUACIÓN`, margin, 13.5);
}

export function buildProjectSuppliesPdfDocument(
  input: ProjectSuppliesPdfInput,
): jsPDF {
  const { project, result, client, company } = input;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 13;
  const contentWidth = pageWidth - margin * 2;
  const safeBottomY = pageHeight - 20;

  // =========================================================================
  // ENCABEZADO CORPORATIVO (PÁGINA 1)
  // =========================================================================
  const folioBoxW = 72;
  const folioBoxX = pageWidth - margin - folioBoxW;
  const leftMaxW = folioBoxX - margin - 6;

  let leftY = drawCompanyLogo(doc, company, margin, 9.5, Math.min(leftMaxW, 82));

  const companyHeaderRows: Array<{ icon: IconKind; text: string }> = [];
  if (company.companyName?.trim()) {
    companyHeaderRows.push({ icon: 'bank', text: company.companyName.trim() });
  }
  if (company.rut?.trim()) {
    companyHeaderRows.push({ icon: 'idCard', text: `RUT: ${company.rut.trim()}` });
  }
  if (company.email?.trim()) {
    companyHeaderRows.push({ icon: 'mail', text: company.email.trim() });
  }

  for (const row of companyHeaderRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...TEXT_DARK);
    const parts = doc.splitTextToSize(row.text, leftMaxW - 5) as string[];
    drawIcon(doc, row.icon, margin + 0.2, leftY - 2.4, 3.1, NAVY_MID);
    parts.forEach((part) => {
      doc.text(part, margin + 4.8, leftY);
      leftY += 3.9;
    });
  }

  // Caja derecha: LISTADO DE INSUMOS / Proyecto / Cotización / Fecha
  const folioBoxY = 12;
  const folioBoxH = 31.5;
  const folioHeadH = 9.5;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.45);
  doc.roundedRect(folioBoxX, folioBoxY, folioBoxW, folioBoxH, 2.4, 2.4, 'FD');

  doc.setFillColor(...NAVY);
  doc.roundedRect(folioBoxX, folioBoxY, folioBoxW, folioHeadH, 2.2, 2.2, 'F');
  doc.rect(folioBoxX, folioBoxY + folioHeadH * 0.5, folioBoxW, folioHeadH * 0.5, 'F');

  drawIcon(doc, 'doc', folioBoxX + 4.0, folioBoxY + 2.5, 4.2, WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...WHITE);
  doc.text('LISTADO DE INSUMOS', folioBoxX + 10.4, folioBoxY + 6.2);

  const folioRows: Array<{ label: string; value: string }> = [
    { label: 'Proyecto:', value: project.projectNumber || '—' },
    { label: 'Cotización:', value: result.quote?.quoteNumber || '—' },
    { label: 'Fecha:', value: formatPdfDate(new Date().toISOString()) },
  ];

  folioRows.forEach((row, idx) => {
    const ry = folioBoxY + 14.8 + idx * 6.5;
    if (idx > 0) {
      doc.setDrawColor(...TABLE_LINE);
      doc.setLineWidth(0.25);
      doc.line(folioBoxX + 4.2, ry - 4.0, folioBoxX + folioBoxW - 4.2, ry - 4.0);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...NAVY);
    doc.text(row.label, folioBoxX + 4.2, ry);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(row.value.length > 20 ? 7.2 : 8.0);
    doc.setTextColor(...TEXT_DARK);
    doc.text(row.value, folioBoxX + folioBoxW - 4.2, ry, { align: 'right' });
  });

  // =========================================================================
  // TARJETA: DATOS DEL PROYECTO
  // =========================================================================
  let currentY = Math.max(leftY + 4, folioBoxY + folioBoxH + 5);
  const cardHeaderH = 7.2;
  const colGap = 6;
  const colW = (contentWidth - 8 - colGap) / 2;
  const leftLabelW = 22;
  const rightLabelW = 24;
  const leftColX = margin + 4;
  const rightColX = leftColX + colW + colGap;

  const projectLeftRows: Array<{ label: string; value: string }> = [
    { label: 'Proyecto:', value: project.title || '—' },
    { label: 'Cliente:', value: getClientDisplayName(client) },
    ...(project.address?.trim()
      ? [{ label: 'Dirección:', value: project.address.trim() }]
      : []),
  ];

  const scheduleParts: string[] = [];
  if (project.startDate) scheduleParts.push(`Inicio: ${formatPdfDate(project.startDate)}`);
  if (project.dueDate) scheduleParts.push(`Entrega: ${formatPdfDate(project.dueDate)}`);

  const projectRightRows: Array<{ label: string; value: string }> = [
    ...(result.quote
      ? [
          {
            label: 'Cot. aprobada:',
            value: `${result.quote.quoteNumber}${result.quote.title ? ` — ${result.quote.title}` : ''}`,
          },
        ]
      : []),
    ...(scheduleParts.length > 0
      ? [{ label: 'Plazos:', value: scheduleParts.join(' · ') }]
      : []),
    {
      label: 'Criterio:',
      value: 'Cantidades enteras redondeadas al alza',
    },
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);

  const measureSide = (
    rows: Array<{ label: string; value: string }>,
    labelW: number,
  ) =>
    rows.map((r) => {
      const wrapped = doc.splitTextToSize(r.value, colW - labelW - 1) as string[];
      return { ...r, wrapped, height: Math.max(4.4, wrapped.length * 3.7) };
    });

  const leftMeasured = measureSide(projectLeftRows, leftLabelW);
  const rightMeasured = measureSide(projectRightRows, rightLabelW);
  const leftH = leftMeasured.reduce((acc, r) => acc + r.height, 0);
  const rightH = rightMeasured.reduce((acc, r) => acc + r.height, 0);
  const cardBodyH = Math.max(leftH, rightH) + 5.5;
  const cardTotalH = cardHeaderH + cardBodyH;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, currentY, contentWidth, cardTotalH, 2.0, 2.0, 'FD');

  doc.setFillColor(...HEADER_BG);
  doc.roundedRect(margin, currentY, contentWidth, cardHeaderH + 1.5, 2.0, 2.0, 'F');
  doc.rect(margin, currentY + cardHeaderH * 0.5, contentWidth, cardHeaderH * 0.5 + 0.1, 'F');
  doc.setDrawColor(...BORDER);
  doc.line(margin, currentY + cardHeaderH, margin + contentWidth, currentY + cardHeaderH);

  drawIcon(doc, 'folder', margin + 3.6, currentY + cardHeaderH * 0.5 - 2.0, 4.0, NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text('DATOS DEL PROYECTO', margin + 10.0, currentY + cardHeaderH * 0.5 + 1.0);

  let ly = currentY + cardHeaderH + 4.8;
  for (const row of leftMeasured) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...NAVY);
    doc.text(row.label, leftColX, ly);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(row.wrapped, leftColX + leftLabelW, ly);
    ly += row.height;
  }

  let ry = currentY + cardHeaderH + 4.8;
  for (const row of rightMeasured) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...NAVY);
    doc.text(row.label, rightColX, ry);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(row.wrapped, rightColX + rightLabelW, ry);
    ry += row.height;
  }

  currentY += cardTotalH + 4.5;

  // =========================================================================
  // KPIs DE RESUMEN
  // =========================================================================
  const kpiGap = 3.5;
  const kpiW = (contentWidth - kpiGap * 2) / 3;
  const kpiH = 18.5;

  const kpis: Array<{ label: string; value: string; sub: string; accent?: boolean }> = [
    {
      label: 'INSUMOS A COMPRAR',
      value: String(result.items.length),
      sub: `${result.materialsCount} material(es) · ${result.equipmentCount} equipo(s)`,
    },
    {
      label: 'UNIDADES TOTALES',
      value: result.totalUnitsToBuy.toLocaleString('es-CL'),
      sub: 'Enteros redondeados al alza',
    },
    {
      label: 'COSTO REF. ESTIMADO',
      value: formatPdfCLP(result.totalEstimatedCost),
      sub: 'Calculado con cantidades enteras',
      accent: true,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(...SOFT_BG);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.28);
    doc.roundedRect(kx, currentY, kpiW, kpiH, 2.0, 2.0, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(kpi.label, kx + 3.6, currentY + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    doc.setTextColor(...(kpi.accent ? NAVY_MID : TEXT_DARK));
    doc.text(kpi.value, kx + 3.6, currentY + 11.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(kpi.sub, kx + 3.6, currentY + 15.8);
  });

  currentY += kpiH + 5;

  // =========================================================================
  // TABLA DE INSUMOS (SIN REFERENCIAS A APUs)
  // =========================================================================
  const bodyRows: RowInput[] = result.items.map((item, idx) => {
    const metaParts: string[] = [];
    if (item.catalogCategory?.trim()) metaParts.push(item.catalogCategory.trim());
    if (item.supplier?.trim()) metaParts.push(item.supplier.trim());
    const descriptionCell =
      metaParts.length > 0 ? `${item.name}\n${metaParts.join(' · ')}` : item.name;

    return [
      String(idx + 1),
      item.catalogCode || '—',
      descriptionCell,
      item.category === 'materiales' ? 'Material' : 'Equipo',
      item.unit || 'Unid',
      item.quantityToBuy.toLocaleString('es-CL'),
      item.unitPrice > 0 ? formatPdfCLP(item.unitPrice) : '—',
      item.estimatedTotal > 0 ? formatPdfCLP(item.estimatedTotal) : '—',
    ];
  });

  const footRows: RowInput[] = [
    [
      {
        content: `Total estimado (${result.items.length} insumo(s)):`,
        colSpan: 7,
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          textColor: TEXT_DARK,
          fillColor: HEADER_BG,
        },
      },
      {
        content: formatPdfCLP(result.totalEstimatedCost),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          textColor: NAVY,
          fillColor: HEADER_BG,
        },
      },
    ],
  ];

  autoTable(doc, {
    startY: currentY,
    margin: { top: 20, right: margin, bottom: 20, left: margin },
    theme: 'grid',
    head: [
      [
        '#',
        'Código',
        'Insumo',
        'Tipo',
        'Unidad',
        'Cantidad',
        'P. Unit. ref.',
        'Subtotal est.',
      ],
    ],
    body: bodyRows,
    foot: footRows,
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      textColor: TEXT_DARK,
      lineColor: TABLE_LINE,
      lineWidth: 0.22,
      cellPadding: { top: 2.3, right: 2.4, bottom: 2.3, left: 2.4 },
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: NAVY,
      textColor: WHITE,
      fontStyle: 'bold',
      fontSize: 7.6,
      halign: 'left',
      cellPadding: { top: 2.7, right: 2.4, bottom: 2.7, left: 2.4 },
    },
    alternateRowStyles: {
      fillColor: SOFT_BG,
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 22, halign: 'left', fontSize: 7.3 },
      2: { cellWidth: 'auto', halign: 'left' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 15, halign: 'center' },
      5: { cellWidth: 17, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 22, halign: 'right' },
      7: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell(hookData) {
      if (hookData.section === 'head') {
        if (hookData.column.index === 0 || hookData.column.index === 3 || hookData.column.index === 4) {
          hookData.cell.styles.halign = 'center';
        } else if (hookData.column.index >= 5) {
          hookData.cell.styles.halign = 'right';
        }
      }
      if (hookData.section === 'body' && hookData.column.index === 2) {
        hookData.cell.styles.textColor = TEXT_DARK;
      }
    },
    didDrawPage(hookData) {
      if (hookData.pageNumber > 1) {
        drawContinuationHeader(doc, project.projectNumber, margin);
      }
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  let afterTableY = (lastTable?.finalY ?? currentY) + 5;

  if (result.unlinkedQuoteItemsCount > 0) {
    const noteText = `Nota: ${result.unlinkedQuoteItemsCount} ítem(s) manual(es) de la cotización no cuentan con desglose automático de insumos.`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const noteLines = doc.splitTextToSize(noteText, contentWidth - 6) as string[];
    const noteH = noteLines.length * 3.6 + 4.5;

    if (afterTableY + noteH > safeBottomY) {
      doc.addPage();
      drawContinuationHeader(doc, project.projectNumber, margin);
      afterTableY = 20;
    }

    doc.setFillColor(...SOFT_BG);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(margin, afterTableY, contentWidth, noteH, 1.5, 1.5, 'FD');
    doc.setTextColor(...TEXT_MUTED);
    doc.text(noteLines, margin + 3, afterTableY + 4.2);
  }

  // =========================================================================
  // PIE DE PÁGINA EN TODAS LAS PÁGINAS
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    doc.setFillColor(...WEDGE_BG);
    doc.triangle(
      pageWidth - 92,
      pageHeight,
      pageWidth,
      pageHeight - 16.5,
      pageWidth,
      pageHeight,
      'F',
    );

    doc.setDrawColor(...NAVY_LINE);
    doc.setLineWidth(0.55);
    doc.line(margin, pageHeight - 13.5, pageWidth * 0.67, pageHeight - 13.5);

    const footerAddress = company.address?.trim() || '';
    const footerPhone = company.phone?.trim() || '';
    if (footerAddress || footerPhone) {
      const footerMaxW = pageWidth - margin * 2 - 22;
      const iconSize = 2.9;
      const iconGap = 4.2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...TEXT_MUTED);

      if (footerAddress && footerPhone) {
        const addrBlockW = iconGap + doc.getTextWidth(footerAddress);
        const phoneBlockW = iconGap + doc.getTextWidth(footerPhone);
        if (addrBlockW + 7 + phoneBlockW <= footerMaxW) {
          const lineY = pageHeight - 7.8;
          drawIcon(doc, 'pin', margin, lineY - 2.2, iconSize, NAVY_MID);
          doc.text(footerAddress, margin + iconGap, lineY);
          const phoneX = margin + addrBlockW + 7;
          drawIcon(doc, 'phone', phoneX, lineY - 2.2, iconSize, NAVY_MID);
          doc.text(footerPhone, phoneX + iconGap, lineY);
        } else {
          const addrLineY = pageHeight - 9.4;
          const addrLines = doc.splitTextToSize(footerAddress, footerMaxW - iconGap) as string[];
          drawIcon(doc, 'pin', margin, addrLineY - 2.2, iconSize, NAVY_MID);
          doc.text(addrLines[0] ?? footerAddress, margin + iconGap, addrLineY);

          const phoneLineY = pageHeight - 5.4;
          drawIcon(doc, 'phone', margin, phoneLineY - 2.2, iconSize, NAVY_MID);
          doc.text(footerPhone, margin + iconGap, phoneLineY);
        }
      } else {
        const lineY = pageHeight - 7.8;
        const onlyIcon: IconKind = footerAddress ? 'pin' : 'phone';
        const onlyText = footerAddress || footerPhone;
        const lines = doc.splitTextToSize(onlyText, footerMaxW - iconGap) as string[];
        drawIcon(doc, onlyIcon, margin, lineY - 2.2, iconSize, NAVY_MID);
        doc.text(lines[0] ?? onlyText, margin + iconGap, lineY);
      }
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(`${i} / ${totalPages}`, pageWidth - margin, pageHeight - 7.8, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadProjectSuppliesPdf(input: ProjectSuppliesPdfInput): void {
  const doc = buildProjectSuppliesPdfDocument(input);
  doc.save(buildProjectSuppliesPdfFilename(input.project.projectNumber));
}
