import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Routes, Route } from 'react-router-dom';
import './index.css';
import { Layout } from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';

const page = (f) => lazy(f);
const Overview = page(() => import('./pages/Overview.jsx'));
const Projects = page(() => import('./pages/Projects.jsx'));
const CreateGame = page(() => import('./pages/CreateGame.jsx'));
const ProjectWorkspace = page(() => import('./pages/ProjectWorkspace.jsx'));
const Pipeline = page(() => import('./pages/Pipeline.jsx'));
const Workforce = page(() => import('./pages/Workforce.jsx'));
const AssetLibrary = page(() => import('./pages/AssetLibrary.jsx'));
const EnvironmentBuilder = page(() => import('./pages/EnvironmentBuilder.jsx'));
const BuildManager = page(() => import('./pages/BuildManager.jsx'));
const QA = page(() => import('./pages/QA.jsx'));
const Approvals = page(() => import('./pages/Approvals.jsx'));
const ActivityLogs = page(() => import('./pages/ActivityLogs.jsx'));
const Integrations = page(() => import('./pages/Integrations.jsx'));
const Settings = page(() => import('./pages/Settings.jsx'));
const Usage = page(() => import('./pages/Usage.jsx'));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:id" element={<ProjectWorkspace />} />
            <Route path="create" element={<CreateGame />} />
            <Route path="pipeline" element={<Pipeline />} />
            <Route path="workforce" element={<Workforce />} />
            <Route path="assets" element={<AssetLibrary />} />
            <Route path="environment" element={<EnvironmentBuilder />} />
            <Route path="builds" element={<BuildManager />} />
            <Route path="qa" element={<QA />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="activity" element={<ActivityLogs />} />
            <Route path="integrations" element={<Integrations />} />
            <Route path="usage" element={<Usage />} />
            <Route path="settings" element={<Settings />} />
          </Route>
        </Routes>
      </Suspense>
    </HashRouter>
  </StrictMode>,
);
