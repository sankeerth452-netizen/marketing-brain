/**
 * The app's own folder. next.config.mjs fills APP_ROOT in when the app is built, so files beside the
 * code are found whichever folder the app was started from; scripts and tests run from it anyway.
 */
export const appRoot = () => process.env.APP_ROOT || process.cwd();
