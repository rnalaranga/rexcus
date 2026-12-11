import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerCode from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import { extractVatCertificate, uploadFileToStorage } from '@/lib/api';

// Create a Blob URL with explicit application/javascript MIME type so Nginx servers
// that lack .mjs in mime.types (serving application/octet-stream) never block the worker.
const workerBlob = new Blob([pdfWorkerCode], { type: 'application/javascript' });
pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(workerBlob);

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

const compressImageDataUrl = (dataUrl: string, maxDim = 1600): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

const renderPdfPage1ToJpeg = async (file: File): Promise<string> => {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
  return canvas.toDataURL('image/jpeg', 0.9);
};

export const scanVatCertificateFile = async (file: File) => {
  const originalDataUrl = await readFileAsDataUrl(file);
  const isPdf =
    file.type.toLowerCase().includes('pdf') ||
    file.name.toLowerCase().endsWith('.pdf');

  let scanDataUrl = originalDataUrl;
  let scanMimeType = file.type || 'image/jpeg';

  if (isPdf) {
    try {
      scanDataUrl = await renderPdfPage1ToJpeg(file);
      scanMimeType = 'image/jpeg';
    } catch {
      // Fallback to raw PDF if client rendering fails
      scanDataUrl = originalDataUrl;
      scanMimeType = 'application/pdf';
    }
  } else if (originalDataUrl.length > 700_000) {
    scanDataUrl = await compressImageDataUrl(originalDataUrl);
    scanMimeType = 'image/jpeg';
  }

  let extracted: any = {
    companyName: '',
    vatNumber: '',
    tinNumber: '',
    svatNumber: '',
    address: '',
    source: 'manual',
    extractFailed: false,
  };

  try {
    extracted = await extractVatCertificate({
      fileName: isPdf && scanMimeType === 'image/jpeg' ? `${file.name}.jpg` : file.name,
      mimeType: scanMimeType,
      dataUrl: scanDataUrl,
    });
  } catch (err) {
    console.warn('VAT certificate auto-extract failed, falling back to manual entry:', err);
    extracted.extractFailed = true;
  }

  let storedUrl = originalDataUrl;
  try {
    const uploaded = await uploadFileToStorage(originalDataUrl, file.name, 'vat_certificates');
    if (uploaded?.url) {
      storedUrl = uploaded.url;
    }
  } catch (upErr) {
    console.warn('R2 VAT certificate upload fallback to dataUrl:', upErr);
  }

  return {
    attachment: {
      name: file.name,
      type: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
      dataUrl: storedUrl,
    },
    extracted,
  };
};
