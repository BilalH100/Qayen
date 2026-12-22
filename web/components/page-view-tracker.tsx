"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { BASE_URL } from "@/utils/api";

export function PageViewTracker() {
  const pathname = usePathname();
  const lastRecordedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === "/admin" || pathname === "/profile" ||
      pathname.startsWith("/pharmacy/") && pathname.endsWith("/dashboard")) {
      return;
    }
    if (lastRecordedPath.current === pathname) return;
    lastRecordedPath.current = pathname;

    fetch(`${BASE_URL}/stats/page-view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).then((response) => {
      if (!response.ok) {
        console.error("Could not record page view:", response.status);
      }
    }).catch((error: unknown) => {
      console.error("Could not record page view:", error);
    });
  }, [pathname]);

  return null;
}
