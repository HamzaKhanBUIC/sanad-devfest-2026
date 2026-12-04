"use client";

import { use } from "react";
import { CitizenPortal } from "@/components/citizen-portal";

export default function CitizenCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <CitizenPortal sessionId={id} />;
}
