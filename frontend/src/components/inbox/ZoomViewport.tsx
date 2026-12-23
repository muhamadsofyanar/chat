// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Box } from '@mui/material';

// Keep the visible point under the centre of the viewport across zoom and resize.
// A scrollable surface keeps touch, keyboard and trackpad panning native.
export default function ZoomViewport({ zoom, children }: { zoom: number; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const focus = useRef({ x: .5, y: .5 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const node = area.current!;
    if (zoom === 1) focus.current = { x: .5, y: .5 };
    const align = () => {
      node.scrollLeft = node.scrollWidth * focus.current.x - node.clientWidth / 2;
      node.scrollTop = node.scrollHeight * focus.current.y - node.clientHeight / 2;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(node);
    return () => observer.disconnect();
  }, [zoom]);

  return (
    <Box ref={area} data-zoom-viewport={zoom} tabIndex={zoom > 1 ? 0 : -1}
      onScroll={({ currentTarget: node }) => {
        if (zoom === 1 || !node.clientWidth || !node.clientHeight) return;
        const anchor = (offset: number, size: number, total: number) =>
          Math.abs(offset - (total - size) / 2) <= 1 ? .5 : (offset + size / 2) / total;
        focus.current = { x: anchor(node.scrollLeft, node.clientWidth, node.scrollWidth),
          y: anchor(node.scrollTop, node.clientHeight, node.scrollHeight) };
      }}
      onDragStart={event => event.preventDefault()}
      onPointerDown={({ currentTarget: node, target, pointerType, button, pointerId, clientX, clientY }) => {
        if (zoom === 1 || pointerType !== 'mouse' || button !== 0) return;
        (target instanceof Element ? target : node).setPointerCapture(pointerId);
        drag.current = { x: node.scrollLeft + clientX, y: node.scrollTop + clientY };
      }}
      onPointerMove={({ currentTarget: node, clientX, clientY }) => {
        if (!drag.current) return;
        node.scrollLeft = drag.current.x - clientX;
        node.scrollTop = drag.current.y - clientY;
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      sx={{ minWidth: 0, minHeight: 0, width: '100%', height: '100%', overflow: 'auto',
        scrollbarWidth: 'none', overflowAnchor: 'none', overscrollBehavior: 'contain', userSelect: 'none',
        cursor: zoom > 1 ? 'grab' : undefined, '&:active': { cursor: zoom > 1 ? 'grabbing' : undefined } }}>
      <Box sx={{ width: `${100 * zoom}%`, height: `${100 * zoom}%` }}>{children}</Box>
    </Box>
  );
}
