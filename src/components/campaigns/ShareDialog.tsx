import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/primitives';
import { useToast } from '@/store/uiStore';
import { copyTextToClipboard } from '@/lib/utils';

export function ShareDialog({
  open,
  onOpenChange,
  url,
  title,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string;
  title: string;
  description?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const { success, error } = useToast();

  useEffect(() => {
    if (!open || !canvasRef.current || !url) return;
    QRCode.toCanvas(canvasRef.current, url, {
      width: 220,
      margin: 1,
      color: { dark: '#090909', light: '#ffffff' },
    }).catch(() => {
      // Canvas rendering is best-effort; the copy link still works.
    });
  }, [open, url]);

  const copy = async () => {
    const ok = await copyTextToClipboard(url);
    if (!ok) {
      error('Could not copy automatically', 'Select and copy the link manually.');
      return;
    }
    setCopied(true);
    success('Link copied');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const downloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'mixsongs-campaign-qr.png';
    link.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description ?? 'Share this landing page anywhere your audience hangs out.'}>
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-2xl border border-border bg-white p-3 shadow-card">
            <canvas ref={canvasRef} width={220} height={220} className="h-[200px] w-[200px] rounded-lg" aria-label="QR code for the campaign link" />
          </div>
          <div className="flex w-full items-center gap-2 rounded-xl border border-border bg-background/60 p-1.5 pl-3">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/90">{url}</span>
            <Button size="sm" variant={copied ? 'outline' : 'primary'} onClick={() => void copy()}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadQr}>
              <Download className="h-3.5 w-3.5" /> Download QR
            </Button>
            <a href={url} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm">
                <ExternalLink className="h-3.5 w-3.5" /> Open landing page
              </Button>
            </a>
          </div>
          <p className="flex items-start gap-2 rounded-xl bg-elevated/60 p-3 text-xs leading-relaxed text-muted">
            <QrCode className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              Visits are counted when someone opens this MixSongs landing page while the campaign is active. They are landing-page
              views — not Spotify streams or listeners.
            </span>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
