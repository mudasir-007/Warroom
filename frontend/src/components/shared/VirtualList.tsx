import { useRef, useState, type ReactNode } from "react";

interface VirtualListProps<T> {
  items: T[];
  estimateRowHeight: number;
  maxHeight: number;
  overscan?: number;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => ReactNode;
}

/**
 * Lightweight fixed-height window virtualizer for long evidence/timeline lists.
 * Falls back to full rendering when list length <= 25 for smoother variable-height expansion.
 */
export function VirtualList<T>({
  items,
  estimateRowHeight,
  maxHeight,
  overscan = 5,
  getKey,
  renderRow,
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  if (items.length <= 25) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight, overflowY: "auto" }}>
        {items.map((item, index) => (
          <div key={getKey(item, index)}>{renderRow(item, index)}</div>
        ))}
      </div>
    );
  }

  const totalHeight = items.length * estimateRowHeight;
  const startIndex = Math.max(0, Math.floor(scrollTop / estimateRowHeight) - overscan);
  const visibleCount = Math.ceil(maxHeight / estimateRowHeight) + overscan * 2;
  const endIndex = Math.min(items.length, startIndex + visibleCount);
  const offsetY = startIndex * estimateRowHeight;

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ maxHeight, overflowY: "auto", position: "relative" }}
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            transform: `translateY(${offsetY}px)`,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {items.slice(startIndex, endIndex).map((item, idx) => (
            <div key={getKey(item, startIndex + idx)}>{renderRow(item, startIndex + idx)}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
