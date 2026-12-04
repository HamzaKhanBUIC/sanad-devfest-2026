"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrBadge({ url, size = 132 }: { url: string; size?: number }) {
  const [svgMarkup, setSvgMarkup] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toString(url, {
      type: "svg",
      width: size,
      margin: 1,
      color: {
        dark: "#0F172A",
        light: "#FFFFFF",
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [url, size]);

  if (!svgMarkup) {
    return (
      <div
        style={{ width: size, height: size }}
        className="animate-pulse rounded-xl bg-slate-200"
      />
    );
  }

  return (
    <div
      className="inline-block overflow-hidden rounded-xl border border-slate-300 bg-white p-1.5"
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
