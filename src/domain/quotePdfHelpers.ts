import { roundCLP } from './currency';
import type { QuoteItem } from './types';

export const DEFAULT_ADVANCE_PERCENT = 40;
export const DEFAULT_ESTIMATED_DURATION = '2 días hábiles';

export const DEFAULT_TRANSFER_INFO = {
  transferHolder: 'ERICK ORTIZ INGENIERIA E.I.R.L.',
  transferRut: '76.647.608-2',
  transferBank: 'Banco Estado',
  transferAccountType: 'Cta. vista.',
  transferAccountNumber: '55171698145',
  transferEmail: 'dbulnes@maelstrom.cl',
} as const;

export const DEFAULT_QUOTE_TERMS_TEMPLATE = [
  '1. Validez de la cotización: La oferta tendrá una vigencia de 15 días corridos desde su fecha de emisión. Transcurrido dicho plazo, los precios y la disponibilidad de materiales podrán ser actualizados.',
  '2. Alcance de los trabajos: La cotización contempla exclusivamente las actividades, materiales, cantidades y demás partidas expresamente indicadas en el presupuesto. Cualquier intervención no especificada se considerará adicional.',
  '3. Cantidades y condiciones existentes: Las cantidades se estiman según los antecedentes y condiciones existentes. Cualquier deterioro oculto en la estructura soportante u otros componentes que requiera reparaciones adicionales será informado, evaluado y presupuestado por separado.',
  '4. Inicio y plazo de ejecución: Los trabajos tendrán una duración estimada según el plazo indicado, contados desde el inicio efectivo de las actividades. El inicio estará sujeto a la aprobación del presupuesto, disponibilidad de materiales y condiciones climáticas favorables. El plazo podrá modificarse por lluvias, vientos fuertes, condiciones imprevistas o trabajos adicionales aprobados.',
  '5. Condiciones de ejecución: Los trabajos se realizarán aplicando procedimientos técnicos adecuados, considerando las condiciones de seguridad necesarias y procurando mantener protegidas las áreas intervenidas.',
  '6. Modificaciones y trabajos adicionales: Cualquier modificación del alcance contratado, reparación estructural o trabajo adicional deberá ser previamente informado, evaluado y aprobado por el cliente, pudiendo generar ajustes en los costos y plazos de ejecución.',
  '7. Materiales y terminaciones: Se utilizarán los materiales, fijaciones y accesorios especificados en el presupuesto, o equivalentes previamente aprobados por el cliente. Las terminaciones se ejecutarán procurando asegurar una correcta fijación, estanqueidad y calidad dentro del alcance contratado.',
  '8. Acceso al área de trabajo: El cliente deberá facilitar el acceso a la vivienda o recinto y a los sectores de intervención, mantener despejadas las áreas necesarias para la ejecución y permitir el uso de los suministros básicos requeridos, salvo acuerdo diferente.',
  '9. Retiro de residuos: El retiro, transporte y disposición final de elementos desmontados y demás residuos de construcción estarán incluidos únicamente cuando se encuentren expresamente considerados en el presupuesto.',
  '10. Suspensión de trabajos: La empresa podrá suspender o reprogramar las actividades cuando existan condiciones climáticas adversas, riesgos de caída, condiciones estructurales inseguras u otras circunstancias que comprometan la seguridad del personal o la correcta ejecución de los trabajos, informando oportunamente al cliente.',
  '11. Garantía: La empresa responderá por deficiencias de instalación o ejecución directamente atribuibles a los trabajos contratados, conforme a la normativa aplicable. Se excluyen deterioros de elementos preexistentes no intervenidos, daños derivados de intervenciones de terceros, falta de mantención o eventos externos ajenos a la ejecución, sin perjuicio de los derechos legales del cliente.',
  '12. Condiciones de pago: Los anticipos y pagos correspondientes serán establecidos de común acuerdo antes del inicio de los trabajos. Cualquier actividad adicional previamente aprobada será cobrada por separado conforme al presupuesto complementario correspondiente.',
  '13. Recepción y aprobación: Una vez finalizados los trabajos, se realizará una revisión para verificar su conformidad con las partidas contratadas. La aceptación de la cotización implica la aprobación de su alcance, precios, plazos, condiciones y exclusiones, sin perjuicio de las garantías y derechos establecidos por la legislación vigente.',
  '14. Trabajo en altura: Cuando las labores se ejecuten en altura, la empresa implementará las medidas de seguridad correspondientes, incluyendo sistemas de protección contra caídas, equipos de protección personal, medios de acceso seguros y personal capacitado. Cualquier medida extraordinaria no contemplada en el presupuesto deberá ser previamente informada y aprobada por el cliente.',
].join('\n');

export interface QuoteTermClause {
  index: number;
  title: string;
  body: string;
}

const NUMBERED_PREFIX_RE = /^\d+[.)]\s*/;

export function parseQuoteTerms(rawText: string | null | undefined): QuoteTermClause[] {
  const normalized = (rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const rawLines = normalized.split('\n');
  const hasExplicitNumbering = rawLines.some((line) => NUMBERED_PREFIX_RE.test(line.trim()));

  const blocks: string[] = [];
  if (hasExplicitNumbering) {
    let current = '';
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (NUMBERED_PREFIX_RE.test(trimmed)) {
        if (current) blocks.push(current);
        current = trimmed;
      } else if (current) {
        current = `${current} ${trimmed}`;
      } else {
        blocks.push(trimmed);
      }
    }
    if (current) blocks.push(current);
  } else {
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (trimmed) blocks.push(trimmed);
    }
  }

  return blocks.map((rawBlock, idx) => {
    const cleaned = rawBlock.replace(NUMBERED_PREFIX_RE, '').trim();
    const colonIdx = cleaned.indexOf(':');
    if (colonIdx > 0 && colonIdx <= 90) {
      const candidateTitle = cleaned.slice(0, colonIdx).trim();
      const candidateBody = cleaned.slice(colonIdx + 1).trim();
      if (candidateTitle && candidateBody && !candidateTitle.includes('\n')) {
        return {
          index: idx + 1,
          title: `${candidateTitle}:`,
          body: candidateBody,
        };
      }
    }
    return {
      index: idx + 1,
      title: '',
      body: cleaned,
    };
  });
}

export type QuoteTableRow =
  | { kind: 'section'; code: string; title: string }
  | { kind: 'item'; code: string; item: QuoteItem };

export function buildQuoteTableRows(items: QuoteItem[]): QuoteTableRow[] {
  if (items.length === 0) return [];

  const hasSections = items.some((item) => Boolean(item.sectionTitle?.trim()));
  if (!hasSections) {
    return items.map((item, idx) => ({
      kind: 'item',
      code: String(idx + 1),
      item,
    }));
  }

  const rows: QuoteTableRow[] = [];
  let chapterNum = 0;
  let subNum = 0;
  let activeSection = '';

  for (const item of items) {
    const section = item.sectionTitle?.trim() || '';
    if (section) {
      if (section !== activeSection) {
        chapterNum += 1;
        subNum = 0;
        activeSection = section;
        rows.push({
          kind: 'section',
          code: String(chapterNum),
          title: section,
        });
      }
      subNum += 1;
      rows.push({
        kind: 'item',
        code: `${chapterNum}.${subNum}`,
        item,
      });
    } else {
      activeSection = '';
      subNum = 0;
      chapterNum += 1;
      rows.push({
        kind: 'item',
        code: String(chapterNum),
        item,
      });
    }
  }

  return rows;
}

const pdfQtyFormatter = new Intl.NumberFormat('es-CL', {
  maximumFractionDigits: 2,
});

export function formatPdfCLP(amount: number | null | undefined): string {
  const safe = amount !== null && amount !== undefined && Number.isFinite(amount)
    ? roundCLP(amount)
    : 0;
  const absFormatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return safe < 0 ? `- $ ${absFormatted}` : `$ ${absFormatted}`;
}

export function formatPdfQuantity(qty: number | null | undefined): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty)) return '0';
  return pdfQtyFormatter.format(qty);
}

export function formatPdfDate(isoDate?: string | null): string {
  if (!isoDate) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}
