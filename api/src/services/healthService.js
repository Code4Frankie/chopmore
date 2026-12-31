// Liveness: the API process is running. Render uses this one.
export function getLiveness({ config, version }) {
  return { status: 'ok', version, demoMode: config.demoMode };
}

// Readiness: the database answers too. Use this one for monitoring.
export async function getReadiness({ config, version, isDbReady }) {
  const ready = await isDbReady();
  return {
    status: ready ? 'ok' : 'unavailable',
    version,
    demoMode: config.demoMode,
    database: ready ? 'ok' : 'unavailable',
  };
}
