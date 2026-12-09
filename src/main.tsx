import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RulesView } from './ui/RulesView';
import './ui/rules-view.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RulesView />
  </StrictMode>,
);
