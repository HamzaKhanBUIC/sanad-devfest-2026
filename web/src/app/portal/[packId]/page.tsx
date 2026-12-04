"use client";

import { use } from "react";
import { SectorPortal } from "@/components/sector-portal";

export default function PortalPage({
  params,
}: {
  params: Promise<{ packId: string }>;
}) {
  const { packId } = use(params);
  return <SectorPortal key={packId} packId={packId} />;
}
