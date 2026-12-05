"use client";

import dynamic from "next/dynamic";

// MapLibre needs the browser (WebGL), so the preview is not server-rendered.
export const HomeMapLoader = dynamic(() => import("./HomeMap"), { ssr: false });
