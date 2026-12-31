import { getLiveness, getReadiness } from '../services/healthService.js';

export function healthRoutes({ config, version, isDbReady }) {
  return [
    {
      method: 'GET',
      path: '/health',
      summary: 'Is the API running?',
      access: 'public',
      handler: (_req, res) => {
        res.json(getLiveness({ config, version }));
      },
    },
    {
      method: 'GET',
      path: '/health/ready',
      summary: 'Can the API reach its database?',
      access: 'public',
      handler: async (_req, res) => {
        const result = await getReadiness({ config, version, isDbReady });
        res.status(result.status === 'ok' ? 200 : 503).json(result);
      },
    },
  ];
}
