import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { AdminContentManager } from './components/AdminContentManager';
import { UniversityMaterials } from './components/UniversityMaterials';
import UniversityChat from './components/UniversityChat';
import GradingInterface from './components/GradingInterface';
import { KakaoCallback } from './components/KakaoCallback';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/home" element={<LandingPage />} />
        <Route path="/materials" element={<UniversityMaterials />} />
        <Route path="/admin" element={<AdminContentManager />} />
        <Route path="/chat" element={<UniversityChat />} />
        <Route path="/grading" element={<GradingInterface />} />
        <Route path="/oauth/callback/kakao" element={<KakaoCallback />} />
      </Routes>
    </Router>
  );
}

export default App;
