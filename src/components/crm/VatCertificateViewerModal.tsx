import React from 'react'
import { Download, FileText, ShieldCheck } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { resolveFileUrl } from '@/lib/utils'

export interface VatCertificateData {
  name?: string
  type?: string
  dataUrl?: string
}

export const parseVatCertificate = (raw: any): VatCertificateData | null => {
  if (!raw) return null
  if (typeof raw === 'object') {
    return raw.dataUrl ? raw : null
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
      const parsed = JSON.parse(trimmed)
      return parsed && parsed.dataUrl ? parsed : null
    } catch {
      if (trimmed.startsWith('data:') || trimmed.startsWith('http') || trimmed.startsWith('/')) {
        return { name: 'VAT Certificate', type: '', dataUrl: trimmed }
      }
      return null
    }
  }
  return null
}

interface VatCertificateViewerModalProps {
  isOpen: boolean
  onClose: () => void
  certificate: VatCertificateData | null
  customerName?: string
  vatNumber?: string
}

export const VatCertificateViewerModal: React.FC<VatCertificateViewerModalProps> = ({
  isOpen,
  onClose,
  certificate,
  customerName,
  vatNumber,
}) => {
  if (!isOpen || !certificate?.dataUrl) return null

  const resolvedUrl = resolveFileUrl(certificate.dataUrl) || certificate.dataUrl
  const isPdf =
    String(certificate.type || '').toLowerCase().includes('pdf') ||
    String(resolvedUrl).startsWith('data:application/pdf') ||
    String(certificate.name || '').toLowerCase().endsWith('.pdf') ||
    String(resolvedUrl).toLowerCase().split('?')[0].endsWith('.pdf')

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`VAT Certificate${customerName ? ` — ${customerName}` : ''}`}
      size="xl"
      containerClassName="z-[220]"
    >
      <div className="space-y-3 p-1">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface2/60 border border-theme-subtle text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-semibold text-primary truncate">
              {certificate.name || 'VAT Certificate'}
            </span>
            {vatNumber && (
              <span className="font-mono text-[11px] px-2 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                VAT: {vatNumber}
              </span>
            )}
          </div>
          <a
            href={resolvedUrl}
            target="_blank"
            rel="noopener noreferrer"
            download={certificate.name || 'vat-certificate'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rex-600 hover:bg-rex-700 text-white text-[11px] font-semibold transition-colors"
          >
            <Download size={12} />
            Download
          </a>
        </div>

        <div className="border border-theme-subtle bg-surface2/30 min-h-[420px] max-h-[72vh] overflow-auto flex items-center justify-center">
          {isPdf ? (
            <iframe
              src={resolvedUrl}
              title={certificate.name || 'VAT Certificate PDF'}
              className="w-full h-[68vh] border-0"
            />
          ) : (
            <img
              src={resolvedUrl}
              alt={certificate.name || 'VAT Certificate'}
              className="max-w-full max-h-[68vh] object-contain mx-auto"
            />
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}
