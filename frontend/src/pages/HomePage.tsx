import { Bot, GitCompareArrows, LayoutGrid, Sparkles } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { HomeHero } from "@/components/hero/HomeHero";
import { useAsync } from "@/hooks/useAsync";
import { useOtherOrg } from "@/hooks/useAuth";
import { api } from "@/services/api";

const FEATURES = [
  { to: "/assistant", title: "AI assistant", Icon: Bot, text: "Natural-language questions answered only from the catalog, with a datasheet page behind every number." },
  { to: "/catalog", title: "Catalog", Icon: LayoutGrid, text: "Search and filter modules, developer kits and industrial systems by performance, memory, power and temperature." },
  { to: "/compare", title: "Compare", Icon: GitCompareArrows, text: "Side-by-side specifications in their original units, with non-comparable figures flagged instead of converted." },
  { to: "/recommend", title: "Recommend", Icon: Sparkles, text: "Describe a requirement and see what is confirmed, what cannot be verified, and what is not met." },
];

export default function HomePage() {
  const otherOrg = useOtherOrg();
  const health = useAsync((s) => api.health(s), []);
  const stats = health.data ? { products: health.data.catalog.products, specifications: health.data.catalog.specifications } : null;
  if (otherOrg) return <Navigate to="/assistant" replace />;   // the home page copy is specific to the NVIDIA catalog
  return (
    <>
      <HomeHero stats={stats} />
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-label="What you can do">
        <p className="eyebrow mb-3">Built for sourcing decisions</p>
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">From question to a datasheet-backed answer</h2>
        <div className="stagger mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ to, title, Icon, text }) => (
            <Link key={to} to={to} data-cursor="card" className="surface-interactive group block p-6">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent-strong transition group-hover:bg-accent group-hover:text-accent-on"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-5 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
