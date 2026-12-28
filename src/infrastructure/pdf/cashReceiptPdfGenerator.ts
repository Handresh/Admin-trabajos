import jsPDF from 'jspdf';
import { formatPdfCLP, formatPdfDate } from '@/domain/quotePdfHelpers';
import type { CompanySettings } from '@/domain/types';
import { DEFAULT_MAELSTROM_LOGO_DATA_URL } from './defaultCompanyLogo';

export interface CashIncomeReceiptPdfInput {
  company: CompanySettings;
  folio: string;
  amount: number;
  txDate: string;
  payerName: string;
  description: string;
  categoryLabel: string;
  projectLabel?: string;
  recordedBy: string;
  notes?: string;
  signatureDataUrl?: string | null;
  signedAt?: string;
}

function formatSignedTimestamp(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return formatPdfDate(new Date().toISOString().slice(0, 10));
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function buildCashIncomeReceiptDocument(input: CashIncomeReceiptPdfInput): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;
  const navy: [number, number, number] = [27, 54, 93];
  const blue: [number, number, number] = [0, 122, 255];
  const darkText: [number, number, number] = [29, 29, 31];
  const mutedText: [number, number, number] = [100, 105, 115];
  const borderGray: [number, number, number] = [215, 220, 228];

  let y = 16;

  // Cabecera: Logo a la izquierda, datos de empresa a la derecha
  const logoUrl = input.company.logoDataUrl || DEFAULT_MAELSTROM_LOGO_DATA_URL;
  if (logoUrl && logoUrl.startsWith('data:image/')) {
    try {
      const format = logoUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      const props = doc.getImageProperties(logoUrl);
      const maxW = 62;
      const maxH = 18;
      const ratio = Math.min(maxW / props.width, maxH / props.height);
      const drawW = props.width * ratio;
      const drawH = props.height * ratio;
      doc.addImage(logoUrl, format, marginX, y, drawW, drawH);
    } catch {
      // Continuar sin logo si hay un formato inesperado
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...navy);
  doc.text(input.company.companyName || 'WorkDesk', pageWidth - marginX, y + 4, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedText);
  const companyLines: string[] = [];
  if (input.company.rut) companyLines.push(`RUT: ${input.company.rut}`);
  if (input.company.email) companyLines.push(input.company.email);
  if (input.company.phone) companyLines.push(input.company.phone);
  companyLines.forEach((line, idx) => {
    doc.text(line, pageWidth - marginX, y + 9 + idx * 4.2, { align: 'right' });
  });

  y += 26;

  // Banda de título
  doc.setFillColor(...navy);
  doc.roundedRect(marginX, y, contentWidth, 16, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('COMPROBANTE DE INGRESO EN EFECTIVO', marginX + 6, y + 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(220, 232, 248);
  doc.text(`Folio: ${input.folio}`, marginX + 6, y + 12.6);
  doc.text(`Fecha: ${formatPdfDate(input.txDate)}`, pageWidth - marginX - 6, y + 12.6, {
    align: 'right',
  });

  y += 24;

  // Tarjeta destacada de monto
  doc.setFillColor(240, 246, 255);
  doc.setDrawColor(...blue);
  doc.setLineWidth(0.4);
  doc.roundedRect(marginX, y, contentWidth, 24, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...navy);
  doc.text('MONTO RECIBIDO (CLP)', pageWidth / 2, y + 7.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...blue);
  doc.text(formatPdfCLP(input.amount), pageWidth / 2, y + 18, { align: 'center' });

  y += 32;

  // Detalle del ingreso
  const detailRows: Array<{ label: string; value: string }> = [
    { label: 'Nombre de quien hace el ingreso', value: input.payerName.trim() || '—' },
    { label: 'Fecha del ingreso', value: formatPdfDate(input.txDate) },
    { label: 'Medio de pago', value: 'Efectivo' },
    { label: 'Categoría', value: input.categoryLabel || 'Ingreso' },
    { label: 'Concepto / Descripción', value: input.description.trim() || '—' },
  ];
  if (input.projectLabel?.trim()) {
    detailRows.push({ label: 'Proyecto asociado', value: input.projectLabel.trim() });
  }
  detailRows.push({ label: 'Registrado por', value: input.recordedBy.trim() || '—' });
  if (input.notes?.trim()) {
    detailRows.push({ label: 'Observaciones', value: input.notes.trim() });
  }

  const labelColWidth = 66;
  const valueColWidth = contentWidth - labelColWidth - 10;

  let blockHeight = 12;
  const measuredRows = detailRows.map((row) => {
    const wrapped = doc.splitTextToSize(row.value, valueColWidth) as string[];
    const rowH = Math.max(8.5, wrapped.length * 4.8 + 3.8);
    blockHeight += rowH;
    return { ...row, wrapped, rowH };
  });

  doc.setFillColor(248, 249, 251);
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentWidth, blockHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...navy);
  doc.text('DETALLE DEL INGRESO', marginX + 5, y + 6.5);

  let rowY = y + 10.5;
  measuredRows.forEach((row, idx) => {
    if (idx > 0) {
      doc.setDrawColor(232, 235, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX + 5, rowY - 1.5, pageWidth - marginX - 5, rowY - 1.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...mutedText);
    doc.text(row.label, marginX + 5, rowY + 3.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...darkText);
    doc.text(row.wrapped, marginX + 5 + labelColWidth, rowY + 3.2);

    rowY += row.rowH;
  });

  y += blockHeight + 14;

  // Bloque de firma digital
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentWidth, 58, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...navy);
  doc.text('FIRMA DIGITAL DE CONFORMIDAD', marginX + 5, y + 7);

  if (
    input.signatureDataUrl &&
    input.signatureDataUrl.startsWith('data:image/png;base64,')
  ) {
    try {
      doc.addImage(input.signatureDataUrl, 'PNG', pageWidth / 2 - 42, y + 11, 84, 28);
    } catch {
      // Omitir si la imagen no es válida
    }
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(marginX + 36, y + 41, pageWidth - marginX - 36, y + 41);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...darkText);
  doc.text(input.payerName.trim() || 'Firma de quien entrega', pageWidth / 2, y + 46.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  doc.text(
    `Firmado digitalmente el ${formatSignedTimestamp(input.signedAt)}`,
    pageWidth / 2,
    y + 51.8,
    { align: 'center' },
  );

  // Pie de página
  doc.setDrawColor(230, 232, 236);
  doc.setLineWidth(0.25);
  doc.line(marginX, pageHeight - 18, pageWidth - marginX, pageHeight - 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  doc.text(
    'Documento generado electrónicamente por WorkDesk — Comprobante de caja en efectivo.',
    pageWidth / 2,
    pageHeight - 12.5,
    { align: 'center' },
  );

  return doc;
}

export function generateCashIncomeReceiptPdfFile(input: CashIncomeReceiptPdfInput): {
  file: File;
  blob: Blob;
  filename: string;
} {
  const doc = buildCashIncomeReceiptDocument(input);
  const blob = doc.output('blob');
  const safeDate = (input.txDate || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
  const safeFolio = input.folio.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'EFECTIVO';
  const filename = `Comprobante-Ingreso-${safeFolio}-${safeDate}.pdf`;
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { file, blob, filename };
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
