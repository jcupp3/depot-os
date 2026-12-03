import { SellCards } from './shop/SellCards';
import { AppShell } from './AppShell';
import { BackOffice } from './BackOffice';

export function App() {
  return <AppShell Office={BackOffice} SellCards={SellCards} />;
}
