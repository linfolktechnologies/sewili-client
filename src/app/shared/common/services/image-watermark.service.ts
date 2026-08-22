import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ImageWatermarkService {
  private readonly watermarkText = 'SEWILI';

  /** One decoded mark per URL. Every photo in an upload carries the same one. */
  private readonly markCache = new Map<string, Promise<HTMLImageElement>>();

  /**
   * Stamps a picture before it is uploaded.
   *
   * `markUrl` is the agency's own watermark. An agency that pays for a brand
   * expects its listings to carry it rather than Sewili's, so when one is set
   * it replaces the wordmark entirely. Everyone else keeps the platform mark.
   *
   * A mark that cannot be loaded falls back to the text rather than leaving the
   * photograph bare: an unmarked image on the site is worse than the wrong mark.
   */
  async toWatermarkedDataUrl(file: File, markUrl?: string | null): Promise<string> {
    if (!this.isImageFile(file)) {
      return this.readFileAsDataUrl(file);
    }

    const originalDataUrl = await this.readFileAsDataUrl(file);
    const image = await this.loadImage(originalDataUrl);
    const canvas = document.createElement('canvas');
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;

    if (!width || !height) {
      return originalDataUrl;
    }

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      return originalDataUrl;
    }

    context.drawImage(image, 0, 0, width, height);

    const mark = markUrl ? await this.loadMark(markUrl) : null;

    if (mark) {
      this.drawImageWatermark(context, width, height, mark);
    } else {
      this.drawWatermark(context, width, height);
    }

    return canvas.toDataURL(this.resolveOutputMimeType(file));
  }

  isImageFile(file: File): boolean {
    const mimeType = String(file.type || '').toLowerCase();
    if (mimeType.startsWith('image/')) {
      return true;
    }

    const lowerName = String(file.name || '').toLowerCase();
    return /\.(png|jpg|jpeg|webp|bmp|gif|tiff|svg)$/.test(lowerName);
  }

  private drawWatermark(context: CanvasRenderingContext2D, width: number, height: number): void {
    const minDimension = Math.min(width, height);
    const fontSize = Math.max(48, Math.floor(minDimension * 0.18));

    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(-Math.PI / 6);
    context.font = `900 ${fontSize}px Arial Black, Arial, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = 'rgba(255, 255, 255, 0.28)';
    context.fillText(this.watermarkText, 0, 0);
    context.restore();
  }

  /**
   * The agency's mark, sized against the photograph rather than drawn at its
   * own pixel size - the same logo has to sit correctly on a phone snap and on
   * a full-frame photograph.
   *
   * Bottom right, and slightly transparent. Centred and rotated works for a
   * word because a word reads through the picture; a logo placed that way
   * mostly ruins the picture.
   */
  private drawImageWatermark(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    mark: HTMLImageElement
  ): void {
    const markWidth = mark.naturalWidth || mark.width;
    const markHeight = mark.naturalHeight || mark.height;

    if (!markWidth || !markHeight) {
      this.drawWatermark(context, width, height);
      return;
    }

    const targetWidth = Math.max(48, Math.round(width * 0.22));
    const scale = targetWidth / markWidth;
    const targetHeight = Math.round(markHeight * scale);
    const margin = Math.round(Math.min(width, height) * 0.03);

    context.save();
    context.globalAlpha = 0.75;
    context.drawImage(
      mark,
      width - targetWidth - margin,
      height - targetHeight - margin,
      targetWidth,
      targetHeight
    );
    context.restore();
  }

  private loadMark(url: string): Promise<HTMLImageElement | null> {
    const cached = this.markCache.get(url);

    if (cached) {
      return cached.catch(() => null);
    }

    const loading = new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();

      // Without this the canvas is tainted by a mark served from another
      // origin, and toDataURL throws - the upload would fail rather than the
      // watermark being skipped.
      image.crossOrigin = 'anonymous';

      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The agency watermark could not be loaded.'));
      image.src = url;
    });

    this.markCache.set(url, loading);

    return loading.catch(() => {
      // Dropped, so a mark that failed once because the network blinked is
      // tried again on the next photograph.
      this.markCache.delete(url);
      return null;
    });
  }

  private async readFileAsDataUrl(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  private async loadImage(dataUrl: string): Promise<HTMLImageElement> {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load image for watermarking.'));
      image.src = dataUrl;
    });
  }

  private resolveOutputMimeType(file: File): string {
    const mimeType = String(file.type || '').toLowerCase();
    if (mimeType === 'image/png' || mimeType === 'image/webp') {
      return mimeType;
    }
    return 'image/jpeg';
  }
}
