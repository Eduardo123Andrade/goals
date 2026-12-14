import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { RequireAuth } from "./components/RequireAuth";
import { CyclePage } from "./pages/CyclePage";
import { DadosPage } from "./pages/DadosPage";
import { LoginPage } from "./pages/LoginPage";
import { LojaPage } from "./pages/LojaPage";
import { MetasPage } from "./pages/MetasPage";
import { PainelPage } from "./pages/PainelPage";
import { PlanejarPage } from "./pages/PlanejarPage";
import { RegistrarRoutes } from "./pages/RegistrarPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<PainelPage />} />
        <Route path="planejar" element={<PlanejarPage />} />
        <Route path="registrar/*" element={<RegistrarRoutes />} />
        <Route path="metas" element={<MetasPage />} />
        <Route path="metas/:cycleId" element={<CyclePage />} />
        <Route path="loja" element={<LojaPage />} />
        <Route path="dados" element={<DadosPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
