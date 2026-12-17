import React from 'react';
import ReactDOM from 'react-dom/client';
import '@flightworks/sigma-ui/style.css';
import '@flightworks/sigma-map/style.css';
import '@flightworks/sigma-command/style.css';
import './index.css';
import './hmi/ui/style.css';
import App from './App';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(error => {
    console.error('FakeMS service worker registration failed', error);
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const Catalog=React.lazy(()=>import('./components/Catalog'));
const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    {new URLSearchParams(location.search).get("hmi")==="catalog" ? <React.Suspense fallback="Loading…"><Catalog/></React.Suspense> : <App/>}
  </React.StrictMode>
);
