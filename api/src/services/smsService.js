const TIMEOUT_MS = 10000;

// Every provider has the same shape: send(phone, text). `demo` keeps messages in memory.
export function createSms(config, fetcher = fetch) {
  if (config.smsProvider === 'termii') {
    return {
      isOn: true,
      async send(to, sms) {
        const { apiKey, baseUrl, sender } = config.termii;
        const res = await fetcher(`${baseUrl.replace(/\/$/, '')}/api/sms/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // `dnd` is the route for one-time codes. It must be switched on in the Termii account.
          body: JSON.stringify({ api_key: apiKey, to, from: sender, sms, type: 'plain', channel: 'dnd' }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error('SMS provider refused the message');
      },
    };
  }
  if (config.smsProvider === 'demo') return { isOn: true, async send() {} };
  return { isOn: false, async send() {} };
}
