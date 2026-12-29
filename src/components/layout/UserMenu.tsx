import { UserButton } from "@neondatabase/neon-js/auth/react";

/** The account menu in the navbar. Loaded only when a user is signed in. */
export default function UserMenu() {
    return <UserButton size="icon" />;
}
