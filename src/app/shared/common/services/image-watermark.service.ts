import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ImageWatermarkService {
  private readonly watermarkText = 'SEWILI';

  async toWatermarkedDataUrl(file: File): Promise<string> {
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
    this.drawWatermark(context, width, height);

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