import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import '@aws-amplify/ui-react/styles.css';
import outputs from '../amplify_outputs.json';
import App from './App';

Amplify.configure(outputs);
const existing = Amplify.getConfig();
Amplify.configure({
  ...existing,
  API: {
    ...existing.API,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    REST: (outputs as any).custom?.API,
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
