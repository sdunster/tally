import { Document, Email, Heading, List, Para } from "./Document";

export default function TallyPrivacy() {
  return (
    <Document title="Privacy policy" updated="24 December 2026">
      <Para>
        Tally is an app for emergency service volunteers to run their unit:
        tasks, notes, equipment, reservations, a calendar, meetings, a shared
        map and more. This policy explains what Tally collects, why, who can see
        it and what you can do about it. It covers the Tally app and this
        website, tally.sdunster.com.
      </Para>
      <Para>
        In short: Tally keeps what you and your unit put into it, shows it to
        the people in your unit, and nothing else. There are no ads, no
        analytics or tracking tools, and nothing is sold or shared for
        marketing.
      </Para>

      <Heading>Your account</Heading>
      <Para>
        You can join Tally with an NSW SES email address (ses.nsw.gov.au,
        one.ses.nsw.gov.au or member.ses.nsw.gov.au), or by invitation from an
        administrator of a unit. To create and run your account Tally keeps:
      </Para>
      <List>
        <li>Your email address, which you sign in with.</li>
        <li>The name you enter when you join.</li>
        <li>
          Your mobile number, if you add one. Everyone in your units can see it.
        </li>
        <li>
          The units you belong to and your role in each (Admin or Member), who
          invited you, and any requests you have made to join a unit while they
          wait for an administrator.
        </li>
        <li>
          In each unit's history, which its members can read: when you joined or
          left, changes to your role, and when you changed your name or mobile
          number (but not what you changed them to).
        </li>
        <li>
          Your passkeys, if you save any. Tally stores only the passkey's public
          key and when it was added and last used; the private key never leaves
          your device or password manager.
        </li>
        <li>
          Your signed-in devices: when each signed in and was last active, so
          you can see and sign them out under Profile › Signed-in Devices. A
          device you don't use for 30 days signs out by itself.
        </li>
      </List>
      <Para>
        Sign-in codes are emailed to you and stop working after 10 minutes.
        Invitations expire after 14 days, and a unit's join QR code after 30
        minutes.
      </Para>

      <Heading>What you and your unit add</Heading>
      <Para>
        Everything you add to a unit is shared with everyone in that unit, and
        is recorded with who added or changed it and when. That includes:
      </Para>
      <List>
        <li>
          Tasks, notes, map pins and layers, calendar events, meetings and
          agenda topics, on-call roles and who holds them.
        </li>
        <li>Equipment, its status log and equipment reservations.</li>
        <li>
          Shared contacts: names, phone numbers and email addresses added by
          hand, such as a unit's duty phone. Only add someone else's details if
          they're happy for your unit to have them.
        </li>
        <li>
          Photos. A photo in a unit's Photos stream is kept for 30 days, and one
          marked for deletion is removed within 7 days. A photo attached to a
          task, piece of equipment or map pin stays as long as it is attached.
          Photos may contain details such as when they were taken.
        </li>
        <li>
          Notifications Tally sends you, such as a task assigned to you or a
          reservation made for you.
        </li>
      </List>
      <Para>
        Your unit's administrators decide who is in the unit. If you leave a
        unit, what you added stays with the unit.
      </Para>

      <Heading>Readiness checks</Heading>
      <Para>
        If your organisation uses Readiness, a check you submit is sent to the
        organisation rather than your unit. Tally keeps your name and email
        address with it, what you checked and when, your answers (such as where
        it was and who was on board), and any problems you reported with their
        photos and videos. The organisation's Tally administrators can read it.
      </Para>
      <Para>
        It is a safety record, so it can't be changed after you submit it, and
        it is kept permanently, with your name and email address, even if you
        later delete your account.
      </Para>

      <Heading>Your location</Heading>
      <Para>
        Tally only uses your location in three ways, and only after you allow it
        on your device:
      </Para>
      <List>
        <li>
          <strong>On the map</strong>, to show where you are. This stays on your
          device and isn't sent to Tally.
        </li>
        <li>
          <strong>In Locate</strong>, when you choose to share your position
          with one unit for 5 minutes to an hour. Your position (and its
          accuracy, and speed, direction and altitude if your phone reports
          them) is sent while the share runs, including with the app in the
          background. Tally keeps only your latest position, never a history,
          and removes it as soon as you stop, or 7 minutes after your last
          update. Starting and stopping a share are recorded; positions aren't.
        </li>
        <li>
          <strong>In a readiness check</strong>, when you choose to share where
          the equipment is. One position is sent, with its accuracy, and is kept
          with the check.
        </li>
      </List>

      <Heading>Camera, photos and notifications</Heading>
      <List>
        <li>
          The camera is used when you take a photo or video to add or scan a
          unit's join QR code, and the photo library when you choose a photo or
          video to add. The microphone is used only while you film a video of a
          problem in a readiness check, which records sound. Nothing is recorded
          from the camera when you scan. Saving a photo to your library asks for
          add-only access, so Tally can't read the rest of your library.
        </li>
        <li>
          Notifications are used to tell you when a location share has stopped.
          Saying no only means you won't get them.
        </li>
      </List>
      <Para>
        You can change any of these permissions at any time in your device's
        settings.
      </Para>

      <Heading>On your device</Heading>
      <Para>
        Tally stores your sign-in in your device's secure keychain, and keeps a
        copy of some unit data (such as its members, with any mobile numbers
        they share, and shared contacts) on the device so it works without a
        connection. Your settings, such as which units to show, are kept on the
        device too. Logging out deletes them.
      </Para>

      <Heading>Technical information</Heading>
      <Para>
        Like most online services, Tally's servers receive your IP address and
        basic details about the app and device with each request, such as the
        app version, the browser or operating system, screen size and time zone.
        These are used to keep the service working and secure, to stop abuse and
        to fix problems, and appear in server logs.
      </Para>
      <Para>
        The sign-in page on this website uses Cloudflare Turnstile to check that
        a person, not a bot, is asking for a sign-in code. Turnstile receives
        your IP address and information about your browser for that check. See{" "}
        <a
          className="text-navy underline dark:text-accent-light"
          href="https://www.cloudflare.com/privacypolicy/"
        >
          Cloudflare's privacy policy
        </a>
        .
      </Para>

      <Heading>Who processes it</Heading>
      <Para>
        Tally's data is stored and processed by Amazon Web Services in Sydney,
        Australia, which also sends Tally's emails. Maps are drawn by Apple Maps
        on iOS, Google Maps on Android and OpenStreetMap on this website, which
        receive your IP address and the area of the map you're looking at (not
        your unit's pins) under their own privacy policies. Directions open in
        your maps app.
      </Para>
      <Para>
        Tally doesn't otherwise share your information, except where the law
        requires it.
      </Para>

      <Heading>How long it's kept</Heading>
      <Para>
        Account and unit data is kept while your account or unit is active,
        apart from the shorter limits above (photos, locations, codes and
        invitations). Backups are kept for 35 days, and email delivery records
        for 90 days. When your account is deleted, your sign-in details, name,
        mobile number, unit memberships, passkeys, devices and any shared
        location are removed straight away (and from backups within 35 days);
        what you added to a unit, and its history, stay with the unit, shown as
        by a former member, unless you ask for it to be removed. Readiness
        checks you submitted keep your name and email address, as above.
      </Para>

      <Heading>Your choices</Heading>
      <Para>
        You can ask to see the information Tally holds about you, or correct it,
        by emailing <Email /> from the address you sign in with. You can delete
        your account, delete your passkeys and sign out your devices yourself in
        Profile, or ask us by email to delete your account. If you're unhappy
        with how your information has been handled, please tell us first; in
        Australia you can also complain to the Office of the Australian
        Information Commissioner (oaic.gov.au).
      </Para>

      <Heading>Children</Heading>
      <Para>Tally is for adult volunteers and isn't meant for children.</Para>

      <Heading>Changes</Heading>
      <Para>
        If this policy changes, the new version will be posted here with a new
        date. Significant changes will be announced in the app.
      </Para>

      <Heading>Contact</Heading>
      <Para>
        Questions about privacy: <Email />.
      </Para>
    </Document>
  );
}
