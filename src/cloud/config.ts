/** App IDs ("client IDs") for the cloud storage services.
 *
 *  Each one comes from registering Flowboard with that service (see README →
 *  Cloud storage). They are public values, not secrets: they only say which
 *  app is asking, and each service only sends sign-ins back to the web
 *  addresses listed in that registration.
 *
 *  The values below are Flowboard's own registrations. A copy of Flowboard on
 *  another web address needs its own (or that address added to these).
 *  A service whose ID is empty shows as "not set up yet" in the Workspace panel.
 *  A build can also take them from VITE_GOOGLE_CLIENT_ID, VITE_ONEDRIVE_CLIENT_ID
 *  and VITE_DROPBOX_CLIENT_ID. */
const env = import.meta.env as Record<string, string | undefined>

export const CLIENT_IDS = {
  // Google Cloud project "Flowboard" (flowboard-516618), Web client.
  gdrive: env.VITE_GOOGLE_CLIENT_ID ?? '187722631885-f5fsf9kgbc6o93r7rc71pr27mt60g1jm.apps.googleusercontent.com',
  // Not registered yet.
  onedrive: env.VITE_ONEDRIVE_CLIENT_ID ?? '',
  // Dropbox app "Flowboard App" (app folder Apps/Flowboard).
  dropbox: env.VITE_DROPBOX_CLIENT_ID ?? 'fg6tdwj8v7k7foi',
}
