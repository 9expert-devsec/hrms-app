import { toPng } from "html-to-image";
import { getViewportForBounds } from "@xyflow/react";

const PADDING = 40;

/**
 * Downloads the whole chart as it is now (collapsed cards, filter), whatever
 * part is on screen. Only the viewport layer is captured, so the controls and
 * the hint are left out.
 */
export async function exportChartPng(viewportEl, bounds) {
  const width = Math.ceil(bounds.width) + PADDING * 2;
  const height = Math.ceil(bounds.height) + PADDING * 2;
  const { x, y, zoom } = getViewportForBounds(bounds, width, height, 1, 1, 0);

  const dataUrl = await toPng(viewportEl, {
    width,
    height,
    pixelRatio: 2,
    backgroundColor: "#F8FAFD",
    cacheBust: true,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${x}px, ${y}px) scale(${zoom})` },
  });

  const link = document.createElement("a");
  link.download = `9expert-orgchart-${new Date().toLocaleDateString("en-CA")}.png`;
  link.href = dataUrl;
  link.click();
}
