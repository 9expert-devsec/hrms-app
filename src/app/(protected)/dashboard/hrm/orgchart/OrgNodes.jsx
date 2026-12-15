"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import Avatar from "../../../../../components/Avatar";
import { initialsOf } from "../../../../../components/PersonAvatar";

/**
 * The three React Flow node types. Every fixed height here (h-[38px],
 * h-[68px] …) is a number in orgLayout.js — change them together.
 */

/** { activeKey, onToggle(deptId), canAssignHeads } */
export const OrgChartContext = createContext({ activeKey: null, onToggle: () => {}, canAssignHeads: false });

const profileUrl = (id) => `/dashboard/hrm/employee-profile?id=${id}`;

/** A colour mixed into white, as plain hex (safe for the PNG export). */
function tint(hex, amount) {
  const mix = (i) => Math.round(255 + (parseInt(hex.slice(i, i + 2), 16) - 255) * amount);
  return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, "0")).join("")}`;
}

/** A clickable person. The current search match gets the lime frame. */
function PersonLink({ spotKey, person, className, activeClass, children }) {
  const active = useContext(OrgChartContext).activeKey === spotKey;
  return (
    <Link
      href={profileUrl(person.id)}
      prefetch={false}
      draggable={false}
      title={`${person.name} · ${person.position}`}
      data-spot={spotKey}
      data-active={active || undefined}
      className={`pointer-events-auto flex items-center border-2 no-underline ${className} ${active ? activeClass : ""}`}
    >
      {children}
    </Link>
  );
}

function Photo({ person, size, className, style }) {
  const initials = (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.34), ...style }}>
      {initialsOf(person.name)}
    </span>
  );
  return <Avatar src={person.photoUrl} crop={person.photoCrop} size={size} fallback={initials} className={className} style={style} />;
}

const EXECUTIVE_STYLE = {
  CEO: { border: "border-[#D4F73F]", pill: "bg-[#D4F73F] text-[#0D1B2A]" },
  COO: { border: "border-[#2486FF]", pill: "bg-[#2486FF] text-white" },
};

function ExecutiveNode({ id, data: { role, person } }) {
  const look = EXECUTIVE_STYLE[role];
  return (
    <PersonLink
      spotKey={`${id}:${person.id}`}
      person={person}
      className={`h-[82px] w-[250px] gap-3 rounded-2xl bg-[linear-gradient(90deg,#0D1B2A,#1A3A5C)] pl-[13px] pr-3 shadow-[0_6px_16px_rgba(13,27,42,0.18)] ${look.border}`}
      activeClass="ring-4 ring-[#B8DB1F]"
    >
      <Photo person={person} size={48} className={`border-2 bg-[#2486FF] text-white ${look.border}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold leading-[20px] text-white">{person.name}</span>
        <span className="block truncate text-[11px] leading-[16px] text-[#A9B8CC]">{person.position}</span>
        <span className={`mt-0.5 inline-flex h-[17px] items-center rounded-full px-2 text-[9.5px] font-bold leading-none ${look.pill}`}>{role}</span>
      </span>
    </PersonLink>
  );
}

const ROW_ACTIVE = "!border-[#B8DB1F] !bg-[#F7FDE0]";

function HeadRow({ dept }) {
  return (
    <PersonLink
      spotKey={`${dept.id}:${dept.head.id}`}
      person={dept.head}
      className="h-[68px] gap-2.5 rounded-xl border-transparent bg-[var(--dept-8)] px-1.5"
      activeClass={ROW_ACTIVE}
    >
      <Photo person={dept.head} size={38} className="border-2 border-[var(--dept)] bg-white text-[var(--dept)]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold leading-[19px] text-[#0D1B2A]">{dept.head.name}</span>
        <span className="block truncate text-[11px] leading-[16px] text-[#5E6A7E]">{dept.head.position}</span>
        <span className="mt-0.5 flex h-[17px] w-fit items-center rounded-[5px] bg-[var(--dept)] px-2 text-[10px] font-semibold leading-none text-white">หัวหน้า</span>
      </span>
    </PersonLink>
  );
}

function NoHeadBox() {
  const { canAssignHeads } = useContext(OrgChartContext);
  return (
    <div className="flex h-[50px] flex-col justify-center rounded-xl border border-dashed border-[#F5A524] bg-[#FFF8EB] px-2.5">
      <span className="truncate text-[11.5px] font-medium leading-[17px] text-[#B45309]">ยังไม่ได้กำหนดหัวหน้าแผนก</span>
      {canAssignHeads && (
        <Link
          href="/dashboard/settings/department-head"
          prefetch={false}
          draggable={false}
          className="pointer-events-auto truncate text-[11px] leading-[16px] text-[#005CFF] no-underline hover:underline"
        >
          ตั้งค่าที่ “กำหนดหัวหน้าแผนก” →
        </Link>
      )}
    </div>
  );
}

function MemberRow({ dept, person }) {
  return (
    <PersonLink
      spotKey={`${dept.id}:${person.id}`}
      person={person}
      className="h-[40px] gap-2.5 rounded-[10px] border-transparent px-1.5 hover:bg-[#F5F8FF]"
      activeClass={ROW_ACTIVE}
    >
      <Photo person={person} size={30} className="bg-[var(--dept-12)] text-[var(--dept)]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium leading-[18px] text-[#0D1B2A]">{person.name}</span>
        <span className="block truncate text-[11px] leading-[15px] text-[#5E6A7E]">{person.position}</span>
      </span>
    </PersonLink>
  );
}

function DepartmentNode({ data: { dept, collapsed } }) {
  const { onToggle } = useContext(OrgChartContext);
  const Chevron = collapsed ? ChevronDown : ChevronUp;
  const count = dept.members.length + (dept.head ? 1 : 0);
  return (
    <section
      aria-label={dept.name}
      className="w-[244px] overflow-hidden rounded-2xl border border-[#E6EBF2] bg-white shadow-[0_2px_8px_rgba(13,27,42,0.06)]"
      style={{ "--dept": dept.color, "--dept-8": tint(dept.color, 0.08), "--dept-12": tint(dept.color, 0.12) }}
    >
      <button
        type="button"
        onClick={() => onToggle(dept.id)}
        aria-expanded={!collapsed}
        title={dept.name}
        className="pointer-events-auto flex h-[38px] w-full items-center gap-1.5 bg-[var(--dept)] pl-3.5 pr-2.5 text-left text-white focus-visible:!ring-inset focus-visible:!ring-white focus-visible:!ring-offset-0"
      >
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-[20px]">{dept.name}</span>
        <span className="flex h-[18px] shrink-0 items-center rounded-full bg-white/[0.22] px-2 text-[11px] font-semibold leading-none">{count} คน</span>
        <Chevron size={16} className="shrink-0" aria-hidden />
      </button>
      <div className="flex flex-col gap-[2px] p-[10px]">
        {dept.head ? <HeadRow dept={dept} /> : <NoHeadBox />}
        {!collapsed && dept.members.map((person) => <MemberRow key={person.id} dept={dept} person={person} />)}
        {collapsed && dept.members.length > 0 && (
          <div className="flex h-[29px] items-center justify-center rounded-[10px] bg-[#F1F4F9] text-[11px] text-[#5E6A7E]">
            +{dept.members.length} คน · กดหัวการ์ดเพื่อขยาย
          </div>
        )}
      </div>
    </section>
  );
}

/** Every line of the chart in one drawing, so no segment is drawn twice. */
function ConnectorsNode({ data: { lines } }) {
  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
      <path d={lines.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join("")} fill="none" stroke="#BFCDE0" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

export const NODE_TYPES = { executive: ExecutiveNode, department: DepartmentNode, connectors: ConnectorsNode };
