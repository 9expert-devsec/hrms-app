"use client";

import { useEffect, useMemo, useRef } from "react";
import { Panel, ReactFlow, useReactFlow, useViewport } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize2, Minus, Plus } from "lucide-react";
import { NODE_TYPES } from "./OrgNodes";

export const MIN_ZOOM = 0.4;
const TOP = 52; // room for the hint above the chart
const SIDE = 12;

/** Actual size, centred, chart top at the top; smaller only if the chart is wider than the canvas. */
function homeViewport({ trunk, halfWidth }, width) {
  const zoom = Math.max(MIN_ZOOM, Math.min(1, (width / 2 - SIDE) / (halfWidth || 1)));
  return { x: width / 2 - trunk * zoom, y: TOP, zoom };
}

function toFlowNodes({ nodes, lines }) {
  return [
    { id: "connectors", type: "connectors", position: { x: 0, y: 0 }, width: 1, height: 1, data: { lines } },
    ...nodes.map(({ x, y, ...node }) => ({ ...node, position: { x, y } })),
  ];
}

/**
 * The chart itself. `homeKey` — go back to the starting view when it changes;
 * `focus` — { spot, n }: centre on a spot each time `n` changes.
 */
export default function OrgCanvas({ layout, width, homeKey, focus }) {
  const flow = useReactFlow();
  const nodes = useMemo(() => toFlowNodes(layout), [layout]);

  const latest = useRef(layout);
  latest.current = layout;

  const shownKey = useRef(homeKey);
  useEffect(() => {
    if (shownKey.current === homeKey) return;
    shownKey.current = homeKey;
    flow.setViewport(homeViewport(latest.current, width));
  }, [homeKey, width, flow]);

  // Declared after the effect above: a search match wins over the starting view.
  useEffect(() => {
    const spot = focus && latest.current.spots.find((s) => s.key === focus.key);
    if (spot) flow.setCenter(spot.x, spot.y, { zoom: flow.getZoom(), duration: 400 });
  }, [focus, flow]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={[]}
      nodeTypes={NODE_TYPES}
      defaultViewport={homeViewport(layout, width)}
      minZoom={MIN_ZOOM}
      maxZoom={2}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      elementsSelectable={false}
      panOnScroll
      zoomOnDoubleClick={false}
      proOptions={{ hideAttribution: true }}
    >
      {/* z-0: behind the cards, which slide over it when the chart is scrolled. */}
      <Panel position="top-left" className="pointer-events-none !z-0 !m-0 max-w-full px-6 pt-4 text-[11px] leading-[17px] text-[#8592A6]">
        คลิกชื่อเพื่อเปิดโปรไฟล์ · คลิกหัวการ์ดแผนกเพื่อยุบ/ขยาย · ลากหรือ scroll เพื่อเลื่อน · Ctrl + scroll เพื่อซูม
      </Panel>
      <ZoomControls />
    </ReactFlow>
  );
}

function ZoomControls() {
  const flow = useReactFlow();
  const { zoom } = useViewport();
  const button = "flex h-[34px] w-10 items-center justify-center text-[#0D1B2A] hover:bg-[#F5F8FF]";
  return (
    <Panel position="bottom-left" className="!m-0 !mb-5 !ml-5 overflow-hidden rounded-xl border border-[#E6EBF2] bg-white shadow-[0_2px_8px_rgba(13,27,42,0.06)]">
      <button type="button" aria-label="ซูมเข้า" className={button} onClick={() => flow.zoomIn({ duration: 150 })}><Plus size={15} /></button>
      <div className="flex h-6 items-center justify-center text-[10.5px] font-medium text-[#5E6A7E]">{Math.round(zoom * 100)}%</div>
      <button type="button" aria-label="ซูมออก" className={button} onClick={() => flow.zoomOut({ duration: 150 })}><Minus size={15} /></button>
      <button type="button" aria-label="แสดงทั้งผัง" title="แสดงทั้งผัง" className={button} onClick={() => flow.fitView({ padding: 0.05, minZoom: MIN_ZOOM, maxZoom: 1, duration: 300 })}><Maximize2 size={13} /></button>
    </Panel>
  );
}
