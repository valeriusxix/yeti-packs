import '@fontsource-variable/climate-crisis';
import '@fontsource-variable/hanken-grotesk';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { WalletMenu } from './WalletMenu.js';
import { WalletProvider } from './lib/wallet.js';
import { Make } from './pages/Make.js';
import { Mine } from './pages/Mine.js';
import { Open } from './pages/Open.js';
import './styles.css';

const pages: Record<string, () => React.JSX.Element> = { '/open': Open, '/packs': Mine };
const Page = pages[window.location.pathname.replace(/\/$/, '')] ?? Make;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProvider>
      <nav className="top">
        <a className="logo" href="/">
          <img src="/logo.svg" alt="Yeti Packs" width="154" height="58" />
        </a>
        <a href="/packs">My packs</a>
        <WalletMenu />
      </nav>
      <Page />
    </WalletProvider>
    <footer>
      <p>Play money on Sui's test network. The cards have no cash value, and nothing here is financial advice.</p>
    </footer>
  </StrictMode>,
);
