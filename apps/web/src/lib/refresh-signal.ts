import { createContext } from "react";

/**
 * Goes up by one whenever the page should fetch newer data. Lets a screen
 * tell a feature it only knows as a slot (features do not import each
 * other) that something changed, without a second live connection.
 */
export const RefreshSignal = createContext(0);
