import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { View } from '../types';

const nearestSnap = (height: number, snaps: number[]): number =>
  snaps.reduce((best, snap) => (Math.abs(snap - height) < Math.abs(best - height) ? snap : best));

/** Map height kept clear between the directions bar and the sheet, so the whole route and its flag fit. */
const ROUTE_STRIP_PX = 224;

interface SheetOptions {
  appRef: RefObject<HTMLElement | null>;
  wide: boolean;
  view: View;
  onToggleDrawer: () => void;
}

interface DragFlags {
  compact: boolean;
  hideFabs: boolean;
  hideMapCard: boolean;
}

interface DragState {
  active: boolean;
  startY: number;
  latestY: number;
  startHeight: number;
  cap: number;
  belowTop: number;
  totalH: number;
  contentMeasured: boolean;
  sheetEl: HTMLElement | null;
  fabBotEl: HTMLElement | null;
  mapCardEl: HTMLElement | null;
  rafId: number;
}

/**
 * Phone: a draggable bottom sheet with snap points.
 * Tablet/desktop: a left drawer; only the chevron / handle click matters there.
 */
export function useBottomSheet({ appRef, wide, view, onToggleDrawer }: SheetOptions) {
  const [sheetPx, setSheetPx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragFlags, setDragFlags] = useState<DragFlags | null>(null);
  const heightRef = useRef(0);
  const finishRafRef = useRef(0);
  const viewRef = useRef<View>(view);
  viewRef.current = view;
  const wideRef = useRef(wide);
  wideRef.current = wide;
  const onToggleDrawerRef = useRef(onToggleDrawer);
  onToggleDrawerRef.current = onToggleDrawer;

  const drag = useRef<DragState>({
    active: false,
    startY: 0,
    latestY: 0,
    startHeight: 0,
    cap: 0,
    belowTop: 0,
    totalH: 0,
    contentMeasured: false,
    sheetEl: null,
    fabBotEl: null,
    mapCardEl: null,
    rafId: 0,
  });

  const appHeight = useCallback(() => appRef.current?.clientHeight || innerHeight, [appRef]);

  /** Measure the exact height of visible children inside #pane (never inflated by flex:1 blank space). */
  const measureContentHeight = useCallback((): number | null => {
    const sheetEl = document.getElementById('sheet');
    const handleEl = document.getElementById('handle');
    const paneEl = document.getElementById('pane');
    if (!sheetEl || !handleEl || !paneEl || sheetEl.dataset.compact === 'true') return null;

    const visible: HTMLElement[] = [];
    for (let i = 0; i < paneEl.children.length; i++) {
      const el = paneEl.children[i] as HTMLElement;
      if (!el.hidden && getComputedStyle(el).display !== 'none') visible.push(el);
    }
    if (!visible.length) return null;

    const cs = getComputedStyle(paneEl);
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBot = parseFloat(cs.paddingBottom) || 0;
    const gap = parseFloat(cs.rowGap || cs.gap) || 0;
    let childrenH = 0;
    for (let i = 0; i < visible.length; i++) {
      childrenH += visible[i].getBoundingClientRect().height;
    }
    const totalGaps = gap * Math.max(0, visible.length - 1);
    return Math.ceil(handleEl.getBoundingClientRect().height + padTop + childrenH + totalGaps + padBot + 4);
  }, []);

  /** Measure the height from the top of #sheet down to right below the .acts row on Place view. */
  const measurePlaceHeaderHeight = useCallback((): number | null => {
    const sheetEl = document.getElementById('sheet');
    const actsEl = document.querySelector('#pane .acts') as HTMLElement | null;
    if (!sheetEl || !actsEl) return null;
    const sheetTop = sheetEl.getBoundingClientRect().top;
    const actsBottom = actsEl.getBoundingClientRect().bottom;
    const h = Math.ceil(actsBottom - sheetTop + 16);
    return h >= 140 ? h : null;
  }, []);

  /* A swipe down hides the content before it ends, so the last measured height is used then. */
  const homeLowRef = useRef<number | null>(null);

  /** Home: the sheet opens just tall enough for its main button. */
  const measureHomeHeaderHeight = useCallback((): number | null => {
    const sheetEl = document.getElementById('sheet');
    const goEl = document.querySelector('#pane .home-go') as HTMLElement | null;
    if (!sheetEl || !goEl?.getClientRects().length) return homeLowRef.current;
    const h = Math.ceil(goEl.getBoundingClientRect().bottom - sheetEl.getBoundingClientRect().top + 12);
    /* At 116 or less the sheet turns compact and hides its content. */
    if (h >= 80) homeLowRef.current = Math.max(120, h);
    return homeLowRef.current;
  }, []);

  const computeBelowTop = useCallback((total: number): number => {
    const topEl = document.getElementById('top');
    const topBottom = topEl ? topEl.getBoundingClientRect().bottom : 80;
    return Math.max(160, Math.floor(total - topBottom - 10));
  }, []);

  /** Never let the phone sheet overlap the top search/directions bar, and never stretch past its real content (zero blank space). */
  const maxAllowedHeight = useCallback(
    (includeContentCap: boolean): number => {
      const belowTop = computeBelowTop(appHeight());
      if (!includeContentCap) return belowTop;

      const contentH = measureContentHeight();
      if (contentH !== null && contentH > 88) return Math.min(belowTop, contentH);
      return belowTop;
    },
    [appHeight, computeBelowTop, measureContentHeight],
  );

  const snapPoints = useCallback(
    (targetView: View): number[] => {
      const height = appRef.current?.clientHeight ?? 0;
      const short = height < 520 && !wide;
      const cap = maxAllowedHeight(true);
      if (targetView === 'explore') {
        /* Small: the answer and its button. Swiping up shows the rain. */
        const low = Math.min(cap, measureHomeHeaderHeight() ?? (short ? 180 : 210));
        return [low, Math.max(low, cap)];
      }
      if (targetView === 'dir') {
        const low = Math.min(cap, Math.round(height * 0.36));
        /* Opens low enough to leave the map strip flyRoute() needs; swiping up shows every card. */
        const open = Math.max(low, Math.min(cap, computeBelowTop(appHeight()) - ROUTE_STRIP_PX));
        return open < cap ? [low, open, cap] : [low, open];
      }
      // Place drawer: low snap stops cleanly right below Directions / Start / Save / Share
      const placeLow = measurePlaceHeaderHeight() ?? 194;
      const low = Math.min(cap, placeLow);
      return [low, Math.max(low, cap)];
    },
    [appHeight, appRef, computeBelowTop, wide, maxAllowedHeight, measurePlaceHeaderHeight, measureHomeHeaderHeight],
  );

  const setHeight = useCallback(
    (requested: number) => {
      const cap = maxAllowedHeight(true);
      const px = Math.max(88, Math.min(cap, requested));
      heightRef.current = px;
      setSheetPx(px);
    },
    [maxAllowedHeight],
  );

  const height = appHeight();
  const isLandscapeSidebar = !wide && height < 600 && (appRef.current?.clientWidth || innerWidth) > height;
  const isLandscapeRef = useRef(isLandscapeSidebar);
  isLandscapeRef.current = isLandscapeSidebar;

  /* Compact mode only applies to the Explore bar on portrait phones; Place and
     Directions sheets must always render and measure their full content height. */
  const idleCompact = !wide && !isLandscapeSidebar && view === 'explore' && sheetPx > 0 && sheetPx <= 116;
  const idleHideFabs = !wide && !isLandscapeSidebar && sheetPx > height * 0.62;
  const idleHideMapCard = !wide && !isLandscapeSidebar && sheetPx > height * 0.56;

  const isCompact = dragging && dragFlags ? dragFlags.compact : idleCompact;
  const hideFabs = dragging && dragFlags ? dragFlags.hideFabs : idleHideFabs;
  const hideMapCard = dragging && dragFlags ? dragFlags.hideMapCard : idleHideMapCard;

  const applyDragFrame = useCallback(() => {
    const d = drag.current;
    d.rafId = 0;
    if (!d.active) return;

    const requested = d.startHeight + (d.startY - d.latestY);
    let px = Math.max(88, Math.min(d.cap, requested));

    const portraitMobile = !wideRef.current && !isLandscapeRef.current;
    const nextCompact = portraitMobile && viewRef.current === 'explore' && px > 0 && px <= 116;

    // When dragging up out of compact mode, #pane children become visible once; measure content cap a single time.
    if (!nextCompact && !d.contentMeasured && d.sheetEl) {
      d.sheetEl.dataset.compact = 'false';
      const ch = measureContentHeight();
      d.contentMeasured = true;
      if (ch !== null && ch > 88) {
        d.cap = Math.min(d.belowTop, ch);
        d.sheetEl.style.height = `${d.cap}px`;
        px = Math.max(88, Math.min(d.cap, requested));
      }
    }

    heightRef.current = px;

    if (d.sheetEl) {
      d.sheetEl.style.transform = `translate3d(0, ${d.cap - px}px, 0)`;
    }
    const deltaY = d.startHeight - px;
    if (d.fabBotEl) d.fabBotEl.style.transform = `translate3d(0, ${deltaY}px, 0)`;
    if (d.mapCardEl) d.mapCardEl.style.transform = `translate3d(0, ${deltaY}px, 0)`;

    const nextHideFabs = portraitMobile && px > d.totalH * 0.62;
    const nextHideMapCard = portraitMobile && px > d.totalH * 0.56;
    setDragFlags((prev) =>
      prev && prev.compact === nextCompact && prev.hideFabs === nextHideFabs && prev.hideMapCard === nextHideMapCard
        ? prev
        : { compact: nextCompact, hideFabs: nextHideFabs, hideMapCard: nextHideMapCard },
    );
  }, [measureContentHeight]);

  const snapPointsRef = useRef(snapPoints);
  snapPointsRef.current = snapPoints;

  /* Snap to the nearest point on release; a tap cycles to the next snap. */
  const finish = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d.active) return;
      d.active = false;
      if (d.rafId) {
        cancelAnimationFrame(d.rafId);
        d.rafId = 0;
      }

      const rawRequested =
        event.type === 'pointercancel' ? heightRef.current : d.startHeight + (d.startY - event.clientY);
      const current = Math.max(88, Math.min(d.cap, rawRequested));

      if (!d.contentMeasured && current > 116 && d.sheetEl) {
        d.sheetEl.dataset.compact = 'false';
      }

      const snaps = snapPointsRef.current(viewRef.current);
      let target = nearestSnap(current, snaps);
      if (event.type !== 'pointercancel' && Math.abs(d.startY - event.clientY) < 4) {
        target = snaps[(snaps.indexOf(target) + 1) % snaps.length];
      }

      if (d.sheetEl) {
        d.sheetEl.style.height = '';
        d.sheetEl.style.transform = '';
      }
      if (d.fabBotEl) d.fabBotEl.style.transform = '';
      if (d.mapCardEl) d.mapCardEl.style.transform = '';
      appRef.current?.style.setProperty('--sheetH', `${current}px`);

      heightRef.current = current;
      setSheetPx(current);

      finishRafRef.current = requestAnimationFrame(() => {
        finishRafRef.current = 0;
        setDragging(false);
        setDragFlags(null);
        setHeight(target);
      });
    },
    [appRef, setHeight],
  );

  useEffect(() => {
    return () => {
      if (drag.current.rafId) cancelAnimationFrame(drag.current.rafId);
      if (finishRafRef.current) cancelAnimationFrame(finishRafRef.current);
    };
  }, []);

  const handleProps = useMemo(
    () => ({
      onPointerDown(event: ReactPointerEvent<HTMLElement>) {
        if (wideRef.current || isLandscapeRef.current || (event.target as HTMLElement).closest('button')) return;
        if (finishRafRef.current) {
          cancelAnimationFrame(finishRafRef.current);
          finishRafRef.current = 0;
        }
        const sheetEl = event.currentTarget.parentElement as HTMLElement | null;
        const startHeight = sheetEl ? sheetEl.getBoundingClientRect().height : heightRef.current || 92;
        const totalH = appHeight();
        const belowTop = computeBelowTop(totalH);
        const contentH = sheetEl?.dataset.compact === 'true' ? null : measureContentHeight();
        const initialCap = contentH !== null && contentH > 88 ? Math.min(belowTop, contentH) : belowTop;

        drag.current = {
          active: true,
          startY: event.clientY,
          latestY: event.clientY,
          startHeight,
          cap: initialCap,
          belowTop,
          totalH,
          contentMeasured: contentH !== null,
          sheetEl,
          fabBotEl: document.getElementById('fabBot'),
          mapCardEl: document.querySelector<HTMLElement>('.legend, .street-card'),
          rafId: 0,
        };

        if (sheetEl) {
          sheetEl.style.height = `${initialCap}px`;
          sheetEl.style.transform = `translate3d(0, ${initialCap - startHeight}px, 0)`;
        }

        event.currentTarget.setPointerCapture(event.pointerId);
        setDragFlags({
          compact: viewRef.current === 'explore' && startHeight > 0 && startHeight <= 116,
          hideFabs: startHeight > totalH * 0.62,
          hideMapCard: startHeight > totalH * 0.56,
        });
        setDragging(true);
      },
      onPointerMove(event: ReactPointerEvent<HTMLElement>) {
        const d = drag.current;
        if (!d.active) return;
        d.latestY = event.clientY;
        if (d.rafId === 0) {
          d.rafId = requestAnimationFrame(applyDragFrame);
        }
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onClick(event: ReactMouseEvent<HTMLElement>) {
        if ((!wideRef.current && !isLandscapeRef.current) || (event.target as HTMLElement).closest('button')) return;
        onToggleDrawerRef.current();
      },
    }),
    [appHeight, applyDragFrame, computeBelowTop, finish, measureContentHeight],
  );

  const trackView = useCallback((nextView: View) => {
    viewRef.current = nextView;
  }, []);

  return useMemo(
    () => ({
      dragging,
      handleProps,
      hideFabs,
      isCompact,
      setHeight,
      sheetHeightRef: heightRef,
      sheetPx,
      snapPoints,
      hideMapCard,
      trackView,
    }),
    [dragging, handleProps, hideFabs, isCompact, setHeight, sheetPx, snapPoints, hideMapCard, trackView],
  );
}
