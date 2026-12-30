# TaskPulse — To-Do List with Notifications & Email Reminders

A full-stack To-Do List web application with real-time task persistence, scheduled browser push notifications, in-app activity alerts, and Gmail email reminders.

## Features

- **Smart Task Management**: Create, categorize (`work`, `personal`, `urgent`, `health`, `shopping`), prioritize (`low`, `medium`, `high`), filter, and search tasks.
- **Browser & In-App Notifications**: Schedule reminder times (with quick presets like *In 1 min*, *In 15 min*, *Tomorrow 9 AM*), receive native browser desktop notifications, optional audio chimes, and manage alerts in the Notification Drawer.
- **Email Reminders & Digests**: Send individual task reminder emails or a full active-task digest via Gmail (with explicit confirmation preview) or open directly in your mail client.
- **Google Sign-In & Cloud Sync**: Per-user data isolation secured with Firestore security rules.

## Local Development

```bash
bun install
cp .env.example .env
# Optional: set VITE_GOOGLE_CLIENT_ID in .env for direct Gmail API sending
npm run dev
```

## Production Build

```bash
npm run build
npm start
```
