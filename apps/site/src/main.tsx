import { createRoot, hydrateRoot } from 'react-dom/client';
import { Page } from './page';
import './style.css';

const root = document.getElementById('root')!;
// The dev server has no prerendered page to take over.
if (root.firstElementChild) hydrateRoot(root, <Page />);
else createRoot(root).render(<Page />);
