import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { RowInput } from 'jspdf-autotable';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { getClientFacingQuoteItems } from '@/domain/quoteCalculator';
import {
  buildQuoteTableRows,
  formatPdfCLP,
  formatPdfDate,
  formatPdfQuantity,
  parseQuoteTerms,
  type QuoteTermClause,
} from '@/domain/quotePdfHelpers';
import type { Client, CompanySettings, Quote } from '@/domain/types';
import { DEFAULT_MAELSTROM_LOGO_DATA_URL } from './defaultCompanyLogo';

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

type RGB = [number, number, number];

const NAVY: RGB = [27, 54, 93];
const NAVY_MID: RGB = [36, 67, 110];
const NAVY_LINE: RGB = [43, 70, 107];
const SECTION_BG: RGB = [221, 231, 245];
const HEADER_BG: RGB = [238, 242, 247];
const SOFT_BG: RGB = [248, 250, 252];
const BORDER: RGB = [208, 216, 228];
const TABLE_LINE: RGB = [216, 224, 234];
const TEXT_DARK: RGB = [30, 41, 59];
const TEXT_MUTED: RGB = [71, 85, 105];
const WEDGE_BG: RGB = [232, 240, 250];
const WHITE: RGB = [255, 255, 255];

type IconKind =
  | 'idCard'
  | 'pin'
  | 'phone'
  | 'doc'
  | 'user'
  | 'folder'
  | 'handshake'
  | 'clock'
  | 'bank'
  | 'account'
  | 'mail';

function sampleArcPoints(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  xAxisRotationDeg: number,
  largeArcFlag: 0 | 1,
  sweepFlag: 0 | 1,
  x2: number,
  y2: number,
  steps = 8,
): Array<[number, number]> {
  const phi = (xAxisRotationDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  let rX = Math.abs(rx);
  let rY = Math.abs(ry);
  const lambda = (x1p * x1p) / (rX * rX) + (y1p * y1p) / (rY * rY);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rX *= s;
    rY *= s;
  }

  const rX2 = rX * rX;
  const rY2 = rY * rY;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const sign = largeArcFlag === sweepFlag ? -1 : 1;
  const num = Math.max(0, rX2 * rY2 - rX2 * y1p2 - rY2 * x1p2);
  const den = rX2 * y1p2 + rY2 * x1p2;
  const factor = den === 0 ? 0 : sign * Math.sqrt(num / den);
  const cxp = factor * ((rX * y1p) / rY);
  const cyp = factor * (-(rY * x1p) / rX);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const val = len === 0 ? 1 : Math.min(1, Math.max(-1, dot / len));
    return (ux * vy - uy * vx < 0 ? -1 : 1) * Math.acos(val);
  };

  const theta1 = angle(1, 0, (x1p - cxp) / rX, (y1p - cyp) / rY);
  let dTheta = angle(
    (x1p - cxp) / rX,
    (y1p - cyp) / rY,
    (-x1p - cxp) / rX,
    (-y1p - cyp) / rY,
  );
  if (sweepFlag === 0 && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweepFlag === 1 && dTheta < 0) dTheta += 2 * Math.PI;

  const pts: Array<[number, number]> = [];
  for (let i = 1; i <= steps; i++) {
    const t = theta1 + (dTheta * i) / steps;
    const px = rX * Math.cos(t);
    const py = rY * Math.sin(t);
    pts.push([cosPhi * px - sinPhi * py + cx, sinPhi * px + cosPhi * py + cy]);
  }
  return pts;
}

function strokeNormalizedPaths(
  doc: jsPDF,
  paths: Array<Array<[number, number]>>,
  x: number,
  y: number,
  size: number,
  viewBox = 24,
): void {
  const scale = size / viewBox;
  doc.setLineCap('round');
  doc.setLineJoin('round');
  for (const pts of paths) {
    if (pts.length < 2) continue;
    const segments: Array<[number, number]> = [];
    for (let i = 1; i < pts.length; i++) {
      segments.push([
        (pts[i][0] - pts[i - 1][0]) * scale,
        (pts[i][1] - pts[i - 1][1]) * scale,
      ]);
    }
    doc.lines(segments, x + pts[0][0] * scale, y + pts[0][1] * scale, [1, 1], 'S', false);
  }
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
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
    case 'user': {
      const cx = x + size * 0.5;
      doc.circle(cx, y + size * 0.3, size * 0.2, 'F');
      doc.roundedRect(
        x + size * 0.16,
        y + size * 0.56,
        size * 0.68,
        size * 0.34,
        size * 0.16,
        size * 0.16,
        'F',
      );
      break;
    }
    case 'folder': {
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.26,
        size * 0.84,
        size * 0.6,
        size * 0.09,
        size * 0.09,
        'F',
      );
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.14,
        size * 0.38,
        size * 0.24,
        size * 0.06,
        size * 0.06,
        'F',
      );
      break;
    }
    case 'handshake': {
      doc.setLineWidth(Math.max(0.28, size * 0.082));
      const p1: Array<[number, number]> = [
        [11, 17],
        [13, 19],
        ...sampleArcPoints(13, 19, 1, 1, 0, 1, 0, 16, 16, 8),
      ];
      const p2: Array<[number, number]> = [
        [14, 14],
        [16.5, 16.5],
        ...sampleArcPoints(16.5, 16.5, 1, 1, 0, 1, 0, 19.5, 13.5, 8),
        [15.62, 9.62],
        ...sampleArcPoints(15.62, 9.62, 3, 3, 0, 0, 0, 11.38, 9.62, 6),
        [10.5, 10.5],
        ...sampleArcPoints(10.5, 10.5, 1, 1, 0, 1, 1, 7.5, 7.5, 8),
        [10.31, 4.69],
        ...sampleArcPoints(10.31, 4.69, 5.79, 5.79, 0, 0, 1, 17.37, 3.82, 6),
        [17.84, 4.1],
        ...sampleArcPoints(17.84, 4.1, 2, 2, 0, 0, 0, 19.26, 4.35, 4),
        [21, 4],
      ];
      const p3: Array<[number, number]> = [
        [21, 3],
        [22, 14],
        [20, 14],
      ];
      const p4: Array<[number, number]> = [
        [3, 3],
        [2, 14],
        [8.5, 20.5],
        ...sampleArcPoints(8.5, 20.5, 1, 1, 0, 1, 0, 11.5, 17.5, 8),
      ];
      const p5: Array<[number, number]> = [
        [3, 4],
        [11, 4],
      ];
      strokeNormalizedPaths(doc, [p1, p2, p3, p4, p5], x, y, size, 24);
      break;
    }
    case 'clock': {
      const cx = x + size * 0.5;
      const cy = y + size * 0.5;
      doc.circle(cx, cy, size * 0.42, 'S');
      doc.line(cx, cy, cx, cy - size * 0.24);
      doc.line(cx, cy, cx + size * 0.2, cy + size * 0.1);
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
      doc.rect(x + size * 0.18, y + size * 0.4, size * 0.12, size * 0.32, 'F');
      doc.rect(x + size * 0.44, y + size * 0.4, size * 0.12, size * 0.32, 'F');
      doc.rect(x + size * 0.7, y + size * 0.4, size * 0.12, size * 0.32, 'F');
      doc.rect(x + size * 0.1, y + size * 0.76, size * 0.8, size * 0.12, 'F');
      break;
    }
    case 'account': {
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.2,
        size * 0.84,
        size * 0.6,
        size * 0.08,
        size * 0.08,
        'S',
      );
      doc.line(x + size * 0.08, y + size * 0.39, x + size * 0.92, y + size * 0.39);
      doc.line(x + size * 0.22, y + size * 0.6, x + size * 0.58, y + size * 0.6);
      break;
    }
    case 'mail': {
      doc.roundedRect(
        x + size * 0.08,
        y + size * 0.22,
        size * 0.84,
        size * 0.56,
        size * 0.07,
        size * 0.07,
        'S',
      );
      doc.line(x + size * 0.1, y + size * 0.26, x + size * 0.5, y + size * 0.54);
      doc.line(x + size * 0.9, y + size * 0.26, x + size * 0.5, y + size * 0.54);
      break;
    }
  }
}

function drawContinuationHeader(
  doc: jsPDF,
  quoteNumber: string,
  margin: number,
): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(`COTIZACIÓN ${quoteNumber} · CONTINUACIÓN`, margin, 13.5);
}

function drawCardHeader(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  headerH: number,
  title: string,
  icon: IconKind,
  radius = 2,
): void {
  doc.setFillColor(...HEADER_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(x, y, w, headerH + 2, radius, radius, 'F');
  doc.rect(x, y + headerH * 0.5, w, headerH * 0.5 + 0.2, 'F');

  doc.setDrawColor(...BORDER);
  doc.line(x, y + headerH, x + w, y + headerH);

  if (icon === 'user') {
    // Pequeño emblema circular opcional como en el diseño original
    doc.setFillColor(...NAVY);
    doc.circle(x + 6, y + headerH * 0.5, 2.7, 'F');
    drawIcon(doc, icon, x + 4.1, y + headerH * 0.5 - 1.9, 3.8, WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...NAVY);
    doc.text(title, x + 11, y + headerH * 0.5 + 1.05);
  } else {
    drawIcon(doc, icon, x + 3.6, y + headerH * 0.5 - 2.1, 4.2, NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...NAVY);
    doc.text(title, x + 10.2, y + headerH * 0.5 + 1.05);
  }
}

function drawDefaultBrandMark(
  doc: jsPDF,
  company: CompanySettings,
  x: number,
  y: number,
  maxWidth: number,
): number {
  const cx = x + 6.8;
  const cy = y + 7;

  // Isotipo espiral minimalista en azul marino corporativo
  doc.setFillColor(...NAVY);
  doc.circle(cx, cy, 6.2, 'F');
  doc.setFillColor(255, 255, 255);
  doc.circle(cx + 0.45, cy - 0.15, 4.25, 'F');
  doc.setFillColor(...NAVY);
  doc.circle(cx + 0.85, cy - 0.35, 2.85, 'F');
  doc.setFillColor(255, 255, 255);
  doc.circle(cx + 0.55, cy + 0.15, 1.35, 'F');
  // Abertura superior del trazo espiral
  doc.setFillColor(255, 255, 255);
  doc.triangle(cx - 2.4, cy - 5.2, cx + 2.8, cy - 5.8, cx + 0.2, cy - 1.2, 'F');

  const rawName = (company.companyName || '').trim();
  const useMaelstromDefault =
    !rawName ||
    rawName.toLowerCase() === 'mi empresa' ||
    rawName.toLowerCase() === 'mi empresa spa' ||
    rawName.toLowerCase().includes('maelstrom');

  const textX = x + 16;
  const textMaxW = Math.max(40, maxWidth - 16);

  if (useMaelstromDefault) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(...NAVY);
    doc.text('MAELSTROM', textX, y + 7.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...TEXT_MUTED);
    doc.text('INGENIERÍA Y CONSTRUCCIÓN', textX + 0.3, y + 10.7);

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.35);
    doc.line(textX, y + 12.2, textX + Math.min(textMaxW, 47), y + 12.2);
    return y + 16.2;
  }

  doc.setFont('helvetica', 'bold');
  const displayName = rawName.toUpperCase();
  const fontSize = displayName.length > 22 ? 12 : displayName.length > 14 ? 14.5 : 17;
  doc.setFontSize(fontSize);
  doc.setTextColor(...NAVY);
  const wrapped = doc.splitTextToSize(displayName, textMaxW) as string[];
  let nameY = y + 6.5;
  for (const part of wrapped.slice(0, 2)) {
    doc.text(part, textX, nameY);
    nameY += fontSize * 0.36 + 1;
  }

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(textX, nameY - 1.2, textX + Math.min(textMaxW, 56), nameY - 1.2);
  return Math.max(y + 15.8, nameY + 2.5);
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
      const maxH = 17;
      const ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 4.52;
      let drawW = Math.min(maxW, 78);
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      doc.addImage(dataUrl, format, x, y + (maxH - drawH) / 2, drawW, drawH);
      return y + maxH + 2.8;
    } catch {
      // Fallback silencioso al isotipo vectorial si la imagen no puede decodificarse
    }
  }
  return drawDefaultBrandMark(doc, company, x, y, maxW);
}

interface InfoCardSpec {
  width: number;
  height: number;
  draw: (x: number, y: number, w: number, h: number) => void;
}

function buildInfoCards(
  doc: jsPDF,
  quote: Quote,
  company: CompanySettings,
  contentWidth: number,
  cardGap: number,
): InfoCardSpec[] {
  const advanceVal =
    quote.advancePercent !== undefined && Number.isFinite(quote.advancePercent)
      ? Math.max(0, Math.min(100, quote.advancePercent))
      : company.defaultAdvancePercent !== undefined && Number.isFinite(company.defaultAdvancePercent)
        ? Math.max(0, Math.min(100, company.defaultAdvancePercent))
        : 0;

  const durationText = (
    quote.estimatedDuration?.trim() ||
    company.defaultEstimatedDuration?.trim() ||
    ''
  );

  const transferLines: Array<{ icon: IconKind; text: string }> = [];
  if (company.transferHolder?.trim()) {
    transferLines.push({ icon: 'bank', text: company.transferHolder.trim() });
  }
  if (company.transferRut?.trim()) {
    transferLines.push({ icon: 'idCard', text: `RUT: ${company.transferRut.trim()}` });
  }
  if (company.transferBank?.trim()) {
    transferLines.push({ icon: 'bank', text: company.transferBank.trim() });
  }
  if (company.transferAccountNumber?.trim()) {
    const prefix = company.transferAccountType?.trim() || 'Cta.';
    transferLines.push({
      icon: 'account',
      text: `${prefix} N°: ${company.transferAccountNumber.trim()}`,
    });
  }
  if (company.transferEmail?.trim()) {
    transferLines.push({ icon: 'mail', text: company.transferEmail.trim() });
  }

  const kinds: Array<'advance' | 'duration' | 'transfer'> = [];
  if (advanceVal > 0) kinds.push('advance');
  if (durationText) kinds.push('duration');
  if (transferLines.length > 0) kinds.push('transfer');
  if (kinds.length === 0) return [];

  const widths: number[] =
    kinds.length === 3
      ? [58, 58, contentWidth - 116 - cardGap * 2]
      : kinds.map(() => (contentWidth - cardGap * (kinds.length - 1)) / kinds.length);

  const specs: InfoCardSpec[] = [];
  const innerPad = 3.8;

  kinds.forEach((kind, idx) => {
    const cardWidth = widths[idx];
    const textMaxW = cardWidth - innerPad * 2;

    if (kind === 'advance') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      const subLines = doc.splitTextToSize(
        'Para dar inicio a la relación comercial y ejecución del servicio.',
        textMaxW,
      ) as string[];
      const h = 23 + subLines.length * 3.15 + 2.5;
      specs.push({
        width: cardWidth,
        height: h,
        draw: (x, y, w, drawH) => {
          doc.setFillColor(...SOFT_BG);
          doc.setDrawColor(...BORDER);
          doc.setLineWidth(0.28);
          doc.roundedRect(x, y, w, drawH, 2.2, 2.2, 'FD');

          doc.setFillColor(...SECTION_BG);
          doc.circle(x + 9.2, y + 9.8, 5.1, 'F');
          drawIcon(doc, 'handshake', x + 5.9, y + 6.5, 6.6, NAVY);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.0);
          doc.setTextColor(...NAVY);
          doc.text('ANTICIPO', x + 17.2, y + 8.0);

          doc.setFontSize(15.0);
          doc.text(`${formatPdfQuantity(advanceVal)}%`, x + 17.2, y + 15.0);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.9);
          doc.setTextColor(...TEXT_MUTED);
          subLines.forEach((line, lineIdx) => {
            doc.text(line, x + innerPad, y + 21.8 + lineIdx * 3.15);
          });
        },
      });
    } else if (kind === 'duration') {
      doc.setFont('helvetica', 'bold');
      const durFontSize = durationText.length > 16 ? 10.2 : 11.8;
      doc.setFontSize(durFontSize);
      const durLines = doc.splitTextToSize(durationText, cardWidth - 20) as string[];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      const subLines = doc.splitTextToSize(
        'Contados desde el cumplimiento de las condiciones de inicio indicadas anteriormente.',
        textMaxW,
      ) as string[];
      const topBlockH = Math.max(19.5, 12.2 + durLines.length * 4.5);
      const h = topBlockH + 2.2 + subLines.length * 3.15 + 3.2;

      specs.push({
        width: cardWidth,
        height: h,
        draw: (x, y, w, drawH) => {
          doc.setFillColor(...SOFT_BG);
          doc.setDrawColor(...BORDER);
          doc.setLineWidth(0.28);
          doc.roundedRect(x, y, w, drawH, 2.2, 2.2, 'FD');

          doc.setFillColor(...SECTION_BG);
          doc.circle(x + 9.2, y + 9.8, 5.1, 'F');
          drawIcon(doc, 'clock', x + 6.2, y + 6.8, 6.0, NAVY);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.0);
          doc.setTextColor(...NAVY);
          doc.text('PLAZO ESTIMADO', x + 17.2, y + 8.0);

          doc.setFontSize(durFontSize);
          durLines.forEach((line, lineIdx) => {
            doc.text(line, x + 17.2, y + 14.4 + lineIdx * 4.5);
          });

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.9);
          doc.setTextColor(...TEXT_MUTED);
          subLines.forEach((line, lineIdx) => {
            doc.text(line, x + innerPad, y + topBlockH + 2.6 + lineIdx * 3.15);
          });
        },
      });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.95);
      const wrappedRows = transferLines.map((row) => ({
        icon: row.icon,
        parts: doc.splitTextToSize(row.text, textMaxW - 5.0) as string[],
      }));
      const rowsHeight = wrappedRows.reduce((acc, r) => acc + r.parts.length * 3.2 + 0.95, 0);
      const h = 18.8 + rowsHeight + 2.6;

      specs.push({
        width: cardWidth,
        height: h,
        draw: (x, y, w, drawH) => {
          doc.setFillColor(...SOFT_BG);
          doc.setDrawColor(...BORDER);
          doc.setLineWidth(0.28);
          doc.roundedRect(x, y, w, drawH, 2.2, 2.2, 'FD');

          doc.setFillColor(...SECTION_BG);
          doc.circle(x + 9.2, y + 9.8, 5.1, 'F');
          drawIcon(doc, 'bank', x + 6.3, y + 6.9, 5.8, NAVY);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.9);
          doc.setTextColor(...NAVY);
          doc.text('DATOS DE', x + 17.2, y + 8.0);
          doc.text('TRANSFERENCIA', x + 17.2, y + 11.7);

          let ry = y + 18.8;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.95);
          doc.setTextColor(...TEXT_MUTED);
          for (const row of wrappedRows) {
            drawIcon(doc, row.icon, x + innerPad, ry - 2.2, 3.0, NAVY);
            row.parts.forEach((part, lineIdx) => {
              doc.text(part, x + innerPad + 4.6, ry + lineIdx * 3.2);
            });
            ry += row.parts.length * 3.2 + 0.95;
          }
        },
      });
    }
  });

  return specs;
}

function measureClauseHeight(
  doc: jsPDF,
  clause: QuoteTermClause,
  textWidth: number,
  bodyLineH: number,
): { titleLines: string[]; bodyLines: string[]; height: number } {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.55);
  const titleLines = clause.title
    ? (doc.splitTextToSize(clause.title, textWidth) as string[])
    : [];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.25);
  const bodyLines = clause.body
    ? (doc.splitTextToSize(clause.body, textWidth) as string[])
    : [];

  const titleH = titleLines.length * 3.45;
  const bodyH = bodyLines.length * bodyLineH;
  return {
    titleLines,
    bodyLines,
    height: Math.max(6.2, titleH + bodyH + 2.4),
  };
}

export function buildQuotePdfDocument(
  quote: Quote,
  client: Client | undefined,
  company: CompanySettings,
  _creatorName?: string,
): jsPDF {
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
  const newPageTopY = 20;

  // =========================================================================
  // PÁGINA 1 — ENCABEZADO CORPORATIVO
  // =========================================================================
  const folioBoxW = 68;
  const folioBoxX = pageWidth - margin - folioBoxW;
  const leftMaxW = folioBoxX - margin - 6;

  let leftY = drawCompanyLogo(doc, company, margin, 9.5, Math.min(leftMaxW, 82));

  const companyHeaderRows: Array<{
    icon: IconKind;
    text: string;
    bold?: boolean;
    color: RGB;
  }> = [];
  if (company.companyName?.trim()) {
    companyHeaderRows.push({
      icon: 'bank',
      text: company.companyName.trim(),
      bold: true,
      color: NAVY,
    });
  }
  if (company.rut?.trim()) {
    companyHeaderRows.push({
      icon: 'idCard',
      text: `RUT: ${company.rut.trim()}`,
      color: TEXT_DARK,
    });
  }
  if (company.email?.trim()) {
    companyHeaderRows.push({
      icon: 'mail',
      text: company.email.trim(),
      color: TEXT_DARK,
    });
  }

  for (const row of companyHeaderRows) {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...row.color);
    const parts = doc.splitTextToSize(row.text, leftMaxW - 5) as string[];
    drawIcon(doc, row.icon, margin + 0.2, leftY - 2.4, 3.1, NAVY_MID);
    parts.forEach((part) => {
      doc.text(part, margin + 4.8, leftY);
      leftY += 3.9;
    });
  }

  // Caja derecha: COTIZACIÓN / N° / Fecha
  const folioBoxY = 12;
  const folioBoxH = 27.5;
  const folioHeadH = 9.8;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.45);
  doc.roundedRect(folioBoxX, folioBoxY, folioBoxW, folioBoxH, 2.4, 2.4, 'FD');

  doc.setFillColor(...NAVY);
  doc.roundedRect(folioBoxX, folioBoxY, folioBoxW, folioHeadH, 2.2, 2.2, 'F');
  doc.rect(folioBoxX, folioBoxY + folioHeadH * 0.5, folioBoxW, folioHeadH * 0.5, 'F');

  drawIcon(doc, 'doc', folioBoxX + 4.2, folioBoxY + 2.6, 4.4, WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...WHITE);
  doc.text('COTIZACIÓN', folioBoxX + 11, folioBoxY + 6.4);

  const fRow1Y = folioBoxY + 15.8;
  const fRow2Y = folioBoxY + 22.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(...NAVY);
  doc.text('N°:', folioBoxX + 4.5, fRow1Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(quote.quoteNumber.length > 18 ? 7.6 : 8.4);
  doc.setTextColor(...TEXT_DARK);
  doc.text(quote.quoteNumber, folioBoxX + folioBoxW - 4.5, fRow1Y, { align: 'right' });

  doc.setDrawColor(...TABLE_LINE);
  doc.setLineWidth(0.25);
  doc.line(folioBoxX + 4.5, folioBoxY + 18.4, folioBoxX + folioBoxW - 4.5, folioBoxY + 18.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(...NAVY);
  doc.text('Fecha:', folioBoxX + 4.5, fRow2Y);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...TEXT_DARK);
  doc.text(formatPdfDate(quote.createdAt), folioBoxX + folioBoxW - 4.5, fRow2Y, { align: 'right' });

  // =========================================================================
  // TARJETA: INFORMACIÓN DEL CLIENTE
  // =========================================================================
  let currentY = Math.max(leftY + 4, folioBoxY + folioBoxH + 5);
  const cardHeaderH = 7.4;
  const colGap = 6;
  const colW = (contentWidth - 8 - colGap) / 2;
  const leftLabelW = 22;
  const rightLabelW = 19;
  const leftColX = margin + 4;
  const rightColX = leftColX + colW + colGap;

  const isCompanyClient = client?.clientType === 'empresa';
  const clientLeftRows: Array<{ label: string; value: string }> = [
    { label: 'Cliente:', value: getClientDisplayName(client) },
    ...(client?.rut ? [{ label: 'RUT:', value: client.rut }] : []),
    ...(client?.address
      ? [{ label: 'Dirección:', value: client.address }]
      : []),
    ...(isCompanyClient && client?.branchAddress
      ? [{ label: 'Sucursal:', value: client.branchAddress }]
      : []),
  ];

  const clientRightRows: Array<{ label: string; value: string }> = [
    ...(client?.email ? [{ label: 'E-mail:', value: client.email }] : []),
    ...(client?.phone ? [{ label: 'Teléfono:', value: client.phone }] : []),
    ...(isCompanyClient && client?.contactName
      ? [{ label: 'Contacto:', value: client.contactName }]
      : []),
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  const leftWrapped = clientLeftRows.map((row) => ({
    label: row.label,
    parts: doc.splitTextToSize(row.value || '—', colW - leftLabelW) as string[],
  }));
  const rightWrapped = clientRightRows.map((row) => ({
    label: row.label,
    parts: doc.splitTextToSize(row.value || '—', colW - rightLabelW) as string[],
  }));

  const leftRowsH = leftWrapped.reduce((acc, r) => acc + r.parts.length * 4 + 1.1, 0);
  const rightRowsH = rightWrapped.reduce((acc, r) => acc + r.parts.length * 4 + 1.1, 0);
  const clientBodyH = Math.max(15, Math.max(leftRowsH, rightRowsH) + 5);
  const clientCardH = cardHeaderH + clientBodyH;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, currentY, contentWidth, clientCardH, 2.2, 2.2, 'FD');
  drawCardHeader(doc, margin, currentY, contentWidth, cardHeaderH, 'INFORMACIÓN DEL CLIENTE', 'user', 2.2);
  // Redibujar contorno exterior nítido
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, currentY, contentWidth, clientCardH, 2.2, 2.2, 'S');

  let cyLeft = currentY + cardHeaderH + 5.2;
  for (const row of leftWrapped) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(...NAVY);
    doc.text(row.label, leftColX, cyLeft);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    row.parts.forEach((part, idx) => {
      doc.text(part, leftColX + leftLabelW, cyLeft + idx * 4);
    });
    cyLeft += row.parts.length * 4 + 1.1;
  }

  let cyRight = currentY + cardHeaderH + 5.2;
  for (const row of rightWrapped) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(...NAVY);
    doc.text(row.label, rightColX, cyRight);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    row.parts.forEach((part, idx) => {
      doc.text(part, rightColX + rightLabelW, cyRight + idx * 4);
    });
    cyRight += row.parts.length * 4 + 1.1;
  }

  // =========================================================================
  // TARJETA: PROYECTO / OBRA
  // =========================================================================
  currentY += clientCardH + 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const titleParts = doc.splitTextToSize(quote.title || 'Sin título', contentWidth - 8) as string[];
  doc.setFontSize(7.9);
  const descParts = quote.description?.trim()
    ? (doc.splitTextToSize(quote.description.trim(), contentWidth - 8) as string[])
    : [];
  const projBodyH =
    5 + titleParts.length * 4.1 + (descParts.length > 0 ? 1.5 + descParts.length * 3.7 : 0) + 3.2;
  const projCardH = cardHeaderH + projBodyH;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, currentY, contentWidth, projCardH, 2.2, 2.2, 'FD');
  drawCardHeader(doc, margin, currentY, contentWidth, cardHeaderH, 'PROYECTO / OBRA', 'folder', 2.2);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, currentY, contentWidth, projCardH, 2.2, 2.2, 'S');

  let py = currentY + cardHeaderH + 5.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  for (const part of titleParts) {
    doc.text(part, margin + 4, py);
    py += 4.1;
  }
  if (descParts.length > 0) {
    py += 1.2;
    doc.setFontSize(7.9);
    doc.setTextColor(...TEXT_MUTED);
    for (const part of descParts) {
      doc.text(part, margin + 4, py);
      py += 3.7;
    }
  }

  // =========================================================================
  // TABLA DE PARTIDAS / SUBPARTIDAS
  // =========================================================================
  currentY += projCardH + 5;
  const displayItems = getClientFacingQuoteItems(quote.items, quote.profitMarginPercent ?? 0);
  const displaySubtotal = displayItems.reduce((acc, item) => acc + item.subtotal, 0);
  const tableRows = buildQuoteTableRows(displayItems);

  const bodyRows: RowInput[] = tableRows.map((row) => {
    if (row.kind === 'section') {
      return [
        {
          content: row.code,
          styles: {
            fillColor: SECTION_BG,
            textColor: NAVY,
            fontStyle: 'bold',
            halign: 'center',
          },
        },
        {
          content: row.title,
          colSpan: 5,
          styles: {
            fillColor: SECTION_BG,
            textColor: NAVY,
            fontStyle: 'bold',
            halign: 'left',
          },
        },
      ];
    }
    return [
      {
        content: row.code,
        styles: { halign: 'center', textColor: TEXT_DARK },
      },
      row.item.description,
      {
        content: formatPdfQuantity(row.item.quantity),
        styles: { halign: 'right', textColor: TEXT_DARK },
      },
      {
        content: row.item.unit?.trim() || 'GL',
        styles: { halign: 'center', textColor: TEXT_DARK },
      },
      {
        content: formatPdfCLP(row.item.unitPrice),
        styles: { halign: 'right', textColor: TEXT_DARK },
      },
      {
        content: formatPdfCLP(row.item.subtotal),
        styles: { halign: 'right', fontStyle: 'bold', textColor: TEXT_DARK },
      },
    ];
  });

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin, top: 19, bottom: 20 },
    head: [['ITEM', 'PARTIDA / SUBPARTIDA', 'CANT', 'UNID', 'P.U.', 'TOTAL']],
    body: bodyRows,
    styles: {
      font: 'helvetica',
      fontSize: 8.1,
      cellPadding: { top: 2.7, right: 2.8, bottom: 2.7, left: 2.8 },
      textColor: TEXT_DARK,
      lineColor: TABLE_LINE,
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: NAVY,
      textColor: WHITE,
      fontStyle: 'bold',
      fontSize: 7.9,
      halign: 'center',
      cellPadding: { top: 2.9, right: 2.5, bottom: 2.9, left: 2.5 },
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 13 },
      1: { cellWidth: 'auto', halign: 'left' },
      2: { halign: 'right', cellWidth: 16 },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'right', cellWidth: 26 },
      5: { halign: 'right', cellWidth: 28, fontStyle: 'bold' },
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader(doc, quote.quoteNumber, margin);
      }
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    currentY + 30;

  // =========================================================================
  // BLOQUE DE TOTALES
  // =========================================================================
  const summaryRows: Array<{ label: string; value: string }> = [];
  if (quote.discountPercent > 0) {
    summaryRows.push({ label: 'Subtotal:', value: formatPdfCLP(displaySubtotal) });
    summaryRows.push({
      label: `Descuento (${formatPdfQuantity(quote.discountPercent)}%):`,
      value: formatPdfCLP(-quote.discountAmount),
    });
  }
  summaryRows.push({ label: 'Subtotal neto:', value: formatPdfCLP(quote.netTotal) });
  summaryRows.push({
    label: `IVA (${formatPdfQuantity(quote.taxPercent)}%):`,
    value: formatPdfCLP(quote.taxAmount),
  });

  const summaryTopH = summaryRows.length * 5.6 + 5;
  const summaryTotalBandH = 8.4;
  const summaryH = summaryTopH + summaryTotalBandH;
  const summaryW = 62;
  const summaryX = pageWidth - margin - summaryW;

  let summaryY = lastTableY + 4.5;
  if (needsPageBreak(summaryY, summaryH, safeBottomY)) {
    doc.addPage();
    drawContinuationHeader(doc, quote.quoteNumber, margin);
    summaryY = newPageTopY;
  }

  doc.setFillColor(...SOFT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.28);
  doc.roundedRect(summaryX, summaryY, summaryW, summaryH, 2.2, 2.2, 'FD');

  let srY = summaryY + 5.7;
  doc.setFontSize(8.1);
  for (const sRow of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(sRow.label, summaryX + 4, srY);
    doc.text(sRow.value, summaryX + summaryW - 4, srY, { align: 'right' });
    srY += 5.6;
  }

  const totalBandY = summaryY + summaryTopH;
  doc.setFillColor(...NAVY);
  doc.roundedRect(summaryX, totalBandY, summaryW, summaryTotalBandH, 2.2, 2.2, 'F');
  doc.rect(summaryX, totalBandY, summaryW, summaryTotalBandH * 0.45, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(...WHITE);
  doc.text('TOTAL:', summaryX + 4, totalBandY + 5.6);
  doc.text(formatPdfCLP(quote.total), summaryX + summaryW - 4, totalBandY + 5.6, {
    align: 'right',
  });

  // =========================================================================
  // TÉRMINOS, PLAZOS Y CONDICIONES COMERCIALES (ANCHO COMPLETO)
  // =========================================================================
  const notesText = quote.notes?.trim() || company.defaultQuoteNotes?.trim() || '';
  const clauses = parseQuoteTerms(notesText);
  let afterTermsY = 0;

  if (clauses.length > 0) {
    const boxX = margin;
    const boxW = contentWidth;
    const headH = 8.4;
    const bodyPadTop = 4.6;
    const bodyPadBottom = 3.5;
    const circleR = 2.45;
    const textOffsetX = 11;
    const textW = boxW - textOffsetX - 3.8;
    const bodyLineH = 3.32;

    const candidateFirstY = summaryY + summaryH + 5;
    const firstClauseHeight = measureClauseHeight(doc, clauses[0], textW, bodyLineH).height;
    const canStartOnCurrentPage =
      candidateFirstY + headH + bodyPadTop + firstClauseHeight + bodyPadBottom <= safeBottomY;

    let remaining = [...clauses];
    let isContinuationPage = false;

    while (remaining.length > 0) {
      const boxY = !isContinuationPage && canStartOnCurrentPage ? candidateFirstY : 19;
      if (isContinuationPage || !canStartOnCurrentPage) {
        doc.addPage();
        drawContinuationHeader(doc, quote.quoteNumber, margin);
      }

      const fitted: Array<{
        clause: QuoteTermClause;
        titleLines: string[];
        bodyLines: string[];
        height: number;
      }> = [];
      let simY = boxY + headH + bodyPadTop;
      let consumed = 0;

      for (const clause of remaining) {
        const measured = measureClauseHeight(doc, clause, textW, bodyLineH);
        const fits = simY + measured.height + bodyPadBottom <= safeBottomY;
        if (!fits && fitted.length > 0) {
          break;
        }
        fitted.push({ clause, ...measured });
        simY += measured.height + 1.1;
        consumed += 1;
        if (!fits) break;
      }

      const contentBottomY = Math.min(safeBottomY, simY + bodyPadBottom);
      const boxH = contentBottomY - boxY;

      doc.setFillColor(...WHITE);
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.28);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2.2, 2.2, 'FD');

      drawCardHeader(
        doc,
        boxX,
        boxY,
        boxW,
        headH,
        isContinuationPage
          ? 'Términos, plazos y condiciones comerciales (continuación):'
          : 'Términos, plazos y condiciones comerciales:',
        'doc',
        2.2,
      );
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.28);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2.2, 2.2, 'S');

      let cursorY = boxY + headH + bodyPadTop;
      for (const entry of fitted) {
        doc.setFillColor(...SECTION_BG);
        doc.circle(boxX + 6.1, cursorY + 1.6, circleR, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        doc.setTextColor(...NAVY);
        doc.text(String(entry.clause.index), boxX + 6.1, cursorY + 2.55, {
          align: 'center',
        });

        let textY = cursorY + 2.2;
        if (entry.titleLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.55);
          doc.setTextColor(...NAVY);
          for (const tLine of entry.titleLines) {
            doc.text(tLine, boxX + textOffsetX, textY);
            textY += 3.45;
          }
        }
        if (entry.bodyLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.25);
          doc.setTextColor(...TEXT_MUTED);
          for (const bLine of entry.bodyLines) {
            doc.text(bLine, boxX + textOffsetX, textY);
            textY += bodyLineH;
          }
        }

        cursorY += entry.height + 1.1;
      }

      afterTermsY = boxY + boxH;
      remaining = remaining.slice(consumed);
      isContinuationPage = true;
    }
  }

  // =========================================================================
  // FILA HORIZONTAL: ANTICIPO, PLAZO ESTIMADO Y DATOS DE TRANSFERENCIA
  // =========================================================================
  const infoCardGap = 4;
  const infoCards = buildInfoCards(doc, quote, company, contentWidth, infoCardGap);

  if (infoCards.length > 0) {
    const rowHeight = Math.max(...infoCards.map((c) => c.height));
    let cardsY = (clauses.length > 0 ? afterTermsY : summaryY + summaryH) + 5;
    if (needsPageBreak(cardsY, rowHeight, safeBottomY)) {
      doc.addPage();
      drawContinuationHeader(doc, quote.quoteNumber, margin);
      cardsY = newPageTopY;
    }

    let cursorX = margin;
    for (const spec of infoCards) {
      spec.draw(cursorX, cardsY, spec.width, rowHeight);
      cursorX += spec.width + infoCardGap;
    }
  }

  // =========================================================================
  // PIE DE PÁGINA EN TODAS LAS PÁGINAS
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Cuña diagonal suave en esquina inferior derecha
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

    // Línea horizontal inferior izquierda
    doc.setDrawColor(...NAVY_LINE);
    doc.setLineWidth(0.55);
    doc.line(margin, pageHeight - 13.5, pageWidth * 0.67, pageHeight - 13.5);

    // Dirección y teléfono en el pie de página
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

    // Paginación estilo "1 / 3"
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(`${i} / ${totalPages}`, pageWidth - margin, pageHeight - 7.8, {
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
