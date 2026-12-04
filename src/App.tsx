import { SellCards } from './shop/SellCards';
import { Drops } from './shop/Drops';
import { AppShell } from './AppShell';
import { BackOffice } from './BackOffice';

export function App() {
  return <AppShell Office={BackOffice} SellCards={SellCards} Drops={Drops} />;
}
