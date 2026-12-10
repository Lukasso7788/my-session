# Custom duration for 24/7 hosting

Project architecture: docs/my-session-project-context.md. The shared HostTimePicker is used by SessionCard and RoomPageLiveKit. Both use hostWindowFromDraft to construct the booking range, including repeated windows. Custom accepts decimal hours, normalizes to whole minutes and limits new windows to 20 hours. Existing presets remain. The existing database RPC accepts windows up to 24 hours; this change caps the product picker and its submit calculations. No database migration.

Local interactive preview: http://127.0.0.1:19249/host-time-preview.html. The fixture uses the real picker, starts at 16 hours and stays outside the commit. It does not save bookings.
