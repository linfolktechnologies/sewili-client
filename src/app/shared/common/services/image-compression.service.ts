import { Injectable } from '@angular/core';

/**
 * Shrinks a photograph to something sensible to keep and to upload.
 *
 * The wizard used to send the watermark step's canvas output as it came - a
 * phone photo at full resolution, often several megabytes as base64. That is
 * slow to post over a mobile connection, and it is too big to keep in a draft
 * on the device. Every photo is brought down to at most 1920 px on its long
 * side and roughly 600 KB of JPEG, which still looks sharp on a listing page.
 */
@Injectable({ providedIn: 'root' })
export class ImageCompressionService {
  static readonly MAX_EDGE_PX = 1920;
  static readonly TARGET_BYTES = 600 * 1024;

  /** Tried in order until one fits. Below the last, JPEG artefacts start to show. */
  private static readonly QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45];

  /** How many times the picture may be made smaller when even low quality is too big. */
  private static readonly MAX_SHRINKS = 3;

  /**
   * The picture as a compressed JPEG.
   *
   * Accepts a data URL because that is what the watermark step produces, or a
   * Blob. Lowers the quality first and only then the size, because a slightly
   * softer photo at full width reads better than a crisp small one.
   */
  async toCompressedJpeg(source: string | Blob): Promise<Blob> {
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);

    try {
      const image = await this.loadImage(url);
      const naturalWidth = image.naturalWidth || image.width;
      const naturalHeight = image.naturalHeight || image.height;

      if (!naturalWidth || !naturalHeight) {
        throw new Error('The image has no dimensions.');
      }

      const scale = Math.min(1, ImageCompressionService.MAX_EDGE_PX / Math.max(naturalWidth, naturalHeight));
      let width = Math.max(1, Math.round(naturalWidth * scale));
      let height = Math.max(1, Math.round(naturalHeight * scale));
      let smallest: Blob | null = null;

      for (let shrink = 0; shrink <= ImageCompressionService.MAX_SHRINKS; shrink++) {
        const canvas = this.draw(image, width, height);

        for (const quality of ImageCompressionService.QUALITIES) {
          const blob = await this.toBlob(canvas, quality);

          if (!smallest || blob.size < smallest.size) {
            smallest = blob;
          }

          if (blob.size <= ImageCompressionService.TARGET_BYTES) {
            return blob;
          }
        }

        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
      }

      // Still over the target after every attempt, which only happens with
      // extremely noisy pictures. The smallest version is still far better
      // than the original.
      return smallest as Blob;
    } finally {
      if (typeof source !== 'string') {
        URL.revokeObjectURL(url);
      }
    }
  }

  private draw(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Canvas is not available.');
    }

    // JPEG has no transparency. Without a background, the clear parts of a PNG
    // come out black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);

    return canvas;
  }

  private toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
        'image/jpeg',
        quality
      );
    });
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The image could not be read.'));
      image.src = url;
    });
  }
}
