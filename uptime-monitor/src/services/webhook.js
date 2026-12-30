import axios from 'axios';

export async function sendAlert(monitor, status, detail) {
  if (!monitor.webhook_url) return;
  const message = `${status === 'DOWN' ? '🔴' : '🟢'} ${monitor.name} is ${status} (${detail}) ${monitor.url}`;
  try {
    // Slack reads "text", Discord reads "content"
    await axios.post(monitor.webhook_url, { text: message, content: message }, { timeout: 5000 });
  } catch (err) {
    console.error(`Webhook failed for monitor ${monitor.id}: ${err.message}`);
  }
}
