declare module "svg-to-pdfkit" {
  /** Draw an SVG (as text) into a PDFKit document at x, y. */
  export default function SVGtoPDF(doc: PDFKit.PDFDocument, svg: string, x: number, y: number, options?: { width?: number; height?: number; assumePt?: boolean; preserveAspectRatio?: string }): void;
}
