export function installArrayAtPolyfill(): void {
  if (typeof (Array.prototype as { at?: unknown }).at === 'function') return;
  Object.defineProperty(Array.prototype, 'at', {
    value: function at<T>(this: ArrayLike<T>, index: number): T | undefined {
      const length = this.length >>> 0;
      let relative = Math.trunc(Number(index)) || 0;
      if (relative < 0) relative += length;
      return relative < 0 || relative >= length ? undefined : this[relative];
    },
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

installArrayAtPolyfill();
