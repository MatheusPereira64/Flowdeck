import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AgendaPage } from './pages/AgendaPage';
import { AgentsPage } from './pages/AgentsPage';
import { BoardPage } from './pages/BoardPage';
import { BoardsPage } from './pages/BoardsPage';
import { ChatPage } from './pages/ChatPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { DrawingsPage } from './pages/DrawingsPage';
import { PlanTreesPage } from './pages/PlanTreesPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { DashboardPage } from './pages/DashboardPage';
import { DataPage } from './pages/DataPage';

// Editores pesados (Excalidraw / React Flow) carregados sob demanda
const DrawingEditorPage = lazy(() => import('./pages/DrawingEditorPage').then((m) => ({ default: m.DrawingEditorPage })));
const PlanTreeEditorPage = lazy(() => import('./pages/PlanTreeEditorPage').then((m) => ({ default: m.PlanTreeEditorPage })));
const loading = <div className="p-6 text-sm text-zinc-500">Carregando editor...</div>;

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/today" replace />} />
        <Route path="/today" element={<TodayPage />} />
        <Route path="/boards" element={<BoardsPage />} />
        <Route path="/boards/:id" element={<BoardPage />} />
        <Route path="/agenda" element={<AgendaPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/drawings" element={<DrawingsPage />} />
        <Route path="/drawings/:id" element={<Suspense fallback={loading}><DrawingEditorPage /></Suspense>} />
        <Route path="/plans" element={<PlanTreesPage />} />
        <Route path="/plans/:id" element={<Suspense fallback={loading}><PlanTreeEditorPage /></Suspense>} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:id" element={<ChatPage key="chat" />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/documents/:id" element={<DocumentsPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="*" element={<Navigate to="/boards" replace />} />
      </Route>
    </Routes>
  );
}
