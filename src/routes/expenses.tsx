import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { ExpenseClaims } from "@/components/hr/expense-claims";
import { APP_TITLE } from "@/config/company";

const title = `Expense Claims — ${APP_TITLE}`;
const description = "Submit and approve out-of-pocket company bills (tea, courier, office supplies) with receipt photos and payroll or cash/bank settlement.";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell title="Expense Claims" breadcrumbs={["People", "Expense Claims"]}>
      <div className="space-y-5">
        <ExpenseClaims />
      </div>
    </AppShell>
  ),
});
