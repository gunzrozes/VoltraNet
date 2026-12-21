declare module 'qrious' {
  interface QRiousOptions {
    element?: HTMLElement | null;
    value?: string;
    size?: number;
    level?: 'L' | 'M' | 'Q' | 'H';
    background?: string;
    foreground?: string;
  }
  export default class QRious {
    constructor(options?: QRiousOptions);
    toDataURL(mime?: string): string;
  }
}
