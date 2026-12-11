import React from 'react'
import { FileText, ScanLine, Sparkles } from 'lucide-react'

interface VatScanAnimationProps {
  fileName?: string
  previewUrl?: string
}

export const VatScanAnimation: React.FC<VatScanAnimationProps> = ({
  fileName,
  previewUrl,
}) => {
  const isImage = Boolean(previewUrl && previewUrl.startsWith('data:image/'))

  return (
    <div className="relative overflow-hidden border border-emerald-500/40 bg-surface p-3.5 rounded-none shadow-xs">
      <style>{`
        @keyframes vatLaserSweep {
          0% { top: 6%; opacity: 0.85; }
          50% { top: 88%; opacity: 1; }
          100% { top: 6%; opacity: 0.85; }
        }
        @keyframes vatProgressSlide {
          0% { transform: translateX(-60%); }
          50% { transform: translateX(40%); }
          100% { transform: translateX(120%); }
        }
        .vat-scan-beam {
          animation: vatLaserSweep 1.8s ease-in-out infinite;
        }
        .vat-scan-progress {
          animation: vatProgressSlide 1.6s ease-in-out infinite;
        }
      `}</style>

      <div className="relative z-10 flex items-center gap-3.5">
        {/* Document miniature preview with scanner beam ONLY over the document frame */}
        <div className="relative w-16 h-20 bg-surface2 border border-emerald-500/35 flex items-center justify-center shrink-0 overflow-hidden">
          <span className="absolute top-0.5 left-0.5 w-2.5 h-2.5 border-t-2 border-l-2 border-emerald-500 z-20" />
          <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 border-t-2 border-r-2 border-emerald-500 z-20" />
          <span className="absolute bottom-0.5 left-0.5 w-2.5 h-2.5 border-b-2 border-l-2 border-emerald-500 z-20" />
          <span className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 border-b-2 border-r-2 border-emerald-500 z-20" />

          <div className="vat-scan-beam pointer-events-none absolute left-0 right-0 h-0.5 bg-emerald-500 shadow-[0_0_10px_2px_rgba(16,185,129,0.75)] z-20" />
          <div className="vat-scan-beam pointer-events-none absolute left-0 right-0 h-5 -translate-y-2.5 bg-gradient-to-b from-transparent via-emerald-500/20 to-transparent z-10" />

          {isImage ? (
            <img src={previewUrl} alt="Scanning" className="w-full h-full object-cover opacity-90" />
          ) : (
            <FileText size={24} className="text-emerald-600 dark:text-emerald-400" />
          )}
        </div>

        {/* Clean Theme-Matched Scanning Info */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider">
            <ScanLine size={15} className="animate-pulse shrink-0" />
            <span>Uploading &amp; Scanning VAT Certificate...</span>
          </div>
          {fileName && (
            <div className="text-[11px] font-mono text-primary font-semibold truncate">{fileName}</div>
          )}
          <div className="flex items-center gap-1.5 text-[11px] text-secondary">
            <Sparkles size={12} className="text-emerald-500 animate-spin shrink-0" />
            <span>Extracting VAT Number, Company Name &amp; Registered Address...</span>
          </div>
          <div className="w-full h-1.5 bg-surface2 border border-theme-subtle overflow-hidden mt-1">
            <div className="vat-scan-progress h-full w-1/2 bg-gradient-to-r from-emerald-500/40 via-emerald-500 to-emerald-500/40" />
          </div>
        </div>
      </div>
    </div>
  )
}
