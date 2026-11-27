import React, { useRef, useEffect, useState } from 'react';
import { extractSignatureApi } from '../api/client';

interface SignaturePadProps {
  value?: string;
  onChange: (dataUrl: string) => void;
  hasError?: boolean;
}

/**
 * Client-side fallback ink extractor for image files (PNG/JPG/WEBP):
 * removes paper background, isolates dark/colored ink strokes, tightly crops,
 * and centers onto a crisp 640x160 transparent PNG.
 */
const extractSignatureFromImageClient = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        if (!octx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        octx.drawImage(img, 0, 0, w, h);
        const imgData = octx.getImageData(0, 0, w, h);
        const data = imgData.data;

        // Sample luminance to estimate paper brightness
        const lums: number[] = [];
        for (let i = 0; i < data.length; i += 16) {
          if (data[i + 3] > 30) {
            lums.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
          }
        }
        if (lums.length === 0) {
          reject(new Error('Image appears blank.'));
          return;
        }
        lums.sort((a, b) => a - b);
        const bgLum = lums[Math.floor(lums.length * 0.8)] ?? 245;
        const threshold = Math.min(215, Math.max(125, bgLum - 32));

        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;
        let inkCount = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            const isInk = a > 30 && (lum < threshold || (chroma > 35 && lum < bgLum - 12));
            if (isInk) {
              inkCount++;
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
              const strength = Math.min(1, Math.max(0.4, (threshold - lum) / Math.max(30, threshold - 40)));
              data[idx] = Math.min(r, 45);
              data[idx + 1] = Math.min(g, 38);
              data[idx + 2] = Math.min(b, 55);
              data[idx + 3] = Math.round(strength * 255);
            } else {
              data[idx + 3] = 0;
            }
          }
        }

        if (inkCount < 15 || maxX <= minX || maxY <= minY) {
          reject(new Error('Could not detect clear signature strokes in this image.'));
          return;
        }

        octx.putImageData(imgData, 0, 0);

        const padX = Math.max(8, Math.round((maxX - minX) * 0.05));
        const padY = Math.max(8, Math.round((maxY - minY) * 0.12));
        const sx = Math.max(0, minX - padX);
        const sy = Math.max(0, minY - padY);
        const sw = Math.min(w - sx, maxX - minX + padX * 2);
        const sh = Math.min(h - sy, maxY - minY + padY * 2);

        const out = document.createElement('canvas');
        out.width = 640;
        out.height = 160;
        const ctx = out.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        const fitScale = Math.min((out.width - 32) / sw, (out.height - 24) / sh);
        const dw = sw * fitScale;
        const dh = sh * fitScale;
        const dx = (out.width - dw) / 2;
        const dy = (out.height - dh) / 2;
        ctx.drawImage(off, sx, sy, sw, sh, dx, dy, dw, dh);
        resolve(out.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

export const SignaturePad: React.FC<SignaturePadProps> = ({ value, onChange, hasError }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [hasStroke, setHasStroke] = useState(Boolean(value));
  const [extracting, setExtracting] = useState(false);
  const [extractedSource, setExtractedSource] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setHasStroke(true);
      };
      img.src = value;
    } else if (!isDrawingRef.current) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasStroke(false);
    }
  }, [value]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.strokeStyle = '#1f1610';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    setHasStroke(true);
    setExtractedSource(null);
    setExtractError(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
    setExtractedSource(null);
    setExtractError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onChange('');
  };

  const handleSignatureFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    setExtracting(true);
    setExtractError(null);

    try {
      let dataUrl = '';
      const isImage =
        file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);

      try {
        const res = await extractSignatureApi(file);
        dataUrl = res.signatureDataUrl;
      } catch (backendErr: any) {
        if (isImage) {
          dataUrl = await extractSignatureFromImageClient(file);
        } else {
          throw backendErr;
        }
      }

      if (!dataUrl) {
        throw new Error('No signature could be extracted from the uploaded file.');
      }

      setExtractedSource(file.name);
      setHasStroke(true);
      onChange(dataUrl);
    } catch (err: any) {
      setExtractError(
        err?.message || 'Could not extract a signature from this file. Please try a clearer image or draw it.'
      );
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Mode Toggle: Draw vs Upload Signed Image / File */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setMode('draw')}
          className={mode === 'draw' ? 'action-btn-primary' : 'action-btn-secondary'}
          style={{ padding: '6px 12px', fontSize: '0.78rem' }}
        >
          <i className="fa-solid fa-pen-nib"></i>
          <span>Draw Signature</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('upload')}
          className={mode === 'upload' ? 'action-btn-primary' : 'action-btn-secondary'}
          style={{ padding: '6px 12px', fontSize: '0.78rem' }}
        >
          <i className="fa-solid fa-file-signature"></i>
          <span>Upload Signed Image / File</span>
        </button>
      </div>

      {mode === 'upload' && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '8px',
            background: 'var(--subtle-surface)',
            border: '1px solid var(--acc-accent-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-main)' }}>
            <strong>Upload a photo or signed PDF:</strong> The system will automatically isolate and extract your signature cleanly onto the declaration box below.
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Supported formats: PNG, JPG, WEBP, or signed PDF
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
            onChange={handleSignatureFileUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="action-btn-primary"
            disabled={extracting}
            onClick={() => fileInputRef.current?.click()}
            style={{ padding: '8px 14px', fontSize: '0.78rem' }}
          >
            <i className={`fa-solid ${extracting ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
            <span>{extracting ? 'Extracting Signature...' : 'Choose Signed Image / File'}</span>
          </button>
        </div>
      )}

      {extractError && (
        <div
          role="alert"
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            background: 'var(--acc-red-soft)',
            border: '1px solid var(--acc-red-border)',
            color: 'var(--acc-red-text)',
            fontSize: '0.78rem',
            fontWeight: 600
          }}
        >
          <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '6px' }}></i>
          {extractError}
        </div>
      )}

      {extractedSource && hasStroke && (
        <div
          style={{
            padding: '7px 12px',
            borderRadius: '6px',
            background: 'var(--acc-green-soft)',
            border: '1px solid var(--acc-green-border)',
            color: 'var(--acc-green-text)',
            fontSize: '0.78rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <i className="fa-solid fa-circle-check"></i>
          <span>Signature extracted cleanly from "{extractedSource}"</span>
        </div>
      )}

      {/* Signature Canvas Preview & Drawing Area */}
      <div
        style={{
          position: 'relative',
          borderRadius: '8px',
          border: hasError ? '1.5px solid var(--acc-red-border)' : '1.5px dashed var(--acc-accent-border)',
          background: '#ffffff',
          overflow: 'hidden',
          touchAction: 'none'
        }}
      >
        <canvas
          ref={canvasRef}
          width={640}
          height={160}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label="Draw your signature here"
          style={{
            width: '100%',
            height: '130px',
            display: 'block',
            cursor: 'crosshair'
          }}
        />
        {!hasStroke && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              color: '#9ca3af',
              fontSize: '0.84rem',
              fontStyle: 'italic'
            }}
          >
            {mode === 'upload'
              ? 'Your extracted signature will appear here — or draw directly in this box'
              : 'Sign here using your mouse, stylus, or finger'}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
        <span>Electronic signature captured for the ACC Help Form Declaration.</span>
        <button
          type="button"
          onClick={handleClear}
          className="acc-cancel-btn"
          style={{ padding: '4px 10px', fontSize: '0.74rem' }}
        >
          <i className="fa-solid fa-eraser" style={{ marginRight: '5px' }}></i>
          Clear Signature
        </button>
      </div>
    </div>
  );
};
