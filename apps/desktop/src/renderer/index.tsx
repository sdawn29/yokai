import { createRoot } from 'react-dom/client';
import { WorkbenchApp } from './workbench';
import './style.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing workbench root');
createRoot(container).render(<WorkbenchApp />);
