import '@testing-library/jest-dom'

// jsdom has no layout engine. Browser tests exercise real resizing and clamping.
if (typeof ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
