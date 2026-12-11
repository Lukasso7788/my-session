# Custom duration for 24/7 hosting

Project architecture: docs/my-session-project-context.md. The shared HostTimePicker is used by SessionCard and RoomPageLiveKit. Both use hostWindowFromDraft to construct the booking range, including repeated windows. Custom accepts decimal hours, normalizes to whole minutes and limits new windows to 20 hours. Existing presets remain. The existing database RPC accepts windows up to 24 hours; this change caps the product picker and its submit calculations. No database migration.

Local interactive preview: http://127.0.0.1:19249/host-time-preview.html. The fixture uses the real picker, starts at 16 hours and stays outside the commit. It does not save bookings.
Compact refinement puts Custom in the preset grid, reduces date and time chip height, and tightens repeat and summary rows. SessionCard uses Schedule hosting as the confirmation label.
The picker returns to the pre-compact layout and adds arrow controls to the scrollable date strip. Own hosted slots expose edit/remove in Schedule card Options and in the 24/7 room details Hosting schedule. Edits reuse the picker with repeat hidden. manage_own_hosting_window updates or deletes only the matching room, authenticated owner and original start, including primary and recurring rows in one transaction. The migration was applied to MySession Supabase.
Date arrows advance about 70% of the visible strip. CSS smooth scrolling respects reduced-motion preferences. The repeat switch uses the decorative Repeat2 icon and retains its accessible text.

Repeat removal adds a series ID and authenticated create/remove RPCs. New repeats save seven related windows atomically. Individual edits retain the series ID. Both Schedule and the room details offer removal of the authenticated owner’s series. Legacy repeats lack an identifier and remain manageable per slot. Apply the hosting_repeat_series migration before releasing repeat creation.
Hosting repeat migration applied to MySession. Verified under the authenticated database role in a rolled-back transaction that editing a slot preserves series membership and deleting one series removes seven slots while preserving a second series.
Hosting schedule uses existing chat-edit.svg and chat-delete.svg for accessible icon buttons. A separate labelled repeat removal action remains. The Host a time CTA and menu use the Vectorize trace public/icons/host-a-time.svg.
HostTimeIcon uses the SVG as a mask so it follows button text color on hover. Edit hosting time uses the existing fadeIn keyframes for the backdrop and dialog, with reduced motion respected.
The room details group hosting actions in one labelled list per slot using the same icon-and-label rows as Schedule Options.
The Session options popover uses one compact list of borderless rows with consistent icon sizing. Public link is a one-line footer. Long menus scroll within the viewport.
Pin and Unpin rows in Session options reuse participant-pin.svg and participant-unpin.svg at the same size as other action icons.
Hosting schedule shows compact wrapping action rows with 12px edit and delete artwork and visible labels Edit time, Remove, and Remove entire repeat where applicable.
The global Create Session modal offers Host a time in a 24/7 room for signed-in users. It opens the Infinite rooms tab with guidance to choose a room and use the existing Host a time picker and booking flow.
Session options restores a dedicated top sharing section with outlined copy buttons and a selectable Public link block. The remaining actions retain compact borderless rows.
Create Session places the 24/7 hosting shortcut in a fixed high-contrast row immediately below its header, visible on mobile and desktop. The existing admin-only 24/7 room creation switch remains separate.
Create Session now switches in place to CreateRoomHosting, which lists public 24/7 rooms and embeds the shared HostTimePicker. It saves through the existing single-window or repeat RPC, then refreshes Schedule. The development-only /sessions?preview=create-hosting URL opens the real hosting view without a session and disables booking. Schedule mobile cards place avatar, time and actions above title and details.
The embedded room selector is a compact scrollable list of radio cards. The existing picker appears below the list once a room is selected.
