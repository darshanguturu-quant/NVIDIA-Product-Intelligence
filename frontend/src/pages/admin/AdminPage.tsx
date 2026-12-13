import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { useMe } from "@/hooks/useAuth";
import AnalyticsPanel from "./AnalyticsPanel";
import DocumentsPanel from "./DocumentsPanel";
import EvaluationPanel from "./EvaluationPanel";
import TeamPanel from "./TeamPanel";

const TABS = { analytics: ["Analytics", AnalyticsPanel], documents: ["Documents", DocumentsPanel], evaluation: ["AI evaluation", EvaluationPanel], team: ["Team & assistant", TeamPanel] } as const;

export default function AdminPage() {
  const me = useMe();
  const [tab, setTab] = useState<keyof typeof TABS>("analytics");
  if (!me?.authenticated || me.role !== "admin") {
    return <EmptyState title="Administrator sign-in needed" action={<Link to="/login"><Button>Sign in</Button></Link>}>Analytics, documents and team settings are available to your organization's administrators.</EmptyState>;
  }
  const Panel = TABS[tab][1];
  return (
    <>
      <PageHeader eyebrow="Admin" title={me.org_name} subtitle="Everything here is limited to your organization." />
      <div role="tablist" aria-label="Admin sections" className="mb-5 flex flex-wrap gap-2">
        {Object.entries(TABS).map(([k, [label]]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "dark" : "secondary"} onClick={() => setTab(k as keyof typeof TABS)}>{label}</Button>)}
      </div>
      <Panel />
    </>
  );
}
