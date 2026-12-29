/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ReactNode } from "react";
import { NeonAuthUIProvider } from "@neondatabase/neon-js/auth/react";
import { authClient } from "../../lib/auth";

/** Gives Neon Auth UI components their context. Loaded only when a page needs it. */
export default function AuthUIProvider({ children }: { children: ReactNode }) {
    return (
        <NeonAuthUIProvider
            authClient={authClient as any}
            defaultTheme="dark"
            social={{ providers: ["google", "github"] }}
        >
            {children}
        </NeonAuthUIProvider>
    );
}
