import { company } from "@/config/company";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ModuleLayout } from "@/components/erp/ModuleLayout";
import { gstSections } from "@/components/gst/registry";

export const Route = createFileRoute("/gst")({
  beforeLoad: () => {
    if (!company.gstRegistered) throw redirect({ to: "/" });
  },
  component: () => <ModuleLayout title="GST" base="/gst" sections={gstSections} />,
});
