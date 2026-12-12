"use client";

import { IndiaIssueMap } from './ui/3d-india-map';

export function IndiaMapDemo() {
  return (
    <section className="mx-auto w-full max-w-[1164px] px-4 py-8 sm:px-6 lg:px-0">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#39704e]">
            LIVE CIVIC MAP
          </p>
          <h2 className="mt-1 text-2xl font-normal tracking-tight text-[#26392e] sm:text-3xl">
            Reported across India<span className="text-[#dc754e]">.</span>
          </h2>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-[#737c73]">
          Drag to rotate, scroll or pinch to zoom, and click any pin to inspect an issue and its assigned agency.
        </p>
      </div>

      <IndiaIssueMap />
    </section>
  );
}

export default IndiaMapDemo;
