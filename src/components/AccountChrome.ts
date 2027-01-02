// Gives the shared header the signed-in person's picture and the way to open account settings,
// without threading props through every screen.
import { createContext } from 'react';
export interface AccountChromeValue { avatarUrl: string | null; onAccount?: () => void }
export const AccountChrome = createContext<AccountChromeValue>({ avatarUrl: null });
