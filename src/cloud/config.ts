/** App IDs ("client IDs") for the cloud storage services.
 *
 *  Each one comes from registering Flowboard with that service (see README →
 *  Cloud storage). They are public values, not secrets: they only say which
 *  app is asking, and each service only sends sign-ins back to the web
 *  addresses listed in that registration.
 *
 *  A service whose ID is empty shows as "not set up yet" in the Workspace panel.
 *  A build can also take them from VITE_GOOGLE_CLIENT_ID, VITE_ONEDRIVE_CLIENT_ID
 *  and VITE_DROPBOX_CLIENT_ID. */
const env = import.meta.env as Record<string, string | undefined>

export const CLIENT_IDS = {
  gdrive: env.VITE_GOOGLE_CLIENT_ID ?? '',
  onedrive: env.VITE_ONEDRIVE_CLIENT_ID ?? '',
  dropbox: env.VITE_DROPBOX_CLIENT_ID ?? '',
}
