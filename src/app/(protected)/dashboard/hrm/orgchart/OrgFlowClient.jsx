// src/app/(protected)/dashboard/hrm/orgchart/OrgFlowClient.jsx
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { PAGE_BG } from "../../../../../components/hr/hrUi";
import { exportChartPng } from "./exportPng";
import { layoutOrgChart } from "./orgLayout";
import OrgCanvas from "./OrgCanvas";
import { OrgChartContext } from "./OrgNodes";
import OrgToolbar from "./OrgToolbar";

/** Below this canvas width four columns would be unreadable: use two. */
const TWO_COLUMN_WIDTH = 560;

const uniquePeople = (spots) => new Set(spots.map((s) => s.person.id)).size;

function findSpots(spots, query) {
  const q = query.trim().toLowerCase();
  return q ? spots.filter((s) => s.person.search.includes(q)) : [];
}

export default function OrgFlowClient(props) {
  return (
    <ReactFlowProvider>
      <OrgChart {...props} />
    </ReactFlowProvider>
  );
}

function OrgChart({ chart, canAssignHeads }) {
  const flow = useReactFlow();
  const canvasRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [deptId, setDeptId] = useState("");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [focus, setFocus] = useState(null); // a new object each time = centre again
  const [resets, setResets] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, []);

  const perRow = width && width < TWO_COLUMN_WIDTH ? 2 : 4;
  const layoutFor = useCallback(
    (dept, closed) =>
      layoutOrgChart(
        { executives: chart.executives, departments: chart.departments.filter((d) => !dept || d.id === dept) },
        { collapsed: closed, perRow }
      ),
    [chart, perRow]
  );
  const layout = useMemo(() => layoutFor(deptId, collapsed), [layoutFor, deptId, collapsed]);
  const matches = useMemo(() => findSpots(layout.spots, query), [layout, query]);
  const current = matches[index] || null;

  const onToggle = useCallback((id) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  /** Make the i-th match current: open its card and centre on it. */
  const showMatch = (found, i) => {
    const spot = found[i];
    setIndex(i);
    if (!spot) return;
    if (spot.deptId && collapsed.has(spot.deptId)) onToggle(spot.deptId);
    setFocus({ key: spot.key });
  };

  const onQuery = (value) => {
    setQuery(value);
    showMatch(findSpots(layout.spots, value), 0);
  };

  const onStep = (step) => {
    if (matches.length) showMatch(matches, (index + step + matches.length) % matches.length);
  };

  const onDept = (id) => {
    setDeptId(id);
    showMatch(findSpots(layoutFor(id, collapsed).spots, query), 0);
  };

  const setAll = (ids) => {
    setCollapsed(new Set(ids));
    setResets((n) => n + 1);
  };

  const onExport = async () => {
    setExporting(true);
    setError("");
    try {
      await exportChartPng(canvasRef.current.querySelector(".react-flow__viewport"), flow.getNodesBounds(flow.getNodes()));
    } catch (e) {
      console.error("Org chart export failed", e);
      setError("สร้างไฟล์ PNG ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setExporting(false);
    }
  };

  const context = useMemo(
    () => ({ activeKey: current?.key ?? null, onToggle, canAssignHeads }),
    [current?.key, onToggle, canAssignHeads]
  );

  return (
    // Fills <main> exactly (100dvh minus the 64 px topbar); grows when the canvas hits its minimum.
    <div className="-m-6 flex min-h-[calc(100dvh-4rem)] flex-col gap-4 px-4 py-4 md:px-8 md:py-7" style={PAGE_BG}>
      <OrgToolbar
        search={{ query, people: uniquePeople(matches), total: matches.length, index }}
        onQuery={onQuery}
        onStep={onStep}
        departments={chart.departments}
        deptId={deptId}
        onDept={onDept}
        counts={{ people: uniquePeople(layout.spots), departments: deptId ? 1 : chart.departments.length }}
        onCollapseAll={() => setAll(chart.departments.map((d) => d.id))}
        onExpandAll={() => setAll([])}
        onExport={onExport}
        exporting={exporting}
      />
      {error && <p role="alert" className="m-0 text-[13px] text-[#B91C1C]">{error}</p>}
      <div className="relative min-h-[560px] flex-1 overflow-hidden rounded-[20px] border border-[#E6EBF2] bg-[#F8FAFD]">
        <div ref={canvasRef} className="absolute inset-0">
          {width > 0 && (
            <OrgChartContext.Provider value={context}>
              <OrgCanvas layout={layout} width={width} homeKey={`${width}|${deptId}|${resets}`} focus={focus} />
            </OrgChartContext.Provider>
          )}
        </div>
      </div>
    </div>
  );
}
