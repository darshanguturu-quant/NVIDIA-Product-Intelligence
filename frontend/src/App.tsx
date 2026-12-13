import { Suspense, lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { Shell } from "@/components/layout/Shell";
import { Button, EmptyState, Spinner } from "@/components/ui";
import { CustomCursor } from "@/components/ui/CustomCursor";
import AssistantPage from "@/pages/AssistantPage";
import HomePage from "@/pages/HomePage";
import CatalogPage from "@/pages/CatalogPage";
import ComparePage from "@/pages/ComparePage";
import ProductDetailPage from "@/pages/ProductDetailPage";
import RecommendPage from "@/pages/RecommendPage";
import TwinPage from "@/pages/TwinPage";
import CompatibilityPage from "@/pages/CompatibilityPage";
import DiscoverPage from "@/pages/DiscoverPage";
import LoginPage from "@/pages/LoginPage";

const AdminPage = lazy(() => import("@/pages/admin/AdminPage"));
const ArchitecturePage = lazy(() => import("@/pages/ArchitecturePage"));

export default function App() {
  return (
    <>
    <CustomCursor />
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<HomePage />} />
        <Route path="assistant" element={<AssistantPage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="catalog/:id" element={<ProductDetailPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="recommend" element={<RecommendPage />} />
        <Route path="twin" element={<TwinPage />} />
        <Route path="discover" element={<DiscoverPage />} />
        <Route path="compatibility" element={<CompatibilityPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="admin" element={<Suspense fallback={<Spinner />}><AdminPage /></Suspense>} />
        <Route path="architecture" element={<Suspense fallback={<Spinner />}><ArchitecturePage /></Suspense>} />
        <Route path="*" element={<EmptyState title="Page not found" action={<Link to="/"><Button>Go to assistant</Button></Link>}>That page doesn't exist.</EmptyState>} />
      </Route>
    </Routes>
    </>
  );
}
