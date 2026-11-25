import { Document, Email, Heading, List, Para } from "./Document";

export default function TallySupport() {
  return (
    <Document title="Tally support">
      <Para>
        Tally is an app for emergency service volunteers to run their unit:
        tasks, notes, equipment, reservations, a calendar, meetings, a shared
        map and more. If something isn't working, or you have a question or an
        idea, email <Email />. It helps to say which phone you have and the
        version of Tally, which is shown at the bottom of Profile.
      </Para>
      <Para>
        <strong>Tally isn't monitored for emergencies.</strong> For emergency
        help call 000, and for SES help in floods and storms call 132 500.
      </Para>

      <Heading>Getting access</Heading>
      <Para>
        If you have an NSW SES email address (ses.nsw.gov.au, one.ses.nsw.gov.au
        or member.ses.nsw.gov.au), open the app and sign in with it. Tally asks
        for your name, then you can create your unit, request to join an
        existing unit (an administrator of the unit approves it), or scan the
        join QR code an administrator shows you in Profile › Unit Settings.
      </Para>
      <Para>
        Otherwise, ask an administrator of your unit to invite your email
        address. The invitation email has a link to accept it; the link lasts 14
        days, so if it has expired, ask for a new one. Once you've joined, open
        the app and sign in with the same email.
      </Para>

      <Heading>Signing in</Heading>
      <List>
        <li>
          Enter your email and Tally sends you a code. It lasts 10 minutes. If
          it doesn't arrive, check your junk folder, and make sure you used your
          NSW SES address or the address your invitation went to; you can ask
          for another code after 30 seconds.
        </li>
        <li>
          You can save a passkey after signing in with a code, or later in
          Profile › Passkeys, to sign in without a code next time.
        </li>
        <li>
          A device you don't use for 30 days signs out by itself. Just sign in
          again.
        </li>
      </List>

      <Heading>Lost or changed phone</Heading>
      <Para>
        On another device, open Profile › Signed-in Devices and sign out the
        lost one; its session stops straight away. If you can't sign in
        anywhere, email us and we'll sign it out for you. You can delete its
        passkey in Profile › Passkeys too.
      </Para>

      <Heading>Units</Heading>
      <Para>
        Your unit's administrators approve requests to join, add and remove
        members, and can invite you to more units. You can also request to join
        or create another unit in Profile › Units. If you belong to several,
        choose which ones the app shows in Profile › Units.
      </Para>

      <Heading>Location, camera and photos</Heading>
      <List>
        <li>
          The map and Locate need location access. If you said no, turn it on in
          your phone's Settings › Tally › Location.
        </li>
        <li>
          Locate keeps sharing with Tally in the background until the time is up
          or you stop. Force-quitting Tally stops it.
        </li>
        <li>
          Saving a photo needs permission to add to your photo library. If it's
          off, Tally offers to open Settings.
        </li>
        <li>
          Only save or share unit photos if you understand your service's and
          unit's rules for sharing photos. If in doubt, ask your unit
          management.
        </li>
      </List>

      <Heading>Someone else changed it first</Heading>
      <Para>
        If someone saved the same task, note, pin or other item after you opened
        it, Tally won't overwrite their change. It says so and keeps what you
        typed, so you can check their version and try again.
      </Para>

      <Heading>Deleting your account</Heading>
      <Para>
        In the app, open Profile and tap Delete Account. If you can't get into
        the app, email <Email /> from the address you sign in with and ask for
        your account to be deleted. What happens to your information is
        explained in the{" "}
        <a
          className="text-navy underline dark:text-accent-light"
          href="/privacy"
        >
          privacy policy
        </a>
        .
      </Para>

      <Heading>Security problems</Heading>
      <Para>
        If you think you've found a security issue, please email <Email /> and
        don't share the details elsewhere until it's fixed.
      </Para>
    </Document>
  );
}
