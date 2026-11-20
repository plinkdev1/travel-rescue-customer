/**
 * The product version shown in the app. It is written in one place — the root
 * package.json — and read from there, so the screens cannot drift from it.
 */
import root from "../../../package.json";

export const APP_VERSION: string = root.version;
