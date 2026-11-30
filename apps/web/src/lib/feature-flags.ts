/**
 * INNOICA Feature Flags
 * Controls progressive release of modules without deleting or breaking underlying code.
 */

// Controls public & dashboard visibility of the native e-commerce store module.
// Enabled by default in production and development (always true unless explicitly set to 'false').
export const isStoreModuleEnabled = process.env.NEXT_PUBLIC_ENABLE_STORE !== 'false';
