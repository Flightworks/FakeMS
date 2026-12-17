import { useLayoutEffect } from 'react';

// Keep the SDK arrow and bearing, translating its hit area along the nearest
// free edge when it would overlap a visible host control.
export function useGhostLayout() {
  useLayoutEffect(() => {
    let frame = 0;
    const root = document.getElementById('root');
    function place() {
      frame = 0;
      const ghost = root.querySelector<HTMLElement>('.sigma-stabilized-map__ghost');
      if (!ghost) return;
      const x = parseFloat(ghost.style.left), y = parseFloat(ghost.style.top);
      const pane = ghost.closest('.map-workspace');
      const w = pane?.clientWidth || innerWidth, h = pane?.clientHeight || innerHeight;
      const blocks = Array.from(document.querySelectorAll(
        '.permanent-widgets,.flight-box,.qak-stack:not([aria-hidden=true]),.map-inspector,.nav-tools,.activity-panel,.direct-strip,.map-credit,.map-scale,.sigma-stabilized-map__reset,[aria-label="Quick access"],[title^="Active:"]'
      )).map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
      let best = Infinity, dx = 0, dy = 0;
      function consider(px: number, py: number) {
        const d = (px - x) ** 2 + (py - y) ** 2;
        if (d >= best || blocks.some(b => px > b.left - 32 && px < b.right + 32 && py > b.top - 32 && py < b.bottom + 32)) return;
        best = d;
        dx = px - x;
        dy = py - y;
      }
      consider(x, y);
      if (best) {
        // A full-height strip can leave no space on an edge. Step inside
        // the strip's free side before trying a distant screen corner.
        for (const b of blocks) {
          for (const bx of [b.left - 32, b.right + 32]) if (bx >= 32 && bx <= w-32) consider(bx, y);
          for (const by of [b.top - 32, b.bottom + 32]) if (by >= 32 && by <= h-32) consider(x, by);
        }
        for (let i = 32; i <= w - 32; i += 6) { consider(i, 32); consider(i, h - 32); }
        for (let j = 32; j <= h - 32; j += 6) { consider(32, j); consider(w - 32, j); }
      }
      const offset = dx + 'px ' + dy + 'px';
      if (ghost.dataset.offset !== offset) {
        ghost.dataset.offset = offset;
        ghost.style.translate = offset;
      }
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(place); }
    const observer = new MutationObserver(records => {
      if (records.some(({ target }) => !(target instanceof Element && target.closest('.leaflet-container')))) schedule();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'aria-hidden'] });
    window.addEventListener('resize', schedule);
    root.addEventListener('transitionend', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      root.removeEventListener('transitionend', schedule);
    };
  }, []);
}
