import React, { useRef, useState } from 'react';
import { Paperclip, X, FileText, Upload, Loader2, ExternalLink } from 'lucide-react';
import { uploadFileToStorage } from '@/lib/api';
import { resolveFileUrl } from '@/lib/utils';

export interface ServiceAttachment {
  id: string;
  name: string;
  url: string;
  type?: string;
  size?: number;
  uploadedAt?: string;
}

interface ServiceAttachmentUploaderProps {
  attachments: ServiceAttachment[];
  onChange?: (attachments: ServiceAttachment[]) => void;
  folder?: string;
  label?: string;
  readOnly?: boolean;
  compact?: boolean;
  maxFiles?: number;
}

const isImageAttachment = (att: ServiceAttachment): boolean => {
  const t = (att.type || '').toLowerCase();
  if (t.startsWith('image/')) return true;
  const target = (att.name || att.url || '').toLowerCase();
  return /\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/.test(target) || target.startsWith('data:image/');
};

const readAsDataUrl = (file: File): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawResult = (e.target?.result as string) || '';
      if (!rawResult || !file.type.startsWith('image/')) {
        resolve(rawResult);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1600;
        let width = img.width;
        let height = img.height;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } else {
          resolve(rawResult);
        }
      };
      img.onerror = () => resolve(rawResult);
      img.src = rawResult;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
};

export const ServiceAttachmentUploader: React.FC<ServiceAttachmentUploaderProps> = ({
  attachments = [],
  onChange,
  folder = 'service_attachments',
  label = 'Photos & Attachments',
  readOnly = false,
  compact = false,
  maxFiles = 15,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onChange) return;
    setUploading(true);
    try {
      const current = [...attachments];
      for (const file of Array.from(files)) {
        if (current.length >= maxFiles) break;
        const dataUri = await readAsDataUrl(file);
        if (!dataUri) continue;

        let finalUrl = dataUri;
        try {
          const uploaded = await uploadFileToStorage(dataUri, file.name, folder);
          if (uploaded?.url) {
            finalUrl = uploaded.url;
          }
        } catch {
          // fallback to dataUri
        }

        current.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          url: finalUrl,
          type: file.type || undefined,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        });
      }
      onChange(current);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = (id: string) => {
    if (!onChange) return;
    onChange(attachments.filter((a) => a.id !== id));
  };

  if (readOnly && attachments.length === 0) return null;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-secondary flex items-center gap-1">
          <Paperclip className="w-3 h-3 text-rex-500" />
          {label}
          {attachments.length > 0 && (
            <span className="text-[10px] font-mono text-muted">({attachments.length})</span>
          )}
        </span>
        {!readOnly && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
              onChange={(e) => handleFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || attachments.length >= maxFiles}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-theme-subtle bg-surface hover:bg-surface2 text-primary transition-colors disabled:opacity-50 rounded-none"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-3 h-3 text-rex-500" /> Add Photo / File
                </>
              )}
            </button>
          </>
        )}
      </div>

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att) => {
            const url = resolveFileUrl(att.url);
            const isImg = isImageAttachment(att);
            return (
              <div
                key={att.id}
                className="relative group border border-theme-subtle bg-surface flex items-center gap-1.5 p-1 pr-2 rounded-none max-w-[200px]"
              >
                {isImg ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title={att.name}
                    className="w-10 h-10 shrink-0 overflow-hidden bg-surface2 border border-theme-subtle block"
                  >
                    <img
                      src={url}
                      alt={att.name}
                      className="w-full h-full object-cover"
                    />
                  </a>
                ) : (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title={att.name}
                    className="w-8 h-8 shrink-0 flex items-center justify-center bg-surface2 border border-theme-subtle text-rex-600 dark:text-rex-400"
                  >
                    <FileText className="w-4 h-4" />
                  </a>
                )}
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-primary hover:text-rex-600 truncate flex-1 flex items-center gap-1"
                  title={`Open ${att.name}`}
                >
                  <span className="truncate">{att.name}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
                </a>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleRemove(att.id)}
                    className="p-0.5 text-muted hover:text-rose-500 transition-colors shrink-0"
                    title="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
